import { useState } from 'react';
import { expect, test } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { newFoodItem } from './domain/food';
import { newFact } from './domain/defaults';
import { calculateFoodItem } from './domain/foodCalculation';
import { itemDraft, buildItem, patchItemDraft, type ItemDraft } from './components/foodEditorDraft';
import { chooseOption } from '../../test/chooseOption';
import { PackageFoodEditor } from './components/PackageFoodEditor';
import { beginPackageDraft, newPackageDraft } from './components/packageFoodDraft';

function Harness({ initial = newPackageDraft() }: { initial?: ItemDraft }) {
  const [row, setRow] = useState(initial);
  return <PackageFoodEditor row={row} index={0} errorId="" onRemove={() => {}} changeRow={(_, patch) => setRow(current => patchItemDraft(current, patch))} />;
}
function fill(label: string, value: string) { fireEvent.change(screen.getByLabelText(label), { target: { value } }); }
test('the package preview ignores whitespace and basis selections but shows a typed amount', () => {
  render(<Harness />);
  expect(screen.queryByRole('status')).not.toBeInTheDocument();
  fill('包装食品名称', '   ');
  chooseOption('包装标注基准', 'per100g');
  expect(screen.queryByRole('status')).not.toBeInTheDocument();
  fill('本次食用数量', '0');
  expect(screen.getByRole('status')).toHaveTextContent('本次摄入待补');
  fill('本次食用数量', '');
  expect(screen.queryByRole('status')).not.toBeInTheDocument();
});
test('package entry starts with unknown basis and amount, scales without changing the label', () => {
  render(<Harness />);
  fill('包装食品名称', '酸奶'); fill('包装能量', '80');
  expect(screen.getByText('本次摄入待补')).toBeInTheDocument();
  chooseOption('包装标注基准', 'per100g'); fill('本次食用数量', '50');
  expect(screen.getByText('40 kcal')).toBeInTheDocument();
  fill('本次食用数量', '100'); expect(screen.getByText('80 kcal')).toBeInTheDocument();
  expect(screen.getByLabelText('包装能量')).toHaveValue('80');
  chooseOption('本次食用单位', 'ml'); expect(screen.getByText('本次摄入待补')).toBeInTheDocument();
});
test('extra package nutrients can be added without per-nutrient source or unit decisions', () => {
  render(<Harness />);
  expect(screen.queryByRole('combobox', { name: '包装蛋白质单位' })).not.toBeInTheDocument();
  const disclosure = screen.getByText('更多营养');
  expect(screen.getByRole('combobox', { name: '添加包装营养', hidden: true })).not.toBeVisible();
  fireEvent.click(disclosure);
  chooseOption('添加包装营养', 'vitamin:c');
  fireEvent.click(screen.getByRole('button', { name: '添加营养' }));
  fill('包装维生素 C', '15');
  expect(screen.getByLabelText('包装维生素 C')).toHaveValue('15');
  fireEvent.click(disclosure);
  expect(screen.getByLabelText('包装维生素 C')).not.toBeVisible();
  fireEvent.click(disclosure);
  expect(screen.getByLabelText('包装维生素 C')).toBeVisible();
  expect(screen.getByLabelText('包装维生素 C')).toHaveValue('15');
});
test('package kJ and volume use their own dimensions', () => {
  render(<Harness />); fill('包装食品名称', '饮料'); fill('包装能量', '334.72');
  chooseOption('包装标注基准', 'per100ml'); chooseOption('包装能量单位', 'kJ');
  chooseOption('本次食用单位', 'ml'); fill('本次食用数量', '50');
  expect(screen.getByText('40 kcal')).toBeInTheDocument();
});
test('net content is not an eaten package and half package only counts after an explicit choice', () => {
  render(<Harness />); fill('包装食品名称', '酸奶'); fill('包装能量', '80');
  chooseOption('包装标注基准', 'per100g'); chooseOption('本次食用单位', 'package'); fill('净含量', '200');
  expect(screen.getByText('本次摄入待补')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: '半包' }));
  expect(screen.getByText('80 kcal')).toBeInTheDocument();
  fill('本次食用数量', '0'); expect(screen.getByText('0 kcal')).toBeInTheDocument();
});
test.each([
  ['per100g', 'g'],
  ['per100ml', 'ml'],
] as const)('a %s package label can calculate a serving only after its real %s capacity is entered', (basis, sizeUnit) => {
  render(<Harness />);
  fill('包装食品名称', '分份食品');
  fill('包装能量', '80');
  chooseOption('包装标注基准', basis);
  chooseOption('本次食用单位', 'serving');
  fill('本次食用数量', '2');
  expect(screen.getByText('本次摄入待补')).toBeInTheDocument();
  fill('每份容量', '50');
  if (sizeUnit === 'ml') chooseOption('每份容量单位', 'ml');
  expect(screen.getByText('80 kcal')).toBeInTheDocument();
});
test('a whole-package label uses separate package and serving capacities for serving intake', () => {
  render(<Harness />);
  fill('包装食品名称', '整包标注食品');
  fill('包装能量', '240');
  chooseOption('包装标注基准', 'perPackage');
  chooseOption('本次食用单位', 'serving');
  fill('本次食用数量', '1');
  fill('每份或包容量', '300');
  expect(screen.getByText('本次摄入待补')).toBeInTheDocument();
  fill('每份容量', '100');
  expect(screen.getByText('80 kcal')).toBeInTheDocument();
});
test('servings are not packages and a manual intake stays authoritative', () => {
  const base = newFoodItem('酸奶'); base.manual.energy = { ...newFact('energy'), value: 32, source: 'manual' };
  const initial = beginPackageDraft(itemDraft(base));
  render(<Harness initial={initial} />); fill('包装能量', '80'); chooseOption('包装标注基准', 'perServing');
  chooseOption('本次食用单位', 'package'); fill('本次食用数量', '1');
  expect(screen.getByText('32 kcal')).toBeInTheDocument();
  const disclosure = screen.getByText('本次手动覆盖');
  expect(screen.getByLabelText('热量，千卡')).not.toBeVisible();
  fireEvent.click(disclosure);
  fill('热量，千卡', '42');
  fireEvent.click(disclosure);
  expect(screen.getByText('42 kcal')).toBeInTheDocument();
  fireEvent.click(disclosure);
  expect(screen.getByLabelText('热量，千卡')).toBeVisible();
  expect(screen.getByLabelText('热量，千卡')).toHaveValue('42');
  const built = buildItem({ ...initial, name: '酸奶', amount: '50' }, 0);
  expect(built.manual.energy?.value).toBe(32);
  expect(() => buildItem({ ...initial, name: '酸奶', amount: '8x' }, 0)).toThrow();
});

