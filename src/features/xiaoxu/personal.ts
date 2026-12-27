import { shiftIsoDate } from "../../shared/dateCalendar";
import { numberText } from "../nutrition/components/DailySummary";
import { nutritionUnit } from "../nutrition/components/NutritionPresentation";
import { summarizeWindow } from "../nutrition/domain/mealWindow";
import { dailyNote } from "../nutrition/domain/nutrientCoverage";
import { coreKeys, mealLabels, nutrientSpecs } from "../nutrition/domain/nutrientSpecs";
import { sumDay } from "../nutrition/domain/sumDay";
import type { CoreKey, MealRecord, MealType, Settings } from "../nutrition/domain/types";
import { validDate } from "../nutrition/domain/validation";
import type { Reply } from "./types";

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
const rolling = /(?:最近|过去|近|这)(?:(?:7|七|30|三十)[天日]|[1一]周)/;
const single = /今天|今日|昨天|昨日|前天|这一天|这天|当天|所选日期|选中日期|\d{4}-\d{2}-\d{2}/;
const period = new RegExp(`${rolling.source}|${single.source}`, "g");
const otherTime = /上周|本周|这周|上个月|本月|这个月|星期|礼拜|最近|[\d一二两三四五六七八九十几]+[年月日号天周]/;
const owner = /我|本人|个人/;
const time = new RegExp(period.source + "|" + otherTime.source);
const fields = [...Object.keys(meals), "餐食", "饮食", "摄入量?", ...Object.values(nutrients).map(n => n.source)].join("|");
const recordScope = new RegExp(
  `^(?:(?:${owner.source})的?)?(?:(?:${time.source})的?)?(?:(?:${fields})(?:的?记录)?|记录)$`, "i",
);
const recordValue = new RegExp(`^(?:${fields})(?:是|为|有|吃|喝|[:=]|[0-9])`, "i");
const exclude = /请?你?(?:先|暂时)?(?:别|不用|不要|无需|不必|不需要)(?:再)?(?:查[看询阅]?|看|读取|调取|统计|汇总|参考)/;

