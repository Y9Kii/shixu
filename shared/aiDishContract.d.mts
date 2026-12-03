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
export class AiDishContractError extends Error {}
export function parseAiDishRequest(value: unknown): AiDishRequest;
export function parseAiDishSuggestion(value: unknown): AiDishSuggestion;
export function parseAiDishResponse(value: unknown): AiDishResponse;
export function parseAiStatus(value: unknown): AiStatus;
