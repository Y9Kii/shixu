import { foodCatalog, type FoodCatalogEntry } from "./foodCatalog";

export const srLegacyUrl = "https://www.ars.usda.gov/ARSUserFiles/80400525/Data/SR-Legacy/SR-Leg_ASC.zip";
const ids = new Set(["srlegacy:05100", "srlegacy:11216", "srlegacy:16123"]);
/** Edible raw ingredients. Portion assumptions are deliberately separate. */
export const dishIngredientReferences: readonly FoodCatalogEntry[] = foodCatalog.filter((entry) => ids.has(entry.id));
