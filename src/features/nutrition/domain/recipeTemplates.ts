import { newFoodItem, type FoodItem } from "./food";
import { dishIngredientFacts } from "../../../../shared/dishInputFacts.mjs";
import { isNoAddedOil } from "../../../../shared/dishPreparation.mjs";

export function recipeTemplate(name: string, description = ""): { name: string; ingredients: FoodItem[] } | null {
  const trimmed = name.trim();
  if (!/^(番茄|西红柿)炒(鸡蛋|蛋)$/.test(trimmed)) return null;
  const ingredients = [
    ["番茄(生)", "usda:170457"],
    ["鸡蛋(生)", "usda:171287"],
  ].map(([ingredient, catalogId]) => {
    const facts = dishIngredientFacts(ingredient, description);
    const cooked = facts.weighing === "cooked";
    const item = newFoodItem(cooked ? ingredient.replace("(生)", "(熟)") : ingredient);
    if (facts.quantity) item.quantity = { amount: facts.quantity.amount, unit: facts.quantity.unit };
    if (cooked || facts.conflict || (facts.quantity && facts.quantity.unit !== "g")) {
      item.preparation = {
        method: "未说明", referenceSelection: "none",
        note: cooked ? "本人注明熟重，营养参考待核对。" : "称重或单位待核对。",
      };
      return item;
    }
    item.preparation = {
      method: "生食", referenceSelection: "explicit",
      note: (facts.quantity?.approximate ? "原文为近似量，按所写数值计算。" : "") + "原料按生的可食部基准；烹饪损耗未调整。",
    };
    item.reference = { catalogId, preparationConfirmed: true, portionConfirmed: true, gramsPerUnit: null };
    return item;
  });
  const clauses = description.split(/[，、,；;。\n]/).map(value => value.trim());
  // Leave oil open when a different clause also discusses cooking oil.
  const otherOil = clauses.some(clause => !isNoAddedOil(clause) && /油(?!麦菜|麥菜)/.test(clause.replace(/[蚝蠔]油/g, "")));
  if (!clauses.some(isNoAddedOil) || otherOil) ingredients.push(newFoodItem("用油待补"));
  return { name: trimmed, ingredients };
}
