import type { CoreKey } from "./types";
import { hasApprovedStructuralFiberZero } from "./structuralFiberApproval";

export interface NumericRange { min: number; max: number }
export type FoodFacet = "category" | "species" | "cut" | "state" | "skin" | "edibleBasis" | "preparation";
export interface CatalogBasis { amount: 100; unit: "g" | "ml" }
export interface FoodAttributes {
  category: string;
  species?: string;
  cut?: string;
  state: "raw" | "cooked" | "unknown";
  skin: "withSkin" | "skinless" | "notApplicable" | "unknown";
  edibleBasis: "edible" | "boneIn" | "shellOn";
  preparation?: "boiledSteamed" | "roastedPanFried" | "deepFried";
}
export interface LocalFoodEntry {
  id: string;
  name: string;
  aliases: readonly string[];
  attributes: FoodAttributes;
  basis: CatalogBasis;
  nutrients: Record<CoreKey, number>;
  /** An approved inference, never presented as a source measurement. */
  derivedNutrients?: {
    fiber: { method: "structuralZero"; rule: "single-animal-ingredient-fiber-v1"; sourceValue: null };
  };
  portions: readonly { unit: "piece"; edibleGrams: NumericRange }[];
  edibleRatio?: NumericRange;
  source: {
    name: string; version: string; url: string;
    recordId?: string;
    description?: string;
    snapshotDigest?: string;
    licenseUrl?: string;
  };
}
export interface LocalFoodCatalogSnapshot {
  version: string;
  sourceDigest: string;
  entries: readonly LocalFoodEntry[];
}

const coreKeys: readonly CoreKey[] = ["energy", "protein", "fat", "carbs", "fiber"];

function validRange(range: NumericRange): boolean {
  return Number.isFinite(range.min) && Number.isFinite(range.max) &&
    range.min >= 0 && range.min <= range.max;
}

/** Admission checks for a typed, bundled catalog; does not modify its entries. */
export function validateLocalFoodCatalog(snapshot: LocalFoodCatalogSnapshot): void {
  const reject = () => { throw new Error("本地食材目录不正确"); };
  if (!snapshot.version.trim()) reject();
  const ids = new Set<string>();
  const names = new Map<string, Set<string>>();
  for (const entry of snapshot.entries) {
    if (ids.has(entry.id)) reject();
    ids.add(entry.id);
    const owners = names.get(entry.name) ?? new Set<string>();
    owners.add(entry.id);
    names.set(entry.name, owners);
  }
  for (const entry of snapshot.entries) {
    if (entry.aliases.some((alias) => [...(names.get(alias) ?? [])].some((id) => id !== entry.id))) reject();
    if (coreKeys.some((key) => !Number.isFinite(entry.nutrients[key]) || entry.nutrients[key] < 0)) reject();
    if (!["raw", "cooked", "unknown"].includes(entry.attributes.state)) reject();
    if (entry.derivedNutrients !== undefined && !hasApprovedStructuralFiberZero(entry)) reject();
    if (entry.basis.amount !== 100) reject();
    if (entry.portions.some((portion) => !validRange(portion.edibleGrams))) reject();
    if (entry.edibleRatio !== undefined) {
      if (!validRange(entry.edibleRatio)) reject();
      if (entry.attributes.edibleBasis !== "edible" && entry.edibleRatio.max > 1) reject();
    }
  }
}

export function findCatalogEntry(snapshot: LocalFoodCatalogSnapshot, id: string): LocalFoodEntry | undefined {
  return snapshot.entries.find((entry) => entry.id === id);
}
