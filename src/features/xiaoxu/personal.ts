import { numberText } from "../nutrition/components/DailySummary";
import { nutritionUnit } from "../nutrition/components/NutritionPresentation";
import { summarizeWindow } from "../nutrition/domain/mealWindow";
import { dailyNote } from "../nutrition/domain/nutrientCoverage";
import { coreKeys, mealLabels, nutrientSpecs } from "../nutrition/domain/nutrientSpecs";
import { sumDay } from "../nutrition/domain/sumDay";
import type { CoreKey, MealRecord, MealType, Settings } from "../nutrition/domain/types";
import { isObject } from "../nutrition/domain/validation";
import { between, resolveRange, type RecordRange } from "./recordRange";
import type { Reply } from "./types";

interface Context {
  today: string;
  selectedDate: string;
  records: MealRecord[];
  settings: Settings;
}

const invalid = "请说明要查的日期、餐次和记录内容。";
const tooLong = "营养统计每次最多支持 30 天。请指定不超过 30 天的起止日期。";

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

function mealCount(rows: MealRecord[]) {
  const slots = new Set(rows.map(({ input }) => input.date + "/" + input.mealType));
  return "共 " + rows.length + " 条记录，覆盖 " + slots.size + " 个餐次。";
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

// Pre-filter so dates outside the requested period never enter the denominator.
function summaryFor(context: Context, scope: RecordRange, rows: MealRecord[]) {
  return summarizeWindow(rows, context.settings, scope.end, scope.days <= 7 ? 7 : 30);
}

function describe(context: Context, scope: RecordRange, meal: MealType | undefined, keys: CoreKey[],
  action: string): Reply {
  const rows = savedIn(context, scope, meal);
  const range = scope.label ? scope.start + " 至 " + scope.end : scope.end;
  const title = scope.label ? scope.label + "（" + range + "）" + (meal ? mealLabels[meal] : "")
    : range + " " + (meal ? mealLabels[meal] : "全天");
  const location = scope.label ? range : title;
  if (!rows.length) return answer(title + "还没有餐食记录。", location, "没有符合条件的已保存餐食。");
  const days = new Set(rows.map(row => row.input.date)).size;
  const coverage = scope.label ? `已记录 ${days} 天，未记录 ${scope.days - days} 天。` : "";
  const lines = [title + coverage + mealCount(rows)];
  if (action === "list") lines.push(listMeals(rows, Boolean(scope.label)));
  if (!keys.length) return answer(lines.join("\n"), location, "只查看已保存的餐食。");

  if (!scope.label && action !== "average") {
    const summary = sumDay(rows, scope.end);
    for (const key of keys) {
      const row = summary[key]!;
      const value = row.knownTotal === null ? (row.traces ? "微量" : "未知") : amount(row.knownTotal, key);
      const note = dailyNote(row);
      lines.push(`${row.label} ${value}${note ? `（${note}）` : ""}。`);
    }
    return answer(lines.join("\n"), location, "营养按已保存的食用量汇总，缺项不计作零。");
  }

  if (scope.days > 30) return clarify(tooLong);
  const result = summaryFor(context, scope, rows);
  for (const key of keys) {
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
    lines.push(`${nutrientSpecs[key].label}已知累计 ${total}${notes ? `（${notes}）` : ""}${incomplete}` +
      (action === "average" ? "，" + average : "") + "。");
  }
  return answer(lines.join("\n"), location, "累计包括已知小计。日均只计入该指标完整的记录日，未记餐的日期不按零计算。");
}

function compare(context: Context, scopes: RecordRange[], meals: MealType[], key: CoreKey): Reply {
  if (scopes.length !== 2 && meals.length !== 2) {
    return clarify("请指定两个日期或两个餐次，以及要比较的营养指标。");
  }
  const groups = [0, 1].map(i => {
    const scope = scopes[i] ?? scopes[0];
    const meal = meals[i] ?? meals[0];
    const name = (scope.label ? scope.start + " 至 " + scope.end : scope.end) + (meal ? " " + mealLabels[meal] : "");
    return { scope, meal, name };
  });
  const [a, b] = groups;
  if (a.scope.start === b.scope.start && a.scope.end === b.scope.end && a.meal === b.meal) {
    return clarify("请选择不同的日期或餐次。");
  }
  const entries = groups.map(({ scope, meal }) => savedIn(context, scope, meal));
  const location = groups.map(group => group.name).join("、");
  if (groups.some(({ scope }, i) => scope.days > 30 && entries[i].length)) return clarify(tooLong);
  const summaries = groups.map(({ scope }, i) => entries[i].length
    ? summaryFor(context, scope, entries[i]) : null);

  function comparison(average: boolean) {
    const rows = groups.map(({ name, scope }, i) => {
      const result = summaries[i];
      if (!result) return { name, value: null, text: name + "没有餐食记录" };
      const row = result.totals[key];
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
    const details = rows.map(row => row.text + "。").join("\n");
    const [left, right] = rows;
    if (left.value === null || right.value === null) return details + "\n缺少可比较的完整记录，不能判断高低或差值。";
    if (left.value === right.value) return details + "\n所比较的数值相同。";
    const [higher, lower] = left.value > right.value ? [left, right] : [right, left];
    return details + "\n" + higher.name + "更高，" + lower.name + "更低，相差 " + amount(Math.abs(left.value - right.value), key) + "。";
  }

  const lines = [nutrientSpecs[key].label + "按已保存记录比较。", comparison(false)];
  if (scopes.some(scope => scope.label) && summaries.some(Boolean)) lines.push(comparison(true));
  return answer(lines.join("\n"), location, "只比较已保存的餐食。未记录的日期和餐次不算零，日均只计该指标完整的记录日。");
}

/** A saved date is available, a time of consumption is not. Never use the
 * creation timestamp to choose between entries from the same date. */
function latestEntry(food: string, context: Context): Reply {
  const normalize = (name: string) => name.normalize("NFKC").replace(/[\s\p{Cf}]+/gu, "");
  const term = normalize(food);
  if (!term || Array.from(term).length > 60) return clarify("请提供要查询的完整食物名。");
  const matches = context.records.filter(({ input }) => input.date <= context.today &&
    (normalize(input.name) === term || input.items?.some(item => normalize(item.name) === term)));
  if (!matches.length) return answer(context.records.length
    ? "已保存的餐名和食物名中没有完全匹配的记录。"
    : "本机还没有餐食记录，无法查到上次的日期。", "截至 " + context.today, "没有符合条件的已保存餐食。");
  const last = matches.reduce((date, row) => row.input.date > date ? row.input.date : date, "");
  const slots = new Set(matches.filter(row => row.input.date === last).map(row => mealLabels[row.input.mealType]));
  return answer("最近一次同名记录在 " + last + "，餐次为" + [...slots].join("、") + "。没有具体用餐时刻。",
    last, "仅按截至今天已保存的餐名或食物名完整匹配，不推断别名或未记录的用餐。");
}

function allowed<T extends string>(list: unknown, keys: readonly T[], max: number): list is T[] {
  return Array.isArray(list) && list.length <= max && [...list].every(item => keys.includes(item));
}

/** Execute a bounded read of the already loaded snapshot. The question is never parsed here. */
export function personalAnswer(spec: unknown, context: Context): Reply {
  if (!isObject(spec) || Object.keys(spec).some(key => !["action", "ranges", "meals", "nutrients", "food"].includes(key))) {
    return clarify(invalid);
  }
  const { action, ranges, meals, nutrients, food } = spec;
  if (typeof action !== "string" || !["list", "total", "average", "compare", "latest", "count"].includes(action) ||
      !Array.isArray(ranges) || ranges.length > 2 ||
      !allowed(meals, Object.keys(mealLabels) as MealType[], 2) ||
      !allowed(nutrients, coreKeys, coreKeys.length) || new Set(nutrients).size !== nutrients.length) {
    return clarify(invalid);
  }
  try {
    if (action === "latest") {
      if (ranges.length || meals.length || nutrients.length || typeof food !== "string") {
        return clarify("查最近一次记录时，请提供完整食物名。");
      }
      return latestEntry(food, context);
    }
    if ("food" in spec || (action === "count" && nutrients.length)) return clarify(invalid);
    if (!ranges.length) return clarify("想查哪一天或哪个日期范围的记录？");
    const scopes: RecordRange[] = [];
    for (const token of ranges) {
      const scope = resolveRange(token, context);
      if (!scope) return clarify("请提供有效的日期或日期范围。");
      scopes.push(scope);
    }
    if (action === "compare") {
      if (nutrients.length !== 1) return clarify("请指定一个要比较的营养指标。");
      return compare(context, scopes, meals, nutrients[0]);
    }
    if (meals.length > 1) return clarify("请指定一个餐次，或说明要比较的指标。");
    if ((action === "total" || action === "average") && !nutrients.length) {
      return clarify("你想查热量、蛋白质、碳水、脂肪还是膳食纤维？");
    }
    const scope = scopes.length === 2 ? between(scopes[0], scopes[1]) : scopes[0];
    if (!scope) return clarify("请按先后顺序指定两个有效日期，范围最多 30 天。");
    return describe(context, scope, meals[0], nutrients, action);
  } catch {
    return { kind: "unknown", text: "暂时无法汇总，请在饮食记录中核对日期和数值。", sources: [] };
  }
}
