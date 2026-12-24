import type { FoodItem, FoodReference } from "./food";
import { catalogEntryById, localFoodCatalogSnapshot } from "./foodCatalog";
import { matchLocalFood, type ClarificationPrompt } from "./foodMatcher";
import { parseFoodQuery } from "./foodQuery";
import type { LocalFoodMatchAnswer, LocalFoodMatchEvidence } from "./localFoodMatchEvidence";
import type { LocalFoodEntry } from "./localFoodKnowledge";
import { rangeForCandidates, type NutritionRange, type RangeQuantity } from "./nutritionRange";
import { coreKeys } from "./nutrientSpecs";
import { validNumber } from "./validation";

import { needsEdibleWeight } from "./foodWeight";
export type LocalFoodMatchUnavailableReason =
  | "missingQuantity"
  | "unsupportedUnit"
  | "incompatibleDimension"
  | "missingConversion"
  | "noCandidates"
  | "notSingleIngredient";

export type LocalFoodMatchPresentation =
  | {
      status: "ready";
      confidence: "high" | "medium" | "low";
      exact: boolean;
      range: NutritionRange;
      clarification: ClarificationPrompt | null;
      answers: readonly LocalFoodMatchAnswer[];
      candidateNames: readonly string[];
      evidence: LocalFoodMatchEvidence | null;
      reference: FoodReference | null;
    }
  | {
      status: "unavailable";
      reason: LocalFoodMatchUnavailableReason;
      clarification: ClarificationPrompt | null;
      answers: readonly LocalFoodMatchAnswer[];
      candidateNames: readonly string[];
    }
  | {
      status: "superseded";
      reason: "explicitNutrition";
      answers: readonly LocalFoodMatchAnswer[];
    };

function distinctAnswers(answers: readonly LocalFoodMatchAnswer[]): LocalFoodMatchAnswer[] {
  const kept: LocalFoodMatchAnswer[] = [];
  for (const answer of answers) {
    if (kept.some(({ facet }) => facet === answer.facet)) continue;
    kept.push({ ...answer });
    if (kept.length === 2) break;
  }
  return kept;
}

function hasExplicitNutrition(item: FoodItem): boolean {
  return item.label?.entryMode === "package" ||
    Object.values(item.manual).some(fact => fact != null && fact.value !== null) ||
    Object.values(item.label?.nutrients ?? {}).some(fact =>
      fact != null && fact.value !== null && (fact.source === "manual" || fact.source === "label"),
    );
}

function referenceForEntry(
  entry: LocalFoodEntry,
  quantity: RangeQuantity,
  matchMethod: NonNullable<FoodReference["matchMethod"]>,
): FoodReference {
  let gramsPerUnit: number | null = null;
  if (quantity.unit === "piece") {
    const portions = entry.portions.filter(portion => portion.unit === "piece");
    const weight = portions[0]?.edibleGrams.min;
    if (weight > 0 && portions.every(({ edibleGrams }) => edibleGrams.min === weight && edibleGrams.max === weight))
      gramsPerUnit = weight;
  }
  // References calculate directly from matching units or a confirmed piece weight.
  const portionConfirmed = quantity.unit === "piece" ? gramsPerUnit !== null
    : quantity.basis === "edible" || (entry.edibleRatio?.min === 1 && entry.edibleRatio.max === 1);
  return {
    catalogId: entry.id,
    preparationConfirmed: true,
    portionConfirmed,
    gramsPerUnit,
    catalogSnapshot: localFoodCatalogSnapshot.version,
    matchMethod,
  };
}

