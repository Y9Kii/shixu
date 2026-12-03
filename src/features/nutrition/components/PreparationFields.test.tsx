import { expect, test } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { PreparationFields } from './PreparationFields';
import { buildItem, itemDraft, patchItemDraft, type ItemDraft } from './foodEditorDraft';
import { newFoodItem, type FoodItem } from '../domain/food';
import { calculateFoodItem } from '../domain/foodCalculation';
import { localFoodCatalogSnapshot } from '../domain/foodCatalog';
import { chooseElementOption } from '../../../test/chooseOption';

function fields(item: FoodItem) {
  let row = itemDraft(item);
  const view = render(<PreparationFields row={row} index={0} changeRow={changeRow} />);
  function changeRow(_index: number, patch: Partial<ItemDraft>) {
    row = patchItemDraft(row, patch);
    view.rerender(<PreparationFields row={row} index={0} changeRow={changeRow} />);
  }
  return { build: () => buildItem(row, 0) };
}

test.each([
  ['沙朗牛排', 'tfda:I0100301', 'fiber', 'structuralZero'],
  ['低筋麵粉', 'tfda:A0320202', 'energy', '生熟未说明'],
] as const)('manual selection of %s retains source transparency after draft rebuild', (name, id, nutrient, explanation) => {
  const item = newFoodItem(name);
  item.quantity = { amount: 100, unit: 'g' };
  const editor = fields(item);
  chooseElementOption(screen.getByLabelText('营养参考来源'), id);
  expect(editor.build().reference).toMatchObject({ catalogId: id, catalogSnapshot: localFoodCatalogSnapshot.version, matchMethod: 'manual' });
  const fact = calculateFoodItem(editor.build()).nutrients[nutrient];
  expect(fact.source).toBe('estimate');
  expect(fact.note).toContain(explanation);
  if (nutrient === 'fiber') expect(fact.note).toContain('非来源实测');
  fireEvent.change(screen.getByLabelText('特殊菜名/做法'), { target: { value: '本人补充说明' } });
  expect(editor.build().reference).toMatchObject({ catalogSnapshot: localFoodCatalogSnapshot.version, matchMethod: 'manual' });
  expect(calculateFoodItem(editor.build()).nutrients[nutrient].note).toContain(explanation);
});

test('selecting another catalog entry replaces old metadata with the current manual selection', () => {
  const item = newFoodItem('猪里脊');
  item.quantity = { amount: 100, unit: 'g' };
  item.reference = { catalogId: 'usda:168249', preparationConfirmed: true, portionConfirmed: true, gramsPerUnit: null, catalogSnapshot: 'previous-snapshot', matchMethod: 'alias' };
  item.preparation = { method: '未说明', note: '', referenceSelection: 'explicit' };
  const editor = fields(item);
  chooseElementOption(screen.getByLabelText('营养参考来源'), 'usda:168312');
  expect(editor.build().reference).toMatchObject({ catalogId: 'usda:168312', catalogSnapshot: localFoodCatalogSnapshot.version, matchMethod: 'manual' });
});

test('opening a historical reference retains its absent metadata and original description', () => {
  const item = newFoodItem('沙朗牛排');
  item.quantity = { amount: 100, unit: 'g' };
  item.reference = { catalogId: 'tfda:I0100301', preparationConfirmed: true, portionConfirmed: true, gramsPerUnit: null };
  const editor = fields(item);
  expect(editor.build().reference?.catalogSnapshot).toBeUndefined();
  expect(editor.build().reference?.matchMethod).toBeUndefined();
  expect(calculateFoodItem(editor.build()).nutrients.fiber.note).toBe(calculateFoodItem(item).nutrients.fiber.note);
});
