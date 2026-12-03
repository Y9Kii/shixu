import userEvent from "@testing-library/user-event";
import { chooseRecordingMode } from "../../test/chooseRecordingMode";
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { FoodMealEditor } from './components/FoodMealEditor';
import { newMealInput, newFact } from './domain/defaults';
import { newFoodItem } from './domain/food';
import { newRecipe } from './domain/recipe';
import type { AiDishResponse } from '../../services/ai/dishClient';
import type { MealInput } from './domain/types';
import { memoryStorage } from '../../test/fixtures';
import { createLocalRepository } from './data/localRepository';
import { createLocalPersonalFoodRepository } from './data/localPersonalFoodRepository';
import { MealList } from './components/MealList';
import { sumDay } from './domain/sumDay';
import { LoggedRecipeDetails } from './components/LoggedRecipeDetails';
import { applyDishSuggestion } from './domain/dishSuggestion';
import { buildItem, itemDraft } from './components/foodEditorDraft';
const candidate: AiDishResponse = { provider: 'synthetic', model: 'test-model', suggestion: { version: 1, dishName: '辣椒炒肉', summary: '以本次食用份为情景，假设油10g，份量未知需核对', ingredients: [{ name: '青甜椒', amount: 100, unit: 'g', preparation: '生原料', quantityBasis: 'estimated', reason: '假设本份原料100g' }, { name: '肉', amount: null, unit: 'g', preparation: '生原料', quantityBasis: 'unknown', reason: '部位和重量未说明' }], questions: ['实际油量是多少？'] } };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
afterEach(() => vi.unstubAllGlobals());
async function startQuickDish() {
  await chooseRecordingMode(userEvent.setup(), '整道菜');
  fireEvent.click(screen.getByRole('button', { name: /按菜名估算/ }));
  fireEvent.change(screen.getByLabelText('食物名称'), { target: { value: '辣椒炒肉' } });
  fireEvent.change(screen.getByLabelText(/^(食用数量|这份成品重量)$/), { target: { value: '250' } });
}

// A mixed historical meal still supports original text and reorganization.
function mixedInput(): MealInput {
  const packaged = newFoodItem('酸奶');
  packaged.label = { entryMode: 'package', basis: { kind: 'unspecified' }, nutrients: {} };
  return { ...newMealInput('2026-10-29'), rawText: '250g辣椒炒肉', items: [
    { ...newFoodItem('辣椒炒肉'), rawText: '250g辣椒炒肉', quantity: { amount: 250, unit: 'g' } }, packaged,
  ] };
}
async function setup(seed?: MealInput) {
  const save = vi.fn(async (_input: MealInput) => {});
  const view = render(<FoodMealEditor date="2026-10-29" seed={seed} onDirty={() => {}} onSave={save} onCancel={() => {}} />);
  if (!seed) await startQuickDish();
  return { save, ...view };
}
function boundary(response: Promise<Response> | Response = json(candidate)) {
  const requests: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (path: string, init?: RequestInit) => { if (path.endsWith('ai-status')) return json({ configured: true }); requests.push(String(init?.body)); return (await response).clone(); }));
  return requests;
}
it('shows only the dish path choices and flow header before starting the editor', async () => {
  const user = userEvent.setup();
  const onDirty = vi.fn();
  render(<FoodMealEditor date="2026-10-29" onDirty={onDirty} onSave={async () => {}} onCancel={() => {}} />);
  await chooseRecordingMode(user, '整道菜');

  expect(screen.getByRole('heading', { name: '整道菜' })).toBeVisible();
  expect(screen.getByRole('button', { name: '返回记录方式' })).toBeVisible();
  expect(screen.queryByLabelText(/用餐日期/)).not.toBeInTheDocument();
  expect(screen.queryByTestId('meal-preview')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '整餐标注' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '确认记录' })).not.toBeInTheDocument();
  expect(screen.queryByLabelText('食物名称')).not.toBeInTheDocument();
  expect(screen.queryByLabelText('菜名')).not.toBeInTheDocument();
  expect(onDirty).not.toHaveBeenCalled();

  await user.click(screen.getByRole('button', { name: /按菜名估算/ }));
  expect(screen.getByLabelText('食物名称')).toHaveValue('');
  expect(screen.getByLabelText(/^(食用数量|这份成品重量)$/)).toBeVisible();
  expect(screen.getByRole('button', { name: '拆分食材' })).toBeDisabled();
  expect(onDirty).toHaveBeenCalledOnce();
});

