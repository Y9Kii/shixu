import { ambiguousRecord, generalRequest, intentText, privateInput, procedure, violatesReadOnly } from "./intent";
import { operationHelp } from "./operationHelp";
import { mealToken, period, personalAnswer, requestedQuestion } from "./personal";
import type { AskOptions, Reply, SearchMode } from "./types";

type Context = Parameters<typeof personalAnswer>[1];
const unavailable = "暂时没能查到资料，请稍后重试。你的记餐记录没有变化。";
const isText = (value: unknown, max: number): value is string =>
  typeof value === "string" && value.trim().length > 0 && Array.from(value).length <= max;

function validCitations(text: string, count: number) {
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
  if (guidance !== undefined && (mode !== "model" || !isText(guidance, 4096))) throw new Error(unavailable);
  // Only an explicitly requested generator may answer, with a complete citation map.
  if (mode === "model" || mode === "synthesis") {
    if (kind !== "answer" || requested !== (mode === "model" ? "cloud" : undefined) ||
        !isText(text, 4096) || !hasExcerpts || !validCitations(text, sources.length)) {
      throw new Error(unavailable);
    }
    if (mode === "model" && guidance !== undefined) return { kind, mode, text, sources, ...extra, guidance };
    return { kind, mode, text, sources, ...extra };
  }
  if (requested === "cloud" && kind === "guidance" && mode === undefined &&
      isText(text, 4096) && !sources.length) return { kind, text, sources: [], ...extra };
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

async function lookup(question: string, signal: AbortSignal, mode?: SearchMode): Promise<Reply> {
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
    return parseReply(data, mode);
  } catch {
    signal.throwIfAborted();
    throw new Error(unavailable);
  } finally {
    window.clearTimeout(timer);
    signal.removeEventListener("abort", cancel);
  }
}

const metric = /热量|能量|蛋白质?|碳水(?:化合物)?|脂肪|(?:膳食)?纤维/g;

// Only change one explicit date, meal or nutrient in a personal follow-up.
// Neither previous questions nor any record fields are sent to the retriever.
function followUp(q: string, previous: string, context: Context): Reply | null {
  const replacement = q.replace(/^那/, "").replace(/呢?[?？。]?$/, "").replace(/\s+/g, "");
  const prior = previous.replace(/\s+/g, "");
  for (const token of [period, metric, mealToken]) {
    if (replacement.match(token)?.[0] !== replacement || prior.match(token)?.length !== 1) continue;
    const prev = personalAnswer(previous, context);
    if (!prev || prev.kind !== "answer") continue;
    return personalAnswer(prior.replace(token, replacement), context);
  }
  return null;
}

function personalLookup(question: string, context: Context) {
  // Publication dates are not record filters. Leave the actual search question intact.
  const withoutEdition = question.replace(/\d{4}\s*(?:年|[-/年]\d{1,2}[-/月]\d{1,2}日?)\s*(?=版|发布|修订|生效|实施)/g, "");
  return personalAnswer(withoutEdition, context);
}

