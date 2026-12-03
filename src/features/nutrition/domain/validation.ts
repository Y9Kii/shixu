import type { MealInput, NutrientFact, Unit } from "./types";
import {
  coreKeys,
  mealLabels,
  nutrientSpecs,
  sourceLabels,
} from "./nutrientSpecs";
import { validateFoodItems } from "./foodValidation";

export function parseOptionalNumber(text: string): number | null {
  const value = text.trim();
  if (!value) return null;
  if (
    !/^(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(value) ||
    !Number.isFinite(Number(value))
  )
    throw new Error("请填写有效的零或正数；不知道可以留空。");
  return Number(value);
}
export function editFact(
  previous: NutrientFact,
  value: number | null,
): NutrientFact {
  if (value === previous.value)
    return { ...previous, history: [...previous.history] };
  return {
    ...previous,
    value,
    source: value === null ? "unknown" : "manual",
    ...(previous.coverage
      ? {
          coverage:
            value === null ? ("partial" as const) : ("complete" as const),
        }
      : {}),
    ...(previous.energyMethod ? { energyMethod: "declared" as const } : {}),
    ...(previous.energyMethod && previous.energyMethod !== "declared"
      ? { note: "手动填写；此前计算贡献的数值保留在修改历史。" }
      : {}),
    history: [
      ...previous.history,
      { value: previous.value, unit: previous.unit, source: previous.source },
    ],
  };
}
export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
export function validDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    return false;
  const date = new Date(value + "T12:00:00Z");
  return (
    Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
  );
}
export function validNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}
export function validateTarget(value: unknown): asserts value is number | null {
  if (value !== null && (!validNumber(value) || value <= 0))
    throw new Error("热量目标须大于零；不设置时请留空。");
}
const units: Unit[] = ["kcal", "kJ", "g", "mg", "ug"];
export function validFact(value: unknown, key: string): boolean {
  if (
    !isObject(value) ||
    typeof value.label !== "string" ||
    typeof value.note !== "string" ||
    !Array.isArray(value.history)
  )
    return false;
  if (
    value.coverage !== undefined &&
    (typeof value.coverage !== "string" ||
      !["complete", "partial"].includes(value.coverage))
  )
    return false;
  if (
    value.energyMethod !== undefined &&
    (key !== "energy" ||
      typeof value.energyMethod !== "string" ||
      !["declared", "general449", "mixed"].includes(value.energyMethod))
  )
    return false;
  if (value.value !== null && !validNumber(value.value)) return false;
  if (
    typeof value.source !== "string" ||
    !Object.hasOwn(sourceLabels, value.source)
  )
    return false;
  if ((value.value === null) !== (value.source === "unknown")) return false;
  if (typeof value.unit !== "string" || !units.includes(value.unit as Unit))
    return false;
  if (
    key === "energy"
      ? !["kcal", "kJ"].includes(value.unit)
      : !["g", "mg", "ug"].includes(value.unit)
  )
    return false;
  return value.history.every(
    (item) =>
      isObject(item) &&
      (item.value === null || validNumber(item.value)) &&
      typeof item.unit === "string" &&
      units.includes(item.unit as Unit) &&
      typeof item.source === "string" &&
      Object.hasOwn(sourceLabels, item.source),
  );
}
export function validateMeal(input: unknown): asserts input is MealInput {
  if (
    !isObject(input) ||
    typeof input.name !== "string" ||
    !input.name.trim() ||
    input.name.length > 120
  )
    throw new Error("请填写餐名，最多 120 个字。");
  if (!validDate(input.date)) throw new Error("请选择有效的用餐日期。");
  if (
    typeof input.mealType !== "string" ||
    !Object.hasOwn(mealLabels, input.mealType)
  )
    throw new Error("请选择餐次。");
  if (
    !isObject(input.basis) ||
    typeof input.basis.kind !== "string" ||
    !["consumed", "per100g", "perServing"].includes(input.basis.kind)
  )
    throw new Error("请选择数值对应的份量基准。");
  if (
    input.basis.kind !== "consumed" &&
    input.basis.amount !== null &&
    !validNumber(input.basis.amount)
  )
    throw new Error("实际食用量须为零或正数；不知道可以留空。");
  if (
    !isObject(input.nutrients) ||
    coreKeys.some((key) => !Object.hasOwn(input.nutrients as object, key))
  )
    throw new Error("核心营养字段不完整，请检查记录。");
  for (const [key, fact] of Object.entries(input.nutrients))
    if (!Object.hasOwn(nutrientSpecs, key) || !validFact(fact, key))
      throw new Error("营养项、来源或单位不正确，请检查输入。");
  if (Object.hasOwn(input, "rawText") && typeof input.rawText !== "string")
    throw new Error("食物原文不正确。");
  if (input.inputNotes !== undefined &&
      (!Array.isArray(input.inputNotes) || input.inputNotes.some(note => typeof note !== 'string')))
    throw new Error("餐食说明不正确。");
  if (Object.hasOwn(input, "items")) validateFoodItems(input.items);
}
