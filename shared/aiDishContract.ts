export type AiDishRequest = { text: string };
export type AiDishNutrition = { energy: number | null; protein: number | null; fat: number | null; carbs: number | null; fiber: number | null };
export type AiDishIngredient = {
  name: string; amount: number | null; unit: 'g' | 'ml' | 'piece';
  preparation: string; quantityBasis: 'provided' | 'estimated' | 'unknown'; reason: string;
  estimatedPer100g?: AiDishNutrition; nutritionReason?: string;
};
export type AiDishSuggestion = { version: 1; dishName: string; summary: string; ingredients: AiDishIngredient[]; questions: string[] };
export type AiDishResponse = { suggestion: AiDishSuggestion; provider: string; model: string };
export type AiStatus = { configured: boolean };
// Shared, dependency-free wire contract for Node and the browser.
export class AiDishContractError extends Error {
  constructor() {
    super('菜品建议数据格式无效');
    this.name = 'AiDishContractError';
  }
}

function invalid(): never { throw new AiDishContractError(); };
function object(value: unknown, required: string[], optional: string[] = []): asserts value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).some((key) => !required.includes(key) && !optional.includes(key)) ||
      required.some((key) => !Object.hasOwn(value, key))) invalid();
  return;
}
function text(value: unknown, max: number, allowEmpty = false) {
  if (typeof value !== 'string' || value.length > max || (!allowEmpty && !value.trim())) invalid();
  return value.trim();
}
function nullableNumber(value: unknown, max: number) {
  if (value !== null && (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > max)) invalid();
  return value;
}

export function parseAiDishRequest(value: unknown): AiDishRequest {
  object(value, ['text']);
  return { text: text(value.text, 1000) };
}

function parseNutrition(value: unknown): AiDishNutrition {
  object(value, ['energy', 'protein', 'fat', 'carbs', 'fiber']);
  const result = Object.fromEntries(Object.entries(value).map(([key, number]) => [key, nullableNumber(number, key === 'energy' ? 1000 : 100)])) as AiDishNutrition;
  if (result.fiber !== null && result.carbs !== null && result.fiber > result.carbs) invalid();
  if ([result.protein, result.fat, result.carbs].filter((v) => v !== null).reduce((sum, v) => sum + v, 0) > 100) invalid();
  return result;
}

function parseIngredient(value: unknown): AiDishIngredient {
  object(value, ['name', 'amount', 'unit', 'preparation', 'quantityBasis', 'reason'], ['estimatedPer100g', 'nutritionReason']);
  if (value.unit !== 'g' && value.unit !== 'ml' && value.unit !== 'piece') invalid();
  if (value.quantityBasis !== 'provided' && value.quantityBasis !== 'estimated' && value.quantityBasis !== 'unknown') invalid();
  const amount = nullableNumber(value.amount, 100000);
  if ((value.quantityBasis === 'unknown') !== (amount === null)) invalid();
  const result: AiDishIngredient = {
    name: text(value.name, 100), amount, unit: value.unit,
    preparation: text(value.preparation, 200, true), quantityBasis: value.quantityBasis,
    reason: text(value.reason, 500),
  };
  if (Object.hasOwn(value, 'estimatedPer100g')) {
    result.estimatedPer100g = parseNutrition(value.estimatedPer100g);
    result.nutritionReason = text(value.nutritionReason, 500);
  } else if (Object.hasOwn(value, 'nutritionReason')) invalid();
  return result;
}

export function parseAiDishSuggestion(value: unknown): AiDishSuggestion {
  object(value, ['version', 'dishName', 'summary', 'ingredients', 'questions']);
  if (value.version !== 1 || !Array.isArray(value.ingredients) || value.ingredients.length > 32 ||
      !Array.isArray(value.questions) || value.questions.length > 16 ||
      (value.ingredients.length === 0 && value.questions.length === 0)) invalid();
  return {
    version: 1, dishName: text(value.dishName, 100), summary: text(value.summary, 1000),
    ingredients: value.ingredients.map(parseIngredient), questions: value.questions.map((q) => text(q, 300)),
  };
}

export function parseAiDishResponse(value: unknown): AiDishResponse {
  object(value, ['suggestion', 'provider', 'model']);
  return { suggestion: parseAiDishSuggestion(value.suggestion), provider: text(value.provider, 100), model: text(value.model, 100) };
}

export function parseAiStatus(value: unknown): AiStatus {
  object(value, ['configured']);
  if (typeof value.configured !== 'boolean') invalid();
  return { configured: value.configured };
}