test('editing a stated portion survives build and preserves the previous fact', () => {
  const item = { ...newFoodItem('米饭'), portionText: '一碗' };
  const row = itemDraft(item);
  const result = buildItem({ ...row, item: { ...row.item, portionText: '半碗' } }, 0);
  expect(result.portionText).toBe('半碗');
  expect(result.history.at(-1)).toMatchObject({ portionText: '一碗' });
});
test('unknown packaging basis is retained without becoming consumed nutrition', () => {
  const item = newFoodItem('酸奶');
  item.label = { basis: { kind: 'unspecified' as never }, nutrients: { energy: { ...newFact('energy'), source: 'label', value: 80 } } };
  expect(calculateFoodItem(item).nutrients.energy.value).toBeNull();
});
test.each([
  ['perServing', 'serving', 2, 160],
  ['perServing', 'package', 1, null],
  ['perPackage', 'package', 0.5, 40],
  ['perPackage', 'serving', 1, null],
] as const)('a %s label with %s intake never borrows an unrelated count', (basis, unit, amount, expected) => {
  const initial = newPackageDraft();
  const row = { ...initial, name: '食品', basis, unit, amount: String(amount), facts: { ...initial.facts, values: { ...initial.facts.values, energy: '80' } } };
  const saved = buildItem(row, 0);
  expect(calculateFoodItem(saved).nutrients.energy.value).toBe(expected);
  expect(calculateFoodItem(buildItem(itemDraft(saved), 0)).nutrients.energy.value).toBe(expected);
});
test('invalid net content remains an editable error instead of silently disappearing', () => {
  const row = newPackageDraft();
  expect(() => buildItem({ ...row, name: '食品', packageSize: '20x', unit: 'package' }, 0)).toThrow('净含量');
  expect(() => buildItem({ ...row, name: '食品', packageSize: '0', unit: 'package' }, 0)).toThrow('净含量');
});
test('entering packaging preserves a consumed annotation as an independent manual override', () => {
  const item = newFoodItem('食品');
  item.label = { basis: { kind: 'consumed' }, nutrients: { energy: { ...newFact('energy'), value: 64, source: 'label' } } };
  const row = beginPackageDraft(itemDraft(item));
  row.basis = 'per100g'; row.amount = '50'; row.facts.values.energy = '80';
  const saved = buildItem(row, 0);
  expect(saved.label?.nutrients.energy?.value).toBe(80);
  expect(saved.manual.energy?.value).toBe(64);
  expect(calculateFoodItem(saved).nutrients.energy.value).toBe(64);
  expect(item.label.basis.kind).toBe('consumed');
});
test('existing and unsaved manual overlays take priority when entering a consumed label as package', () => {
  const item = newFoodItem('酸奶');
  item.label = { basis: { kind: 'consumed' }, nutrients: {
    energy: { ...newFact('energy'), value: 100, source: 'label' },
    protein: { ...newFact('protein'), value: 8, source: 'label' },
  } };
  item.manual.energy = { ...newFact('energy'), value: 30, source: 'manual' };
  const row = itemDraft(item);
  expect(buildItem(beginPackageDraft(row), 0).manual.energy?.value).toBe(30);
  row.manualFacts!.values.energy = '42';
  const saved = buildItem(beginPackageDraft(row), 0);
  expect(saved.manual.energy?.value).toBe(42);
  expect(saved.manual.protein?.value).toBe(8);
  expect(saved.label?.nutrients.energy).toBeUndefined();
});
test('a dimensional annotation entered before saving survives switching to packaging', () => {
  const row = itemDraft(newFoodItem('酸奶'));
  row.basis = 'per100g'; row.amount = '50'; row.facts.values.energy = '80';
  const converted = beginPackageDraft(row);
  expect(converted.basis).toBe('per100g');
  expect(converted.facts.values.energy).toBe('80');
  expect(calculateFoodItem(buildItem(converted, 0)).nutrients.energy.value).toBe(40);
});
test('cleared consumed facts and overlays cannot revive the previous intake after switching', () => {
  const item = newFoodItem('酸奶');
  item.label = { basis: { kind: 'consumed' }, nutrients: { energy: { ...newFact('energy'), value: 100, source: 'label' } } };
  item.manual.energy = { ...newFact('energy'), value: 30, source: 'manual' };
  const row = itemDraft(item);
  row.facts.values.energy = ''; row.manualFacts!.values.energy = '';
  const converted = beginPackageDraft(row);
  converted.basis = 'per100g'; converted.amount = '50'; converted.facts.values.energy = '80';
  const saved = buildItem(converted, 0);
  expect(calculateFoodItem(saved).nutrients.energy.value).toBe(40);
  expect(saved.manual.energy?.value).toBeNull();
  expect(item.label.nutrients.energy?.value).toBe(100);
});
