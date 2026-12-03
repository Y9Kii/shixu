import type { FoodFacet } from "./localFoodKnowledge";
import type { NutritionRange, RangeQuantity } from "./nutritionRange";
import { isObject, validNumber } from "./validation";

export interface LocalFoodMatchAnswer {
  facet: FoodFacet;
  value: string;
}

/** Catalog evidence captured as part of an unresolved local match. */
export interface LocalFoodMatchEvidence {
  version: 1;
  catalogSnapshot: string;
  query: string;
  answers: readonly LocalFoodMatchAnswer[];
  candidateIds: readonly string[];
  quantity: RangeQuantity;
  range: NutritionRange;
}

const facets: ReadonlySet<string> = new Set<FoodFacet>([
  "category", "species", "cut", "state", "skin", "edibleBasis", "preparation",
]);
const nutrientKeys = ["energy", "protein", "fat", "carbs", "fiber"] as const;

function nonblankString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function validInterval(value: unknown, candidateIds: ReadonlySet<string>): boolean {
  if (
    !isObject(value) ||
    !validNumber(value.min) ||
    !validNumber(value.max) ||
    value.min > value.max ||
    typeof value.complete !== "boolean" ||
    !Array.isArray(value.sourceIds)
  )
    return false;

  const sourceIds = new Set(value.sourceIds);
  if (sourceIds.size !== value.sourceIds.length) return false;
  for (const id of sourceIds) {
    if (!candidateIds.has(id)) return false;
  }
  return true;
}

export function isLocalFoodMatchEvidence(value: unknown): value is LocalFoodMatchEvidence {
  if (
    !isObject(value) ||
    value.version !== 1 ||
    !nonblankString(value.catalogSnapshot) ||
    !nonblankString(value.query)
  )
    return false;

  const { answers, candidateIds, quantity, range } = value;
  if (!Array.isArray(answers) || answers.length > 2) return false;
  const answeredFacets = new Set<string>();
  for (const answer of answers) {
    if (
      !isObject(answer) ||
      typeof answer.facet !== "string" ||
      !facets.has(answer.facet) ||
      answeredFacets.has(answer.facet) ||
      !nonblankString(answer.value)
    )
      return false;
    answeredFacets.add(answer.facet);
  }

  if (!Array.isArray(candidateIds) || candidateIds.length < 1 || candidateIds.length > 3)
    return false;
  const candidates = new Set<string>();
  for (const id of candidateIds) {
    if (!nonblankString(id) || candidates.has(id)) return false;
    candidates.add(id);
  }

  if (
    !isObject(quantity) ||
    !validNumber(quantity.amount) ||
    (quantity.unit !== "g" && quantity.unit !== "ml" && quantity.unit !== "piece") ||
    (quantity.basis !== "edible" && quantity.basis !== "gross")
  )
    return false;

  return isObject(range) && nutrientKeys.every(key => validInterval(range[key], candidates));
}