export async function askXiaoxu(
  question: string, signal: AbortSignal, context: Context, options?: AskOptions,
): Promise<Reply> {
  signal.throwIfAborted();
  const original = question.trim();
  if (!original || Array.from(original).length > 300) {
    return { kind: "clarify", text: "请用 1 到 300 个字描述一个问题。", sources: [] };
  }
  const mode = typeof options === "object" ? options.mode : undefined;
  const q = requestedQuestion(original);
  if (!q) return { kind: "clarify", text: "没有查询个人记录。请单独说明想问的通用问题。", sources: [] };
  const compact = intentText(q);
  const recordsAllowed = q === original;
  const full = original.normalize("NFKC").replace(/[\s\p{Cf}]+/gu, "");
  if (violatesReadOnly(full)) {
    return { kind: "unknown", text: "小序只读。查看或修改餐食，请使用饮食记录里的操作。", sources: [] };
  }
  if (!compact) return { kind: "clarify", text: "你想了解什么？", sources: [] };
  if (!mode && /过敏|致敏|保证安全|交叉接触|诊断|确诊|治疗|用药|处方|药量|停药/.test(compact)) {
    return { kind: "safety", text: "我不能凭饮食记录或标签保证食用安全，也不能作诊断或给出治疗方案。", sources: [] };
  }
  // Privacy decides whether a request may leave the browser. It never grants
  // permission to write, and does not prevent answering an operation locally.
  const restricted = privateInput(full, q);
  const help = operationHelp(compact, restricted);
  const previous = typeof options === "string" ? options : options?.previous;
  if (recordsAllowed && previous) {
    const follow = followUp(q, previous, context);
    if (follow) return follow;
  }
  // The legacy, offline service receives a fixed question, never the personal clause.
  const mixed = recordsAllowed && !mode && !restricted && !help &&
    q.match(/^(.+?)[，,？?。]\s*(?:为什么|为啥|怎么|什么是|为何)(.*)$/u);
  if (mixed) {
    const local = personalAnswer(mixed[1], context);
    if (local) {
      const explanation = /小计/.test(mixed[2]) ? "什么是已知小计？"
        : /日均|平均/.test(mixed[2]) ? "完整记录日均怎么算？"
        : /缺项|算零/.test(mixed[2]) ? "缺项为什么不能算零？" : null;
      if (explanation && local.kind === "answer") {
        try {
          const help = await lookup(explanation, signal);
          // Numbered citations refer only to the generated explanation's source list.
          if (help.mode === "synthesis") return { ...help, local };
          if (help.kind === "answer") {
            return { kind: "answer", text: local.text + "\n\n" + help.text, sources: [...local.sources, ...help.sources] };
          }
        } catch { signal.throwIfAborted(); }
      }
      return { ...local, text: local.text + "\n后半个问题还没有足够的依据。" };
    }
  }
  const local = recordsAllowed ? personalLookup(q, context) : null;
  if (local?.kind === "answer" && !help) return local;
  const parts = q.split(/[，,？?。；;！!\n]/u).map(part => part.trim()).filter(Boolean);
  if (recordsAllowed && parts.length > 1) {
    // Keep an independent calculation on screen, even for mixed private requests.
    const personal = parts.map(part => personalLookup(part, context)).filter(part => part !== null);
    const answers = personal.filter(reply => reply.kind === "answer");
    if (answers.length === 1 && (personal.length === 1 || help || restricted)) {
      if (help) return { ...help, local: answers[0] };
      return { ...answers[0], text: answers[0].text + "\n其他问题请去掉个人信息后单独问。" };
    }
    if (help && personal.length === 1 && personal[0].kind === "clarify" && !procedure(compact) && !restricted) {
      return { kind: "clarify", text: personal[0].text + "\n" + help.text, sources: help.sources };
    }
    if (!help && personal.length && !procedure(compact) && !local) {
      return { kind: "clarify", text: "请把个人记录和其他问题分开问。", sources: [] };
    }
  }
  if (help) return help;
  if (restricted) {
    return { kind: "clarify", text: "请去掉个人信息或用餐细节再提问。", sources: [] };
  }
  if (local) return local;
  if (ambiguousRecord(compact)) {
    return { kind: "clarify", text: "请把个人记录和其他问题分开问。", sources: [] };
  }
  // Guides missing from the browser can still use the built-in app manual.
  // Never send a transformed intent string, a record or a follow-up context.
  if (mode && procedure(compact) && /食序|记一餐|饮食记录|餐食记录|编辑记录|补录|补记|删除记录/.test(compact)) {
    return lookup(q, signal);
  }
  if (mode) return lookup(q, signal, mode);
  // Retain unsupported personal requests locally. The retriever does not
  // need dates, a private meal description, or details of a health profile.
  const offlineProfile = /身高|体重|体脂|腰围|岁|年龄|病史|病历|电话|手机号|身份证|邮箱|[0-9]{11}|\d+\.?\d*(?:厘米|cm|kg|公斤)|\d{4}[-/]\d{1,2}[-/]\d{1,2}/i;
  const possibleMeal = /(?:早餐|早饭|午餐|午饭|晚餐|晚饭|加餐|今天|昨天|前天|上周|这周|昨晚|早上|中午|晚上).{0,15}(?:吃|喝|摄入)/;
  const general = q.replace(/^(?:小序[，, ]*)?(?:我想(?:知道|问一下|问问|问)|请告诉我|能告诉我)[，, ]*/, "");
  if (!general || offlineProfile.test(compact) ||
      (!generalRequest(compact) && (possibleMeal.test(compact) || /我|本人|咱们/.test(general)))) {
    return { kind: "clarify", text: "请去掉个人信息，把记录和知识分开问。比如先问“今天的热量多少？”，再问“已知小计是什么意思？”。", sources: [] };
  }
  return lookup(general, signal);
}
