import {archivedId} from "./archived";
import { recipeRatio } from "./recipe";
import type { FoodItem } from "./food";
import { catalogEntryById } from "./foodCatalog";
import { isLocalFoodMatchEvidence } from "./localFoodMatchEvidence";
import { nutrientSpecs } from "./nutrientSpecs";
import { isObject, validNumber, validFact } from "./validation";
import { validPersonalPortion } from "./privateNutrition";
import { validWeight } from "./foodWeight";
function facts(value: unknown): boolean {
  return (
    isObject(value) &&
    Object.entries(value).every(
      ([key, fact]) =>
        Object.hasOwn(nutrientSpecs, key) && validFact(fact, key),
    )
  );
}
function size(value: unknown): boolean {
  return (
    isObject(value) &&
    validNumber(value.amount) &&
    value.amount > 0 &&
    typeof value.unit === "string" &&
    ["g", "ml"].includes(value.unit)
  );
}
function quantity(value: unknown): boolean {
  return (
    isObject(value) &&
    (value.amount === null || validNumber(value.amount)) &&
    typeof value.unit === "string" &&
    ["g", "ml", "piece", "serving", "package"].includes(value.unit)
  );
}
function reference(value: unknown): boolean {
  return (
    value === null ||
    (isObject(value) &&
      typeof value.catalogId === "string" && (archivedId(value.catalogId)||!!catalogEntryById(value.catalogId)) &&
      (value.catalogSnapshot === undefined || (typeof value.catalogSnapshot === "string" && !!value.catalogSnapshot.trim())) &&
      (value.matchMethod === undefined || (typeof value.matchMethod === "string" && ["canonical", "alias", "manual"].includes(value.matchMethod))) &&
      typeof value.preparationConfirmed === "boolean" &&
      typeof value.portionConfirmed === "boolean" &&
      (value.gramsPerUnitUnit === undefined ||
        (typeof value.gramsPerUnitUnit === "string" &&
          ["piece", "serving", "package"].includes(value.gramsPerUnitUnit))) &&
      (value.gramsPerUnit === null ||
        (validNumber(value.gramsPerUnit) && value.gramsPerUnit > 0)))
  );
}
function label(value: unknown): boolean {
  return (
    value === null ||
    (isObject(value) &&
      isObject(value.basis) &&
      typeof value.basis.kind === "string" &&
      ["unspecified", "consumed", "per100g", "per100ml", "perServing", "perPackage"].includes(
        value.basis.kind,
      ) &&
      facts(value.nutrients) &&
      (value.entryMode === undefined || value.entryMode === 'package') &&
      (value.servingSize === undefined || size(value.servingSize)) &&
      (value.packageSize === undefined || size(value.packageSize)))
  );
}
function validateRecipe(recipe: unknown, depth: number) {
  if (
    !isObject(recipe) ||
    !Array.isArray(recipe.ingredients) ||
    !recipe.ingredients.length ||
    !isObject(recipe.portion) ||
    !["fraction", "cookedWeight"].includes(String(recipe.portion.kind)) ||
    recipe.ingredients.some(
      (child: unknown) => !isObject(child) || child.recipe !== undefined,
    )
  )
    throw new Error("配方食材或本人份量不正确。");
  validateFoodItems(recipe.ingredients, depth + 1);
  recipeRatio(recipe as unknown as import("./recipe").Recipe);
}
export function validateFoodItem(
  value: unknown,
  depth = 0,
): asserts value is FoodItem {
  if (depth > 30) throw new Error("配方修改历史层级过深，请检查记录。");
  const bad = () => {
    throw new Error("食物项、份量、参考匹配或标注不正确，请检查输入。");
  };
  if (!isObject(value)) return bad();
  if (
    typeof value.id !== "string" ||
    !value.id.trim() ||
    typeof value.name !== "string" ||
    !value.name.trim() ||
    typeof value.rawText !== "string" ||
    typeof value.kind !== "string" ||
    !["food", "nutrient"].includes(value.kind) ||
    typeof value.attribution !== "string" ||
    !["pending", "independent", "food"].includes(value.attribution)
  )
    return bad();
  if (
    (value.portionText !== undefined && typeof value.portionText !== 'string') ||
    (value.preparation !== undefined && !preparation(value.preparation)) ||
    !quantity(value.quantity) ||
    !reference(value.reference) ||
    (value.localFoodMatch !== undefined && !isLocalFoodMatchEvidence(value.localFoodMatch)) ||
    !label(value.label)
  )
    return bad();
  if (!validWeight(value as unknown as FoodItem) || !validPersonalPortion(value as unknown as FoodItem)) return bad();
  if (value.recipe !== undefined) validateRecipe(value.recipe, depth + 1);
  if (
    !facts(value.manual) ||
    !Array.isArray(value.history) ||
    !value.history.every(
      (h) =>
        isObject(h) &&
        typeof h.note === "string" &&
        (h.portionText === undefined || typeof h.portionText === 'string') &&
        (h.preparation === undefined || preparation(h.preparation)) &&
        (h.rawText === undefined || typeof h.rawText === "string") &&
        (h.nutrients === undefined || facts(h.nutrients)) &&
        (h.quantity === undefined || quantity(h.quantity)) &&
        (h.reference === undefined || reference(h.reference)) &&
        (h.localFoodMatch === undefined || isLocalFoodMatchEvidence(h.localFoodMatch)) &&
        (h.label === undefined || label(h.label)) &&
        (h.recipe === undefined || (validateRecipe(h.recipe, depth + 1), true)),
    )
  )
    return bad();
}
export function validateFoodItems(
  value: unknown,
  depth = 0,
): asserts value is FoodItem[] {
  if (!Array.isArray(value)) throw new Error("食物列表不正确。");
  const ids = new Set<string>();
  for (const item of value) {
    validateFoodItem(item, depth + 1);
    if (ids.has(item.id)) throw new Error("食物项身份重复，请重新整理。");
    ids.add(item.id);
  }
}

function preparation(value: unknown): boolean {
  return isObject(value) && typeof value.method === "string" && typeof value.note === "string" &&
    (value.methodDishName === undefined || typeof value.methodDishName === 'string') &&
    (value.clarification === undefined || isObject(value.clarification) && typeof value.clarification.dishName === 'string' && ['clear', 'spicy', 'unknown', 'other'].includes(String(value.clarification.style)) && typeof value.clarification.text === 'string') &&
    (value.userDescription === undefined || isObject(value.userDescription) && typeof value.userDescription.dishName === 'string' && typeof value.userDescription.text === 'string') &&
    (value.referenceSelection === undefined || ["auto", "explicit", "none"].includes(value.referenceSelection as string));
}