/** Strip only a complete opt-out directive, never the word “不” inside a request. */
export function requestedQuestion(question: string): string | null {
  const clauses = Array.from(question.matchAll(/[^，,。；;？?！!\n]+/g)).filter(part => part[0].trim());
  const kept = clauses.filter(part => {
    const text = part[0].normalize("NFKC").replace(/\s+/g, "");
    const command = exclude.exec(text);
    if (!command) return true;
    const end = command.index + command[0].length;
    if (command.index !== 0 && end !== text.length) return true;
    const scope = command.index === 0 ? text.slice(end) : text.slice(0, command.index);
    // Excluding a topic in general is not an instruction about personal records.
    return !recordScope.test(scope) || !(owner.test(scope) || time.test(scope) || scope.includes("记录"));
  });
  if (kept.length === clauses.length) return question;
  // Don't concatenate fragments or treat an elliptical personal follow-up as a public question.
  if (kept.length !== 1) return null;
  const part = kept[0];
  const text = part[0].normalize("NFKC").replace(/\s+/g, "");
  if (time.test(text) || owner.test(text) || text.includes("记录") || recordValue.test(text) ||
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

function windowAnswer(context: Context, days: 7 | 30, keys: CoreKey[]): Reply {
  const result = summarizeWindow(context.records, context.settings, context.today, days);
  const range = `${result.start} 至 ${result.end}`;
  const title = `近 ${days} 天（${range}）`;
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
  return answer(`${title}已记录 ${result.recordedDays} 天，未记录 ${result.emptyDays} 天。\n${lines.join("\n")}`,
    range, "累计包括已知小计。日均只计入该指标完整的记录日，未记餐的日期不按零计算。");
}

function dayAnswer(context: Context, token: string, meal: MealType | undefined, list: boolean, keys: CoreKey[]): Reply {
  let date = context.selectedDate;
  if (/^今/.test(token)) date = context.today;
  else if (/^昨|^前/.test(token)) date = shiftIsoDate(context.today, token === "前天" ? -2 : -1);
  else if (/^\d/.test(token)) date = token;
  if (!validDate(date)) return clarify(dateHelp);
  const rows = context.records.filter(({ input }) => input.date === date && (!meal || input.mealType === meal));
  const scope = meal ? mealLabels[meal] : "全天";
  const title = `${date} ${scope}`;
  if (!rows.length) return answer(`${title}还没有餐食记录。`, title, "没有符合条件的已保存餐食。");

  const lines = [`${title}有 ${rows.length} 条记录。`];
  if (list) {
    const names = rows.slice(0, 6).map(({ input }) => {
      const foods = input.items?.map(item => item.name).join("、") || input.name;
      const short = Array.from(foods);
      return `${mealLabels[input.mealType]} · ${short.length > 40 ? short.slice(0, 40).join("") + "…" : foods}`;
    });
    lines.push(names.join("，") + (rows.length > names.length ? "等，全部餐食可在饮食记录中查看。" : "。"));
  }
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

/** Only the supplied, already loaded snapshot is read. Never infer a portion or a date. */
export function personalAnswer(question: string, context: Context): Reply | null {
  const q = question.normalize("NFKC").replace(/\s+/g, "");
  const dates = q.match(period) ?? [];
  const list = /吃(?:了|过|的)(?:些|点)?(?:什么|啥|哪些)|餐食记录|饮食记录/.test(q);
  const keys = coreKeys.filter(key => q.match(nutrients[key]));
  const actual = /吃了|吃过|摄入了|记录了|已摄入|我的记录/.test(q);
  const hasDate = dates.length > 0 || otherTime.test(q);
  if (!hasDate && !actual && !/我的(?:摄入|热量|蛋白质|碳水|脂肪|膳食纤维)/.test(q)) return null;
  if (!list && !keys.length && !actual && !/早餐|午餐|晚餐|加餐|摄入|营养|吃了|多少餐/.test(q)) return null;
  if (/(?:怎么|如何|怎样)(?:查|看|记|改|算|计算|添加|删除|填|保存)|换算|在哪|为什么|入口|找不到/.test(q)) return null;
  if (!actual && /应该|建议|需要|推荐|怎么吃|搭配|目标|标签|包装|每份|每100|能吃|该吃|要吃|要摄入/.test(q)) return null;

  let rest = q.replace(period, "");
  const token = dates[0];
  if (!token || dates.length !== 1 || otherTime.test(rest)) return clarify(dateHelp);
  const window = rolling.test(token);
  const categories = rest.match(/早餐|早饭|午餐|午饭|晚餐|晚饭|加餐/g) ?? [];
  const category = categories[0];
  if (categories.length > 1 || (window && (categories.length || list))) {
    return clarify("按餐次或餐名回看时，请指定一天和一个餐次。近 7 天和近 30 天只能汇总全天的营养。");
  }
  if (!keys.length && !list) return clarify(metricHelp);
  if (keys.includes("energy") && keys.length > 1 && !/[和与及、,]/.test(rest)) {
    return clarify("我能分别汇总热量和营养素，暂不拆算单项供能。可以问“今天热量和蛋白质各是多少？”");
  }

  // A food, time of day, comparison or other unrecognised qualifier must not
  // silently turn into a whole-day total.
  for (const key of keys) rest = rest.replace(nutrients[key], "");
  if (category) rest = rest.replace(category, "");
  const assess = /够不够|够了?吗|达标了?吗/;
  const judgment = assess.test(rest);
  rest = rest.replace(assess, "")
    .replace(/小序|请问|麻烦|帮我|看看|查一下|查查|查询|统计|总结|餐食记录|饮食记录|记录|的|我|已/g, "")
    .replace(/总共|一共|累计|合计|总量|总计|摄入量?|吃|过|了|多少克?|几克|什么|哪些|些|点|啥|日均|平均|每[日天]/g, "")
    .replace(/怎么样|如何|情况|和|与|及|各|有|是|呢|吗|呀|啊|[,。?、!]/g, "");
  if (rest) return clarify("我可以查单日餐食或汇总营养，暂不能按单个食物、时段或其他条件细分。试试问“昨天吃了多少蛋白质？”");
  try {
    const result = window
      ? windowAnswer(context, /30|三十/.test(token) ? 30 : 7, keys)
      : dayAnswer(context, token, category ? meals[category] : undefined, list, keys);
    if (judgment && result.kind === "answer")
      return { ...result, text: result.text + "\n我只能汇总已保存的餐食，无法据此判断摄入是否充足。" };
    return result;
  } catch {
    return { kind: "unknown", text: "暂时无法汇总，请在饮食记录中核对日期和数值。", sources: [] };
  }
}
