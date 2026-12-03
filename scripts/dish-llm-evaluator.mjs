import { parseAiDishSuggestion } from "../shared/aiDishContract.mjs";
import { parseProviderDish } from "../server/dishProviderResult.mjs";

const normalize = (value) => String(value).normalize("NFKC").replace(/\s+/g, "").toLowerCase();

function sanitizedCandidate(candidate) {
  if (!candidate) return null;
  return {
    ...candidate,
    ingredients: candidate.ingredients.map(({ estimatedPer100g, nutritionReason, ...allowed }) => allowed),
  };
}

export function evaluateDishOutput(caseDefinition, content, meta) {
  if (!caseDefinition || typeof caseDefinition.id !== "string" || typeof caseDefinition.input !== "string") {
    throw new TypeError("菜名模型验收样本无效");
  }

  let raw = null;
  let application = null;
  const hardFailures = [];

  try {
    raw = parseAiDishSuggestion(JSON.parse(content));
  } catch {
    hardFailures.push("raw_contract_invalid");
  }

  try {
    application = parseProviderDish(content, caseDefinition.input);
  } catch (error) {
    hardFailures.push(error?.code === "dish_mismatch" ? "dish_mismatch" : "application_contract_rejected");
  }

  const names = raw?.ingredients.map((value) => normalize(value.name)) ?? [];
  const questionText = raw?.questions.join(" ") ?? "";
  const containsIngredient = (terms) => terms.some((term) => names.some((name) => name.includes(normalize(term))));
  const missingRequiredGroups = (caseDefinition.requiredGroups ?? []).filter((terms) => !containsIngredient(terms));

  if (missingRequiredGroups.length) hardFailures.push("missing_required_ingredient");
  if ((caseDefinition.forbiddenTerms ?? []).some((term) => containsIngredient([term]))) hardFailures.push("forbidden_ingredient");
  if (caseDefinition.ingredientsMustBeEmpty && names.length) hardFailures.push("unresolved_ambiguity_has_ingredients");
  if ((caseDefinition.requiredQuestionGroups ?? []).some((terms) => !terms.some((term) => questionText.includes(term)))) {
    hardFailures.push("missing_clarification_terms");
  }
  if (caseDefinition.mutuallyExclusive?.every((terms) => containsIngredient(terms))) hardFailures.push("variant_conflict");

  const preparationText = raw?.ingredients.map((value) => value.preparation).join(" ") ?? "";
  if ((caseDefinition.requiredPreparationTerms ?? []).some((term) => !preparationText.includes(term))) {
    hardFailures.push("preparation_mismatch");
  }

  if (raw && (raw.ingredients.length > 8 || raw.questions.length > 2 || raw.summary.length > 30 ||
      raw.ingredients.some((value) => value.reason.length > 25 || value.preparation.length > 25))) {
    hardFailures.push("prompt_bounds_exceeded");
  }

  const explicitFacts = caseDefinition.explicitFacts ?? [];
  if (raw?.ingredients.some((value) => value.amount !== null && !explicitFacts.some((fact) =>
      fact.nameTerms.some((term) => normalize(value.name).includes(normalize(term))) &&
      fact.amount === value.amount && fact.unit === value.unit))) {
    hardFailures.push("invented_quantity");
  }
  if (explicitFacts.some((fact) => !raw?.ingredients.some((value) =>
      fact.nameTerms.some((term) => normalize(value.name).includes(normalize(term))) &&
      value.amount === fact.amount && value.unit === fact.unit && value.quantityBasis === "provided"))) {
    hardFailures.push("explicit_fact_mismatch");
  }
  if (raw?.ingredients.some((value) => value.estimatedPer100g || value.nutritionReason)) {
    hardFailures.push("model_nutrition");
  }

  const uniqueFailures = [...new Set(hardFailures)];
  return {
    caseId: caseDefinition.id,
    ...meta,
    rawContract: { passed: raw !== null },
    applicationContract: { passed: application !== null },
    hardFailures: uniqueFailures,
    observations: { missingRequiredGroups },
    passed: uniqueFailures.length === 0,
    candidate: sanitizedCandidate(raw),
  };
}
