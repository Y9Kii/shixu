import { numberText } from "../nutrition/components/DailySummary";
import { nutritionUnit } from "../nutrition/components/NutritionPresentation";
import { summarizeWindow } from "../nutrition/domain/mealWindow";
import { dailyNote } from "../nutrition/domain/nutrientCoverage";
import { coreKeys, mealLabels, nutrientSpecs } from "../nutrition/domain/nutrientSpecs";
import { sumDay } from "../nutrition/domain/sumDay";
import type { CoreKey, MealRecord, MealType, Settings } from "../nutrition/domain/types";
import { generalRequest, intentText, recall } from "./intent";
import { between, period, resolveRange, type RecordRange } from "./recordRange";
import type { Reply } from "./types";

export { period } from "./recordRange";

interface Context {
  today: string;
  selectedDate: string;
  records: MealRecord[];
  settings: Settings;
}

const nutrients: Record<CoreKey, RegExp> = {
  energy: /热量|能量|卡路里|大卡|千卡|kcal|多少卡/gi,
  protein: /蛋白质?/g,
  carbs: /碳水(?:化合物)?/g,
  fat: /脂肪/g,
  fiber: /(?:膳食)?纤维/g,
};
const meals: Record<string, MealType> = {
  早餐: "breakfast", 早饭: "breakfast", 午餐: "lunch", 午饭: "lunch",
  晚餐: "dinner", 晚饭: "dinner", 加餐: "snack",
};
export const mealToken = new RegExp(Object.keys(meals).join("|"), "g");
// Keep unknown historical periods local. A bare duration or frequency in
// a conversion or recommendation has no implied connection to the diary.
const otherTime = /上个月|本月|这个月|最近|过去|(?:星期|礼拜|周)[一二三四五六日天]|[\d一二两三四五六七八九十几]+(?:月\d+日|号|[年月日天周]前)/;
const owner = /我|本人|个人/;
const time = new RegExp(period.source + "|" + otherTime.source);
const fields = [...Object.keys(meals), "餐食", "饮食", "摄入量?", ...Object.values(nutrients).map(n => n.source)].join("|");
const recordScope = new RegExp(
  `^(?:(?:${owner.source})的?)?(?:(?:${time.source})的?)?(?:(?:${fields})(?:的?记录)?|记录)$`, "i",
);
const recordValue = new RegExp(`^(?:${fields})(?:是|为|有|吃|喝|[:=]|[0-9])`, "i");
const ownedScope = new RegExp(`(?:${owner.source})的?(?:${fields})`, "i");
const exclude = /请?你?(?:先|暂时)?(?:别|不用|不要|无需|不必|不需要)(?:再)?(?:查[看询阅]?|看|读取|调取|统计|汇总|参考|访问|调用)/;

/** Strip only a complete opt-out directive, never the word “不” inside a request. */
export function requestedQuestion(question: string): string | null {
  const clauses = Array.from(question.matchAll(/[^，,。；;？?！!\n]+/g)).filter(part => part[0].trim());
  const kept = [];
  for (const part of clauses) {
    const text = part[0].normalize("NFKC").replace(/[\s\p{Cf}]+/gu, "");
    const command = exclude.exec(text);
    if (command && (owner.test(text) || time.test(text) || text.includes("记录"))) {
      const end = command.index + command[0].length;
      const scope = command.index === 0 ? text.slice(end) : text.slice(0, command.index);
      if ((command.index === 0 || end === text.length) && recordScope.test(scope)) continue;
      // An unclear exclusion must not fall through to a personal lookup.
      if (text.includes("记录") || time.test(text) || ownedScope.test(text)) return null;
    }
    kept.push(part);
  }
  if (kept.length === clauses.length) return question;
  // Don't concatenate fragments or treat an elliptical personal follow-up as a public question.
  if (kept.length !== 1) return null;
  const part = kept[0];
  const text = intentText(part[0]);
  if (!text || time.test(text) || (owner.test(text) && !generalRequest(text)) ||
      text.includes("记录") || recordValue.test(text) || recall.test(text) ||
      recordScope.test(text.replace(/^那|呢$/g, ""))) return null;
  const end = part.index + part[0].length;
  return question.slice(part.index, end + (/[？?。！!]/.test(question.charAt(end)) ? 1 : 0)).trim();
}

