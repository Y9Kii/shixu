import { expect, test } from 'vitest';
import { newFoodItem } from './food';
import { newFact } from './defaults';
import { calculateFoodItem } from './foodCalculation';
import { itemDraft, buildItem } from '../components/foodEditorDraft';

test('an unspecified package basis preserves its label but cannot become consumed energy', () => {
  const item = newFoodItem('酸奶');
  item.quantity = { amount: 50, unit: 'g' };
  item.label = { basis: { kind: 'unspecified' as never }, nutrients: {
    energy: { ...newFact('energy'), value: 80, source: 'label' },
  } };
  const restored = buildItem(itemDraft(item), 0);
  expect(restored.label?.nutrients.energy?.value).toBe(80);
  expect(calculateFoodItem(restored).nutrients.energy.value).toBeNull();
  restored.manual.energy = { ...newFact('energy'), value: 32, source: 'manual' };
  expect(calculateFoodItem(restored).nutrients.energy.value).toBe(32);
});
