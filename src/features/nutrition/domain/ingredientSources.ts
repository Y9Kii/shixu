import { foodCatalog, type FoodCatalogEntry } from "./foodCatalog";

const ids = new Set([
  "usda:168249", "usda:168312", "usda:170427", "usda:170497", "usda:170457",
  "usda:171287", "usda:171413", "usda:171411", "usda:174205",
]);
export const ingredientSources: readonly FoodCatalogEntry[] = foodCatalog.filter((entry) => ids.has(entry.id));
