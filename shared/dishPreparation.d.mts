import type { AiDishSuggestion } from './aiDishContract.mjs';
export type DishPreparationStyle = 'clear' | 'spicy' | 'unknown' | 'other' | null;
export function isNoAddedOil(text: string): boolean;
export function affirmativePreparationText(text: string): string;
export function dishPreparationPolicy(text: string): { needsClarification: boolean; style: DishPreparationStyle };
export function uncertainFishSuggestion(text: string): AiDishSuggestion | null;
export function dishPreparationFacts(text: string): { title: string; facts: string; method: string; clarification: string };
export function recordingClarification(text: string): AiDishSuggestion | null;
