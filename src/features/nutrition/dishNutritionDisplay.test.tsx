import { render, screen, fireEvent, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { FoodMealEditor } from './components/FoodMealEditor';
import { newMealInput, newFact } from './domain/defaults';
import { newFoodItem, type FoodItem } from './domain/food';
import { newRecipe } from './domain/recipe';
import { recipeTemplate } from './domain/recipeTemplates';
import { chooseElementOption } from '../../test/chooseOption';
import { numberText } from './components/DailySummary';
import { completeRecipeReferences } from './domain/ingredientNutritionReference';
import { applyDishSuggestion } from './domain/dishSuggestion';

function reviewDish(name: string, description: string, names: string[]) {
  const draft = newFoodItem(name);
  draft.preparation = { method: '其他', note: '', userDescription: { dishName: name, text: description } };
  const dish = applyDishSuggestion(draft, { provider: 'synthetic', model: 'test', suggestion: {
    version: 1, dishName: name, summary: '按原文核对', questions: [],
    ingredients: names.map(name => ({ name, amount: null, unit: 'g', preparation: '原料', quantityBasis: 'unknown', reason: '按原文' })),
  } });
  const save = vi.fn(async (_input:import('./domain/types').MealInput) => {});
  render(<FoodMealEditor date="2026-10-30" seed={{ ...newMealInput('2026-10-30'), items: [dish] }} onDirty={() => {}} onSave={save} onCancel={() => {}} />);
  return save;
}

it('shows a complete dish total before the ingredient rows and recalculates on an inline quantity edit', () => {
  reviewDish('西兰花炒虾仁', '西兰花180g，虾仁100g，不放油', ['西兰花', '虾仁']);
  const total = screen.getByRole('region', { name: '本菜营养 · 本人份额' });
  const shrimp = screen.getByDisplayValue('虾仁').closest('fieldset')!;
  expect(total.compareDocumentPosition(shrimp) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(total).toHaveTextContent('139.4 kcal');
  expect(total).not.toHaveTextContent('未计入');
  fireEvent.change(within(shrimp).getByLabelText('食用数量'), { target: { value: '50' } });
  expect(total).toHaveTextContent('103.9 kcal');
  chooseElementOption(within(shrimp).getByRole('combobox', { name: '食用单位' }), 'ml');
  expect(total).toHaveTextContent('1 项未计入热量');
  expect(total).toHaveTextContent('68.4 kcal');
});

it('offers a missing chicken reference directly in its row and persists it on save', async () => {
  const save = reviewDish('鸡胸肉炒杏鲍菇', '鸡胸肉120g，杏鲍菇80g，花生油8g', ['鸡胸肉', '杏鲍菇', '花生油']);
  const total = screen.getByRole('region', { name: '本菜营养 · 本人份额' });
  expect(total).toHaveTextContent('1 项未计入热量');
  const chicken = within(screen.getByDisplayValue('鸡胸肉').closest('fieldset')!);
  expect(chicken.getByRole('button', { name: '详情' })).toHaveAttribute('aria-expanded', 'false');
  chooseElementOption(chicken.getByRole('combobox', { name: '营养参考来源' }), 'tfda:I0402402');
  expect(total).not.toHaveTextContent('未计入热量');
  expect(total).toHaveTextContent('240.7 kcal');
  fireEvent.click(screen.getByRole('button', { name: '确认记录' }));
  await vi.waitFor(() => expect(save).toHaveBeenCalledOnce());
  expect(save.mock.calls[0][0].items![0].recipe?.ingredients[0].reference?.catalogId).toBe('tfda:I0402402');
});

it('allows an inline manual annotation for tofu and keeps the remaining nutrient gaps visible', () => {
  reviewDish('番茄炖豆腐', '番茄100g，豆腐150g', ['番茄', '豆腐']);
  const total = screen.getByRole('region', { name: '本菜营养 · 本人份额' });
  expect(total).toHaveTextContent('1 项未计入热量');
  const tofu = within(screen.getByDisplayValue('豆腐').closest('fieldset')!);
  fireEvent.click(tofu.getByRole('button', { name: '补充营养标注' }));
  expect(tofu.getByRole('button', { name: '详情' })).toHaveAttribute('aria-expanded', 'false');
  fireEvent.change(tofu.getByLabelText('热量，千卡'), { target: { value: '90' } });
  expect(total).toHaveTextContent('108 kcal');
  expect(total).not.toHaveTextContent('未计入热量');
  expect(total).toHaveTextContent('已知部分');
  const annotation = tofu.getByRole('button', { name: '补充营养标注' });
  fireEvent.click(annotation);
  expect(tofu.getByRole('button', { name: '补充营养标注' })).toHaveAttribute('aria-expanded', 'false');
});

it.each(['翅中','鸡翅中','完整鸡翅','全翅'])('offers an explicit wing scenario for the exact name %s', async name => {
  const wing={...newFoodItem(name),quantity:{amount:2,unit:'piece' as const}};
  const dish={...newFoodItem('可乐鸡翅'),recipe:{...newRecipe(),ingredients:[wing]}};
  const save=vi.fn(async (_input:import('./domain/types').MealInput)=>{});
  render(<FoodMealEditor date="2026-10-30" seed={{...newMealInput('2026-10-30'),items:[dish]}} onDirty={()=>{}} onCancel={()=>{}} onSave={save}/>);
  fireEvent.click(screen.getByRole('button',{name:'补全营养参考'}));
  const isMid=name.includes('翅中');
  chooseElementOption(screen.getByLabelText('鸡翅规格'),isMid?'mid':'whole');
  expect(screen.getByText(isMid?/25g.*非统计来源或本人称重/:/49g.*不适用于翅中/)).toBeVisible();
  fireEvent.click(screen.getByRole('button',{name:'采用营养参考'}));
  fireEvent.click(screen.getByRole('button',{name:'确认记录'}));
  await vi.waitFor(()=>expect(save).toHaveBeenCalled());
  expect(save.mock.calls[0][0].items![0].recipe!.ingredients[0].reference?.gramsPerUnit).toBe(isMid?25:49);
});

it.each([20,null])('restores saved reference choices and preserves %s grams when only cola changes', async grams => {
  const wing={...newFoodItem('翅中'),quantity:{amount:2,unit:'piece' as const}};
  const cola={...newFoodItem('可乐'),quantity:{amount:100,unit:'ml' as const}};
  const filled=completeRecipeReferences({...newFoodItem('可乐鸡翅'),recipe:{...newRecipe(),ingredients:[wing,cola]}},{wingKind:'mid',colaType:'regular'});
  filled.recipe!.ingredients[0].reference!.gramsPerUnit=grams;
  filled.recipe!.ingredients[0].reference!.portionConfirmed=grams!==null;
  const save=vi.fn(async (_input:import('./domain/types').MealInput)=>{});
  const props={date:'2026-10-30',seed:{...newMealInput('2026-10-30'),items:[JSON.parse(JSON.stringify(filled))]},onDirty:()=>{},onCancel:()=>{},onSave:save};
  const mounted=render(<FoodMealEditor {...props}/>); mounted.unmount();
  render(<FoodMealEditor {...props}/>);
  fireEvent.click(screen.getByRole('button',{name:'补全营养参考'}));
  expect(screen.getByLabelText('鸡翅规格')).toHaveTextContent('翅中');
  expect(screen.getByLabelText('可乐参考类型')).toHaveTextContent('普通含糖参考');
  chooseElementOption(screen.getByLabelText('可乐参考类型'),'zero');
  fireEvent.click(screen.getByRole('button',{name:'采用营养参考'}));
  fireEvent.click(screen.getByRole('button',{name:'确认记录'}));
  await vi.waitFor(()=>expect(save).toHaveBeenCalled());
  const saved=save.mock.calls[0][0].items![0].recipe!.ingredients;
  expect(saved[0].reference?.gramsPerUnit).toBe(grams);
  expect(saved[1].label?.nutrients.carbs?.value).toBe(0);
});

function setup(unknown = false, energyOnly = false, override = false, explicitIngredients = '') {
  const ingredients: FoodItem[] = recipeTemplate('番茄炒蛋')!.ingredients.map((item, index) => ({ ...item, quantity: { amount: [200, 100, 0][index], unit: 'g' as const } }));
  if (unknown) ingredients.push(newFoodItem('份量未知的配料'));
  const dish = { ...newFoodItem('番茄炒蛋'), recipe: { ...newRecipe(), ingredients }, ...(override ? { manual: { energy: { ...newFact('energy'), value: 300, source: 'manual' as const } } } : {}) };
  if (explicitIngredients) dish.preparation = { method: '炒', note: explicitIngredients };
  if (energyOnly) dish.recipe.ingredients = [{ ...newFoodItem('仅热量标注'), manual: { energy: { ...newFact('energy'), value: 90, source: 'manual' as const } } }];
  render(<FoodMealEditor date="2026-10-30" seed={{ ...newMealInput('2026-10-30'), items: [dish] }} onDirty={() => {}} onCancel={() => {}} onSave={async () => {}} />);
  return () => within(screen.getByRole('region', { name: '本菜营养 · 本人份额' }));
}
it('shows five per-dish amounts beside personal share and updates half share and ingredient edits', () => {
  const summary = setup();
  for (const value of [179, 14.32, 9.91, 8.5, 2.4]) expect(summary().getByText(`${numberText(value)} ${value === 179 ? 'kcal' : 'g'}`)).toBeVisible();
  chooseElementOption(screen.getByLabelText('本人份额'), 'half');
  for (const value of [89.5, 7.16, 4.955, 4.25, 1.2]) expect(summary().getByText(`${numberText(value)} ${value === 89.5 ? 'kcal' : 'g'}`)).toBeVisible();
  fireEvent.change(screen.getAllByLabelText('食用数量')[0], { target: { value: '100' } });
  expect(summary().getByText('80.5 kcal')).toBeVisible();
  expect(screen.getByRole('region', { name: '本次摄入预览' })).toHaveTextContent('蛋白质');
});
afterEach(() => vi.unstubAllGlobals());
it('shows candidate macros without opening ingredients and respects the retained personal share', async () => {
  setup(false, false, false, '番茄200g');
  chooseElementOption(screen.getByLabelText('本人份额'), 'half');
  vi.stubGlobal('fetch', vi.fn(async (path: string) => new Response(JSON.stringify(path.endsWith('ai-status') ? { configured: true } : {
    provider: 'synthetic', model: 'test', suggestion: { version: 1, dishName: '番茄炒蛋', summary: '按输入候选', questions: [], ingredients: [
      { name: '番茄', amount: 200, unit: 'g', preparation: '生原料', quantityBasis: 'provided', reason: '按原文' },
    ] },
  }), { status: 200, headers: { 'content-type': 'application/json' } })));
  fireEvent.click(screen.getByRole('button', { name: 'AI 辅助拆菜' }));
  const dialog = await screen.findByRole('dialog');
  const summary = within(await within(dialog).findByRole('region', { name: '本菜候选 · 本人份额' }));
  expect(summary.getByText('18 kcal')).toBeVisible();
  expect(summary.getByText('0.9 g')).toBeVisible();
  expect(summary.getByText('0.2 g')).toBeVisible();
  expect(summary.getByText('3.9 g')).toBeVisible();
  expect(summary.getByText('1.2 g')).toBeVisible();
  expect(summary.getByText('含估算')).toBeVisible();
});
it('keeps known amounts visible when an ingredient draft cannot build, and preserves typed input', () => {
  const summary = setup();
  fireEvent.change(screen.getAllByLabelText('食用数量')[1], { target: { value: '1..' } });
  expect(summary().getByText('36 kcal')).toBeVisible();
  expect(summary().getByText('待核对')).toBeVisible();
  expect(summary().getAllByText('已知部分').length).toBeGreaterThan(0);
  expect(screen.getAllByLabelText('食用数量')[1]).toHaveValue('1..');
  expect(screen.getByTestId('meal-preview')).toHaveTextContent('36 kcal');
});
it('distinguishes partial known and estimated values without zero-filling unknown macros', () => {
  const summary = setup(true);
  expect(summary().getByText('179 kcal')).toBeVisible();
  expect(summary().getAllByText('已知部分').length).toBe(5);
  expect(summary().getByText('含估算')).toBeVisible();
});
it('energy-only data leaves the four unknown nutrients pending', () => {
  const summary = setup(false, true);
  expect(summary().getByText('90 kcal')).toBeVisible();
  expect(summary().getAllByText('待补').length).toBe(4);
});
it('uses existing manual overrides once instead of adding them to ingredients', () => {
  const summary = setup(false, false, true);
  expect(summary().getByText('300 kcal')).toBeVisible();
  chooseElementOption(screen.getByLabelText('本人份额'), 'half');
  expect(summary().getByText('300 kcal')).toBeVisible();
  expect(summary().getByText(`${numberText(7.16)} g`)).toBeVisible();
});

function oldAiRecipe(packaged = false) {
  const ingredients: FoodItem[] = [
    { ...newFoodItem('鸡翅'), quantity: { amount: 6, unit: 'piece' }, label: { basis: { kind: 'per100g' }, nutrients: newMealInput('').nutrients } },
    { ...newFoodItem('可乐'), quantity: { amount: 100, unit: 'ml' }, label: { basis: { kind: packaged ? 'per100ml' : 'per100g' }, nutrients: packaged ? { energy: { ...newFact('energy'), value: 45, source: 'label' } } : newMealInput('').nutrients } },
    { ...newFoodItem('生姜'), quantity: { amount: 5, unit: 'g' }, label: { basis: { kind: 'per100g' }, nutrients: newMealInput('').nutrients }, manual: { protein: { ...newFact('protein'), value: 2, source: 'manual' } } },
  ];
  const dish = { ...newFoodItem('可乐鸡翅'), recipe: { ...newRecipe(), ingredients } };
  const save = vi.fn(async (_input: import('./domain/types').MealInput) => {});
  const initial = { ...dish, recipe: { ...dish.recipe, ingredients: ingredients.map(item => ({ ...item, quantity: { ...item.quantity, amount: null } })) } };
  render(<FoodMealEditor date="2026-10-30" seed={{ ...newMealInput('2026-10-30'), items: [initial] }} onDirty={() => {}} onCancel={() => {}} onSave={save} />);
  [6, 100, 5].forEach((amount, index) => fireEvent.change(screen.getAllByLabelText('食用数量')[index], { target: { value: String(amount) } }));
  return { dish, save, summary: () => within(screen.getByRole('region', { name: '本菜营养 · 本人份额' })) };
}
it('completes an old null AI recipe using explicit mid-wing and regular-cola scenarios while preserving inputs', async () => {
  const { dish, save, summary } = oldAiRecipe();
  expect(screen.queryByLabelText('鸡翅规格')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: '补全营养参考' }));
  chooseElementOption(screen.getByLabelText('鸡翅规格'), 'mid');
  chooseElementOption(screen.getByLabelText('可乐参考类型'), 'regular');
  expect(screen.getByText(/25g.*估算情景/)).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: '采用营养参考' }));
  expect(summary().getByText('332.5 kcal')).toBeVisible();
  expect(summary().getByText('28.3 g')).toBeVisible();
  chooseElementOption(screen.getByLabelText('本人份额'), 'half');
  expect(summary().getByText('166.3 kcal')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: '确认记录' }));
  await vi.waitFor(() => expect(save).toHaveBeenCalled());
  const saved = save.mock.calls[0][0].items![0];
  expect(saved.id).toBe(dish.id);
  expect(saved.recipe!.ingredients.map(item => item.id)).toEqual(dish.recipe.ingredients.map(item => item.id));
  expect(saved.recipe!.ingredients.map(item => item.quantity)).toEqual(dish.recipe.ingredients.map(item => item.quantity));
  expect(saved.recipe!.ingredients[2].manual.protein!.value).toBe(2);
});
it('leaves unspecified wing and cola references unknown and clearly partial', () => {
  const { summary } = oldAiRecipe();
  fireEvent.click(screen.getByRole('button', { name: '补全营养参考' }));
  expect(screen.getByLabelText('鸡翅规格')).toHaveTextContent('待核对');
  expect(screen.getByLabelText('可乐参考类型')).toHaveTextContent('待核对');
  fireEvent.click(screen.getByRole('button', { name: '采用营养参考' }));
  expect(summary().getAllByText('已知部分').length).toBeGreaterThan(0);
  expect(summary().queryByText('332.5 kcal')).not.toBeInTheDocument();
});
it('keeps usable packaging facts ahead of a selected generic reference', async () => {
  const { save, summary } = oldAiRecipe(true);
  fireEvent.click(screen.getByRole('button', { name: '补全营养参考' }));
  chooseElementOption(screen.getByLabelText('鸡翅规格'), 'mid');
  fireEvent.click(screen.getByRole('button', { name: '采用营养参考' }));
  expect(summary().getByText('335.5 kcal')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: '确认记录' }));
  await vi.waitFor(() => expect(save).toHaveBeenCalled());
  expect(save.mock.calls[0][0].items![0].recipe!.ingredients[1].label!.nutrients.energy!.source).toBe('label');
});
it('routes invalid ingredient input to the original field without replacing the draft', async () => {
  const { save } = oldAiRecipe();
  fireEvent.change(screen.getAllByLabelText('食用数量')[0], { target: { value: '1..' } });
  fireEvent.click(screen.getByRole('button', { name: '补全营养参考' }));
  fireEvent.click(screen.getByRole('button', { name: '采用营养参考' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('数量');
  expect(screen.getAllByLabelText('食用数量')[0]).toHaveValue('1..');
  await vi.waitFor(() => expect(screen.getAllByLabelText('食用数量')[0]).toHaveFocus());
  expect(save).not.toHaveBeenCalled();
});
it('reopens applied local references to change scenarios or explicitly return them to unknown', () => {
  const { summary } = oldAiRecipe();
  fireEvent.click(screen.getByRole('button', { name: '补全营养参考' }));
  chooseElementOption(screen.getByLabelText('鸡翅规格'), 'mid');
  chooseElementOption(screen.getByLabelText('可乐参考类型'), 'regular');
  fireEvent.click(screen.getByRole('button', { name: '采用营养参考' }));
  expect(summary().getByText('332.5 kcal')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: '补全营养参考' }));
  chooseElementOption(screen.getByLabelText('鸡翅规格'), 'whole');
  chooseElementOption(screen.getByLabelText('可乐参考类型'), 'zero');
  fireEvent.click(screen.getByRole('button', { name: '采用营养参考' }));
  expect(summary().getByText('565.5 kcal')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: '补全营养参考' }));
  chooseElementOption(screen.getByLabelText('鸡翅规格'), 'unknown');
  chooseElementOption(screen.getByLabelText('可乐参考类型'), 'unknown');
  fireEvent.click(screen.getByRole('button', { name: '采用营养参考' }));
  expect(summary().getByText('4 kcal')).toBeVisible();
  expect(summary().getAllByText('已知部分').length).toBeGreaterThan(0);
});

