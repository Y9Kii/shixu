import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { FoodMealEditor } from './components/FoodMealEditor';
import { createLocalRepository } from './data/localRepository';
import { memoryStorage } from '../../test/fixtures';
import { chooseRecordingMode } from '../../test/chooseRecordingMode';
import { chooseElementOption } from '../../test/chooseOption';

afterEach(() => vi.unstubAllGlobals());
async function compose(amount: string) {
  const storage = memoryStorage();
  const repo = createLocalRepository(storage);
  vi.stubGlobal('fetch', vi.fn(async (path: string) => new Response(JSON.stringify(path.endsWith('ai-status')
    ? { configured: true } : { provider: 'synthetic', model: 'offline', suggestion: {
      version: 1, dishName: '鸡胸肉炒杏鲍菇', summary: '核对原料', questions: [],
      ingredients: ['鸡胸肉', '杏鲍菇', '花生油'].map(name => ({ name, amount: null, unit: 'g',
        preparation: '原料', quantityBasis: 'unknown', reason: '按本人输入核对' })),
    } }), { headers: { 'content-type': 'application/json' } })));
  const view = render(<FoodMealEditor date="2026-11-28" onDirty={() => {}} onCancel={() => {}}
    onSave={async (input, id) => { await repo.create(input, id); }} />);
  await chooseRecordingMode(userEvent.setup(), '整道菜');
  fireEvent.click(screen.getByRole('button', { name: /按菜名估算/ }));
  fireEvent.change(screen.getByLabelText('食物名称'), { target: { value: '鸡胸肉炒杏鲍菇' } });
  fireEvent.change(screen.getByLabelText(/^(食用数量|这份成品重量)$/), { target: { value: amount } });
  expect(screen.getByRole('textbox', { name: '这份成品重量' })).toHaveAccessibleName('这份成品重量');
  expect(screen.getByLabelText(/^(食用数量|这份成品重量)$/)).toHaveAccessibleDescription(/成品重量.*热量按原料用量计算.*本人食用比例/);
  fireEvent.click(screen.getByText('补充做法与用量'));
  fireEvent.change(screen.getByLabelText('特殊菜名/做法'), { target: { value: '鸡胸肉120g，杏鲍菇80g，花生油8g' } });
  fireEvent.click(screen.getByRole('button', { name: '拆分食材' }));
  await screen.findByRole('button', { name: '补全鸡胸肉' });
  return { view, storage, repo };
}

it.each(['200', '100'])('records the same personal ingredients at %sg finished weight without scaling by raw weight', async amount => {
  const { storage } = await compose(amount);
  const liveResult = screen.getByTestId('meal-preview');
  chooseElementOption(screen.getByRole('combobox', { name: '营养参考来源' }), 'tfda:I0402402');
  expect(screen.getByTestId('meal-preview')).toBe(liveResult);
  expect(screen.getByRole('heading', { name: '我这份的原料' })).toBeVisible();
  expect(screen.getByTestId('meal-preview')).toHaveTextContent('这份餐的估算热量');
  expect(screen.getByTestId('meal-preview')).toHaveTextContent('约 241 千卡');
  fireEvent.click(screen.getByRole('button', { name: '确认记录' }));
  await waitFor(async () => expect((await createLocalRepository(storage).load()).records).toHaveLength(1));
  const saved = (await createLocalRepository(storage).load()).records[0];
  expect(saved.input.items![0].quantity.amount).toBe(Number(amount));
  expect(saved.consumed.energy.value).toBeCloseTo(240.72, 2);
  expect(saved.input.items![0].recipe!.ingredients.map(item => item.quantity.amount)).toEqual([120, 80, 8]);
});

it('keeps the missing chicken and its amount after partial save, reload and completion', async () => {
  const { storage, repo, view } = await compose('200');
  expect(screen.getByTestId('meal-preview')).toHaveTextContent('已计入 2 / 3 项 · 约 100 千卡');
  fireEvent.click(screen.getByRole('button', { name: '存为待补记录' }));
  await waitFor(async () => expect((await createLocalRepository(storage).load()).records).toHaveLength(1));
  const saved = (await createLocalRepository(storage).load()).records[0];
  expect(saved.consumed.energy.value).toBeCloseTo(100.32, 2);
  expect(saved.consumed.energy.coverage).toBe('partial');
  expect(saved.input.items![0].recipe!.ingredients.map(item => [item.name, item.quantity.amount])).toEqual([
    ['鸡胸肉', 120], ['杏鲍菇', 80], ['花生油', 8],
  ]);
  expect(saved.input.items![0].recipe!.ingredients[0].reference).toBeNull();
  view.unmount();
  render(<FoodMealEditor date="2026-11-28" record={saved} onDirty={() => {}} onCancel={() => {}}
    onSave={async input => { await repo.update(saved.id, input, saved.revision); }} />);
  const chicken = within(screen.getByDisplayValue('鸡胸肉').closest('fieldset')!);
  expect(chicken.getByLabelText('食用数量')).toHaveValue('120');
  chooseElementOption(chicken.getByRole('combobox', { name: '营养参考来源' }), 'tfda:I0402402');
  fireEvent.click(screen.getByRole('button', { name: '确认记录' }));
  await waitFor(async () => expect((await createLocalRepository(storage).load()).records[0].consumed.energy.value).toBeCloseTo(240.72, 2));
});

it('records only the explicitly selected half of the whole-pot ingredients', async () => {
  const { storage } = await compose('100');
  chooseElementOption(screen.getByRole('combobox', { name: '营养参考来源' }), 'tfda:I0402402');
  chooseElementOption(screen.getByLabelText('本人份额'), 'half');
  expect(screen.getByRole('heading', { name: '整锅的原料' })).toBeVisible();
  expect(screen.getByTestId('meal-preview')).toHaveTextContent('这份餐的估算热量');
  expect(screen.getByTestId('meal-preview')).toHaveTextContent('约 120 千卡');
  fireEvent.click(screen.getByRole('button', { name: '确认记录' }));
  await waitFor(async () => expect((await createLocalRepository(storage).load()).records).toHaveLength(1));
  const saved = (await createLocalRepository(storage).load()).records[0];
  expect(saved.consumed.energy.value).toBeCloseTo(120.36, 2);
  expect(saved.input.items![0].recipe!.portion).toEqual({ kind: 'fraction', amount: 1, total: 2 });
});
