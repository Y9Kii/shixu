import type { CoreKey, NutrientKey, Unit, Source, MealType } from "./types";

export const coreKeys: CoreKey[] = [
  "energy",
  "protein",
  "fat",
  "carbs",
  "fiber",
];
export const nutrientSpecs: Record<string, { label: string; unit: Unit }> = {
  energy: { label: "热量", unit: "kcal" },
  protein: { label: "蛋白质", unit: "g" },
  fat: { label: "脂肪", unit: "g" },
  carbs: { label: "碳水", unit: "g" },
  fiber: { label: "膳食纤维", unit: "g" },
  "vitamin:a": { label: "维生素 A", unit: "ug" },
  "vitamin:b1": { label: "维生素 B1", unit: "mg" },
  "vitamin:b2": { label: "维生素 B2", unit: "mg" },
  "vitamin:b3": { label: "维生素 B3", unit: "mg" },
  "vitamin:b5": { label: "维生素 B5", unit: "mg" },
  "vitamin:b6": { label: "维生素 B6", unit: "mg" },
  "vitamin:b7": { label: "维生素 B7", unit: "ug" },
  "vitamin:b9": { label: "维生素 B9", unit: "ug" },
  "vitamin:b12": { label: "维生素 B12", unit: "ug" },
  "vitamin:c": { label: "维生素 C", unit: "mg" },
  "vitamin:d": { label: "维生素 D", unit: "ug" },
  "vitamin:e": { label: "维生素 E", unit: "mg" },
  "vitamin:k": { label: "维生素 K", unit: "ug" },
};
export const nutrientKeys = Object.keys(nutrientSpecs) as NutrientKey[];
export const sourceLabels: Record<Source, string> = {
  manual: "手动填写",
  label: "标注值",
  estimate: "估算值",
  unknown: "待补充",
};
export const mealLabels: Record<MealType, string> = {
  breakfast: "早餐",
  lunch: "午餐",
  dinner: "晚餐",
  snack: "加餐",
};
export const displayUnit = (unit: Unit) => (unit === "ug" ? "μg" : unit);
