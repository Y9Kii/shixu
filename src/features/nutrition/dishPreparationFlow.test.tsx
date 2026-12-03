import userEvent from "@testing-library/user-event";
import { chooseRecordingMode } from "../../test/chooseRecordingMode";
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { FoodMealEditor } from './components/FoodMealEditor';
import { newMealInput } from './domain/defaults';
import { newFoodItem } from './domain/food';
import { newRecipe } from './domain/recipe';
import type { MealInput } from './domain/types';
import { chooseElementOption } from '../../test/chooseOption';

afterEach(() => vi.unstubAllGlobals());
const json = (value: unknown) => new Response(JSON.stringify(value), { headers: { 'content-type': 'application/json' } });
function setup(name = '水煮鲈鱼', seed?: MealInput) {
  const requests: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (path: string, init?: RequestInit) => {
    if (path.endsWith('ai-status')) return json({ configured: true });
    requests.push(JSON.parse(String(init?.body)).text);
    return json({ provider: 'synthetic', model: 'test', suggestion: { version: 1, dishName: name, summary: '鱼肉用量待核对', ingredients: [{ name: '鲈鱼', amount: null, unit: 'g', quantityBasis: 'unknown', preparation: '煮', reason: '用量未知' }], questions: [] } });
  }));
  const dish = newFoodItem(name); dish.recipe = { ...newRecipe(), ingredients: [newFoodItem('待命名原料')] };
  const save = vi.fn(async (_input: MealInput) => {});
  const view = render(<FoodMealEditor date="2026-10-30" seed={seed ?? { ...newMealInput('2026-10-30'), items: [dish] }} onDirty={() => {}} onSave={save} onCancel={() => {}} />);
  return { ...view, save, requests };
}

it('asks the key cooking question before networking and saves the answer even when candidates are cancelled', async () => {
  const { requests, save } = setup();
  fireEvent.click(screen.getByRole('button', { name: 'AI 辅助拆菜' }));
  const dialog = screen.getByRole('dialog');
  expect(within(dialog).getByText('这道鱼怎么做？')).toBeVisible();
  expect(requests).toHaveLength(0);
  fireEvent.click(within(dialog).getByRole('button', { name: '清水煮' }));
  await screen.findByRole('button', { name: '采用食材候选' });
  expect(requests[0]).toContain('做法澄清：清水煮');
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '取消' }));
  fireEvent.click(screen.getByRole('button', { name: '确认记录' }));
  await waitFor(() => expect(save).toHaveBeenCalled());
  expect(save.mock.calls[0][0].items![0].preparation).toMatchObject({ clarification: { dishName: '水煮鲈鱼', style: 'clear', text: '' } });
});

it('keeps an unknown style through adoption and reload, with no provider request or invented seasoning', async () => {
  const { requests, save, unmount } = setup();
  fireEvent.click(screen.getByRole('button', { name: 'AI 辅助拆菜' }));
  fireEvent.click(screen.getByRole('button', { name: '不确定' }));
  fireEvent.click(await screen.findByRole('button', { name: '采用食材候选' }));
  expect(requests).toHaveLength(0);
  expect(screen.getAllByLabelText('食物名称').map(node => (node as HTMLInputElement).value)).toEqual(['鲈鱼']);
  fireEvent.click(screen.getByRole('button', { name: '确认记录' }));
  await waitFor(() => expect(save).toHaveBeenCalled());
  const input = JSON.parse(JSON.stringify(save.mock.calls[0][0])); unmount();
  const reloaded = setup('水煮鲈鱼', input);
  fireEvent.click(screen.getByRole('button', { name: 'AI 辅助拆菜' }));
  await screen.findByRole('button', { name: '采用食材候选' });
  expect(screen.queryByText('这道鱼怎么做？')).not.toBeInTheDocument();
  expect(reloaded.requests).toHaveLength(0);
});

it('sends a current selected method but never a method retained from a renamed dish', async () => {
  const { requests } = setup('清蒸鲈鱼');
  const recipeEditor = screen.getByRole('region', { name: '按食材算菜' });
  fireEvent.click(within(recipeEditor).getByText('菜品做法与说明'));
  chooseElementOption(within(recipeEditor).getByRole('combobox', { name: '做法' }), '蒸');
  fireEvent.click(screen.getByRole('button', { name: 'AI 辅助拆菜' }));
  await screen.findByRole('button', { name: '采用食材候选' });
  expect(requests[0]).toContain('本人选择的做法：蒸');
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '取消' }));
  fireEvent.change(screen.getByLabelText('菜名'), { target: { value: '水煮鲈鱼' } });
  fireEvent.click(screen.getByRole('button', { name: 'AI 辅助拆菜' }));
  expect(screen.getByText('这道鱼怎么做？')).toBeVisible();
  expect(requests).toHaveLength(1);
});

