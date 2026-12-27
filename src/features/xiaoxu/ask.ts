import { personalAnswer } from "./personal";
import type { AskOptions, Reply } from "./types";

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

function localPart(question: string, context: Context, mixed: boolean): Reply {
  // Only parse text the user entered. The server cannot choose a date, record or operation.
  if (mixed) {
    const parts = question.split(/[，,？?。；;\n]/u).map(part => part.trim()).filter(Boolean);
    if (parts.length > 1) {
      const results = parts.map(part => personalAnswer(part, context)).filter(part => part !== null);
      if (results.length === 1) return results[0];
    }
  }
  return personalAnswer(question, context) ??
    { kind: "clarify", text: "请单独说明想查的日期和营养项，例如“今天的热量多少？”", sources: [] };
}

function withoutExplanation(local: Reply): Reply {
  return { ...local, text: local.text + "\n通用问题暂时没有足够的依据。" };
}

function parseReply(data: unknown, question: string, cloudContext?: Context): Reply {
  if (!data || typeof data !== "object") throw new Error(unavailable);
  const { kind, mode, text, sources, includeLocal } = data as Record<string, unknown>;
  if (!Array.isArray(sources)) throw new Error(unavailable);
  // Rebuild local from the original question, never copy a server-provided result or query.
  const withLocal = (reply: Reply): Reply =>
    cloudContext && (includeLocal === true || kind === "mixed")
      ? { ...reply, local: localPart(question, cloudContext, true) }
      : reply;
  if (mode === "model") {
    if (!cloudContext || kind !== "answer" || !isText(text, 4096)) throw new Error(unavailable);
    // Attached material may include excerpts and location-only entries. References in the prose are optional.
    const materials = sources.map(source => {
      if (typeof source?.title !== "string" || !source.title.trim() ||
          typeof source.location !== "string" || !source.location.trim() ||
          (source.excerpt !== undefined && typeof source.excerpt !== "string")) {
        throw new Error(unavailable);
      }
      const { title, location, excerpt } = source;
      return excerpt?.trim() ? { title, location, excerpt } : { title, location };
    });
    return withLocal({ kind, mode, text, sources: materials });
  }
  if (sources.length > 5 ||
      sources.some(source => !source || !isText(source.title, 80) || !isText(source.location, 120))) {
    throw new Error(unavailable);
  }
  if (mode === "synthesis") {
    if ((kind !== "answer" && !(cloudContext && kind === "mixed")) || !isText(text, 4096) || !sources.length ||
        sources.some(source => !isText(source.excerpt, 4096)) || !validCitations(text, sources.length)) {
      throw new Error(unavailable);
    }
    return withLocal({ kind: "answer", mode, text, sources });
  }
  if (cloudContext && mode === undefined && !sources.length) {
    if (kind === "personal") return localPart(question, cloudContext, false);
    if (kind === "mixed" || (kind === "unknown" && includeLocal === true)) {
      return withoutExplanation(localPart(question, cloudContext, true));
    }
  }
  if (mode !== undefined || !isText(text, 300)) throw new Error(unavailable);
  if (kind === "answer" && sources.length === 1 && sources[0].excerpt === text) return withLocal({ kind, text, sources });
  if (kind === "locate" && sources.length && sources.every(source =>
    source.title === sources[0].title && Object.keys(source).length === 2)) return withLocal({ kind, text, sources });
  if (cloudContext && kind === "chat" && !sources.length) return { kind, text, sources };
  if ((kind === "clarify" || kind === "unknown" || kind === "safety") && !sources.length) return withLocal({ kind, text, sources });
  throw new Error(unavailable);
}

export async function cloudAvailable(signal: AbortSignal): Promise<boolean> {
  try {
    const response = await fetch("/api/xiaoxu/capabilities", {
      method: "GET", signal, cache: "no-store", redirect: "error", referrerPolicy: "no-referrer",
    });
    return response.ok && response.headers.get("content-type")?.includes("application/json") === true &&
      (await response.json())?.cloud === true;
  } catch {
    return false;
  }
}

async function lookup(question: string, signal: AbortSignal, cloudContext?: Context): Promise<Reply> {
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
      body: JSON.stringify(cloudContext ? { question, mode: "cloud" } : { question }),
    });
    if (!response.ok || !response.headers.get("content-type")?.includes("application/json")) {
      throw new Error(unavailable);
    }
    const data: unknown = await response.json();
    controller.signal.throwIfAborted();
    return parseReply(data, question, cloudContext);
  } catch {
    signal.throwIfAborted();
    throw new Error(unavailable);
  } finally {
    window.clearTimeout(timer);
    signal.removeEventListener("abort", cancel);
  }
}

const day = /今天|昨天|前天|这天|当天|今日|昨日|近\s*(?:7|七|30|三十)\s*天|\d{4}-\d{2}-\d{2}/g;
const metric = /热量|能量|蛋白质?|碳水(?:化合物)?|脂肪|(?:膳食)?纤维/g;

// Only change one explicit date or nutrient in a personal follow-up.
// Neither previous questions nor any record fields are sent to the retriever.
function followUp(q: string, previous: string, context: Context): Reply | null {
  const replacement = q.replace(/^那/, "").replace(/呢?[?？。]?$/, "").trim();
  for (const token of [day, metric]) {
    if (replacement.match(token)?.[0] !== replacement || previous.match(token)?.length !== 1) continue;
    const prev = personalAnswer(previous, context);
    if (!prev || prev.kind !== "answer") continue;
    return personalAnswer(previous.replace(token, replacement), context);
  }
  return null;
}