it('splits a ready dish into a review whose primary action opens its missing reference', async () => {
  const { save } = await setup();
  const name = '鸡胸肉炒杏鲍菇';
  const ingredients = ['鸡胸肉', '杏鲍菇', '花生油'].map(name => ({
    name, amount: null, unit: 'g', preparation: '生原料', quantityBasis: 'unknown', reason: '核对用量',
  }));
  const requests = boundary(json({ ...candidate, suggestion: { ...candidate.suggestion, dishName: name, questions: [], ingredients } }));
  fireEvent.change(screen.getByLabelText('食物名称'), { target: { value: name } });
  fireEvent.change(screen.getByLabelText(/^(食用数量|这份成品重量)$/), { target: { value: '200' } });
  fireEvent.change(screen.getByLabelText('特殊菜名/做法'), { target: { value: '鸡胸肉120g，杏鲍菇80g，花生油8g' } });
  fireEvent.click(screen.getByRole('button', { name: '拆分食材' }));
  expect(screen.getByRole('button', { name: '正在拆分…' })).toBeDisabled();
  await screen.findByRole('button', { name: '补全鸡胸肉' });
  expect(requests).toHaveLength(1);
  expect(screen.getByText('本次食用 200 克')).toBeVisible();
  expect(screen.getByText('这项还没算进去')).toBeVisible();
  expect(screen.getByText('已计入 2 / 3 项 · 约 100 千卡')).toBeVisible();
  expect(screen.getByText('含杏鲍菇、花生油')).toBeVisible();
  expect(screen.getByText('原料合计').closest('p')).toHaveTextContent(/原料合计\s*208\s*克/);
  expect(screen.getByRole('combobox', { name: '营养参考来源' })).toHaveTextContent('选择对应食物');
  expect(screen.getByRole('button', { name: '存为待补记录' })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: '返回整道菜方式' }));
  fireEvent.click(screen.getByRole('button', { name: /按菜名估算/ }));
  fireEvent.click(screen.getByRole('button', { name: '补全鸡胸肉' }));
  const options = within(screen.getByRole('listbox', { name: '营养参考来源' }));
  fireEvent.click(options.getByRole('option', { name: /去皮鸡胸肉/ }));
  expect(screen.getByText('这份餐的估算热量')).toBeVisible();
  expect(screen.getByTestId('meal-preview')).toHaveTextContent('约 241 千卡');
  expect(screen.queryByText('这项还没算进去')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /^(确认记录|存为待补记录)$/ }));
  await waitFor(() => expect(save).toHaveBeenCalledOnce());
});