export function buildLocalFoodMatchPresentation(
  item: FoodItem,
  inputAnswers: readonly LocalFoodMatchAnswer[],
): LocalFoodMatchPresentation {
  let answers = distinctAnswers(inputAnswers);
  if (hasExplicitNutrition(item)) return { status: "superseded", reason: "explicitNutrition", answers };

  let clarification: ClarificationPrompt | null = null;
  let candidateNames: readonly string[] = [];
  const unavailable = (reason: LocalFoodMatchUnavailableReason): LocalFoodMatchPresentation =>
    ({ status: "unavailable", reason, answers, clarification, candidateNames });

  const { amount, unit } = item.quantity;
  if (!validNumber(amount)) return unavailable("missingQuantity");
  if (unit === "serving" || unit === "package") return unavailable("unsupportedUnit");
  if (item.kind !== "food" || item.recipe) return unavailable("notSingleIngredient");

  let quantity: RangeQuantity = { amount, unit, basis: "edible" };
  let entries: readonly LocalFoodEntry[];
  let confidence: "high" | "medium" | "low" = "high";
  let automaticMethod: "canonical" | "alias" | null = null;
  let reference: FoodReference | null = null;
  const savedEntry = item.reference && catalogEntryById(item.reference.catalogId);
  if (savedEntry && item.reference) {
    entries = [savedEntry];
    reference = item.reference;
    if (item.localFoodMatch) answers = distinctAnswers([...item.localFoodMatch.answers, ...answers]);
    if (unit === "piece" && (reference.gramsPerUnitUnit ?? "piece") === "piece" && reference.gramsPerUnit !== null) {
      quantity = { amount: amount * reference.gramsPerUnit, unit: "g", basis: "edible" };
    }
  } else {
    const selections = Object.fromEntries(answers.map(answer => [answer.facet, answer.value]));
    const match = matchLocalFood(item.name, { selections });
    confidence = match.confidence;
    if (match.automaticId) {
      const automatic = match.candidates.find(candidate => candidate.entry.id === match.automaticId);
      if (!automatic || automatic.method === "keyword") throw new Error("自动匹配食材不正确");
      entries = [automatic.entry];
      automaticMethod = automatic.method;
    } else {
      if (!match.candidates.length) return unavailable("noCandidates");
      const candidates = match.candidates.filter(candidate => candidate.method !== "keyword");
      if (!candidates.length && parseFoodQuery(item.name).normalizedName !== "肉") {
        return unavailable("notSingleIngredient");
      }
      clarification = match.clarification;
      entries = (candidates.length ? candidates : match.candidates).map(candidate => candidate.entry);
    }
  }
  candidateNames = entries.map(entry => entry.name);

  if (unit === "g" && !reference?.weight && entries.every(e=>needsEdibleWeight(item.name,e.id)) &&
      (!reference || !reference.portionConfirmed)) return unavailable("missingConversion");
  const hasPieceOverride = unit === "piece" && quantity.unit === "g";
  if (!hasPieceOverride && quantity.unit !== "piece") {
    const hasEdible = entries.some(entry => entry.attributes.edibleBasis === "edible");
    const hasGross = entries.some(entry => entry.attributes.edibleBasis !== "edible");
    if (hasEdible && hasGross) return unavailable("missingConversion");
    if (hasGross) quantity = { ...quantity, basis: "gross" };
  }

  let range: NutritionRange;
  try {
    range = rangeForCandidates(entries, quantity);
  } catch (error) {
    if (error instanceof Error) {
      switch (error.message) {
        case "量纲不匹配": return unavailable("incompatibleDimension");
        case "缺少可食部换算": return unavailable("missingConversion");
        case "缺少候选食材": return unavailable("noCandidates");
      }
    }
    throw error;
  }

  const exact = coreKeys.every(key => range[key].min === range[key].max);
  const needsEvidence = reference ? item.localFoodMatch !== undefined : automaticMethod === null;
  const evidence: LocalFoodMatchEvidence | null = needsEvidence ? {
    version: 1,
    catalogSnapshot: localFoodCatalogSnapshot.version,
    query: (savedEntry && item.localFoodMatch?.query) || item.name,
    answers,
    candidateIds: entries.map(entry => entry.id),
    quantity,
    range,
  } : null;
  if (automaticMethod) {
    reference = referenceForEntry(entries[0], quantity, automaticMethod);
  } else if (!reference && answers.length && entries.length === 1) {
    const confirmed = referenceForEntry(entries[0], quantity, "manual");
    if (confirmed.portionConfirmed) reference = confirmed;
  }

  return { status: "ready", confidence, exact, range, clarification, answers, candidateNames, evidence, reference };
}