it.each(['20',''])('keeps the current edited wing grams %s when only cola changes in the same mounted editor', async grams => {
  const {save}=oldAiRecipe();
  fireEvent.click(screen.getByRole('button',{name:'补全营养参考'}));
  chooseElementOption(screen.getByLabelText('鸡翅规格'),'mid');
  chooseElementOption(screen.getByLabelText('可乐参考类型'),'regular');
  fireEvent.click(screen.getByRole('button',{name:'采用营养参考'}));
  fireEvent.click(screen.getAllByRole('button',{name:'修改参考基准'})[0]);
  fireEvent.change(screen.getByLabelText('每单位可食部克重'),{target:{value:grams}});
  fireEvent.click(screen.getByRole('button',{name:'补全营养参考'}));
  chooseElementOption(screen.getByLabelText('可乐参考类型'),'zero');
  fireEvent.click(screen.getByRole('button',{name:'采用营养参考'}));
  fireEvent.click(screen.getByRole('button',{name:'确认记录'}));
  await vi.waitFor(()=>expect(save).toHaveBeenCalled());
  const wing=save.mock.calls[0][0].items![0].recipe!.ingredients[0];
  expect(wing.reference?.gramsPerUnit).toBe(grams?20:null);
  expect(wing.preparation?.note).toContain(grams?'翅中20g':'克重待填');
});

