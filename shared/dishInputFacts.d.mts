import type { AiDishSuggestion } from './aiDishContract.mjs';
export function reconcileInputFacts(suggestion: AiDishSuggestion, text: string): AiDishSuggestion;
export function dishIngredientFacts(name: string, text: string): {
  quantity: { amount: number; unit: 'g' | 'ml' | 'piece'; approximate: boolean } | null;
  conflict: boolean;
  weighing: 'raw' | 'cooked' | 'default-raw' | 'conflict';
};
export function reconcileDishRecordingFacts(suggestion: AiDishSuggestion, text: string): AiDishSuggestion;
