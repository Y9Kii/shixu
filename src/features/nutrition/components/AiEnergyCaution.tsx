import type { FoodItem } from '../domain/food';
import { calculateFoodItem } from '../domain/foodCalculation';

const historicalAiEnergyReviewMarker = 'AI热量需核对';

/** Read the persisted review marker; never rerun the new-candidate heuristic here. */
export function AiEnergyCaution({ item }: { item: FoodItem }) {
  const original = item.label?.nutrients.energy;
  if (!original?.note.includes(historicalAiEnergyReviewMarker) || original.value !== null) return null;
  const effective = calculateFoodItem(item).nutrients.energy;
  if (effective.value !== null && effective.energyMethod !== 'general449') return null;
  return <p className="helper">AI热量需核对 · 仅部分能量参考</p>;
}