const dateHelp = "想查哪一天？可以说“今天”“昨天”“这天”（当前选中的日期），或查截至今天的近 7 天、近 30 天。";
const metricHelp = "我可以按记录汇总热量、蛋白质、碳水、脂肪和膳食纤维。你想查哪一项？";

function clarify(text: string): Reply {
  return { kind: "clarify", text, sources: [] };
}

function answer(text: string, location: string, excerpt: string): Reply {
  return { kind: "answer", text, sources: [{ title: "本机饮食记录", location, excerpt }] };
}

function amount(value: number, key: CoreKey) {
  const text = numberText(value);
  return `${value > 0 && text === "0" ? "不足 0.1" : text} ${nutritionUnit(nutrientSpecs[key].unit, true)}`;
}

function savedIn(context: Context, scope: RecordRange, meal?: MealType) {
  return context.records.filter(({ input }) => input.date >= scope.start && input.date <= scope.end &&
    (!meal || input.mealType === meal));
}

function summaryFor(context: Context, scope: RecordRange, meal?: MealType) {
  // Reuse the history page's per-metric coverage and averaging rules. Dates
  // outside the exact interval have no input and never enter the denominator.
  return summarizeWindow(savedIn(context, scope, meal), context.settings, scope.end, scope.days <= 7 ? 7 : 30);
}

function mealCount(rows: MealRecord[]) {
  const slots = new Set(rows.map(({ input }) => input.date + "/" + input.mealType));
  return "共 " + rows.length + " 条记录，覆盖 " + slots.size + " 个餐次。";
}

function windowAnswer(context: Context, scope: RecordRange, meal: MealType | undefined, keys: CoreKey[], list: boolean): Reply {
  const result = summaryFor(context, scope, meal);
  const range = scope.start + " 至 " + scope.end;
  const title = scope.label + "（" + range + "）" + (meal ? mealLabels[meal] : "");
  if (!result.recordedDays && (meal || context.records.length)) {
    return clarify(title + "还没有餐食记录，无法汇总。可以换个日期或餐次再查。");
  }
  if (!result.recordedDays) return answer(`${title}还没有餐食记录，无法计算摄入量。`, range, "这段时间没有已保存的餐食。");
  const lines = keys.map(key => {
    const row = result.totals[key];
    const total = row.knownTotal === null ? (row.traces ? "微量" : "未知") : amount(row.knownTotal, key);
    const notes = [
      row.traces && row.knownTotal !== null && "另含微量",
      row.traces && row.knownTotal === null && result.daily.some(day => day.summary[key]?.hasUnknown) && "另有缺项",
      row.hasEstimate && "含估算",
    ].filter(Boolean).join("，");
    const average = row.average === null
      ? "暂无完整记录，无法算日均"
      : `完整记录日均 ${amount(row.average, key)}（${row.completeDays} 天${row.averageHasEstimate ? "，含估算" : ""}）`;
    const incomplete = row.incompleteDays ? `，${row.incompleteDays} 天数据不全` : "";
    return `${nutrientSpecs[key].label}已知累计 ${total}${notes ? `（${notes}）` : ""}${incomplete}，${average}。`;
  });
  const recorded = savedIn(context, scope, meal);
  const intro = title + "已记录 " + result.recordedDays + " 天，未记录 " + (scope.days - result.recordedDays) +
    " 天。" + mealCount(recorded);
  if (list) lines.unshift(listMeals(recorded, true));
  return answer([intro, ...lines].join("\n"),
    range, "累计包括已知小计。日均只计入该指标完整的记录日，未记餐的日期不按零计算。");
}

function listMeals(rows: MealRecord[], withDate: boolean) {
  const names = rows.slice(0, 6).map(({ input }) => {
    const foods = input.items?.map(item => item.name).join("、") || input.name;
    const short = Array.from(foods);
    return (withDate ? input.date + " " : "") + mealLabels[input.mealType] + " · " +
      (short.length > 40 ? short.slice(0, 40).join("") + "…" : foods);
  });
  return names.join("，") + (rows.length > names.length ? "等，全部餐食可在饮食记录中查看。" : "。");
}

