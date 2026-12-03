import type {
  MealInput,
  Nutrients,
  NutrientKey,
  CoreKey,
  NutrientFact,
} from "../features/nutrition/domain/types";
import { nutrientSpecs } from "../features/nutrition/domain/nutrientSpecs";

export function emptyNutrients(): Nutrients {
  const blank = (key: CoreKey): NutrientFact => ({
    ...nutrientSpecs[key],
    value: null,
    source: "unknown",
    note: "",
    history: [],
  });
  return {
    energy: blank("energy"),
    protein: blank("protein"),
    fat: blank("fat"),
    carbs: blank("carbs"),
    fiber: blank("fiber"),
  };
}
export function manualInput(overrides: Partial<MealInput> = {}): MealInput {
  return {
    name: "虚构测试餐",
    date: "2026-10-25",
    mealType: "lunch",
    basis: { kind: "consumed" },
    nutrients: emptyNutrients(),
    ...overrides,
  };
}
export function inputWithFacts(
  values: Partial<Record<NutrientKey, number | null>>,
): MealInput {
  const input = manualInput();
  for (const [key, value] of Object.entries(values))
    input.nutrients[key as NutrientKey] = {
      ...nutrientSpecs[key],
      value: value ?? null,
      source: value == null ? "unknown" : "manual",
      note: "虚构测试数据",
      history: [],
    };
  return input;
}
export function memoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
  };
}