it('returns from a dish editor to its path choices and can switch paths after confirmation', async () => {
  const user = userEvent.setup();
  render(<FoodMealEditor date="2026-10-29" onDirty={() => {}} onSave={async () => {}} onCancel={() => {}} />);
  await chooseRecordingMode(user, '整道菜');
  await user.click(screen.getByRole('button', { name: /按菜名估算/ }));
  fireEvent.change(screen.getByLabelText('食物名称'), { target: { value: '番茄炒蛋' } });

  await user.click(screen.getByRole('button', { name: '返回整道菜方式' }));
  expect(screen.getByRole('button', { name: /按菜名估算/ })).toBeVisible();
  expect(screen.getByRole('button', { name: /按食物详细计算/ })).toBeVisible();
  expect(screen.queryByRole('heading', { name: '这餐怎么记？' })).not.toBeInTheDocument();

  await user.click(screen.getByRole('button', { name: /按菜名估算/ }));
  expect(screen.getByLabelText('食物名称')).toHaveValue('番茄炒蛋');
  await user.click(screen.getByRole('button', { name: '返回整道菜方式' }));
  await user.click(screen.getByRole('button', { name: /按食物详细计算/ }));

  let dialog = screen.getByRole('dialog', { name: '切换整道菜记录方式？' });
  await user.click(within(dialog).getByRole('button', { name: '保留当前方式' }));
  expect(screen.getByRole('button', { name: /按菜名估算/ })).toBeVisible();
  await user.click(screen.getByRole('button', { name: /按菜名估算/ }));
  expect(screen.getByLabelText('食物名称')).toHaveValue('番茄炒蛋');

  await user.click(screen.getByRole('button', { name: '返回整道菜方式' }));
  await user.click(screen.getByRole('button', { name: /按食物详细计算/ }));
  dialog = screen.getByRole('dialog', { name: '切换整道菜记录方式？' });
  await user.click(within(dialog).getByRole('button', { name: '改用所选方式' }));
  expect(screen.getByRole('textbox', { name: '菜名' })).toBeVisible();
  expect(screen.getByLabelText('食物名称')).toHaveValue('待命名原料');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

it('also confirms before replacing an ingredient-based dish with a name estimate', async () => {
  const user = userEvent.setup();
  render(<FoodMealEditor date="2026-10-29" onDirty={() => {}} onSave={async () => {}} onCancel={() => {}} />);
  await chooseRecordingMode(user, '整道菜');
  await user.click(screen.getByRole('button', { name: /按食物详细计算/ }));
  fireEvent.change(screen.getByRole('textbox', { name: '菜名' }), { target: { value: '自制炖菜' } });

  await user.click(screen.getByRole('button', { name: '返回整道菜方式' }));
  await user.click(screen.getByRole('button', { name: /按菜名估算/ }));
  const dialog = screen.getByRole('dialog', { name: '切换整道菜记录方式？' });
  await user.click(within(dialog).getByRole('button', { name: '改用所选方式' }));

  expect(screen.queryByRole('textbox', { name: '菜名' })).not.toBeInTheDocument();
  expect(screen.getByLabelText('食物名称')).toHaveValue('');
});

it('aborts the pending inline split on Escape', async () => {
  const user = userEvent.setup();
  let signal: AbortSignal | null | undefined;
  vi.stubGlobal('fetch', vi.fn(async (path: string, init?: RequestInit) => {
    if (path.endsWith('ai-status')) return json({ configured: true });
    signal = init?.signal;
    return new Promise<Response>((_, reject) => {
      signal?.addEventListener('abort', () => reject(signal?.reason), { once: true });
    });
  }));
  render(<div className="app-frame" data-theme="dark"><FoodMealEditor date="2026-10-29" onDirty={() => {}} onSave={async () => {}} onCancel={() => {}} /></div>);
  await startQuickDish();
  const trigger = screen.getByRole('button', { name: /^(拆分食材|AI 辅助拆菜)$/ });
  await user.click(trigger);
  expect(screen.getByRole('button', { name: '正在拆分…' })).toBeDisabled();
  await waitFor(() => expect(signal?.aborted).toBe(false));
  await user.keyboard('{Escape}');
  expect(signal?.aborted).toBe(true);
  expect(trigger).toHaveTextContent('拆分食材');
  expect(trigger).toBeEnabled();
});

it.each(['estimated', 'provided'] as const)('keeps stale %s quantity unknown in the unadopted preview', async quantityBasis => {
  boundary(json({ ...candidate, suggestion: { ...candidate.suggestion, ingredients: [{ ...candidate.suggestion.ingredients[0], amount: 150, quantityBasis }] } }));
  await setup();
  fireEvent.click(screen.getByRole('button', { name: /^(拆分食材|AI 辅助拆菜)$/ }));
  const dialog = await screen.findByRole('dialog');
  const row = (await within(dialog).findAllByRole('listitem'))[0];
  expect(row).toHaveTextContent('未知 g · 份量待补');
  expect(row).not.toHaveTextContent('150 g');
  expect(within(dialog).getByRole('region', { name: '本菜候选 · 本人份额' })).toHaveTextContent('热量待补充');
  fireEvent.click(within(row).getByText('查看假设与依据'));
  expect(row).toHaveTextContent('热量 20 kcal'); // A per-100g catalog fact is still a reference, not a consumed amount.
});

it('shows the approximate source and adopts the same numeric amount and default basis', async () => {
  boundary();
  const { save } = await setup();
  fireEvent.change(screen.getByLabelText('特殊菜名/做法'), { target: { value: '青甜椒约200g' } });
  fireEvent.click(screen.getByRole('button', { name: /^(拆分食材|AI 辅助拆菜)$/ }));
  const dialog = await screen.findByRole('dialog', { name: '核对整道菜' });
  expect(await within(dialog).findByText('约 200 g · 默认按生重')).toBeVisible();
  fireEvent.click(within(dialog).getByRole('button', { name: '采用食材候选' }));
  fireEvent.click(screen.getByRole('button', { name: /^(确认记录|存为待补记录)$/ }));
  await waitFor(() => expect(save).toHaveBeenCalledOnce());
  const parent = save.mock.calls[0][0].items![0];
  expect(parent.preparation?.userDescription?.text).toBe('青甜椒约200g');
  expect(parent.recipe?.ingredients[0].quantity).toEqual({ amount: 200, unit: 'g' });
});

it('asks about bare tofu pudding without a request and preserves the dish draft', async () => {
  const requests = boundary();
  await setup();
  fireEvent.change(screen.getByLabelText('食物名称'), { target: { value: '豆腐脑' } });
  fireEvent.click(screen.getByRole('button', { name: /^(拆分食材|AI 辅助拆菜)$/ }));
  const dialog = screen.getByRole('dialog', { name: '核对整道菜' });
  expect(within(dialog).getByText(/甜口还是咸口/)).toBeVisible();
  expect(within(dialog).getByRole('button', { name: '采用食材候选' })).toBeDisabled();
  expect(requests).toEqual([]);
  fireEvent.click(within(dialog).getByRole('button', { name: '取消' }));
  expect(screen.getByLabelText('食物名称')).toHaveValue('豆腐脑');
});

it('asks the main ingredient of an unspecified curry before sending anything', async () => {
  const requests = boundary();
  await setup();
  fireEvent.change(screen.getByLabelText('食物名称'), { target: { value: '咖喱' } });
  fireEvent.change(screen.getByLabelText('特殊菜名/做法'), { target: { value: '咖喱，不知道主料是什么' } });
  fireEvent.click(screen.getByRole('button', { name: /^(拆分食材|AI 辅助拆菜)$/ }));
  const dialog = within(screen.getByRole('dialog', { name: '核对整道菜' }));
  expect(dialog.getByText(/主料是什么？/)).toBeVisible();
  expect(dialog.getByRole('button', { name: '采用食材候选' })).toBeDisabled();
  expect(requests).toEqual([]);
});

it('opens manual ingredients on an AI error and saves the existing dish and quantities', async () => {
  boundary(json({ error: { code: 'invalid_response', message: '格式异常' } }, 502));
  const { save } = await setup();
  fireEvent.change(screen.getByLabelText('食物名称'), { target: { value: '可乐鸡翅' } });
  const description = '翅中2个，可乐100mL，没放油';
  fireEvent.change(screen.getByLabelText('特殊菜名/做法'), { target: { value: description } });
  fireEvent.click(screen.getByRole('button', { name: /^(拆分食材|AI 辅助拆菜)$/ }));
  const dialog = within(await screen.findByRole('dialog', { name: '核对整道菜' }));
  expect(await dialog.findByRole('alert')).toHaveTextContent('格式无效');
  fireEvent.click(dialog.getByRole('button', { name: '手动录入配料' }));
  expect(screen.getByLabelText('菜名')).toHaveValue('可乐鸡翅');
  const bulk = screen.getByLabelText('快速输入配料');
  expect(bulk.closest('details')).toHaveAttribute('open');
  expect(bulk).toHaveValue('翅中2个、可乐100mL');
  fireEvent.click(screen.getByRole('button', { name: '整理配料' }));
  fireEvent.click(screen.getByRole('button', { name: /^(确认记录|存为待补记录)$/ }));
  await waitFor(() => expect(save).toHaveBeenCalledOnce());
  const dish = save.mock.calls[0][0].items![0];
  expect(dish.quantity).toEqual({ amount: 250, unit: 'g' });
  expect(dish.preparation?.userDescription?.text).toBe(description);
  expect(dish.recipe?.ingredients.map(item => [item.name, item.quantity.amount, item.quantity.unit])).toEqual([
    ['翅中', 2, 'piece'], ['可乐', 100, 'ml'],
  ]);
});

it('opens the existing recipe on timeout without replacing ingredients, portions or typed text', async () => {
  boundary(json({ error: { code: 'timeout', message: '超时' } }, 504));
  const dish = newFoodItem('自制炖菜');
  dish.recipe = { portion: { kind: 'fraction', amount: 1, total: 2 }, ingredients: [
    { ...newFoodItem('胡萝卜'), quantity: { amount: 70, unit: 'g' } },
  ] };
  const { save } = await setup({ ...newMealInput('2026-10-29'), items: [dish] });
  fireEvent.change(screen.getByLabelText('快速输入配料'), { target: { value: '莲藕90g' } });
  fireEvent.click(screen.getByRole('button', { name: /^(拆分食材|AI 辅助拆菜)$/ }));
  const dialog = within(screen.getByRole('dialog', { name: '核对整道菜' }));
  await dialog.findByRole('alert');
  fireEvent.click(dialog.getByRole('button', { name: '手动录入配料' }));
  expect(screen.getByLabelText('快速输入配料')).toHaveValue('莲藕90g');
  expect(screen.getByLabelText('快速输入配料').closest('details')).toHaveAttribute('open');
  fireEvent.click(screen.getByRole('button', { name: /^(确认记录|存为待补记录)$/ }));
  await waitFor(() => expect(save).toHaveBeenCalledOnce());
  expect(save.mock.calls[0][0].items![0].recipe).toMatchObject({
    portion: { kind: 'fraction', amount: 1, total: 2 },
    ingredients: [{ name: '胡萝卜', quantity: { amount: 70, unit: 'g' } }],
  });
});
it('requests only on explicit action, previews then applies one editable dish with original quantity and facts', async () => {
  const requests = boundary(); const { save } = await setup();
  expect(requests).toHaveLength(0);
  fireEvent.click(screen.getByRole('button', { name: /^(拆分食材|AI 辅助拆菜)$/ }));
  expect(screen.getByRole('button', { name: '正在拆分…' })).toBeDisabled();
  const dialog = await screen.findByRole('dialog', { name: '核对整道菜' });
  expect(await within(dialog).findByText('青甜椒')).toBeVisible();
  expect(requests[0]).toContain('250');
  expect(within(dialog).getByText(/实际油量/)).toBeVisible();
  fireEvent.click(within(dialog).getByRole('button', { name: '采用食材候选' }));
  expect(screen.getByLabelText('菜名')).toHaveValue('辣椒炒肉');
  expect(screen.getAllByLabelText('食物名称')).toHaveLength(2);
  expect(screen.getByRole('heading', { name: '辣椒炒肉' }).closest('header')).toHaveFocus();
  expect(screen.getAllByText('份量待填写')[0]).toBeVisible();
  fireEvent.change(screen.getAllByLabelText('食用数量')[0], { target: { value: '70' } });
  fireEvent.click(screen.getByRole('button', { name: /^(确认记录|存为待补记录)$/ }));
  await waitFor(() => expect(save).toHaveBeenCalled());
  const input = save.mock.calls[0][0] as unknown as MealInput;
  expect(input.items).toHaveLength(1);
  expect(input.items![0].quantity.amount).toBe(250);
  expect(input.items![0].recipe!.ingredients[0].quantity.amount).toBe(70);
  expect(input.items![0].recipe!.ingredients[0].preparation!.note).toContain('初始候选 未知g');
});
it('previews exact database facts but ignores provider nutrition before adoption and save', async () => {
  boundary(json({ ...candidate, suggestion: { ...candidate.suggestion, ingredients: [
    { ...candidate.suggestion.ingredients[0], estimatedPer100g: { energy: 900, protein: 90, fat: 1, carbs: 0, fiber: 0 }, nutritionReason: '忽略此模型值，精确数据库优先' },
    { ...candidate.suggestion.ingredients[1], amount: 100, quantityBasis: 'estimated', estimatedPer100g: { energy: 110, protein: 20, fat: 6, carbs: 0, fiber: 0 }, nutritionReason: '假设瘦肉，部位待核对' },
  ] } }));
  const storage = memoryStorage(), repository = createLocalRepository(storage);
  render(<FoodMealEditor date="2026-10-29" onDirty={() => {}} onCancel={() => {}} onSave={async input => { await repository.create(input, 'quality-ui'); }} />);
  await startQuickDish();
  fireEvent.click(screen.getByRole('button', { name: /^(拆分食材|AI 辅助拆菜)$/ }));
  const dialog = await screen.findByRole('dialog');
  await within(dialog).findByRole('button', { name: '采用食材候选' });
  const rows = within(dialog).getAllByRole('listitem');
  expect(rows[0]).toHaveTextContent('热量 20 kcal');
  expect(rows[0]).not.toHaveTextContent('900 kcal');
  expect(rows[1]).toHaveTextContent('热量 —');
  expect(rows[1]).toHaveTextContent('蛋白质 —');
  expect(rows[1]).toHaveTextContent('脂肪 —');
  expect(rows[1]).toHaveTextContent('碳水 —');
  expect(rows[1]).toHaveTextContent('纤维 —');
  fireEvent.click(within(rows[1]).getByText('查看假设与依据'));
  expect(within(rows[1]).getByText(/营养依据待补/)).toBeVisible();
  expect(within(rows[1]).queryByText(/假设瘦肉，部位待核对/)).not.toBeInTheDocument();
  fireEvent.click(within(dialog).getByRole('button', { name: '采用食材候选' }));
  expect(screen.getByTestId('meal-preview')).toHaveTextContent('待补全食材后计算');
  fireEvent.click(screen.getByRole('button', { name: /^(确认记录|存为待补记录)$/ }));
  await waitFor(async () => expect((await repository.load()).records).toHaveLength(1));
  const record = (await createLocalRepository(storage).load()).records[0];
  expect(record.input.items![0].recipe!.ingredients[0].reference?.catalogId).toBe('usda:170427');
  expect(record.input.items![0].recipe!.ingredients[0].quantity.amount).toBeNull();
  expect(record.input.items![0].recipe!.ingredients[1].label).toBeNull();
});
it('keeps entirely unknown provider nutrition out of saved food labels', async () => {
  const dish = applyDishSuggestion(newFoodItem('未知菜'), { ...candidate, suggestion: { ...candidate.suggestion, ingredients: [{ ...candidate.suggestion.ingredients[1], estimatedPer100g: { energy: null, protein: null, fat: null, carbs: null, fiber: null }, nutritionReason: '营养均无依据' }] } });
  expect(dish.recipe!.ingredients[0].label).toBeNull();
  await setup({ ...newMealInput('2026-10-29'), items: [dish] });
  fireEvent.click(screen.getByRole('button', { name: '详情' }));
  expect(screen.getByText('营养依据待补')).toBeVisible();
  expect(screen.queryByText(/营养均无依据/)).not.toBeInTheDocument();
});
it.each(['manual', 'label', 'database'] as const)('uses an explicit %s fact after provider nutrition was ignored', async source => {
  const dish = applyDishSuggestion(newFoodItem('菜'), { ...candidate, suggestion: { ...candidate.suggestion, ingredients: [{ ...candidate.suggestion.ingredients[1], name: '猪里脊', amount: 100, quantityBasis: 'estimated', estimatedPer100g: { energy: 110, protein: 20, fat: 6, carbs: 0, fiber: 0 }, nutritionReason: '假设瘦肉，部位待核对' }] } });
  const child = dish.recipe!.ingredients[0];
  if (source === 'manual') child.manual.energy = { ...newFact('energy'), value: 140, source: 'manual' };
  else if (source === 'label') {
    const draft = itemDraft(child);
    draft.facts.values.energy = '140';
    draft.facts.sources.energy = 'label';
    dish.recipe!.ingredients[0] = buildItem(draft, 0);
  } else {
    child.quantity.amount = 100;
    child.reference = { catalogId: 'usda:168249', preparationConfirmed: true, portionConfirmed: true, gramsPerUnit: null };
  }
  const storage = memoryStorage(), repo = createLocalRepository(storage);
  await repo.create({ ...newMealInput('2026-10-29'), name: '午餐', items: [dish] }, 'corrected');
  const loaded = (await createLocalRepository(storage).load()).records[0];
  expect(loaded.consumed.energy.value).toBe(source === 'database' ? 109 : 140);
  const savedChild = loaded.input.items![0].recipe!.ingredients[0];
  if (source === 'database') expect(savedChild.reference?.catalogId).toBe('usda:168249');
  else if (source === 'label') expect(savedChild.label!.nutrients.energy).toMatchObject({ value: 140, source });
  else expect(savedChild.manual.energy).toMatchObject({ value: 140, source });
  expect(savedChild.label?.nutrients.energy?.history.some(entry => entry.source === 'estimate')).not.toBe(true);
});
it('clears model-claimed provided quantities on adoption and save', async () => {
  boundary(json({ ...candidate, suggestion: { ...candidate.suggestion, ingredients: [{ ...candidate.suggestion.ingredients[0], quantityBasis: 'provided', amount: 150 }] } }));
  const { save } = await setup();
  fireEvent.click(screen.getByRole('button', { name: /^(拆分食材|AI 辅助拆菜)$/ }));
  expect(await screen.findByText(/未知 g · 份量待补/)).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: '采用食材候选' }));
  expect(screen.getAllByText('份量待填写')[0]).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: /^(确认记录|存为待补记录)$/ }));
  await waitFor(() => expect(save).toHaveBeenCalled());
  const parent = save.mock.calls[0][0].items![0];
  expect(parent.quantity.amount).toBe(250);
  expect(parent.recipe!.ingredients[0].quantity.amount).toBeNull();
  expect(parent.recipe!.ingredients[0].preparation!.note).toContain('份量未知');
  expect(parent.recipe!.ingredients[0].preparation!.note).toContain('初始候选 未知g');
});
it.each(['edit', 'back', 'raw', 'reorganize', 'cancel', 'unmount'])('rejects a late response after %s', async action => {
  let resolve!: (r: Response) => void;
  boundary(new Promise(r => { resolve = r; })); const view = await setup(action === 'raw' || action === 'reorganize' ? mixedInput() : undefined);
  fireEvent.click(screen.getByRole('button', { name: /^(拆分食材|AI 辅助拆菜)$/ }));
  await waitFor(() => expect(resolve).toBeTypeOf('function'));
  if (action === 'edit') fireEvent.change(screen.getByLabelText(/^(食用数量|这份成品重量)$/), { target: { value: '300' } });
  if (action === 'back') fireEvent.click(screen.getByRole('button', { name: '返回整道菜方式' }));
  if (action === 'raw') fireEvent.change(screen.getByLabelText('食物与数量'), { target: { value: '其他菜' } });
  if (action === 'reorganize') { fireEvent.click(screen.getByRole('button', { name: '整理食物' })); fireEvent.click(screen.getByRole('button', { name: '替换并重新整理' })); }
  if (action === 'cancel') fireEvent.click(screen.getByRole('button', { name: '取消拆分' }));
  if (action === 'unmount') view.unmount();
  await act(async () => resolve(json(candidate)));
  expect(screen.queryByRole('button', { name: '采用食材候选' })).not.toBeInTheDocument();
  expect(screen.queryByRole('region', { name: '按食材算菜' })).not.toBeInTheDocument();
});
it('shows missing configuration and permits ordinary manual saving', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => json({ configured: false })));
  const { save } = await setup(); fireEvent.click(screen.getByRole('button', { name: /^(拆分食材|AI 辅助拆菜)$/ }));
  expect(await screen.findByRole('alert')).toHaveTextContent('尚未配置');
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '先保存菜名和份量' }));
  await waitFor(() => expect(save).toHaveBeenCalled());
});
it('offers manual retry after timeout and requires confirmation before replacing existing ingredients', async () => {
  let failed = false;
  vi.stubGlobal('fetch', vi.fn(async (path: string) => { if (path.endsWith('ai-status')) return json({ configured: true }); if (!failed) { failed = true; return json({ error: { code: 'timeout', message: 'timeout' } }, 504); } return json(candidate); }));
  const dish = { ...newFoodItem('辣椒炒肉'), manual: { protein: { ...newFact('protein'), value: 12, source: 'manual' as const } }, recipe: { ...newRecipe(), ingredients: [newFoodItem('原有食材')] } };
  const { save } = await setup({ ...newMealInput('2026-10-29'), items: [dish] });
  fireEvent.click(screen.getByRole('button', { name: /^(拆分食材|AI 辅助拆菜)$/ }));
  expect(await screen.findByRole('alert')).toHaveTextContent('超时');
  fireEvent.click(screen.getByRole('button', { name: '重试' }));
  fireEvent.click(await screen.findByRole('button', { name: '采用食材候选' }));
  expect(screen.getByRole('dialog', { name: '替换当前配料？' })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: '替换配料' }));
  expect(screen.getAllByLabelText('食物名称')[0]).toHaveValue('青甜椒');
  fireEvent.click(screen.getByRole('button', { name: /^(确认记录|存为待补记录)$/ }));
  await waitFor(() => expect(save).toHaveBeenCalled());
  expect(save.mock.calls[0][0].items![0].manual.protein?.value).toBe(12);
});
it('keeps local templates available before optional AI and cannot apply an empty clarification', async () => {
  boundary(json({ ...candidate, suggestion: { ...candidate.suggestion, ingredients: [], questions: ['请说明菜名和份量'] } }));
  await setup({ ...newMealInput('2026-10-29'), items: [{ ...newFoodItem('番茄炒蛋'), recipe: { ...newRecipe(), ingredients: [newFoodItem('待命名原料')] } }] });
  expect(screen.getByRole('button', { name: '套用食材模板' })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: /^(拆分食材|AI 辅助拆菜)$/ }));
  expect(await screen.findByText('请说明菜名和份量')).toBeVisible();
  expect(screen.getByRole('button', { name: '采用食材候选' })).toBeDisabled();
});
it('persists corrected quantities and provenance, stores as personal food and explicitly reuses the whole meal', async () => {
  boundary(); const storage = memoryStorage(), repository = createLocalRepository(storage), personal = createLocalPersonalFoodRepository(storage);
  const first = render(<FoodMealEditor seed={mixedInput()} date="2026-10-29" onDirty={() => {}} onCancel={() => {}} onSave={async input => { await repository.create(input, 'ai-flow'); }} />);
  fireEvent.click(screen.getByRole('button', { name: '移除包装食品 2' }));
  fireEvent.click(screen.getByRole('button', { name: /^(拆分食材|AI 辅助拆菜)$/ }));
  fireEvent.click(await screen.findByRole('button', { name: '采用食材候选' }));
  fireEvent.change(screen.getAllByLabelText('食用数量')[0], { target: { value: '70' } });
  fireEvent.click(screen.getByRole('button', { name: /^(确认记录|存为待补记录)$/ }));
  await waitFor(async () => expect((await repository.load()).records).toHaveLength(1));
  first.unmount();
  const record = (await createLocalRepository(storage).load()).records[0];
  expect(record.input.items![0].rawText).toBe('250g辣椒炒肉');
  expect(record.input.items![0].recipe!.ingredients[0].preparation!.note).toContain('当前份量已手动修改');
  expect(sumDay([record], '2026-10-29').energy?.knownTotal).toBe(14);
  const saved = render(<MealList records={[record]} personalRepository={personal} onEdit={() => {}} onDelete={() => {}} />);
  fireEvent.click(screen.getByRole('button', { name: `${record.input.name}的更多操作` }));
  fireEvent.click(screen.getByRole('button', { name: /存为常吃/ }));
  fireEvent.change(screen.getByLabelText('常吃名称'), { target: { value: '楼下饭店辣椒炒肉' } });
  fireEvent.click(screen.getByRole('button', { name: '保存常吃' }));
  expect(await screen.findByRole('status')).toHaveTextContent('已存为常吃'); saved.unmount();
  const secondSave = vi.fn(async (_input: MealInput) => {});
  render(<FoodMealEditor date="2026-10-30" personalRepository={createLocalPersonalFoodRepository(storage)} onDirty={() => {}} onCancel={() => {}} onSave={secondSave} />);
  await chooseRecordingMode(userEvent.setup(), '食物与份量');
  fireEvent.click(screen.getByRole('button', { name: '从常吃选择' }));
  fireEvent.click(await screen.findByRole('button', { name: '使用常吃楼下饭店辣椒炒肉' }));
  expect(screen.getByLabelText('菜名')).toHaveValue('辣椒炒肉');
  expect(screen.getAllByLabelText('食用数量')[0]).toHaveValue('70');
  const ingredient = within(screen.getAllByLabelText('食用数量')[0].closest('fieldset')!);
  fireEvent.click(ingredient.getByRole('button', { name: '详情' }));
  fireEvent.click(ingredient.getByText('查看 AI 初始候选依据'));
  expect(ingredient.getByText(/当前份量已手动修改/)).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: /^(确认记录|存为待补记录)$/ }));
  await waitFor(() => expect(secondSave).toHaveBeenCalled());
  expect(secondSave.mock.calls[0][0].date).toBe('2026-10-30');
  expect(secondSave.mock.calls[0][0].items).toHaveLength(1);
});
it('invalidates an already visible preview after a manual edit', async () => {
  boundary(); await setup(); fireEvent.click(screen.getByRole('button', { name: /^(拆分食材|AI 辅助拆菜)$/ }));
  await screen.findByRole('button', { name: '采用食材候选' });
  fireEvent.change(screen.getByLabelText('食物名称'), { target: { value: '' } });
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(screen.getByLabelText('食物名称')).toHaveValue('');
});
it('discloses sending scope before clicking and never feeds generated AI assumptions into another request', async () => {
  const requests = boundary(); await setup();
  expect(screen.getByRole('button', { name: /^(拆分食材|AI 辅助拆菜)$/ })).toHaveAccessibleDescription('仅发送当前菜名、数量、做法与说明');
  expect(requests).toHaveLength(0);
  fireEvent.click(screen.getByRole('button', { name: /^(拆分食材|AI 辅助拆菜)$/ }));
  fireEvent.click(await screen.findByRole('button', { name: '采用食材候选' }));
  fireEvent.click(screen.getByRole('button', { name: /^(拆分食材|AI 辅助拆菜)$/ }));
  await waitFor(() => expect(requests).toHaveLength(2));
  await screen.findByRole('button', { name: '采用食材候选' });
  expect(requests[1]).not.toContain('已有说明（含AI假设，未经本人确认）');
  expect(requests[1]).not.toContain(candidate.suggestion.summary);
  expect(requests[1]).not.toContain('本人说明：');
});
it('does not persist provider nutrient estimates as labels', async () => {
  const dish = applyDishSuggestion(newFoodItem('虚构肉菜'), { ...candidate, suggestion: { ...candidate.suggestion, ingredients: [{ name: '肉', amount: 100, unit: 'g', preparation: '生原料', quantityBasis: 'estimated', reason: '假设本次用肉100g', estimatedPer100g: { energy: 150, protein: 15, fat: 10, carbs: 0, fiber: 0 }, nutritionReason: '部位未知；假设含脂肪' }] } });
  const storage = memoryStorage(), repo = createLocalRepository(storage);
  await repo.create({ ...newMealInput('2026-10-29'), name: '午餐', items: [dish] }, 'saved-estimate');
  const recipe = (await createLocalRepository(storage).load()).records[0].input.items![0].recipe!;
  expect(recipe.ingredients[0].label).toBeNull();
  render(<LoggedRecipeDetails recipe={recipe} />);
  fireEvent.click(screen.getByText('配料与营养依据'));
  expect(screen.queryByText(/AI营养推断基准（估算）/)).not.toBeInTheDocument();
  expect(screen.queryByText(/原始标注基准/)).not.toBeInTheDocument();
  expect(screen.queryByText(/使用已填写标注/)).not.toBeInTheDocument();
  fireEvent.click(screen.getByText('查看 AI 初始候选依据'));
  expect(screen.queryByText(/部位未知；假设含脂肪/)).not.toBeInTheDocument();
});
it('invalidates pending AI when explicitly adopting a personal whole-meal template', async () => {
  let resolve!: (response: Response) => void;
  boundary(new Promise(r => { resolve = r; }));
  const storage = memoryStorage(), personal = createLocalPersonalFoodRepository(storage);
  await personal.create('饭店 A 辣椒炒肉套餐', { ...newMealInput('2026-10-28'), name: '套餐', items: [newFoodItem('另一店辣椒炒肉'), newFoodItem('米饭')] });
  render(<FoodMealEditor date="2026-10-29" personalRepository={personal} onDirty={() => {}} onCancel={() => {}} onSave={async () => {}} />);
  await startQuickDish();
  fireEvent.click(screen.getByRole('button', { name: /^(拆分食材|AI 辅助拆菜)$/ }));
  expect(screen.getByLabelText('食物名称')).toHaveValue('辣椒炒肉');
  fireEvent.click(screen.getByText('补充做法与用量'));
  fireEvent.click(screen.getByRole('button', { name: '从常吃选择' }));
  const favorites = within(screen.getByRole('dialog', { name: '从常吃选择' }));
  fireEvent.click(await favorites.findByRole('button', { name: '使用常吃饭店 A 辣椒炒肉套餐' }));
  fireEvent.click(screen.getByRole('button', { name: '替换为这份常吃' }));
  await act(async () => resolve(json(candidate)));
  expect(screen.queryByRole('button', { name: '采用食材候选' })).not.toBeInTheDocument();
  expect(screen.getAllByLabelText('食物名称').map(node => (node as HTMLInputElement).value)).toEqual(['另一店辣椒炒肉', '米饭']);
});
it('keeps ambiguous pepper nutrition unknown instead of adopting provider estimates', async () => {
  boundary(json({ ...candidate, suggestion: { ...candidate.suggestion, ingredients: ['甜椒', '青椒'].map((name, index) => ({ name, amount: 100, unit: 'g', preparation: '生原料', quantityBasis: 'estimated', reason: '品种未确认', estimatedPer100g: { energy: index ? 66 : 55, protein: index ? 6.5 : 1, fat: 0, carbs: 10, fiber: 1 }, nutritionReason: '颜色和甜辣品种未知，暂用模型估算' })) } }));
  const { save } = await setup();
  fireEvent.click(screen.getByRole('button', { name: /^(拆分食材|AI 辅助拆菜)$/ }));
  const dialog = await screen.findByRole('dialog');
  await within(dialog).findByRole('button', { name: '采用食材候选' });
  expect(within(dialog).queryAllByText(/数据库原料参考/)).toHaveLength(0);
  expect(within(dialog).queryByText(/颜色和甜辣品种未知，暂用模型估算/)).not.toBeInTheDocument();
  fireEvent.click(within(dialog).getByRole('button', { name: '采用食材候选' }));
  expect(screen.getByTestId('meal-preview')).toHaveTextContent('待补全食材后计算');
  fireEvent.click(screen.getByRole('button', { name: /^(确认记录|存为待补记录)$/ }));
  await waitFor(() => expect(save).toHaveBeenCalled());
  const children = save.mock.calls[0][0].items![0].recipe!.ingredients;
  expect(children[0].reference).toBeNull();
  expect(children[0].label).toBeNull();
  expect(children[1].reference).toBeNull();
  expect(children[1].label).toBeNull();
});