function dayAnswer(context: Context, day: RecordRange, meal: MealType | undefined, list: boolean, keys: CoreKey[],
  unsupported: boolean): Reply {
  const date = day.end;
  const rows = savedIn(context, day, meal);
  const scope = meal ? mealLabels[meal] : "全天";
  const title = `${date} ${scope}`;
  if (!rows.length) return answer(`${title}还没有餐食记录。`, title, "没有符合条件的已保存餐食。");
  if (unsupported) return clarify("已保存的餐食按餐次区分，无法按具体时段或只筛饮品。可以问“昨天午餐吃了什么？”");

  const lines = [title + mealCount(rows)];
  if (list) lines.push(listMeals(rows, false));
  if (keys.length) {
    const summary = sumDay(rows, date);
    for (const key of keys) {
      const row = summary[key]!;
      const value = row.knownTotal === null ? (row.traces ? "微量" : "未知") : amount(row.knownTotal, key);
      const note = dailyNote(row);
      lines.push(`${row.label} ${value}${note ? `（${note}）` : ""}。`);
    }
  }
  return answer(lines.join("\n"), title, "只查看已保存的餐食。营养按本次食用量汇总，缺项不计作零。");
}

interface Group {
  scope: RecordRange;
  meal?: MealType;
}

function compare(context: Context, groups: Group[], key: CoreKey, average: boolean, lower: boolean): Reply {
  const rows = groups.map(({ scope, meal }) => {
    const name = (scope.label ? scope.start + " 至 " + scope.end : scope.end) + (meal ? " " + mealLabels[meal] : "");
    const result = summaryFor(context, scope, meal);
    const row = result.totals[key];
    if (!result.recordedDays) return { name, value: null, text: name + "没有餐食记录" };
    const value = average ? row.average : row.knownTotal;
    const incomplete = !average && row.incompleteDays > 0;
    const notes = [
      average ? "完整记录日均，计 " + row.completeDays + " 天" : scope.label && "已知累计，已记录 " + result.recordedDays + " 天",
      incomplete && "数据不全，只列已知小计",
      !average && row.traces && value !== null && "另含微量",
      (average ? row.averageHasEstimate : row.hasEstimate) && "含估算",
    ].filter(Boolean).join("，");
    const amountText = value !== null ? amount(value, key) : average ? "无完整日" : row.traces ? "微量" : "未知";
    return { name, value: incomplete ? null : value, text: name + " " + amountText + (notes ? "（" + notes + "）" : "") };
  });
  const label = nutrientSpecs[key].label;
  const details = label + "按已保存记录比较。\n" + rows.map(row => row.text + "。").join("\n");
  if (rows.length < 2 || rows.some(row => row.value === null)) {
    return clarify(details + "\n缺少可比较的完整记录，不能判断高低或差值。");
  }
  const values = rows.map(row => row.value!);
  const best = lower ? Math.min(...values) : Math.max(...values);
  const winners = rows.filter(row => row.value === best);
  const conclusion = winners.length === rows.length ? "所比较的数值相同。"
    : winners.map(row => row.name).join("、") + (lower ? "最低" : "最高") +
      (rows.length === 2 ? "，相差 " + amount(Math.abs(values[0] - values[1]), key) : "") + "。";
  return answer(details + "\n" + conclusion, rows.map(row => row.name).join("、"),
    "只比较已保存的餐食。未记录的日期和餐次不算零，日均只计该指标完整的记录日。");
}

function comparison(context: Context, scopes: RecordRange[], categories: MealType[], key: CoreKey, q: string): Reply {
  const groups: Group[] = [];
  const scope = scopes[0];
  if (scopes.length === 2) {
    if (categories.length === 2 && q.search(mealToken) > [...q.matchAll(period)][1].index) {
      return clarify("请分别说明两个日期要比较的餐次。");
    }
    if (scopes.some(item => item.label) && !/日均|平均|累计|总共|总计|总量|合计/.test(q)) {
      return clarify("要比较两个时段的已知累计，还是完整记录日均？");
    }
    scopes.forEach((s, i) => groups.push({ scope: s, meal: categories[i] ?? categories[0] }));
  } else if (categories.length === 2) {
    categories.forEach(meal => groups.push({ scope, meal }));
  } else if (/哪一?[顿餐]|各餐|每餐/.test(q) && !scope.label && !categories.length) {
    const recorded = new Set(savedIn(context, scope).map(row => row.input.mealType));
    recorded.forEach(meal => groups.push({ scope, meal }));
  } else if (/哪一?天|哪一?日/.test(q) && scope.label) {
    const recorded = new Set(savedIn(context, scope, categories[0]).map(row => row.input.date));
    recorded.forEach(date => groups.push({ scope: { start: date, end: date, days: 1, label: "" }, meal: categories[0] }));
  } else return clarify("请指定两个日期或同一天的两个餐次，以及要比较的营养指标。");
  if (!groups.length) return clarify(scope.start + " 至 " + scope.end + " 没有符合条件的餐食记录，无法比较。");
  return compare(context, groups, key, /日均|平均/.test(q), /低|少(?!克|卡)/.test(q.replace(/多少/g, "")));
}

