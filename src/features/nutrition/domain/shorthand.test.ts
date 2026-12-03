import { expect, it } from "vitest";
import { parseFoodText } from "./foodParser";

it.each(["1鸡蛋", "鸡蛋1", "一鸡蛋", "鸡蛋一", "１ 鸡蛋", "鸡蛋 两", "十二红薯", "蛋半"])("recognizes bounded countable shorthand %s and retains its original", raw => {
  const amount = raw.includes("两") ? 2 : raw.includes("十二") ? 12 : raw.includes("半") ? .5 : 1;
  const name = raw.includes("红薯") ? "红薯" : raw.startsWith("蛋") ? "蛋" : "鸡蛋";
  expect(parseFoodText(raw).items[0]).toMatchObject({ name, rawText: raw, quantity: { amount, unit: "piece" } });
});
it("splits mixed shorthand, explicit quantities and bare nutrients without changing attribution", () => {
  const parsed = parseFoodText("1鸡蛋 和 红薯两、２００g番茄、蛋白质20g");
  expect(parsed.items.map(i => i.name)).toEqual(["鸡蛋", "红薯", "番茄", "蛋白质"]);
  expect(parsed.items[2].quantity).toEqual({ amount: 200, unit: "g" });
  expect(parsed.items[2].rawText).toBe("２００g番茄");
  expect(parsed.items[3]).toMatchObject({ kind: "nutrient", attribution: "pending", manual: { protein: { value: 20 } } });
});
it.each(["米饭100", "油10", "维生素B1", "3合1咖啡", "统一100", "一品豆腐"])("does not invent a unit or strip name digits from %s", raw => {
  expect(parseFoodText(raw).items[0]).toMatchObject({ name: raw, rawText: raw, quantity: { amount: null } });
});
it.each([
  ["一半鸡蛋", 0.5], ["鸡蛋一半", 0.5], ["半鸡蛋", 0.5],
  ["十二鸡蛋", 12], ["鸡蛋两", 2], ["二十五红薯", 25],
  ["一点五鸡蛋", 1.5], ["鸡蛋零点二五", 0.25],
  ["点五鸡蛋", 0.5], ["一百零二鸡蛋", 102],
  ["一千两百三十四红薯", 1234], ["一万零二鸡蛋", 10002],
] as const)("decodes supported shorthand %s literally as %s", (raw, amount) => {
  expect(parseFoodText(raw).items[0]).toMatchObject({ rawText: raw, quantity: { amount, unit: "piece" } });
});
it.each(["半一鸡蛋", "一半半鸡蛋", "鸡蛋半一", "一点点五鸡蛋", "一二鸡蛋", "十十鸡蛋"])("leaves malformed shorthand %s unresolved with its name and raw text retained", raw => {
  expect(parseFoodText(raw).items[0]).toMatchObject({ name: raw, rawText: raw, quantity: { amount: null } });
});
it("keeps explicit half units and bare nutrient attribution intact", () => {
  const parsed = parseFoodText("半个鸡蛋、鸡蛋一点五个、蛋白质二点五g");
  expect(parsed.items[0]).toMatchObject({ name: "鸡蛋", quantity: { amount: 0.5, unit: "piece" } });
  expect(parsed.items[1]).toMatchObject({ name: "鸡蛋", quantity: { amount: 1.5, unit: "piece" } });
  expect(parsed.items[2]).toMatchObject({ kind: "nutrient", attribution: "pending", manual: { protein: { value: 2.5, source: "manual" } } });
});
