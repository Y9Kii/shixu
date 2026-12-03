import { describe, it, expect } from "vitest";
import { newFoodItem } from "./food";
import { calculateFoodItem, calculateFoodMeal } from "./foodCalculation";
import { validateFoodItem } from "./foodValidation";
import type { NutrientKey } from "./types";
import { newRecipe } from "./recipe";
import { findFoodCandidates } from "./foodCatalog";
function ingredient(name: string, id: string, g: number) {
  return {
    ...newFoodItem(name),
    quantity: { amount: g, unit: "g" as const },
    reference: {
      catalogId: id,
      preparationConfirmed: true,
      portionConfirmed: true,
      gramsPerUnit: null,
    },
  };
}
function dish() {
  const item = newFoodItem("番茄炒蛋");
  item.recipe = newRecipe();
  item.recipe.ingredients = [
    ingredient("番茄", "usda:170457", 200),
    ingredient("生全蛋", "usda:171287", 100),
    ingredient("橄榄油", "usda:171413", 10),
  ];
  return item;
}
describe("recipe", () => {
  it("sums literal raw ingredients once and applies half share", () => {
    const item = dish();
    expect(calculateFoodItem(item).nutrients.energy.value).toBeCloseTo(267.4);
    item.recipe!.portion = { kind: "fraction", amount: 1, total: 2 };
    const n = calculateFoodMeal([item]);
    for (const [key, value] of Object.entries({
      energy: 133.7,
      protein: 7.16,
      fat: 9.955,
      carbs: 4.25,
      fiber: 1.2,
    }))
      expect(n[key as NutrientKey]?.value).toBeCloseTo(value);
  });
  it("retains unknown child coverage and survives JSON reload", () => {
    const item = dish();
    item.recipe!.ingredients.push(newFoodItem("未知配料"));
    const n = calculateFoodItem(JSON.parse(JSON.stringify(item))).nutrients;
    expect(n.energy.coverage).toBe("partial");
  });
  it("requires cooked final weight rather than raw ingredient sum", () => {
    const item = dish();
    item.recipe!.portion = { kind: "cookedWeight", amount: 100, total: null };
    expect(() => validateFoodItem(item)).toThrow(/成品/);
  });
  it("rejects nesting, invalid shares and overflow", () => {
    const item = dish();
    item.recipe!.ingredients.push(dish());
    expect(() => validateFoodItem(item)).toThrow();
    item.recipe!.ingredients.pop();
    item.recipe!.portion = { kind: "fraction", amount: 2, total: 1 };
    expect(() => validateFoodItem(item)).toThrow();
    item.recipe!.portion = { kind: "fraction", amount: 1, total: 1 };
    item.recipe!.ingredients[2].quantity.amount = Number.MAX_VALUE;
    expect(() => calculateFoodItem(item)).toThrow();
  });
  it("matches exact families and does not infer unspecified oils or crab species", () => {
    expect(findFoodCandidates("红薯")).toHaveLength(2);
    expect(findFoodCandidates("油")).toHaveLength(0);
    expect(findFoodCandidates("螃蟹")).toHaveLength(0);
    expect(findFoodCandidates("橄榄油")[0].id).toBe("usda:171413");
  });
});
