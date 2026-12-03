import type { MealInput, Nutrients } from "./types";
import { nutrientSpecs } from "./nutrientSpecs";
import { validateMeal } from "./validation";
import { calculateFoodMeal } from "./foodCalculation";

const mass: Record<string, number> = { g: 1, mg: 0.001, ug: 0.000001 };
export function normalizeIntake(input: MealInput): Nutrients {
  validateMeal(input);
  if (input.items !== undefined)
    return calculateFoodMeal(input.items, input.nutrients, input.basis);
  const ratio =
    input.basis.kind === "consumed"
      ? 1
      : input.basis.amount === null
        ? null
        : input.basis.kind === "per100g"
          ? input.basis.amount / 100
          : input.basis.amount;
  return Object.fromEntries(
    Object.entries(input.nutrients).map(([key, fact]) => {
      if (!fact) throw new Error("营养项内容不完整。");
      const unit = nutrientSpecs[key].unit;
      const factor =
        key === "energy"
          ? fact.unit === "kJ"
            ? 1 / 4.184
            : 1
          : mass[fact.unit] / mass[unit];
      const value =
        fact.value === null || ratio === null
          ? null
          : fact.value * factor * ratio;
      if (value !== null && !Number.isFinite(value))
        throw new Error("换算结果过大，请检查数值与份量。");
      return [
        key,
        {
          ...fact,
          unit,
          value,
          history: fact.history.map((item) => ({ ...item })),
        },
      ];
    }),
  ) as Nutrients;
}
