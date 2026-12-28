import { privateInput } from "./intent";
import { personalAnswer } from "./personal";
import type { AskOptions, Reply, SearchMode } from "./types";

type Context = Parameters<typeof personalAnswer>[1];
const unavailable = "暂时没能查到资料，请稍后重试。你的记餐记录没有变化。";
const isText = (value: unknown, max?: number): value is string =>
  typeof value === "string" && value.trim().length > 0 && (max === undefined || Array.from(value).length <= max);

function cloudReferences(rows: unknown, field: "sources" | "positions"): Reply["sources"] {
  if (!Array.isArray(rows)) return [];
  return rows.flatMap(row => {
    if (!row || !isText(row.title) || !isText(row.location)) return [];
    const { title, location, excerpt } = row;
    if (field === "positions") return [{ title, location }];
    return isText(excerpt) ? [{ title, location, excerpt }] : [];
  });
}

function validOfflineCitations(text: string, count: number) {
  const cited = new Set<number>();
  const prose = text.replace(/\[([1-5])\]/g, (_, index) => {
    cited.add(Number(index));
    return "";
  });
  return /[\p{L}\p{N}]/u.test(prose) && !/[\[\]［］]/.test(prose) &&
    cited.size === count && [...cited].every(index => index <= count);
}

function parseReply(data: unknown, requested?: SearchMode): Reply {
  if (!data || typeof data !== "object") throw new Error(unavailable);
  const { kind, mode, text, sources, positions, guidance } = data as Record<string, unknown>;
  if (requested === "cloud") {
    if (!isText(text)) throw new Error(unavailable);
    // The server binds references to original documents. Their availability never gates the answer.
    const places = cloudReferences(positions, "positions");
    const extra = places.length ? { positions: places } : {};
    if (kind === "answer" && mode === "model") {
      return { kind, mode, text, sources: cloudReferences(sources, "sources"), ...extra,
        ...(isText(guidance) ? { guidance } : {}) };
    }
    if (mode !== undefined) throw new Error(unavailable);
    if (kind === "guidance" || kind === "clarify" || kind === "unknown" || kind === "safety") {
      return { kind, text, sources: [], ...extra };
    }
    if (kind === "locate") return { kind, text, sources: cloudReferences(sources, "positions") };
    throw new Error(unavailable);
  }

  // Keep the existing local library and offline synthesis protocols separate.
  if (guidance !== undefined) throw new Error(unavailable);
  if (!Array.isArray(sources) || sources.length > 5 ||
      sources.some(source => !source || !isText(source.title, 80) || !isText(source.location, 120))) {
    throw new Error(unavailable);
  }
  const hasExcerpts = sources.length > 0 && sources.every(source =>
    isText(source.excerpt, 4096) && Object.keys(source).length === 3);
  // Positions are navigation aids, independent of the cited excerpts.
  const extra: Pick<Reply, "positions"> = {};
  if (positions !== undefined) {
    if (!requested || !Array.isArray(positions) || !positions.length || positions.length > 5 ||
        positions.some(p => !p || !isText(p.title, 80) || !isText(p.location, 120) ||
          Object.keys(p).length !== 2)) throw new Error(unavailable);
    extra.positions = positions;
  }
  if (mode === "synthesis") {
    if (kind !== "answer" || requested || !isText(text, 4096) || !hasExcerpts ||
        !validOfflineCitations(text, sources.length)) {
      throw new Error(unavailable);
    }
    return { kind, mode, text, sources };
  }
  if (mode !== undefined || !isText(text, 300)) throw new Error(unavailable);
  if (requested === "library" && kind === "library" && hasExcerpts) return { kind, text, sources, ...extra };
  if (positions !== undefined) throw new Error(unavailable);
  if (!requested && kind === "answer" && sources.length === 1 && sources[0].excerpt === text) {
    return { kind, text, sources };
  }
  if (kind === "locate" && sources.length && sources.every(source =>
    Object.keys(source).length === 2 && (requested || source.title === sources[0].title))) {
    return { kind, text, sources };
  }
  if ((kind === "clarify" || kind === "unknown" || kind === "safety") && !sources.length) {
    return { kind, text, sources };
  }
  throw new Error(unavailable);
}

export async function availableMode(signal: AbortSignal): Promise<SearchMode | undefined> {
  try {
    const response = await fetch("/api/xiaoxu/capabilities", {
      method: "GET", signal, cache: "no-store", redirect: "error", referrerPolicy: "no-referrer",
    });
    if (!response.ok || !response.headers.get("content-type")?.includes("application/json")) return;
    const data = await response.json();
    if (data?.cloud === false && data.library === true) return "library";
    if (data?.cloud === true && (data.library === undefined || data.library === false)) return "cloud";
  } catch {
    // The original offline service remains available when no capability can be verified.
  }
}

async function lookup(question: string, signal: AbortSignal, context: Context, mode?: SearchMode): Promise<Reply> {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  signal.throwIfAborted();
  signal.addEventListener("abort", cancel, { once: true });
  const timer = window.setTimeout(cancel, 30000);
  try {
    const response = await fetch("/api/xiaoxu", {
      method: "POST", cache: "no-store", redirect: "error", signal: controller.signal,
      headers: { "Content-Type": "application/json" },
      referrerPolicy: "no-referrer",
      body: JSON.stringify({ question, mode }),
    });
    if (!response.ok || !response.headers.get("content-type")?.includes("application/json")) {
      throw new Error(unavailable);
    }
    const data: unknown = await response.json();
    controller.signal.throwIfAborted();
    if (mode === "cloud" && data && typeof data === "object" && "kind" in data && data.kind === "records") {
      // Only a bounded read of the already loaded snapshot. There is no tool-result round trip.
      if (Object.keys(data).length !== 2 || !("spec" in data)) throw new Error(unavailable);
      return personalAnswer(data.spec, context);
    }
    return parseReply(data, mode);
  } catch {
    signal.throwIfAborted();
    throw new Error(unavailable);
  } finally {
    window.clearTimeout(timer);
    signal.removeEventListener("abort", cancel);
  }
}

export async function askXiaoxu(
  question: string, signal: AbortSignal, context: Context, options?: AskOptions,
): Promise<Reply> {
  signal.throwIfAborted();
  const original = question.trim();
  if (!original || Array.from(original).length > 300) {
    return { kind: "clarify", text: "请用 1 到 300 个字描述一个问题。", sources: [] };
  }
  // An explicit statistics button carries a local command, never inferred from typed text.
  if (options && "local" in options) return personalAnswer(options.local, context);
  if (privateInput(original)) {
    return { kind: "clarify", text: "请去掉身份信息、个人健康数据或凭证后再问。", sources: [] };
  }
  return lookup(original, signal, context, options?.mode);
}
