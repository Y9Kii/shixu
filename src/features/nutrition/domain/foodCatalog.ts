import { localFoodCatalogSnapshot as generatedSnapshot } from "../data/localFoodCatalog.generated";
import { findCatalogEntry, type LocalFoodCatalogSnapshot, type LocalFoodEntry } from "./localFoodKnowledge";
import type { CoreKey } from "./types";
import { retrieveFoodCandidates } from "./foodMatcher";
import { parseFoodQuery } from "./foodQuery";
export type { LocalFoodCatalogSnapshot, LocalFoodEntry, FoodAttributes, NumericRange, CatalogBasis, FoodFacet } from "./localFoodKnowledge";

export const localFoodCatalogSnapshot: LocalFoodCatalogSnapshot = generatedSnapshot;
export function catalogEntryById(id: string): LocalFoodEntry | undefined {
  return findCatalogEntry(localFoodCatalogSnapshot, id);
}

export interface FoodCatalogEntry extends LocalFoodEntry {
  preparation: string;
  per100g: Record<CoreKey, number>;
  defaultGramsPerUnit: number | null;
  portionNote: string;
}

// Preserve the legacy display order independently of the snapshot's stable ID order.
const legacyOrder = ["usda:173424","usda:168484","usda:168483","usda:168249","usda:168312","usda:170427","usda:170497","usda:170457","usda:171287","usda:171413","usda:171411","usda:174205","srlegacy:05100","srlegacy:11216","srlegacy:16123"];
// Compatibility hints are optional additions to the shared catalog contract.
const compatibilityEntries: readonly (LocalFoodEntry & {
  legacy?: Partial<Pick<FoodCatalogEntry, "preparation" | "defaultGramsPerUnit" | "portionNote">>;
})[] = generatedSnapshot.entries;
export const foodCatalog: readonly FoodCatalogEntry[] = compatibilityEntries
  .filter((entry) => entry.basis.unit === "g")
  .map((entry) => ({
    ...entry,
    preparation: entry.legacy?.preparation ?? entry.name,
    defaultGramsPerUnit: entry.legacy?.defaultGramsPerUnit ?? null,
    portionNote: entry.legacy?.portionNote ?? "按实际可食部克重计算。",
    per100g: entry.nutrients,
  }))
  .sort((a, b) => {
    const aIndex = legacyOrder.indexOf(a.id);
    const bIndex = legacyOrder.indexOf(b.id);
    return (aIndex < 0 ? legacyOrder.length : aIndex) - (bIndex < 0 ? legacyOrder.length : bIndex);
  });

export function findFoodCandidates(name: string): readonly FoodCatalogEntry[] {
  const plain = name.replace(
    /水煮|清蒸|生食|去皮|无盐|可食部|果肉|原料|生重|熟|[煮蒸炒焖煎烤炸炖生全（）()，,\s]/g,
    "",
  );
  if (!plain || /^(肉|油|螃蟹)$/.test(plain)) return [];
  // Legacy callers select a tenderloin family first; only the matcher refines fat variants.
  const family = /猪里脊|猪肉里脊/.test(plain) ? "猪里脊" : plain;
  const candidates = retrieveFoodCandidates(parseFoodQuery(family), localFoodCatalogSnapshot.entries.length);
  const exact = candidates.filter(candidate => candidate.method !== "keyword");
  const ids = (exact.length ? exact : candidates.filter(candidate =>
    /猪里脊|猪肉里脊/.test(plain) || candidate.entry.name.replace(/[（）()\s]/g, "").startsWith(plain),
  )).map(candidate => candidate.entry.id);
  return foodCatalog.filter((item) => ids.includes(item.id));
}