it('keeps the cola selector available after restoring unknown with a manual nutrient', () => {
  const completed=completeRecipeReferences({...newFoodItem('菜'),recipe:{...newRecipe(),ingredients:[{...newFoodItem('可乐'),quantity:{amount:100,unit:'ml'}}]}},{colaType:'regular'});
  completed.recipe!.ingredients[0].label!.nutrients.energy={...newFact('energy'),value:70,source:'manual'};
  render(<FoodMealEditor date="2026-10-30" seed={{...newMealInput('2026-10-30'),items:[completed]}} onDirty={()=>{}} onCancel={()=>{}} onSave={async()=>{}}/>);
  for (const type of ['unknown','zero','regular']) {
    fireEvent.click(screen.getByRole('button',{name:'补全营养参考'}));
    chooseElementOption(screen.getByLabelText('可乐参考类型'),type);
    fireEvent.click(screen.getByRole('button',{name:'采用营养参考'}));
    const summary=within(screen.getByRole('region',{name:'本菜营养 · 本人份额'}));
    expect(summary.getByText('70 kcal')).toBeVisible();
    if (type==='regular') expect(summary.getByText('10.6 g')).toBeVisible();
    else if (type==='zero') expect(summary.getAllByText('0 g').length).toBeGreaterThan(0);
    else expect(summary.getAllByText('待补').length).toBeGreaterThan(0);
  }
});
