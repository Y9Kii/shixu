import type { MealInput, NutrientFact, NutrientKey } from "./types";
import { nutrientSpecs } from "./nutrientSpecs";
export function newFact(key: NutrientKey): NutrientFact {
  return {
    ...nutrientSpecs[key],
    value: null,
    source: "unknown",
    note: "",
    history: [],
  };
}
export function newMealInput(date: string): MealInput {
  return {
    name: "",
    date,
    mealType: "lunch",
    basis: { kind: "consumed" },
    nutrients: {
      energy: newFact("energy"),
      protein: newFact("protein"),
      fat: newFact("fat"),
      carbs: newFact("carbs"),
      fiber: newFact("fiber"),
    },
  };
}
