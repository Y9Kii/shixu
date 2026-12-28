import { expect, test, vi } from "vitest";
import { inputWithFacts } from "../../test/fixtures";
import { newFoodItem } from "../nutrition/domain/food";
import { normalizeIntake } from "../nutrition/domain/normalizeIntake";
import { privatePreview } from "../nutrition/domain/privateNutrition";
import type { CoreKey, MealInput, MealRecord } from "../nutrition/domain/types";
import { personalAnswer } from "./personal";

const today = "2028-03-01";
const yesterday = "2028-02-29";
const selectedDate = "2028-02-05";

function record(date: string, facts: Partial<Record<CoreKey, number>>, changes: Partial<MealInput> = {}): MealRecord {
  const input = { ...inputWithFacts(facts), date, ...changes };
  return { id: date + input.name, input, consumed: normalizeIntake(input), revision: 1, createdAt: "", updatedAt: "" };
}

function query(action: string, ranges: string[], nutrients: string[] = [], meals: string[] = []) {
  return { action, ranges, nutrients, meals };
}

function ask(spec: unknown, ...records: MealRecord[]) {
  return personalAnswer(spec, { today, selectedDate, records, settings: { dailyEnergyTarget: null } });
}

test("用当天已保存的食用量而非标注值或页面选中日，全程只读不联网", () => {
  const meal = record(today, { protein: 25.5 }, { basis: { kind: "perServing", amount: 0.5 } });
  const other = record(selectedDate, { energy: 123, protein: 80 });
  const before = structuredClone([meal, other]);
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  try {
    const result = ask(query("total", ["today"], ["protein"]), meal, other);
    expect(result.text).toContain("蛋白质 12.8 克");
    expect(result.sources[0].location).toContain(today);
    expect(ask(query("total", ["selected"], ["energy"]), meal, other).text).toContain("热量 123 千卡");
    expect(fetch).not.toHaveBeenCalled();
    expect([meal, other]).toEqual(before);
  } finally {
    vi.unstubAllGlobals();
  }
});

test("闰日的餐次和餐名只来自指定日，按餐次筛选不借用全天", () => {
  const breakfast = record(yesterday, { protein: 6 }, { name: "早餐", mealType: "breakfast", items: [newFoodItem("虚构甲")] });
  const lunch = record(yesterday, { protein: 17 }, { name: "虚构乙" });
  const rows = [breakfast, lunch, record(today, { protein: 80 }, { name: "虚构丙" })];
  const result = ask(query("list", ["yesterday"]), ...rows);
  expect(result.text).toContain(yesterday);
  expect(result.text).toContain("早餐 · 虚构甲");
  expect(result.text).toContain("午餐 · 虚构乙");
  expect(result.text).not.toContain("虚构丙");
  expect(ask(query("total", ["yesterday"], ["protein"], ["breakfast"]), ...rows).text).toContain("蛋白质 6 克");
  expect(ask(query("total", ["yesterday"], ["energy"], ["dinner"]), ...rows).text).toContain("没有餐食记录");
});

test("分开未记录、未知、已知零值、微小正数、部分和估算", () => {
  const meal = record(today, { protein: 0, carbs: 0.02 });
  meal.consumed.protein.source = "estimate";
  expect(ask(query("list", ["today"])).text).toContain("没有餐食记录");
  expect(ask(query("total", ["last7"], ["energy"])).text).toContain("没有餐食记录");
  expect(ask(query("total", [], ["fat"]), meal).kind).toBe("clarify");
  expect(ask(query("total", ["today"], ["fat"]), meal).text).toContain("脂肪 未知");
  expect(ask(query("total", ["today"], ["carbs"]), meal).text).toContain("不足 0.1 克");
  expect(ask(query("total", ["today"], ["protein"]), meal, record(today, {}, { name: "未知餐" })).text)
    .toContain("蛋白质 0 克（已知小计 · 含估算）");
});

test("近 7 天包含今天及第七天，日均仅使用该项完整的记录日，估算不串项", () => {
  const partial = record(today, { energy: 200, protein: 7 });
  partial.consumed.energy.coverage = "partial";
  partial.consumed.energy.source = "estimate";
  const first = record("2028-02-24", { energy: 400, protein: 15 });
  const outside = record("2028-02-23", { energy: 100 });
  const result = ask(query("average", ["last7"], ["energy"]), partial, first, outside);
  expect(result.sources[0].location).toBe("2028-02-24 至 2028-03-01");
  expect(result.text).toContain("已记录 2 天，未记录 5 天");
  expect(result.text).toContain("已知累计 600 千卡（含估算），1 天数据不全");
  expect(result.text).toContain("完整记录日均 400 千卡（1 天）");
  expect(ask(query("average", ["last7"], ["protein"]), partial, first).text).toContain("完整记录日均 11 克（2 天）");
});

