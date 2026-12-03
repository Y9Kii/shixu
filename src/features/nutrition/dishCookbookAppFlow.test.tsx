import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { FitnessApp } from '../../app/FitnessApp';
import { memoryStorage } from '../../test/fixtures';
import { chooseElementOption } from '../../test/chooseOption';
import { createLocalRepository } from './data/localRepository';

afterEach(() => vi.unstubAllGlobals());

it('uses the production app entry, saves every pending ingredient and completes the same record on reopening', async () => {
  window.history.replaceState(null, '', '#today');
  vi.stubGlobal('fetch', vi.fn(async (path: string) => new Response(JSON.stringify(path.endsWith('ai-status')
    ? { configured: true } : { provider: 'synthetic', model: 'offline', suggestion: {
      version: 1, dishName: '鸡胸肉炒杏鲍菇', summary: '核对原料', questions: [],
      ingredients: ['鸡胸肉', '杏鲍菇', '花生油'].map(name => ({ name, amount: null, unit: 'g',
        preparation: '原料', quantityBasis: 'unknown', reason: '按本人输入核对' })),
    } }), { headers: { 'content-type': 'application/json' } })));
  const storage = memoryStorage();
  const repository = createLocalRepository(storage);
  const user = userEvent.setup();
  render(<FitnessApp repository={repository} today="2026-12-01" />);
  await user.click(await screen.findByRole('button', { name: '记一餐' }));
  await user.click(screen.getByRole('button', { name: /^整道菜/ }));
  await user.click(screen.getByRole('button', { name: /按菜名估算/ }));
  expect(screen.getByRole('heading', { name: /今天吃了/ })).toBeVisible();
  expect(document.querySelector('.weight-direction-b')).toBeNull();
  fireEvent.change(screen.getByLabelText('食物名称'), { target: { value: '鸡胸肉炒杏鲍菇' } });
  fireEvent.change(screen.getByLabelText('这份成品重量'), { target: { value: '200' } });
  await user.click(screen.getByText('补充做法与用量'));
  fireEvent.change(screen.getByLabelText('特殊菜名/做法'), { target: { value: '鸡胸肉120g，杏鲍菇80g，花生油8g' } });
  await user.click(screen.getByRole('button', { name: '拆分食材' }));
  expect(await screen.findByRole('button', { name: '补全鸡胸肉' })).toBeVisible();
  expect(screen.getByTestId('meal-preview')).toHaveTextContent('已计入 2 / 3 项 · 约 100 千卡');
  await user.click(screen.getByRole('button', { name: '存为待补记录' }));
  await screen.findByText('这一餐已保存，汇总已更新。');
  const saved = (await createLocalRepository(storage).load()).records[0];
  expect(saved.input.items![0].recipe!.ingredients.map(item => [item.name, item.quantity.amount])).toEqual([
    ['鸡胸肉', 120], ['杏鲍菇', 80], ['花生油', 8],
  ]);
  expect(saved.consumed.energy).toMatchObject({ coverage: 'partial', value: 100.32 });
  await user.click(screen.getByRole('button', { name: `${saved.input.name}的更多操作` }));
  await user.click(screen.getByRole('button', { name: '编辑记录' }));
  const chicken = within(screen.getByDisplayValue('鸡胸肉').closest('fieldset')!);
  expect(chicken.getByLabelText('食用数量')).toHaveValue('120');
  chooseElementOption(chicken.getByRole('combobox', { name: '营养参考来源' }), 'tfda:I0402402');
  await user.click(screen.getByRole('button', { name: '确认记录' }));
  await waitFor(async () => {
    const record = (await repository.load()).records[0];
    expect(record.id).toBe(saved.id);
    expect(record.revision).toBe(2);
    expect(record.consumed.energy.value).toBeCloseTo(240.72, 2);
  });
});
