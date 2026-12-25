import type {FoodItem} from "./food";

// Historic references are opaque identifiers. They never resolve to a live sample.
export function archivedId(id:string) {
  return /^(?:tfda:[A-Z][0-9A-Z]{7}|usda:\d{6}|srlegacy:\d{5})$/.test(id);
}
export function archivedItems(items?:FoodItem[]):boolean {
  return !!items?.some(item=>(item.reference && archivedId(item.reference.catalogId)) ||
    archivedItems(item.recipe?.ingredients));
}
