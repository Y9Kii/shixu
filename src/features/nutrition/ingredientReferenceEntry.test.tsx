import { expect, test } from 'vitest';
import { render, screen, within, fireEvent } from '@testing-library/react';
import { FoodMealEditor } from './components/FoodMealEditor';
import { newMealInput } from './domain/defaults';
import { newFoodItem } from './domain/food';
import { completeIngredientReference } from './domain/ingredientNutritionReference';

test('keeps the wing portion assumption visible and lets a user correct its edible grams', () => {
  const wing = completeIngredientReference({ ...newFoodItem('翅中'), quantity: { amount: 2, unit: 'piece' } }, { wingKind: 'mid' });
  render(<FoodMealEditor date="2026-10-30" seed={{ ...newMealInput('2026-10-30'), items: [wing] }} onDirty={() => {}} onCancel={() => {}} onSave={async () => {}} />);
  fireEvent.click(screen.getByRole('button', { name: '修改' }));
  const row = within(screen.getByRole('group', { name: '食物 1' }));
  expect(row.getByText(/25g/, { selector: '.ingredient-reference-hint' })).toBeVisible();
  fireEvent.click(row.getByRole('button', { name: '核对食物依据' }));
  fireEvent.change(row.getByLabelText('每单位可食部克重'), { target: { value: '20' } });
  expect(row.getByText(/20g/, { selector: '.ingredient-reference-hint' })).toBeVisible();
  expect(within(screen.getByRole('region', { name: '本餐营养' })).getByText('76.4 kcal')).toBeVisible();
});