/** A saved date is available, a time of consumption is not. Never use the
 * creation timestamp to choose between entries from the same date. */
function latestEntry(q: string, context: Context): Reply | null {
  const request = q.match(/^(?:请|帮我|看看|查一下|小序|,)*我?(?:上一次|上次|最近一次|最后一次)(?:我)?(?:吃|喝|记(?:录)?)(?:了|过|的是?)?(.{1,60}?)(?:是|在|是在)?(?:哪一?天|几号|什么时候)[?。!]?$/u);
  if (!request) return null;
  const normalize = (name: string) => name.normalize("NFKC").replace(/[\s\p{Cf}]+/gu, "");
  const term = request[1];
  if (/[,?。;!]|什么|哪些|多少|哪几/.test(term)) return null;
  const matches = context.records.filter(({ input }) => input.date <= context.today &&
    (normalize(input.name) === term || input.items?.some(item => normalize(item.name) === term)));
  if (!matches.length) return clarify(context.records.length
    ? "已保存的餐名和食物名中没有完全匹配的记录。可以按记录中的名称再查。"
    : "本机还没有餐食记录，无法查到上次的日期。");
  const last = matches.reduce((date, row) => row.input.date > date ? row.input.date : date, "");
  const slots = new Set(matches.filter(row => row.input.date === last).map(row => mealLabels[row.input.mealType]));
  return answer("最近一次同名记录在 " + last + "，餐次为" + [...slots].join("、") + "。没有具体用餐时刻。",
    last, "仅按截至今天已保存的餐名或食物名完整匹配，不推断别名或未记录的用餐。");
}

