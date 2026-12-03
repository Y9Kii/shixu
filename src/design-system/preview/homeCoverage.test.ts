import { expect, it } from "vitest";
import { normalizeIntake } from "../../features/nutrition/domain/normalizeIntake";
import { inputWithFacts } from "../../test/fixtures";
import type { MealInput, MealRecord } from "../../features/nutrition/domain/types";
import { createPreviewRepositories } from "./previewRepositories";
import { sharedMacroCoverage } from "./homeCoverage";
import { newFoodItem } from "../../features/nutrition/domain/food";
import { newFact, newMealInput } from "../../features/nutrition/domain/defaults";
import { parseFoodText } from "../../features/nutrition/domain/foodParser";

function record(id: string, input: MealInput): MealRecord {
  return { id, input, consumed: normalizeIntake(input), revision: 1, createdAt: "", updatedAt: "" };
}
it("does not merge equal missing counts when different meals supply different nutrients", () => {
  const a = record("a", inputWithFacts({ protein: 10, carbs: 20 }));
  const b = record("b", inputWithFacts({ fat: 5, fiber: 3 }));
  expect(sharedMacroCoverage([a, b])).toBeNull();
});
it("can merge when the same whole meal is unknown for all four macros", () => {
  const a = record("a", inputWithFacts({ protein: 10, carbs: 20, fat: 5, fiber: 3 }));
  const b = record("b", inputWithFacts({}));
  expect(sharedMacroCoverage([a, b])).toEqual({ missingMeals: 1 });
});
it("does not call wholly unknown macros a known partial amount", () => {
  expect(sharedMacroCoverage([record("energy-only", inputWithFacts({ energy: 400 }))])).toBeNull();
});
it("proves a shared partial recipe from the same known and unknown ingredient leaves", async () => {
  const { repository } = await createPreviewRepositories("partial");
  expect(sharedMacroCoverage((await repository.load()).records)).toEqual({ missingMeals: 1 });
});
it("keeps an unproven partial annotation separate even if counts match", () => {
  const a = record("a", inputWithFacts({ protein: 10, carbs: 20, fat: 5, fiber: 3 }));
  for (const key of ["protein", "carbs", "fat", "fiber"] as const) a.consumed[key].coverage = "partial";
  expect(sharedMacroCoverage([a])).toBeNull();
});
it("does not merge equal partial meal flags when different ingredient leaves are known", () => {
  const protein = newFoodItem("仅知蛋白质的原料");
  protein.quantity.amount = 100;
  protein.manual.protein = { ...newFact("protein"), value: 10, source: "manual" };
  const fat = newFoodItem("仅知脂肪的原料");
  fat.quantity.amount = 100;
  fat.manual.fat = { ...newFact("fat"), value: 5, source: "manual" };
  const parent = newFoodItem("混合覆盖菜");
  parent.quantity.amount = 200;
  parent.recipe = { ingredients: [protein, fat, ...parseFoodText("燕麦40g").items], portion: { kind: "fraction", amount: 1, total: 1 } };
  const meal = record("different-leaves", { ...newMealInput("2026-12-01"), name: parent.name, items: [parent] });
  expect((["protein", "carbs", "fat", "fiber"] as const).map(key => meal.consumed[key].coverage)).toEqual(["partial", "partial", "partial", "partial"]);
  expect(sharedMacroCoverage([meal])).toBeNull();
});