test("近 30 天按独立天数算日均，完整日估算在累计和日均都标记", () => {
  const meal = record(selectedDate, { carbs: 20 });
  meal.consumed.carbs.source = "estimate";
  const result = ask(query("average", ["last30"], ["carbs"]), meal, record(today, { carbs: 30 }), record(today, { carbs: 10 }, { name: "加餐" }));
  expect(result.sources[0].location).toBe("2028-02-01 至 2028-03-01");
  expect(result.text).toContain("碳水已知累计 60 克（含估算）");
  expect(result.text).toContain("完整记录日均 30 克（2 天，含估算）");
});

test("仅微量不冒充零，跨天未知单独标记，未记餐日不算缺项", () => {
  const quantity = { amount: 100, unit: "g" as const };
  const attributes = { state: "raw" as const, method: "raw", skin: "notApplicable" };
  const preview = privatePreview({
    mode: "synthetic", credit: "测试", info: { name: "虚构甲", food: "cn:test", basis: "edible", parent: null },
    ref: { ...attributes, id: "cn:test-ref", notices: [], sample: {
      source: "虚构", code: "test", version: "1", conditions: "测试", basis: "per100g", energyUnit: "kcal",
      values: { energy: 8, protein: 2, fat: 0, carbs: null, fiber: "trace", sodium: null },
    } },
    request: { term: "虚构甲", selection: { ...attributes, quantity, ref: "cn:test-ref" } },
  });
  if (preview.status !== "ready") throw Error("测试样品未通过核对");
  const trace = record(today, {}, { items: [{ ...newFoodItem("虚构甲"), quantity, label: preview.label }] });
  expect(ask(query("total", ["today"], ["fiber"]), trace).text).toContain("膳食纤维 微量。");
  expect(ask(query("average", ["last7"], ["fiber"]), trace).text).not.toContain("另有缺项");
  const result = ask(query("average", ["last7"], ["fiber"]), trace, record(yesterday, {}));
  expect(result.text).toContain("微量（另有缺项）");
  expect(result.text).toContain("无法算日均");
  expect(ask(query("total", ["today"], ["fiber"]), trace, record(today, { fiber: 1 })).text).toContain("另含微量");
});

test("拒绝问句、缺失字段、越界和矛盾的查询，校验前不读取记录", () => {
  const valid = query("total", ["today"], ["energy"]);
  const latest = query("latest", []);
  const read = vi.fn(() => [record(today, { energy: 450 })]);
  for (const spec of [
    null, "今天吃了多少热量", {}, { action: "list", ranges: ["today"] }, { ...valid, action: "delete" },
    { ...valid, ranges: "today" }, { ...valid, meals: [null] }, { ...valid, nutrients: [{}] },
    { ...valid, food: "虚构甲" }, { ...valid, filter: "任意过滤" }, { ...valid, meals: ["toString"] },
    { ...valid, ranges: ["2028-02-31"] }, { ...valid, ranges: ["2028-2-29"] }, { ...valid, ranges: ["今天"] },
    { ...valid, ranges: ["last7", "today"] }, { ...valid, ranges: ["today", "yesterday"] },
    { ...valid, ranges: ["today", "today", "today"] }, { ...valid, ranges: ["2028-01-01", "today"] },
    { ...valid, meals: ["lunch", "snack"] }, { ...valid, nutrients: ["energy", "energy"] },
    { ...valid, nutrients: ["protein", "sodium"] }, { ...valid, nutrients: [] },
    { ...valid, action: "count" }, query("average", []), query("compare", ["today"], ["energy"]),
    query("compare", ["today", today], ["energy"]), query("compare", ["today", "yesterday"], ["fat", "fiber"]),
    query("compare", ["today"], ["energy"], ["breakfast", "lunch", "snack"]),
    latest, { ...latest, food: " \u200b " }, { ...latest, food: "虚构甲", ranges: ["today"] },
  ]) {
    const reply = personalAnswer(spec, { today, selectedDate, get records() { return read(); }, settings: { dailyEnergyTarget: null } });
    expect(reply, JSON.stringify(spec)).toMatchObject({ kind: "clarify", sources: [] });
  }
  expect(read).not.toHaveBeenCalled();
});

test("按日期和餐次计数，支持跨闰日的明确起止，不列出无关餐食", () => {
  const rows = [
    record("2028-02-28", { energy: 100 }, { name: "虚构甲" }), record(yesterday, { energy: 70 }),
    record(yesterday, { energy: 10 }), record(today, { energy: 500 }, { mealType: "snack" }),
  ];
  const result = ask(query("count", ["dayBeforeYesterday", yesterday]), ...rows);
  expect(result.text).toContain("2028-02-28 至 2028-02-29");
  expect(result.text).toContain("共 3 条记录，覆盖 2 个餐次");
  expect(result.text).not.toMatch(/虚构甲|热量/);
  expect(ask(query("total", ["thisWeek"], ["energy"], ["lunch"]), ...rows).text).toContain("已知累计 180 千卡");
  expect(ask(query("total", ["thisMonth"], ["energy"]), ...rows).text).toContain("已知累计 500 千卡");
  expect(ask(query("list", ["lastWeek"]), ...rows)).toMatchObject({ kind: "answer", text: expect.stringContaining("没有餐食记录") });
});