/** Only the supplied, already loaded snapshot is read. Never infer a portion or a date. */
export function personalAnswer(question: string, context: Context): Reply | null {
  const q = intentText(question);
  const recent = latestEntry(q, context);
  if (recent) return recent;
  if (generalRequest(q)) return null;
  const dates = q.match(period) ?? [];
  const list = /(?:[吃喝]|记(?:录)?)(?:了|过|的是?|下了?)?(?:些|点)?(?:什么|啥|哪些|哪几)|餐食记录|饮食记录|有(?:哪些|什么)(?:餐|记录)|哪几餐/.test(q);
  let keys = coreKeys.filter(key => q.match(nutrients[key]));
  const actual = /(?:[吃喝]|记(?:录)?|摄入)(?:了|过|的是)|已摄入|我的记录/.test(q);
  const hasDate = dates.length > 0 || otherTime.test(q);
  const check = recall.test(q) || /查|看看|统计|汇总|记录|记没记|有没有记|记了|记过/.test(q);
  const categories = (q.match(mealToken) ?? []).map(name => meals[name]);
  const summary = recall.test(q) || /(?:平均|累计|合计|总共|一共|统计|汇总|日均)/.test(q);
  if (!hasDate && !actual && !/我的(?:摄入|热量|蛋白质|碳水|脂肪|膳食纤维)/.test(q)
      && !((check || summary) && (owner.test(q) || list))) return null;
  if (recall.test(q) && !dates.length && !context.records.length)
    return clarify("本机还没有餐食记录，无法从历史中查找或汇总。");
  if (!list && !keys.length && !actual && !summary && !categories.length && !/记录|摄入|营养|多少餐|几条|几餐|几顿/.test(q)) return null;

  const askScope = (hint: string) => clarify(context.records.length ? hint : "本机还没有餐食记录。" + hint);
  let rest = q.replace(period, "").replace(/^(?:请问?|麻烦|按照?|根据|基于|参考|帮我|小序|从|就|,)+/, "")
    .replace(/总(?=热量|能量|蛋白质|碳水|脂肪|膳食纤维|摄入量)/g, "")
    .replace(/几(?=大卡|千卡|卡路里|kcal)/gi, "");
  const countDays = /(?:多少|几)天(?:有|没(?:有)?)?(?:记(?:录)?)?|(?<!哪)(?:多少|几)[条餐顿次]/;
  const count = countDays.test(rest);
  rest = rest.replace(countDays, "");
  if (!dates.length || dates.length > 2 || otherTime.test(rest)) return askScope(dateHelp);
  const category = categories[0];
  if (keys.includes("energy") && keys.length > 1 && !/[和与及、,]/.test(rest)) {
    return clarify("我能分别汇总热量和营养素，暂不拆算单项供能。可以问“今天热量和蛋白质各是多少？”");
  }

  const span = dates.length === 2 && /到|至/.test(rest);
  if (span) rest = rest.replace(/从|到|至/g, "");
  const comparing = /相比|比较|对比|高|低|最多|最少|更多|更少|相差|差多少|比|哪一?[餐顿天日]|各餐|每餐/.test(rest);
  if (categories.length > 2 || (categories.length > 1 || (dates.length > 1 && !span)) && !comparing) {
    return askScope("请指定一个日期和餐次，或说明要比较的指标。");
  }
  const showNames = list || (!keys.length && !count && (check || Boolean(category)));
  if (!keys.length && !count && !list && /营养|摄入量|汇总/.test(q)) keys = coreKeys;
  if (!keys.length && !count && !showNames) return askScope(metricHelp);
  // Only strip recognized query terms. A food or other unrecognised qualifier
  // must never silently turn into a whole-day total.
  for (const key of keys) rest = rest.replace(nutrients[key], "");
  rest = rest.replace(mealToken, "");
  const qualifier = /早上|早晨|中午|晚上|喝/g;
  const unsupported = dates.some(date => /[晨早晚]$/.test(date)) || Boolean(rest.match(qualifier));
  rest = rest.replace(qualifier, "");
  if (comparing) rest = rest.replace(/相比|比较|对比|差值|相差|差|比|谁|哪一?[天日顿餐次个]|各餐|每餐|[更最]?[高低]|[更最][多少]|多(?=了)|少(?=了)/g, "");
  const assess = /够不够|够了?吗|达标了?吗/;
  const judgment = assess.test(rest);
  rest = rest.replace(assess, "")
    .replace(/小序|请问|麻烦|帮我|帮忙|看一下|看看|查一下|查查|查[询看]?|统计|汇总|总结|列出|算一下|算算|一下|餐食记录|饮食记录|餐食|营养|历史|记没记|记(?:录)?|的|我|已/g, "")
    .replace(/有没有|有没|哪几餐|都/g, "")
    .replace(/总共|一共|累计|合计|总量|总计|摄入量?|吃|过|了|多少克?|几克|什么|哪些|些|点|啥|日均|平均|每[日天]/g, "")
    .replace(/怎么样|如何|情况|分别|全天|和|跟|与|及|各|有|是|呢|吗|呀|啊|[,。?、!]/g, "");
  if (rest) return askScope("我可以查单日餐食或汇总营养，暂不能按单个食物、时段或其他条件细分。试试问“昨天吃了多少蛋白质？”");
  try {
    const ranges = dates.map(date => resolveRange(date, context));
    if (ranges.some(range => !range)) return askScope(dateHelp);
    const scopes = ranges.filter(range => range !== null);
    const scope = span ? between(scopes[0], scopes[1]) : scopes[0];
    if (!scope) return askScope("请按先后顺序指定两个有效日期，范围最多 30 天。");
    if (unsupported && (scope.label || comparing)) return askScope("没有具体时段或饮品分类，无法按这个条件统计。");
    if (comparing) {
      if (keys.length !== 1 || judgment) return askScope("请指定一个要比较的指标。记录无法证明摄入是否充足。");
      return comparison(context, span ? [scope] : scopes, categories, keys[0], q);
    }
    const result = scope.label
      ? windowAnswer(context, scope, category, keys, showNames)
      : dayAnswer(context, scope, category, showNames, keys, unsupported);
    if (judgment && result.kind === "answer")
      return { ...result, text: result.text + "\n我只能汇总已保存的餐食，无法据此判断摄入是否充足。" };
    return result;
  } catch {
    return { kind: "unknown", text: "暂时无法汇总，请在饮食记录中核对日期和数值。", sources: [] };
  }
}
