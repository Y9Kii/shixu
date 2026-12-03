import type { FoodItem } from "../domain/food";
import type { MealRecord } from "../domain/types";
import { calculateFoodItem } from "../domain/foodCalculation";

export const macroKeys = ["protein", "carbs", "fat", "fiber"] as const;
type MacroKey = typeof macroKeys[number];

// A partial flag alone cannot identify which part is known. Only simple recipe
// leaves without parent overrides supply enough evidence to merge that case.
function leaves(item: FoodItem, path: string): { path: string; item: FoodItem }[] | null {
  if (!item.recipe) return [{ path, item }];
  if ([...Object.values(item.manual), ...Object.values(item.label?.nutrients ?? {})].some(fact => fact?.value != null)) return null;
  const children = item.recipe.ingredients.map((child, index) => leaves(child, path + "/" + index));
  return children.some(child => child === null) ? null : children.flatMap(child => child!);
}
function evidence(record: MealRecord, key: MacroKey): string | null {
  const fact = record.consumed[key];
  if (fact.value === null) return record.id + ":unknown";
  if (fact.coverage !== "partial") return record.id + ":complete";
  if (!record.input.items?.length || record.input.nutrients[key]?.value != null) return null;
  const all = record.input.items.map((item, index) => leaves(item, record.id + "/" + index));
  if (all.some(items => items === null)) return null;
  const parts: string[] = [];
  for (const leaf of all.flatMap(items => items!)) {
    const amount = calculateFoodItem(leaf.item).nutrients[key];
    if (amount.coverage === "partial") return null;
    parts.push(leaf.path + (amount.value === null ? ":unknown" : ":known"));
  }
  return parts.join("|");
}
export function sharedMacroCoverage(records: MealRecord[]): { missingMeals: number } | null {
  if (!records.length) return null;
  if (!records.some(record => record.consumed.protein.value !== null)) return null;
  try {
    const signatures = macroKeys.map(key => records.map(record => evidence(record, key)));
    if (signatures.some(signature => signature.some(part => part === null))) return null;
    if (!signatures.every(signature => JSON.stringify(signature) === JSON.stringify(signatures[0]))) return null;
    const missingMeals = records.filter(record => record.consumed.protein.value === null || record.consumed.protein.coverage === "partial").length;
    return missingMeals ? { missingMeals } : null;
  } catch {
    return null; // Unproven coverage stays separate; this helper never alters facts.
  }
}
