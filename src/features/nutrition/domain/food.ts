import type { LocalFoodMatchEvidence } from "./localFoodMatchEvidence";
import type { Recipe } from "./recipe";
import type { Nutrients } from "./types";
import { createId } from "../../../shared/createId";
import { validateFoodItem, validateFoodItems } from "./foodValidation";
export type FoodUnit = "g" | "ml" | "piece" | "serving" | "package";
export interface FoodQuantity {
  amount: number | null;
  unit: FoodUnit;
}
export interface FoodBasis {
  kind: "unspecified" | "consumed" | "per100g" | "per100ml" | "perServing" | "perPackage";
}
export interface FoodLabel {
  personal?: import("./privateNutrition").Snapshot;
  entryMode?: 'package';
  basis: FoodBasis;
  nutrients: Partial<Nutrients>;
  servingSize?: { amount: number; unit: "g" | "ml" };
  packageSize?: { amount: number; unit: "g" | "ml" };
}
export interface FoodReference {
  weight?: import("./foodWeight").WeightSnapshot;
  catalogId: string;
  preparationConfirmed: boolean;
  portionConfirmed: boolean;
  gramsPerUnit: number | null;
  /** Absent retains the original piece-only mapping for saved snapshots. */
  gramsPerUnitUnit?: "piece" | "serving" | "package";
  catalogSnapshot?: string;
  matchMethod?: "canonical" | "alias" | "manual";
}
export interface FoodPreparation {
  /** Only an explicit selection for this dish is sent as the user's method. */
  methodDishName?: string;
  clarification?: { dishName: string; style: 'clear' | 'spicy' | 'unknown' | 'other'; text: string };
  /** User-authored context belongs to this name, separately from generated provenance. */
  userDescription?: { dishName: string; text: string };
  referenceSelection?: "auto" | "explicit" | "none";
  method: string;
  note: string;
}
export interface FoodItem {
  /** User's everyday portion description; never an implied gram conversion. */
  portionText?: string;
  recipe?: Recipe;
  preparation?: FoodPreparation;
  id: string;
  name: string;
  kind: "food" | "nutrient";
  rawText: string;
  quantity: FoodQuantity;
  reference: FoodReference | null;
  localFoodMatch?: LocalFoodMatchEvidence;
  label: FoodLabel | null;
  manual: Partial<Nutrients>;
  attribution: "pending" | "independent" | "food";
  history: FoodItemHistory[];
}
export interface FoodItemHistory {
  portionText?: string;
  preparation?: FoodPreparation;
  recipe?: Recipe;
  note: string;
  rawText?: string;
  nutrients?: Partial<Nutrients>;
  quantity?: FoodQuantity;
  reference?: FoodReference | null;
  localFoodMatch?: LocalFoodMatchEvidence;
  label?: FoodLabel | null;
}
export type FoodItemChanges = Partial<
  Pick<
    FoodItem,
    | "name"
    | "portionText"
    | "quantity"
    | "reference"
    | "label"
    | "manual"
    | "preparation"
    | "recipe"
  >
>;
export function newFoodItem(name: string, id: string = createId()): FoodItem {
  return {
    id,
    name,
    kind: "food",
    rawText: name,
    quantity: { amount: null, unit: "g" },
    reference: null,
    label: null,
    manual: {},
    attribution: "food",
    history: [],
  };
}
/** Every deliberate edit can retain original portion, reference and raw label. */
export function reviseFoodItem(
  item: FoodItem,
  changes: FoodItemChanges,
  note: string,
): FoodItem {
  validateFoodItem(item);
  if (typeof note !== "string" || !note.trim())
    throw new Error("请注明本次修改。");
  const next = {
    ...structuredClone(item),
    ...structuredClone(changes),
    history: [
      ...structuredClone(item.history),
      {
        note,
        ...(item.portionText !== undefined ? { portionText: item.portionText } : {}),
        ...(item.preparation ? { preparation: structuredClone(item.preparation) } : {}),
        ...(item.recipe ? { recipe: structuredClone(item.recipe) } : {}),
        rawText: item.rawText,
        quantity: structuredClone(item.quantity),
        reference: structuredClone(item.reference),
        ...(item.localFoodMatch ? { localFoodMatch: structuredClone(item.localFoodMatch) } : {}),
        label: structuredClone(item.label),
        nutrients: structuredClone(item.manual),
      },
    ],
  };
  // A changed quantity needs new weighing evidence. Keep the prior calculation in history.
  if (next.reference?.weight && (next.name !== next.reference.weight.name || next.quantity.unit !== "g" ||
      next.reference.weight.referenceGrams !== next.quantity.amount))
    next.reference = null;
  const selected=next.label?.personal;
  if(selected && (next.name!==selected.name || next.quantity.unit!==selected.request.selection.quantity.unit ||
      next.quantity.amount!==selected.request.selection.quantity.amount)) next.label=null;
  validateFoodItem(next);
  return next;
}
/** Resolve a bare known nutrient as an additional, independent intake. */
export function resolveFoodNutrient(
  items: FoodItem[],
  pendingId: string,
): FoodItem[] {
  validateFoodItems(items);
  const pending = items.find((item) => item.id === pendingId);
  if (
    !pending ||
    pending.kind !== "nutrient" ||
    pending.attribution !== "pending"
  )
    throw new Error("请选择待核对归属的营养项。");
  return items.map((item) =>
    item.id !== pendingId
      ? structuredClone(item)
      : {
          ...structuredClone(item),
          attribution: "independent",
          history: [
            ...structuredClone(item.history),
            { note: "已确认是额外独立摄入的已知营养。" },
          ],
        },
  );
}
/** Bind the known consumed nutrient to its food, replacing rather than adding. */
export function bindFoodNutrients(
  items: FoodItem[],
  pendingId: string,
  targetId: string,
): FoodItem[] {
  validateFoodItems(items);
  const pending = items.find((item) => item.id === pendingId),
    target = items.find((item) => item.id === targetId);
  if (
    !pending ||
    pending.kind !== "nutrient" ||
    pending.attribution !== "pending" ||
    !target ||
    target.kind !== "food" ||
    pendingId === targetId
  )
    throw new Error("请选择待核对营养项及其对应食品。");
  if (pending.label) throw new Error("请先将待归属标注核对为本次摄入量。");
  const next = structuredClone(target);
  for (const [key, fact] of Object.entries(pending.manual)) {
    // Binding transfers known intake; an unknown supplement cannot clear its target.
    if (!fact || fact.value === null) continue;
    const nutrientKey = key as keyof Nutrients;
    const previous =
      next.manual[nutrientKey] ?? next.label?.nutrients[nutrientKey];
    next.manual[nutrientKey] = {
      ...structuredClone(fact),
      history: [
        ...(previous?.history ?? []),
        ...(previous
          ? [
              {
                value: previous.value,
                unit: previous.unit,
                source: previous.source,
              },
            ]
          : []),
        ...structuredClone(fact.history),
      ],
    };
  }
  next.history.push(...structuredClone(pending.history), {
    note: `已将营养原文绑定至${target.name}，仅已知同项覆盖，未额外相加。`,
    rawText: pending.rawText,
    nutrients: structuredClone(pending.manual),
  });
  return items
    .filter((item) => item.id !== pendingId)
    .map((item) => (item.id === targetId ? next : structuredClone(item)));
}
