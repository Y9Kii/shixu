import type { FoodItem, FoodReference } from "./food";
import {
  foodCatalog,
  findFoodCandidates,
  type FoodCatalogEntry,
} from "./foodCatalog";
import { needsEdibleWeight } from "./foodWeight";
export const preparationMethods = [
  "未说明",
  "煮",
  "蒸",
  "炒",
  "焖",
  "煎",
  "烤",
  "炸",
  "炖",
  "生食",
  "其他",
] as const;
export function inferPreparation(name: string): string {
  // An ambiguous mixed dish must not inherit a single ingredient's preparation.
  const methods = preparationMethods.filter(
    (method) =>
      method !== "未说明" && method !== "其他" && name.includes(method),
  );
  return methods.length === 1 ? methods[0] : "未说明";
}
export function preparationCandidates(
  name: string,
  method: string,
): readonly FoodCatalogEntry[] {
  // Only simple catalog food names qualify; a dish containing egg is not whole egg.
  const plain = name.replace(
    /水煮|清蒸|生食|[煮蒸炒焖煎烤炸炖]|去皮|无盐|全|果肉|可食部|\s/g,
    "",
  );
  if (!/^(鸡蛋|蛋|红薯|地瓜|甘薯)$/.test(plain)) return [];
  return findFoodCandidates(name).filter((entry) =>
    method === "煮"
      ? entry.preparation.includes("水煮")
      : method === "烤"
        ? entry.preparation.includes("烘烤")
        : false,
  );
}
/** New interaction only. Legacy snapshots keep their original reference flags. */
export function preparationReference(
  item: FoodItem,
  name: string,
  unit: FoodItem["quantity"]["unit"],
  grams: number | null,
): FoodReference | null {
  if (!item.preparation) return item.reference;
  const entry = selectedPreparationEntry(item, name);
  if (!entry) return null;
  if (item.reference?.weight && item.name === name && unit === "g" && item.reference.catalogId === entry.id)
    return item.reference;
  const labelSize =
    unit === "serving"
      ? item.label?.servingSize
      : unit === "package"
        ? item.label?.packageSize
        : undefined;
  return {
    catalogId: entry.id,
    ...(item.reference?.catalogId === entry.id ? {
      ...(item.reference.catalogSnapshot !== undefined ? { catalogSnapshot: item.reference.catalogSnapshot } : {}),
      ...(item.reference.matchMethod !== undefined ? { matchMethod: item.reference.matchMethod } : {}),
    } : {}),
    preparationConfirmed: true,
    portionConfirmed:
      (unit === "g" && !needsEdibleWeight(name, entry.id)) ||
      (unit !== "ml" && unit !== "g" &&
        (labelSize ? labelSize.unit === "g" : grams !== null && grams > 0)),
    gramsPerUnit: grams,
    ...(["piece", "serving", "package"].includes(unit)
      ? { gramsPerUnitUnit: unit as "piece" | "serving" | "package" }
      : {}),
  };
}

/** Missing selection retains legacy inference; presentation and persistence share this resolver. */
export function selectedPreparationEntry(item: FoodItem, name: string) {
  const selection = item.preparation?.referenceSelection;
  if (selection === "none") return undefined;
  const explicit = item.reference && foodCatalog.find(e =>
    e.id === item.reference?.catalogId &&
    (selection === "explicit" || !["usda:173424", "usda:168484", "usda:168483"].includes(e.id)));
  if (selection === "explicit") return explicit || undefined;
  return explicit || (item.preparation
    ? preparationCandidates(name, item.preparation.method)[0]
    : foodCatalog.find(e => e.id === item.reference?.catalogId));
}
