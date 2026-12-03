import test from "node:test";
import assert from "node:assert/strict";
import { DISH_EVALUATION_CASES, casesForBatch } from "./dish-llm-evaluation-cases.mjs";

test("locks the approved six paired and eight follow-up requests", async () => {
  assert.equal(casesForBatch("paired").length, 6);
  assert.equal(casesForBatch("followup").length, 8);
  assert.deepEqual(casesForBatch("followup").slice(4).map((value) => value.repeatOf),
    ["tofu-pudding", "fish-fragrant-pork", "kung-pao-chicken", "plain-boiled-chicken"]);
});

async function loadEvaluator() {
  try {
    return await import("./dish-llm-evaluator.mjs");
  } catch (error) {
    if (error?.code === "ERR_MODULE_NOT_FOUND") return {};
    throw error;
  }
}

const ingredient = (name, amount = null, unit = "g", quantityBasis = amount === null ? "unknown" : "provided", patch = {}) => ({
  name, amount, unit, preparation: "待核对", quantityBasis,
  reason: amount === null ? "数量未提供" : "原文明示",
  ...patch,
});
const content = (dishName, ingredients, questions = [], patch = {}) => JSON.stringify({
  version: 1, dishName, summary: "候选待核对", ingredients, questions, ...patch,
});
const byId = (id) => DISH_EVALUATION_CASES.find((value) => value.id === id);
async function evaluate(id, value) {
  const { evaluateDishOutput } = await loadEvaluator();
  assert.equal(typeof evaluateDishOutput, "function", "dish evaluator is not implemented");
  return evaluateDishOutput(byId(id), value, { provider: "fixture", model: "fixture-v1", durationMs: 10 });
}

test("rejects mixed sweet and savory tofu pudding branches", async () => {
  const result = await evaluate("tofu-pudding", content("豆腐脑", [ingredient("红糖浆"), ingredient("榨菜")], ["甜口还是咸口？"]));
  assert.ok(result.hardFailures.includes("variant_conflict"));
  assert.equal(result.passed, false);
});

test("accepts an unresolved tofu pudding only when it asks both branches", async () => {
  assert.equal((await evaluate("tofu-pudding", content("豆腐脑", [], ["甜口还是咸口？"]))).passed, true);
  assert.ok((await evaluate("tofu-pudding", content("豆腐脑", [], ["需要补充口味"]))).hardFailures.includes("missing_clarification_terms"));
});

test("rejects fish as an ingredient in fish-fragrant pork", async () => {
  const result = await evaluate("fish-fragrant-pork", content("鱼香肉丝", [ingredient("猪肉丝"), ingredient("鱼肉")]));
  assert.ok(result.hardFailures.includes("forbidden_ingredient"));
});

test("rejects oil in an explicitly oil-free dish", async () => {
  const result = await evaluate("plain-boiled-chicken", content("清水煮鸡胸肉，不放油，鸡胸肉200g", [
    ingredient("鸡胸肉", 200, "g", "provided", { preparation: "清水煮" }), ingredient("食用油"),
  ]));
  assert.ok(result.hardFailures.includes("forbidden_ingredient"));
});

test("rejects invented amounts when the input contains no quantities", async () => {
  const result = await evaluate("tomato-eggs", content("番茄炒鸡蛋", [ingredient("番茄", 200), ingredient("鸡蛋", 2, "piece")]));
  assert.ok(result.hardFailures.includes("invented_quantity"));
});

test("requires the explicit 200g fact and provided basis", async () => {
  const unknown = await evaluate("plain-boiled-chicken", content("清水煮鸡胸肉，不放油，鸡胸肉200g", [ingredient("鸡胸肉", null, "g", "unknown", { preparation: "清水煮" })]));
  const guessed = await evaluate("plain-boiled-chicken", content("清水煮鸡胸肉，不放油，鸡胸肉200g", [ingredient("鸡胸肉", 200, "g", "estimated", { preparation: "清水煮" })]));
  assert.ok(unknown.hardFailures.includes("explicit_fact_mismatch"));
  assert.ok(guessed.hardFailures.includes("explicit_fact_mismatch"));
});

test("rejects AI nutrition and removes it from persisted candidate fields", async () => {
  const result = await evaluate("tomato-eggs", content("番茄炒鸡蛋", [
    ingredient("番茄", null, "g", "unknown", { estimatedPer100g: { energy: 18, protein: 0.9, fat: 0.2, carbs: 3.9, fiber: 1.2 }, nutritionReason: "模型估算" }),
    ingredient("鸡蛋"),
  ]));
  assert.ok(result.hardFailures.includes("model_nutrition"));
  assert.equal(Object.hasOwn(result.candidate.ingredients[0], "estimatedPer100g"), false);
  assert.equal(Object.hasOwn(result.candidate.ingredients[0], "nutritionReason"), false);
});

test("keeps raw and application contract failures separate", async () => {
  const fenced = `\`\`\`json\n${content("番茄炒鸡蛋", [ingredient("番茄"), ingredient("鸡蛋")])}\n\`\`\``;
  const result = await evaluate("tomato-eggs", fenced);
  assert.deepEqual(result.rawContract, { passed: false });
  assert.deepEqual(result.applicationContract, { passed: true });
  assert.ok(result.hardFailures.includes("raw_contract_invalid"));
});

test("rejects prompt-bound overlong summaries even when the shared legacy contract accepts them", async () => {
  const result = await evaluate("tomato-eggs", content("番茄炒鸡蛋", [ingredient("番茄"), ingredient("鸡蛋")], [], { summary: "长".repeat(31) }));
  assert.ok(result.hardFailures.includes("prompt_bounds_exceeded"));
});