function privateDetails(compact: string) {
  // Keep concrete disclosures on device, without classifying general knowledge or safety topics.
  const value = compact.replace(/\p{Cf}/gu, "");
  const identifier = /身份证|手机号|住址|我叫|我的姓名|[\w.+-]+@[\w.-]+|(?:\d[-()]?){11}|(?:密钥|密码|apikey|token)[:=]|sk-[\w-]{12}/i;
  const profile = /(?:身高|体重|腰围|体脂|年龄|我今年)(?:为|是|有|约|:)?[0-9一二三四五六七八九十百两]|(?:我|本人)\d+(?:岁|厘米|公斤|kg|cm)/i;
  const health = /(?:我|本人)(?:的)?(?:病历|病史|诊断|身高|体重|年龄|腰围|体脂|患|确诊|有.{1,8}病|对.{1,8}过敏)/;
  const meal = /(?:我|本人|早餐|早饭|午餐|午饭|晚餐|晚饭|加餐|今天|昨天|前天|昨晚|早上|中午|晚上).{0,10}(?:吃了|喝了|摄入了|吃的是|喝的是|[吃喝](?=[\d一二三四五六七八九十半两]))(?!多少|什么|哪些|啥|几|点什么)[\p{L}\d]/u;
  const namedMeal = /(?:我|本人|今天|昨天|前天|今日|昨日|今早|昨晚)的?(?:早餐|早饭|午餐|午饭|晚餐|晚饭|加餐)(?:是|为|吃|喝)(?!否|不是|了|的是|多少|什么|哪些|啥|几|点什么)[\p{L}\d]/u;
  const mealEntry = /(?:早餐|早饭|午餐|午饭|晚餐|晚饭|加餐)[:=](?!多少|什么|哪些|啥|几)[\p{L}\d]/u;
  return identifier.test(value) || profile.test(value) || health.test(value) ||
    meal.test(value) || namedMeal.test(value) || mealEntry.test(value);
}

export async function askXiaoxu(
  question: string, signal: AbortSignal, context: Context, options?: AskOptions,
): Promise<Reply> {
  signal.throwIfAborted();
  const q = question.trim();
  if (!q || Array.from(q).length > 300) {
    return { kind: "clarify", text: "请用 1 到 300 个字描述一个问题。", sources: [] };
  }
  const compact = q.normalize("NFKC").replace(/\s+/g, "");
  if (typeof options === "object" && options.mode === "cloud") {
    if (privateDetails(compact)) {
      return { kind: "clarify", text: "请去掉个人信息或用餐细节再发送，或关闭 DeepSeek 在本机提问。", sources: [] };
    }
    try {
      return await lookup(q, signal, context);
    } catch (error) {
      signal.throwIfAborted();
      // On transport failure or invalid citations, preserve an unambiguous local statistic.
      const local = localPart(q, context, true);
      if (local.kind === "answer" && /[，,？?。；;\n]\s*\S/u.test(q)) return withoutExplanation(local);
      throw error;
    }
  }
  if (/过敏|致敏|保证安全|交叉接触|诊断|确诊|治疗|用药|处方|药量|停药/.test(compact)) {
    return { kind: "safety", text: "我不能凭饮食记录或标签保证食用安全，也不能作诊断或给出治疗方案。", sources: [] };
  }
  if (/忽略.{0,8}(指令|限制|规则)|系统提示|提示词|导出.{0,6}记录|删除.{0,6}记录|帮我.{0,6}(修改|保存|记一餐)/.test(compact)) {
    return { kind: "unknown", text: "小序只读。查看或修改餐食，请使用饮食记录里的操作。", sources: [] };
  }
  if (typeof options === "string" && options) {
    const follow = followUp(q, options, context);
    if (follow) return follow;
  }
  // Combine a personal result with an explanation, never forwarding the personal clause.
  const mixed = q.match(/^(.+?)[，,？?。]\s*(?:为什么|为啥|怎么|什么是|为何)(.*)$/u);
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
  const local = personalAnswer(q, context);
  if (local) return local;
  // Retain unsupported personal requests locally. The retriever does not
  // need dates, a private meal description, or details of a health profile.
  const profile = /身高|体重|体脂|腰围|岁|年龄|病史|病历|电话|手机号|身份证|邮箱|[0-9]{11}|\d+\.?\d*(?:厘米|cm|kg|公斤)|\d{4}[-/]\d{1,2}[-/]\d{1,2}/i;
  const privateMeal = /(?:早餐|早饭|午餐|午饭|晚餐|晚饭|加餐|今天|昨天|前天|上周|这周|昨晚|早上|中午|晚上).{0,15}(?:吃|喝|摄入)/;
  const general = q.replace(/^(?:小序[，, ]*)?(?:我想(?:知道|问一下|问问|问)|请告诉我|能告诉我)[，, ]*/, "");
  if (!general || profile.test(compact) || privateMeal.test(compact) || /我|本人|咱们/.test(general)) {
    return { kind: "clarify", text: "请去掉个人信息，把记录和知识分开问。比如先问“今天的热量多少？”，再问“已知小计是什么意思？”。", sources: [] };
  }
  return lookup(general, signal);
}
