import type { LocalFoodEntry, NumericRange } from "./localFoodKnowledge";
import type { CoreKey } from "./types";

export interface NutrientInterval extends NumericRange {
  complete: boolean;
  sourceIds: readonly string[];
}
export type NutritionRange = Record<CoreKey, NutrientInterval>;
export interface RangeQuantity {
  amount: number;
  unit: "g" | "ml" | "piece";
  basis: "edible" | "gross";
}

const coreKeys: readonly CoreKey[] = ["energy", "protein", "fat", "carbs", "fiber"];

function validateNumber(value: number): void {
  if (!Number.isFinite(value) || value < 0) throw new Error("数值必须为有限非负数");
}

function validateRange(range: NumericRange): void {
  validateNumber(range.min);
  validateNumber(range.max);
  if (range.min > range.max) throw new Error("区间上下限倒置");
}

function checkedInterval(interval: NutrientInterval): NutrientInterval {
  validateRange(interval);
  return interval;
}

function quantityInCatalogUnit(entry: LocalFoodEntry, quantity: RangeQuantity): NumericRange {
  if (entry.basis.amount !== 100) throw new Error("营养基准量不正确");
  if (quantity.unit === "piece") {
    if (entry.basis.unit !== "g") throw new Error("量纲不匹配");
    const portions = entry.portions.filter(portion => portion.unit === "piece");
    if (!portions.length) throw new Error("缺少可食部换算");
    portions.forEach(portion => validateRange(portion.edibleGrams));
    // Portions already describe edible grams, so gross basis needs no second ratio.
    return {
      min: quantity.amount * Math.min(...portions.map(portion => portion.edibleGrams.min)),
      max: quantity.amount * Math.max(...portions.map(portion => portion.edibleGrams.max)),
    };
  }
  if (quantity.unit !== entry.basis.unit) throw new Error("量纲不匹配");
  if (quantity.basis === "gross") {
    if (!entry.edibleRatio) throw new Error("缺少可食部换算");
    validateRange(entry.edibleRatio);
    if (entry.edibleRatio.max > 1) throw new Error("可食比例必须介于零和一之间");
    return {
      min: quantity.amount * entry.edibleRatio.min,
      max: quantity.amount * entry.edibleRatio.max,
    };
  }
  return { min: quantity.amount, max: quantity.amount };
}

export function rangeForCandidates(entries: readonly LocalFoodEntry[], quantity: RangeQuantity): NutritionRange {
  validateNumber(quantity.amount);
  if (!entries.length) throw new Error("缺少候选食材");
  const candidates = entries.map(entry => {
    const amount = quantityInCatalogUnit(entry, quantity);
    validateRange(amount);
    coreKeys.forEach(key => validateNumber(entry.nutrients[key]));
    return { entry, amount };
  });
  return Object.fromEntries(coreKeys.map(key => [key, checkedInterval({
    min: Math.min(...candidates.map(({ entry, amount }) => entry.nutrients[key] * (amount.min / entry.basis.amount))),
    max: Math.max(...candidates.map(({ entry, amount }) => entry.nutrients[key] * (amount.max / entry.basis.amount))),
    complete: true,
    sourceIds: [...new Set(entries.map(entry => entry.id))].sort(),
  })])) as NutritionRange;
}

export function sumNutritionRanges(rows: readonly NutritionRange[]): NutritionRange {
  rows.forEach(row => coreKeys.forEach(key => validateRange(row[key])));
  return Object.fromEntries(coreKeys.map(key => [key, checkedInterval({
    min: rows.reduce((sum, row) => sum + row[key].min, 0),
    max: rows.reduce((sum, row) => sum + row[key].max, 0),
    complete: rows.every(row => row[key].complete),
    sourceIds: [...new Set(rows.flatMap(row => row[key].sourceIds))].sort(),
  })])) as NutritionRange;
}

export function scaleNutritionRange(range: NutritionRange, factor: number): NutritionRange {
  validateNumber(factor);
  return Object.fromEntries(coreKeys.map(key => {
    validateRange(range[key]);
    return [key, checkedInterval({
      min: range[key].min * factor,
      max: range[key].max * factor,
      complete: range[key].complete,
      sourceIds: [...new Set(range[key].sourceIds)].sort(),
    })];
  })) as NutritionRange;
}
