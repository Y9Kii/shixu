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

function ask(question: string, ...records: MealRecord[]) {
  return personalAnswer(question, { today, selectedDate, records, settings: { dailyEnergyTarget: null } });
}

test("用当天已保存的食用量而非标注值或页面选中日，全程只读不联网", () => {
  const meal = record(today, { protein: 25.5 }, { basis: { kind: "perServing", amount: 0.5 } });
  const other = record(selectedDate, { energy: 123, protein: 80 });
  const before = structuredClone([meal, other]);
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  try {
    const result = ask("今天吃了多少蛋白质？", meal, other);
    expect(result?.text).toContain("蛋白质 12.8 克");
    expect(result?.sources[0].location).toContain(today);
    expect(ask("这天热量如何", meal, other)?.text).toContain("热量 123 千卡");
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
  const result = ask("昨天我吃了什么", ...rows);
  expect(result?.text).toContain(yesterday);
  expect(result?.text).toContain("早餐 · 虚构甲");
  expect(result?.text).toContain("午餐 · 虚构乙");
  expect(result?.text).not.toContain("虚构丙");
  expect(ask("昨天早餐蛋白质多少克？", ...rows)?.text).toContain("蛋白质 6 克");
  expect(ask("昨天晚餐热量多少", ...rows)?.text).toContain("没有餐食记录");
});

test("分开未记录、未知、已知零值、微小正数、部分和估算", () => {
  const meal = record(today, { protein: 0, carbs: 0.02 });
  meal.consumed.protein.source = "estimate";
  expect(ask("今天吃了什么")?.text).toContain("没有餐食记录");
  expect(ask("近7天的热量怎么样？")?.text).toContain("没有餐食记录");
  expect(ask("我的脂肪摄入量是多少？", meal)?.kind).toBe("clarify");
  expect(ask("今天的脂肪", meal)?.text).toContain("脂肪 未知");
  expect(ask("今天的碳水", meal)?.text).toContain("不足 0.1 克");
  expect(ask("今天的蛋白质", meal, record(today, {}, { name: "未知餐" }))?.text)
    .toContain("蛋白质 0 克（已知小计 · 含估算）");
});

test("近 7 天包含今天及第七天，日均仅使用该项完整的记录日，估算不串项", () => {
  const partial = record(today, { energy: 200, protein: 7 });
  partial.consumed.energy.coverage = "partial";
  partial.consumed.energy.source = "estimate";
  const first = record("2028-02-24", { energy: 400, protein: 15 });
  const outside = record("2028-02-23", { energy: 100 });
  const result = ask("近 7 天的热量怎么样？", partial, first, outside);
  expect(result?.sources[0].location).toBe("2028-02-24 至 2028-03-01");
  expect(result?.text).toContain("已记录 2 天，未记录 5 天");
  expect(result?.text).toContain("已知累计 600 千卡（含估算），1 天数据不全");
  expect(result?.text).toContain("完整记录日均 400 千卡（1 天）");
  expect(ask("最近一周蛋白质", partial, first)?.text).toContain("完整记录日均 11 克（2 天）");
});

test("近 30 天按独立天数算日均，完整日估算在累计和日均都标记", () => {
  const meal = record(selectedDate, { carbs: 20 });
  meal.consumed.carbs.source = "estimate";
  const result = ask("近30天的日均碳水", meal, record(today, { carbs: 30 }), record(today, { carbs: 10 }, { name: "加餐" }));
  expect(result?.sources[0].location).toBe("2028-02-01 至 2028-03-01");
  expect(result?.text).toContain("碳水已知累计 60 克（含估算）");
  expect(result?.text).toContain("完整记录日均 30 克（2 天，含估算）");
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
  expect(ask("今天的膳食纤维", trace)?.text).toContain("膳食纤维 微量。");
  expect(ask("近七天纤维", trace)?.text).not.toContain("另有缺项");
  const result = ask("近七天纤维", trace, record(yesterday, {}));
  expect(result?.text).toContain("微量（另有缺项）");
  expect(result?.text).toContain("无法算日均");
  expect(ask("今天纤维", trace, record(today, { fiber: 1 }))?.text).toContain("另含微量");
});

test.each([
  "上周热量多少？", "上一周吃了什么？", "我吃了多少蛋白质", "近 7 天的早餐热量",
  "今天和昨天的热量差多少", "昨天上午热量", "今天这碗面吃了多少蛋白质", "2028-02-31吃了什么", "今天摄入了多少钠",
])("不把不支持或不明确的查询换成整日或滚动统计 %s", question => {
  expect(ask(question, record(today, { energy: 450 }))?.kind).toBe("clarify");
});

test.each([
  "历史统计里的完整记录日均怎么算？", "缺项为什么不能算零？", "包装上每份怎么换算？",
  "我吃了半包，包装上每份怎么换算？", "吃了半包怎么填？", "我一天要摄入多少蛋白质？",
  "如何查看近 7 天的热量？", "今天该吃多少蛋白质？", "我每天需要多少蛋白质", "怎么记录昨天的早餐？",
])("普通知识或使用问题交还上层检索 %s", question => {
  expect(ask(question, record(today, { energy: 450 }))).toBeNull();
});

test("混合问题仅回答记录，不推断摄入充足", () => {
  const result = ask("小序，我今天吃了多少蛋白质，够了吗？", record(today, { protein: 15 }));
  expect(result?.text).toContain("蛋白质 15 克");
  expect(result?.text).toContain("无法据此判断摄入是否充足");
});

test("数值溢出时不返回无限值或擅自使用部分记录", () => {
  const a = record(today, { energy: Number.MAX_VALUE });
  expect(ask("今天热量", a, { ...a, id: "other" })?.kind).toBe("unknown");
});

test("单项供能不展示整餐热量，明确并列时才分项回答", () => {
  const meal = record(today, { energy: 600, protein: 10 });
  for (const q of ["今天蛋白质的热量是多少？", "今天吃的蛋白质有多少千卡？"]) {
    const result = ask(q, meal);
    expect(result?.kind).toBe("clarify");
    expect(result?.text).not.toContain("600");
  }
  const reply = ask("今天热量和蛋白质各是多少？", meal);
  expect(reply?.text).toContain("热量 600 千卡");
  expect(reply?.text).toContain("蛋白质 10 克");
});