test("自然月统计保留第 31 天和月初，任意起止仍限 30 天", () => {
  const context = { today: "2028-03-31", selectedDate, records: [record(today, { energy: 100 })], settings: { dailyEnergyTarget: null } };
  const total = query("total", ["thisMonth"], ["energy"]);
  expect(personalAnswer(total, context).text).toContain("已知累计 100 千卡");
  expect(personalAnswer(query("total", [today, context.today], ["energy"]), context).kind).toBe("clarify");
  expect(personalAnswer(total, { ...context, records: [] }).kind).toBe("answer");
  expect(personalAnswer(query("count", ["thisMonth"]), context).text).toContain("已记录 1 天，未记录 30 天");
});

test("上月按自然月取闰日，比较只计指标完整的记录日", () => {
  const spec = query("compare", ["thisMonth", "lastMonth"], ["protein"]);
  const reply = ask(spec, record(today, { protein: 10 }), record(yesterday, { protein: 24 }),
    record("2028-02-01", { protein: 12 }), record(selectedDate, {}), record("2028-01-31", { protein: 99 }));
  expect(reply.text).toContain("2028-02-01 至 2028-02-29 18 克（完整记录日均，计 2 天）");
  expect(reply.text).toContain("相差 8 克");
  expect(reply.text).toContain("数据不全，只列已知小计");
  const empty = ask(spec);
  expect(empty.text).toContain("2028-02-01 至 2028-02-29没有餐食记录");
  expect(empty.text).toContain("不能判断高低或差值");
  expect(empty.text).not.toMatch(/0 克|相差|更高|更低/);
});

test("跨年上月含首尾两天，本月没有记录不作零比较", () => {
  const context = { today: "2029-01-15", selectedDate, settings: { dailyEnergyTarget: null },
    records: [record("2028-12-01", { energy: 100 }), record("2028-12-31", { energy: 300 })] };
  const reply = personalAnswer(query("compare", ["lastMonth", "thisMonth"], ["energy"]), context);
  expect(reply.text).toContain("2028-12-01 至 2028-12-31 200 千卡（完整记录日均，计 2 天）");
  expect(reply.text).toContain("2029-01-01 至 2029-01-15没有餐食记录");
  expect(reply.text).not.toMatch(/相差|更高|更低/);
});

test("并列指标分开计算，数值溢出时不返回无限值或擅自使用部分记录", () => {
  const reply = ask(query("total", ["today"], ["energy", "protein"]), record(today, { energy: 600, protein: 10 }));
  expect(reply.text).toContain("热量 600 千卡");
  expect(reply.text).toContain("蛋白质 10 克");
  const a = record(today, { energy: Number.MAX_VALUE });
  expect(ask(query("total", ["today"], ["energy"]), a, { ...a, id: "other" }).kind).toBe("unknown");
});

test("比较日期和餐次时按参数顺序配对，缺项和缺餐不算零", () => {
  const rows = [record(yesterday, { energy: 103 }), record(today, { energy: 111, protein: 8 }),
    record(today, { energy: 62, protein: 0 }, { mealType: "breakfast" })];
  const paired = ask(query("compare", ["yesterday", "today"], ["energy"], ["lunch", "breakfast"]), ...rows);
  expect(paired.text).toContain("相差 41 千卡");
  expect(ask(query("compare", ["today"], ["protein"], ["breakfast", "lunch"]), ...rows).text).toContain("相差 8 克");
  const week = ask(query("compare", ["thisWeek", "thisMonth"], ["energy"]), ...rows);
  expect(week.text).toContain("已知累计");
  expect(week.text).toContain("完整记录日均");
  expect(week.text).toContain("相差 35 千卡");
  for (const spec of [query("compare", ["today", "yesterday"], ["protein"]),
    query("compare", ["today"], ["energy"], ["lunch", "dinner"])]) {
    const reply = ask(spec, ...rows);
    expect(reply.text).toContain("不能判断高低或差值");
    expect(reply.text).not.toMatch(/相差|更高|更低/);
  }
});

test("最近一次按完整餐名或食物名查询，忽略未来日期，不用录入时间猜同日先后", () => {
  const rows = [record(yesterday, {}, { name: "虚构甲", mealType: "snack" }),
    record(today, {}, { name: "虚构甲", mealType: "breakfast" }),
    record(today, {}, { items: [newFoodItem("虚构甲")] }),
    record("2028-03-02", {}, { name: "虚构甲", mealType: "dinner" })];
  const latest = { ...query("latest", []), food: "虚构甲" };
  const reply = ask(latest, ...rows);
  expect(reply.text).toContain(today);
  expect(reply.text).toContain("早餐、午餐");
  expect(reply.text).not.toMatch(/晚餐|加餐/);
  expect(ask({ ...latest, food: "虚构" }, ...rows).text).toContain("没有完全匹配");
  expect(ask(latest)).toMatchObject({ kind: "answer", text: expect.stringContaining("没有餐食记录") });
});