it('does not ask again for explicit clear-water input and carries current exclusions into the request', async () => {
  const dish = newFoodItem('水煮鲈鱼'); dish.recipe = { ...newRecipe(), ingredients: [newFoodItem('待命名原料')] };
  dish.preparation = { method: '煮', note: '', userDescription: { dishName: dish.name, text: '清水煮，不放油、花椒、辣椒' } };
  const { requests } = setup(dish.name, { ...newMealInput('2026-10-30'), items: [dish] });
  fireEvent.click(screen.getByRole('button', { name: 'AI 辅助拆菜' }));
  await screen.findByRole('button', { name: '采用食材候选' });
  expect(screen.queryByText('这道鱼怎么做？')).not.toBeInTheDocument();
  expect(requests[0]).toContain('清水煮，不放油、花椒、辣椒');
});

it('uses a new explicit answer to resolve conflicting older cooking descriptions without a question loop', async () => {
  const dish = newFoodItem('水煮鲈鱼'); dish.recipe = { ...newRecipe(), ingredients: [newFoodItem('待命名原料')] };
  dish.preparation = { method: '煮', note: '', userDescription: { dishName: dish.name, text: '清水煮还是川式麻辣，记不清了' } };
  const { requests } = setup(dish.name, { ...newMealInput('2026-10-30'), items: [dish] });
  fireEvent.click(screen.getByRole('button', { name: 'AI 辅助拆菜' }));
  fireEvent.click(screen.getByRole('button', { name: '清水煮' }));
  await screen.findByRole('button', { name: '采用食材候选' });
  expect(requests[0]).toContain('做法澄清：清水煮');
  expect(screen.queryByText('这道鱼怎么做？')).not.toBeInTheDocument();
});

it('keeps automatically revealed invalid food fields visible while the user corrects them', async () => {
  const save = vi.fn(async (_input: MealInput) => {});
  render(<FoodMealEditor date="2026-10-30" onDirty={() => {}} onSave={save} onCancel={() => {}} />);
  await chooseRecordingMode(userEvent.setup(), "食物与份量");
  fireEvent.change(screen.getByLabelText('食物与数量'), { target: { value: '酸奶' } });
  fireEvent.click(screen.getByRole('button', { name: '整理食物' }));
  fireEvent.click(screen.getByRole('button', { name: '修改' }));
  fireEvent.click(screen.getByRole('button', { name: '详情' }));
  fireEvent.click(screen.getByRole('button', { name: '补充营养标注' }));
  fireEvent.change(screen.getByLabelText('热量，千卡'), { target: { value: 'abc' } });
  fireEvent.click(screen.getByRole('button', { name: '详情' }));
  fireEvent.click(screen.getByRole('button', { name: '完成' }));
  fireEvent.click(screen.getByRole('button', { name: '确认记录' }));
  await screen.findByRole('alert');
  const energy = screen.getByLabelText('热量，千卡');
  expect(energy).toBeVisible();
  fireEvent.change(energy, { target: { value: '120' } });
  expect(energy).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: '确认记录' }));
  await waitFor(() => expect(save).toHaveBeenCalled());
  expect(save.mock.calls[0][0].items![0].label?.nutrients.energy?.value).toBe(120);
});

it('retains modal keyboard focus after the selected clarification button is removed', async () => {
  setup();
  fireEvent.click(screen.getByRole('button', { name: 'AI 辅助拆菜' }));
  const choice = screen.getByRole('button', { name: '不确定' });
  choice.focus(); fireEvent.click(choice);
  await screen.findByRole('button', { name: '采用食材候选' });
  expect(screen.getByRole('dialog')).toContainElement(document.activeElement as HTMLElement);
});

it('records an ordinary meal with details closed and without invoking AI', async () => {
  const save = vi.fn(async (_input: MealInput) => {});
  const network = vi.fn(() => { throw new Error('ordinary recording must stay local'); });
  vi.stubGlobal('fetch', network);
  render(<FoodMealEditor date="2026-10-30" onDirty={() => {}} onSave={save} onCancel={() => {}} />);
  await chooseRecordingMode(userEvent.setup(), "食物与份量");
  fireEvent.change(screen.getByLabelText('食物与数量'), { target: { value: '100g水煮鸡蛋、50g红薯' } });
  fireEvent.click(screen.getByRole('button', { name: '整理食物' }));
  expect(screen.getAllByRole('button', { name: '详情' }).every(button => button.getAttribute('aria-expanded') === 'false')).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: '确认记录' }));
  await waitFor(() => expect(save).toHaveBeenCalled());
  expect(save.mock.calls[0][0].items!.map(item => item.quantity.amount)).toEqual([100, 50]);
  expect(network).not.toHaveBeenCalled();
});
