import type { MealRecord, DaySummary, NutrientKey } from "./types";
import { coverageDetails } from "./nutrientCoverage";
import { coreKeys, nutrientSpecs } from "./nutrientSpecs";

export function sumDay(records: MealRecord[], date: string): DaySummary {
  const meals = records.filter((record) => record.input.date === date);
  const keys = new Set<NutrientKey>([
    ...coreKeys,
    ...meals.flatMap((record) => Object.keys(record.consumed) as NutrientKey[]),
  ]);
  const result: DaySummary = {};
  for (const key of keys) {
    const facts = meals.map((record) => record.consumed[key]);
    const known = facts.filter(
      (fact) => fact?.value !== null && fact?.value !== undefined,
    );
    const knownTotal = known.length
      ? known.reduce((sum, fact) => sum + fact!.value!, 0)
      : null;
    if (knownTotal !== null && !Number.isFinite(knownTotal))
      throw new Error("当日合计过大，请检查记录数值。");
    const core = coreKeys.find(k => k === key);
    const traces = core ? meals.reduce((n, meal) =>
      n + coverageDetails(meal.input, core).traces, 0) : 0;
    result[key] = {
      ...(traces ? { traces } : {}),
      ...nutrientSpecs[key],
      knownTotal,
      knownMeals: known.length,
      missingMeals:
        meals.length -
        known.filter((fact) => fact?.coverage !== "partial").length,
      hasEstimate: known.some((fact) => fact?.source === "estimate"),
    };
  }
  return result;
}