it('does not send a previous dish original text or generated assumptions after renaming an adopted recipe', async () => {
  const requests = boundary(); await setup();
  fireEvent.click(screen.getByRole('button', { name: /^(拆分食材|AI 辅助拆菜)$/ }));
  fireEvent.click(await screen.findByRole('button', { name: '采用食材候选' }));
  fireEvent.change(screen.getByLabelText('菜名'), { target: { value: '水煮鲈鱼' } });
  fireEvent.click(screen.getByRole('button', { name: /^(拆分食材|AI 辅助拆菜)$/ }));
  fireEvent.click(screen.getByRole('button', { name: '川式麻辣' }));
  await waitFor(() => expect(requests).toHaveLength(2));
  const text = JSON.parse(requests[1]).text;
  expect(text).toContain('水煮鲈鱼');
  expect(text).not.toContain('辣椒炒肉');
  expect(text).not.toContain(candidate.suggestion.summary);
});

it('uses newly entered current-dish notes after rename and retains their scope through save and reload', async () => {
  const requests = boundary(); const { save, unmount } = await setup(mixedInput());
  fireEvent.click(screen.getByRole('button', { name: '移除包装食品 2' }));
  fireEvent.click(screen.getByRole('button', { name: /^(拆分食材|AI 辅助拆菜)$/ }));
  fireEvent.click(await screen.findByRole('button', { name: '采用食材候选' }));
  fireEvent.change(screen.getByLabelText('菜名'), { target: { value: '水煮鲈鱼' } });
  const preparation = screen.getByText('菜品做法与说明').closest('details')!;
  fireEvent.click(within(preparation).getByText('菜品做法与说明'));
  fireEvent.click(within(preparation).getByText('特殊菜名/做法（选填）'));
  fireEvent.change(within(preparation).getByLabelText('特殊菜名/做法'), { target: { value: '清水煮，鲈鱼片200g、油10g' } });
  fireEvent.click(screen.getByRole('button', { name: /^(拆分食材|AI 辅助拆菜)$/ }));
  await waitFor(() => expect(requests).toHaveLength(2));
  expect(JSON.parse(requests[1]).text).toContain('鲈鱼片200g、油10g');
  expect(JSON.parse(requests[1]).text).not.toContain('辣椒炒肉');
  await screen.findByRole('button', { name: '采用食材候选' });
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '取消' }));
  fireEvent.click(screen.getByRole('button', { name: /^(确认记录|存为待补记录)$/ }));
  await waitFor(() => expect(save).toHaveBeenCalled());
  const input = save.mock.calls[0][0]; unmount();
  await setup(input); fireEvent.click(screen.getByRole('button', { name: /^(拆分食材|AI 辅助拆菜)$/ }));
  await waitFor(() => expect(requests).toHaveLength(3));
  expect(JSON.parse(requests[2]).text).toContain('鲈鱼片200g、油10g');
  expect(JSON.parse(requests[2]).text).not.toContain('辣椒炒肉');
  expect(input.items![0].rawText).toBe('250g辣椒炒肉');
});
