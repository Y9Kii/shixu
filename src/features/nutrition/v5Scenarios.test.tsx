import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { expect, it } from 'vitest';
import { FoodMealEditor } from './components/FoodMealEditor';
import { createLocalRepository } from './data/localRepository';
import { newFact, newMealInput } from './domain/defaults';
import { newFoodItem, type FoodItem } from './domain/food';
import { newRecipe } from './domain/recipe';
import { memoryStorage } from '../../test/fixtures';
import { chooseElementOption } from '../../test/chooseOption';
import type { MealInput, MealRecord } from './domain/types';

const date = '2026-11-30';
// A known per-100g label makes the expected energy independent of catalog revisions.
function labeled(name: string, amount: number): FoodItem {
  const item = newFoodItem(name);
  item.quantity.amount = amount;
  item.label = { basis: { kind: 'per100g' }, nutrients: {
    energy: { ...newFact('energy'), value: 200, source: 'manual' },
    protein: { ...newFact('protein'), value: 10, source: 'manual' },
    fat: { ...newFact('fat'), value: 5, source: 'manual' },
    carbs: { ...newFact('carbs'), value: 20, source: 'manual' },
    fiber: { ...newFact('fiber'), value: 2, source: 'manual' },
  } };
  return item;
}
function inputFor(ingredients: FoodItem[]): MealInput {
  const name = '家庭试做菜';
  const dish = { ...newFoodItem(name), recipe: { ...newRecipe(), ingredients } };
  return { ...newMealInput(date), name, items: [dish] };
}
function editor(seed: MealInput) {
  const storage = memoryStorage();
  const repo = createLocalRepository(storage);
  const props = { date, onDirty() {}, onCancel() {},
    onSave: async (input: MealInput, id: string) => { await repo.create(input, id); } };
  const view = render(<FoodMealEditor {...props} seed={seed} />);
  return { storage, repo, props, view };
}
function ingredient(name: string) {
  return within(screen.getByDisplayValue(name).closest('fieldset')!);
}
async function savedRecord(storage: ReturnType<typeof memoryStorage>): Promise<MealRecord> {
  await waitFor(async () => expect((await createLocalRepository(storage).load()).records).toHaveLength(1));
  return (await createLocalRepository(storage).load()).records[0];
}

it('saves one ingredient with its long name and decimal weight intact', async () => {
  const name = '手工制作的带皮去骨低温慢煮香草柠檬鸡胸肉配自制酱汁'.repeat(3);
  const { storage } = editor(inputFor([labeled(name, 123.45)]));
  expect(ingredient(name).getByLabelText('食用数量')).toHaveValue('123.45');
  fireEvent.click(screen.getByRole('button', { name: '确认记录' }));
  const saved = await savedRecord(storage);
  expect(saved.input.items![0].recipe!.ingredients[0]).toMatchObject({ name, quantity: { amount: 123.45 } });
  expect(saved.consumed.energy.value).toBeCloseTo(246.9, 6);
});

it('retains all twelve ingredients and a four-digit total through save and reopen', async () => {
  const ingredients = Array.from({ length: 12 }, (_, i) => labeled(`自备原料${i + 1}`, 50.5));
  const { storage, props, view } = editor(inputFor(ingredients));
  for (const item of ingredients) expect(ingredient(item.name).getByLabelText('食用数量')).toHaveValue('50.5');
  expect(screen.getByRole('region', { name: '本菜营养 · 本人份额' })).toHaveTextContent('1,212');
  fireEvent.click(screen.getByRole('button', { name: '确认记录' }));
  const saved = await savedRecord(storage);
  expect(saved.consumed.energy.value).toBe(1212);
  expect(saved.input.items![0].recipe!.ingredients.map(item => [item.id, item.name, item.quantity.amount]))
    .toEqual(ingredients.map(item => [item.id, item.name, 50.5]));
  view.unmount();
  render(<FoodMealEditor {...props} record={saved} />);
  for (const item of ingredients) expect(ingredient(item.name).getByLabelText('食用数量')).toHaveValue('50.5');
});

it('keeps two missing references partial on reopen, then recalculates a completed ingredient after a weight edit', async () => {
  const chicken = { ...newFoodItem('鸡胸肉'), quantity: { amount: 120, unit: 'g' as const } };
  const tofu = { ...newFoodItem('豆腐'), quantity: { amount: 150, unit: 'g' as const } };
  const { storage, props, repo, view } = editor(inputFor([chicken, tofu, labeled('自备配料', 50)]));
  fireEvent.click(screen.getByRole('button', { name: '确认记录' }));
  const saved = await savedRecord(storage);
  expect(saved.consumed.energy).toMatchObject({ value: 100, coverage: 'partial' });
  expect(saved.input.items![0].recipe!.ingredients.slice(0, 2).map(item => item.reference)).toEqual([null, null]);
  view.unmount();
  render(<FoodMealEditor {...props} record={saved}
    onSave={async input => { await repo.update(saved.id, input, saved.revision); }} />);
  expect(ingredient('鸡胸肉').getByLabelText('食用数量')).toHaveValue('120');
  expect(ingredient('豆腐').getByLabelText('食用数量')).toHaveValue('150');
  chooseElementOption(ingredient('鸡胸肉').getByRole('combobox', { name: '营养参考来源' }), 'tfda:I0402402');
  fireEvent.click(ingredient('豆腐').getByRole('button', { name: '补充营养标注' }));
  fireEvent.change(ingredient('豆腐').getByLabelText('热量，千卡'), { target: { value: '90' } });
  fireEvent.change(ingredient('鸡胸肉').getByLabelText('食用数量'), { target: { value: '60.5' } });
  fireEvent.click(screen.getByRole('button', { name: '确认记录' }));
  await waitFor(async () => expect((await repo.load()).records[0].revision).toBe(2));
  const updated = (await createLocalRepository(storage).load()).records[0];
  expect(updated.consumed.energy.value).toBeCloseTo(260.785, 4);
  expect(updated.consumed.energy.coverage).toBe('complete');
  expect(updated.input.items![0].recipe!.ingredients[0].quantity.amount).toBe(60.5);
});

it('rejects negative, overflowing and malformed quantities without saving or displaying NaN', async () => {
  const { storage } = editor(inputFor([labeled('自备原料', 100)]));
  for (const value of ['-1', '1e309', '12.3.4']) {
    fireEvent.change(ingredient('自备原料').getByLabelText('食用数量'), { target: { value } });
    fireEvent.click(screen.getByRole('button', { name: /^(确认记录|存为待补记录)$/ }));
    expect((await createLocalRepository(storage).load()).records).toHaveLength(0);
    expect(screen.getByRole('alert')).toHaveTextContent('非负数字');
    expect(screen.getByRole('region', { name: '本菜营养 · 本人份额' })).not.toHaveTextContent(/NaN|Infinity/);
  }
});
