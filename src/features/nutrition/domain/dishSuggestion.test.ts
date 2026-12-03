import { describe, expect, it } from 'vitest';
import { applyDishSuggestion } from './dishSuggestion';
import { newFoodItem } from './food';
import { calculateFoodItem, calculateFoodMeal } from './foodCalculation';
import { newFact } from './defaults';
import { findFoodCandidates, foodCatalog } from './foodCatalog';
import { matchLocalFood } from './foodMatcher';
import { buildItem, itemDraft, patchItemDraft } from '../components/foodEditorDraft';
import type { AiDishResponse, AiDishIngredient } from '../../../services/ai/dishClient';
import { newMealInput } from './defaults';
import { memoryStorage } from '../../../test/fixtures';
import { createLocalRepository } from '../data/localRepository';

function response(ingredients: Partial<AiDishIngredient>[]): AiDishResponse {
  return { provider: 'test', model: 'synthetic-model', suggestion: { version: 1, dishName: '辣椒炒肉', summary: '按本次食用份估算，油量待核对', questions: ['实际用了多少油？'], ingredients: ingredients.map(i => ({ name: '肉', amount: 100, unit: 'g', preparation: '生原料', quantityBasis: 'estimated', reason: '假设本次食用份原料100g', ...i })) } };
}
describe('dish conversion preserves evidence and dimensions', () => {
  it('restores a uniquely stated salmon cut and scales its catalog reference only for raw grams', () => {
    const parent = newFoodItem('香煎三文鱼');
    const apply = (text: string) => {
      parent.preparation = { method: '煎', note: '', userDescription: { dishName: parent.name, text } };
      return applyDishSuggestion(parent, response([{ name: '三文鱼' }])).recipe!.ingredients[0];
    };
    const raw = apply('去皮大西洋三文鱼中段约120g');
    expect(raw.name).toBe('去皮大西洋三文鱼中段');
    expect(raw.reference?.catalogId).toBe('tfda:J0402402');
    expect(calculateFoodItem(raw).nutrients.energy.value).toBeCloseTo(208.8);
    const cooked = apply('去皮大西洋三文鱼中段熟重120g');
    expect(cooked.quantity.amount).toBe(120);
    expect(cooked.reference).toBeNull();
  });
  it.each([
    ['鲜大蒜', '50g', 'usda:169230', 74.5],
    ['长粒白米', '50g', 'usda:169756', 182.5],
    ['米饭', '熟重50g', 'tfda:A0550601', 91.5],
    ['燕麦', '50g', 'tfda:A0800101', 203],
    ['绿豆芽', '50g', 'tfda:E7700701', 12],
  ])('uses the appropriate weight basis for %s %s', (name, quantity, id, energy) => {
    const parent = newFoodItem('合成菜');
    parent.preparation = { method: '其他', note: '', userDescription: { dishName: parent.name, text: `${name}${quantity}` } };
    const item = applyDishSuggestion(parent, response([{ name }])).recipe!.ingredients[0];
    expect(item.quantity).toEqual({ amount: 50, unit: 'g' });
    expect(item.reference?.catalogId).toBe(id);
    expect(calculateFoodItem(item).nutrients.energy.value).toBeCloseTo(energy);
  });
  it('retrieves both plain tofu entries without inferring one from the generic name', () => {
    const result = matchLocalFood('豆腐');
    expect(result.automaticId).toBeNull();
    expect(result.candidates.map(candidate => candidate.entry.id)).toEqual(['tfda:R4700902', 'tfda:R4701201']);
  });
  it.each([
    ['去皮鸡胸肉', 'tfda:I0402402', 58.5, 11.65],
    ['带皮鸡胸肉', 'usda:171474', 86, 10.425],
    ['去皮大西洋三文鱼中段', 'tfda:J0402402', 87, 10.35],
    ['去皮马铃薯', 'tfda:B0700202', 35, 1.15],
    ['金针菇', 'tfda:G1600101', 18.5, 1.3],
    ['杏鲍菇', 'tfda:G1300201', 18.5, 1.2],
    ['小白菜', 'tfda:E3200601', 5, 0.6],
    ['花生油', 'usda:171410', 442, 0],
    ['香油', 'usda:171016', 442, 0],
    ['低芥酸菜籽油', 'usda:172336', 442, 0],
  ])('matches and scales 50g of %s', (name, id, energy, protein) => {
    const parent = newFoodItem('合成菜');
    parent.preparation = { method: '其他', note: '', userDescription: { dishName: parent.name, text: `${name}50g` } };
    const item = applyDishSuggestion(parent, response([{ name }])).recipe!.ingredients[0];
    expect(item.quantity).toEqual({ amount: 50, unit: 'g' });
    expect(item.reference?.catalogId).toBe(id);
    const nutrients = calculateFoodItem(item).nutrients;
    expect(nutrients.energy.value).toBeCloseTo(energy);
    expect(nutrients.protein.value).toBeCloseTo(protein);
  });
  it.each([
    ['鸡胸肉', '50g'], ['去皮鸡胸肉', '熟重50g'], ['三文鱼', '50g'],
    ['土豆', '50g'], ['食用油', '10g'], ['菜籽油', '10g'], ['花生油', '10mL'],
    ['嫩豆腐', '50g'], ['传统豆腐', '熟重50g'], ['米饭', '50g'], ['长粒白米', '熟重50g'],
    ['大米', '50g'], ['大蒜', '50g'],
  ])('does not infer a specific raw gram reference for %s %s', (name, quantity) => {
    const parent = newFoodItem('合成菜');
    parent.preparation = { method: '其他', note: '', userDescription: { dishName: parent.name, text: `${name}${quantity}` } };
    const item = applyDishSuggestion(parent, response([{ name }])).recipe!.ingredients[0];
    expect(item.reference).toBeNull();
  });
  it.each([
    ['胡萝卜', 'tfda:E0200101'], ['白萝卜', 'tfda:E0400101'], ['莲藕', 'tfda:B0900101'],
    ['冬瓜', 'tfda:E6200103'], ['大黄瓜', 'tfda:E6400101'], ['生姜', 'srlegacy:11216'], ['生抽', 'srlegacy:16123'],
  ])('matches %s to the existing edible-weight reference', (name, id) => {
    const parent = newFoodItem('合成菜');
    parent.preparation = { method: '其他', note: '', userDescription: { dishName: parent.name, text: `${name}100g` } };
    const item = applyDishSuggestion(parent, response([{ name }])).recipe!.ingredients[0];
    expect(item.reference?.catalogId).toBe(id);
    expect(calculateFoodItem(item).nutrients.energy.value).not.toBeNull();
  });
  it.each(['西兰花', '西蓝花'])('calculates all five nutrients for %s and plain shrimp by edible raw grams', name => {
    const parent = newFoodItem('西兰花炒虾仁');
    parent.preparation = { method: '炒', note: '', userDescription: { dishName: parent.name, text: `${name}约180g，虾仁100g，不放油` } };
    const converted = applyDishSuggestion(parent, response([{ name: '西兰花' }, { name: '蝦仁' }]));
    expect(converted.recipe!.ingredients.map(item => item.reference?.catalogId)).toEqual(['tfda:E5800402', 'usda:174210']);
    const nutrients = calculateFoodItem(buildItem(itemDraft(converted), 0)).nutrients;
    expect(nutrients.energy.value).toBeCloseTo(139.4);
    expect(nutrients.protein.value).toBeCloseTo(19.73);
    expect(nutrients.fat.value).toBeCloseTo(1.73);
    expect(nutrients.carbs.value).toBeCloseTo(12.61);
    expect(nutrients.fiber.value).toBeCloseTo(5.04);
    const cooked = applyDishSuggestion({ ...parent, preparation: { ...parent.preparation, userDescription: { dishName: parent.name, text: '虾仁熟重100g' } } }, response([{ name: '虾仁' }]));
    expect(cooked.recipe!.ingredients[0].reference).toBeNull();
  });
  it('defaults the weighing basis from user input and never adopts the model’s conflicting basis', () => {
    const parent = newFoodItem('鸡蛋配菜');
    parent.preparation = { method: '煮', note: '', userDescription: { dishName: parent.name, text: '鸡蛋约200g' } };
    const result = response([{ name: '鸡蛋', preparation: '熟重；煮', amount: 900 }]);
    const raw = applyDishSuggestion(parent, result).recipe!.ingredients[0];
    expect(raw.quantity.amount).toBe(200);
    expect(raw.reference).not.toBeNull();
    expect(raw.preparation?.note).toContain('默认按生重');
    parent.preparation.userDescription!.text = '鸡蛋熟重200g';
    const cooked = applyDishSuggestion(parent, result).recipe!.ingredients[0];
    expect(cooked.quantity.amount).toBe(200);
    expect(cooked.reference?.catalogId).not.toBe(raw.reference?.catalogId);
    expect(cooked.preparation?.note).toContain('本人注明熟重');
  });
  it('uses automatic identities beyond the old whitelist and refuses fuzzy dishes', () => {
    const parent = newFoodItem('拼盘');
    parent.preparation = { method: '其他', note: '', userDescription: { dishName: '拼盘', text: '苹果200g' } };
    const converted = applyDishSuggestion(parent, response([{ name: '苹果', amount: 200 }, { name: '苹果沙拉' }, { name: '猪里脊' }]));
    expect(converted.recipe!.ingredients[0].reference).toMatchObject({ catalogId: 'usda:171688', matchMethod: 'alias' });
    expect(buildItem(itemDraft(converted), 0).recipe!.ingredients[0].reference).toMatchObject({ catalogId: 'usda:171688', matchMethod: 'alias', catalogSnapshot: expect.any(String) });
    expect(converted.recipe!.ingredients.slice(1).every(item => item.reference === null)).toBe(true);
    expect(calculateFoodItem(converted).nutrients.energy.value).toBe(104);
  });
  it.each(['estimated', 'provided'] as const)('blocks stale %s quantities from local-reference nutrition', quantityBasis => {
    const converted = applyDishSuggestion(newFoodItem('椒菜'), response([{ name: '青甜椒', amount: 150, quantityBasis }]));
    const child = buildItem(itemDraft(converted), 0).recipe!.ingredients[0];
    expect(child.reference?.catalogId).toBe('usda:170427');
    expect(child.quantity.amount).toBeNull();
    expect(child.preparation!.note).toContain('份量未知');
    expect(calculateFoodItem(converted).nutrients.energy.value).toBeNull();
  });
  it('reconciles current explicit same-name quantity before calculating local-reference nutrition', () => {
    const parent = newFoodItem('椒菜');
    parent.preparation = { method: '炒', note: '', userDescription: { dishName: '椒菜', text: '青甜椒150g' } };
    const converted = applyDishSuggestion(parent, response([{ name: '青甜椒', amount: 900 }]));
    const child = buildItem(itemDraft(converted), 0).recipe!.ingredients[0];
    expect(child.quantity).toEqual({ amount: 150, unit: 'g' });
    expect(calculateFoodItem(converted).nutrients.energy.value).toBe(30);
  });
  it('ignores provider nutrition while preserving ingredient evidence and explicit parent nutrition', () => {
    const parent = newFoodItem('菜');
    parent.label = { basis: { kind: 'consumed' }, nutrients: { energy: { ...newFact('energy'), value: 110, source: 'label' } } };
    parent.manual.protein = { ...newFact('protein'), value: 12, source: 'manual' };
    const converted = applyDishSuggestion(parent, response([{ estimatedPer100g: { energy: 400, protein: 20, fat: 6, carbs: 0, fiber: 0 }, nutritionReason: '模型情景' }]));
    const child = buildItem(itemDraft(converted), 0).recipe!.ingredients[0];
    expect(child.label).toBeNull();
    expect(child.reference).toBeNull();
    expect(child.preparation!.note).toContain('AI候选');
    expect(child.preparation!.note).not.toContain('模型情景');
    expect(calculateFoodItem(child).nutrients.energy.value).toBeNull();
    expect(calculateFoodItem(converted).nutrients.energy.value).toBe(110);
    expect(calculateFoodItem(converted).nutrients.protein.value).toBe(12);
  });
  it('does not recheck historical AI, manual or packaging vectors on calculation, drafts or repository reads', async () => {
    const old = newFoodItem('旧菜');
    old.quantity = { amount: 100, unit: 'g' };
    old.label = { basis: { kind: 'per100g' }, nutrients: { energy: { ...newFact('energy'), value: 110, source: 'estimate', note: 'AI候选旧记录' }, protein: { ...newFact('protein'), value: 20, source: 'estimate' }, fat: { ...newFact('fat'), value: 6, source: 'estimate' }, carbs: { ...newFact('carbs'), value: 0, source: 'estimate' } } };
    const storage = memoryStorage(), repo = createLocalRepository(storage);
    await repo.create({ ...newMealInput('2026-10-28'), name: '旧午餐', items: [old] }, 'historical');
    const before = storage.getItem('shixu.development.v1');
    const loaded = (await createLocalRepository(storage).load()).records[0].input.items![0];
    expect(buildItem(itemDraft(loaded), 0).label).toEqual(old.label);
    expect(calculateFoodItem(loaded).nutrients.energy.value).toBe(110);
    expect(storage.getItem('shixu.development.v1')).toBe(before);
    for (const source of ['label', 'manual'] as const) {
      old.label.nutrients.energy!.source = source;
      expect(calculateFoodItem(old).nutrients.energy.value).toBe(110);
    }
  });
  it('persists false provided as unknown with model evidence after draft edits', () => {
    const converted = applyDishSuggestion(newFoodItem('未提供原料数量的菜'), response([{ quantityBasis: 'provided', amount: 150, reason: '模型声称原文给出150g' }]));
    const child = buildItem(itemDraft(converted), 0).recipe!.ingredients[0];
    expect(child.quantity.amount).toBeNull();
    expect(child.preparation!.note).toContain('份量未知');
    expect(child.preparation!.note).toContain('初始候选 未知g');
    expect(child.preparation!.note).toContain('synthetic-model');
    expect(child.preparation!.note).not.toContain('AI转录');
    const corrected = buildItem(patchItemDraft(itemDraft(child), { amount: '70' }), 0);
    expect(corrected.quantity.amount).toBe(70);
    expect(corrected.preparation!.note).toContain('当前份量已手动修改');
    expect(corrected.preparation!.note).toContain('份量未知');
    expect(corrected.preparation!.note).toContain('初始候选 未知g');
  });
  it('uses verified raw data and explicit quantities over model numbers through drafts', () => {
    const parent = newFoodItem('辣椒炒肉');
    parent.preparation = { method: '炒', note: '猪里脊100g、青甜椒200g' };
    const item = applyDishSuggestion(parent, response([{ name: '猪里脊（去除可分离脂肪）', estimatedPer100g: { energy: 900, protein: 90, fat: 1, carbs: 0, fiber: 0 }, nutritionReason: 'model guess' }, { name: '青甜椒', amount: 200 }]));
    const rebuilt = buildItem(itemDraft(item), 0);
    expect(calculateFoodItem(rebuilt).nutrients.energy.value).toBe(149);
    expect(calculateFoodItem(rebuilt).nutrients.protein.value).toBeCloseTo(22.67);
    expect(rebuilt.recipe!.ingredients[0].preparation!.note).toContain('原文明确');
    expect(rebuilt.recipe!.ingredients[0].preparation!.note).toContain('synthetic-model');
    expect(rebuilt.recipe!.ingredients[0].label).toBeNull();
  });
  it('does not confirm generic meat, cooked meat or ambiguous pepper as a raw exact match', () => {
    const item = applyDishSuggestion(newFoodItem('辣椒炒肉'), response([{ name: '肉' }, { name: '熟猪里脊' }, { name: '辣椒' }]));
    expect(item.recipe!.ingredients.every(i => i.reference === null)).toBe(true);
    expect(calculateFoodItem(item).nutrients.energy.value).toBeNull();
    expect(findFoodCandidates('肉')).toEqual([]);
    expect(findFoodCandidates('辣椒')).toHaveLength(2);
  });
  it('keeps null and ml/piece unknown without inventing gram mappings', () => {
    const item = applyDishSuggestion(newFoodItem('菜'), response([{ name: '青甜椒', amount: null, quantityBasis: 'unknown' }, { name: '大豆油', amount: 10, unit: 'ml' }, { name: '青辣椒', amount: 2, unit: 'piece' }]));
    expect(item.recipe!.ingredients[0].quantity.amount).toBeNull();
    expect(calculateFoodItem(item).nutrients.energy.value).toBeNull();
  });
  it('preserves parent id, literal explicit facts, quantity, raw text and counts only one recipe', () => {
    const parent = { ...newFoodItem('店里辣椒炒肉', 'parent'), rawText: '辣椒炒肉半份，蛋白质12g', quantity: { amount: 0.5, unit: 'serving' as const }, manual: { protein: { ...newFact('protein'), value: 12, source: 'manual' as const } } };
    parent.preparation = { method: '炒', note: '', userDescription: { dishName: parent.name, text: '青甜椒100g' } };
    const converted = applyDishSuggestion(parent, response([{ name: '青甜椒', amount: 100 }]));
    expect(converted.id).toBe('parent');
    expect(converted.rawText).toBe(parent.rawText);
    expect(converted.quantity).toEqual({ amount: 0.5, unit: 'serving' });
    expect(converted.manual.protein?.value).toBe(12);
    expect(calculateFoodMeal([converted]).energy.value).toBe(20);
    expect(calculateFoodMeal([converted]).protein.value).toBe(12);
    expect(converted.preparation!.note).toContain('本次食用');
  });
  it('keeps unmatched ingredient nutrition unknown even when an old provider response includes estimates', () => {
    const item = applyDishSuggestion(newFoodItem('菜'), response([{ estimatedPer100g: { energy: 200, protein: 15, fat: 10, carbs: null, fiber: null }, nutritionReason: '肉部位不明，假设带脂肪；油量另计' }]));
    const child = buildItem(itemDraft(item), 0).recipe!.ingredients[0];
    expect(child.label).toBeNull();
    expect(child.reference).toBeNull();
    expect(calculateFoodItem(item).nutrients.protein.value).toBeNull();
    expect(JSON.stringify(child)).not.toContain('肉部位不明');
  });
  it('rejects empty recipes but accepts exact four immutable raw records', () => {
    expect(() => applyDishSuggestion(newFoodItem('菜'), response([]))).toThrow();
    expect(foodCatalog.find(e => e.id === 'usda:168312')?.per100g).toEqual({ energy: 120, protein: 20.65, fat: 3.53, carbs: 0, fiber: 0 });
    expect(foodCatalog.find(e => e.id === 'usda:170497')?.per100g).toEqual({ energy: 40, protein: 2, fat: 0.2, carbs: 9.46, fiber: 1.5 });
  });
  it('allows a later manual quantity to calculate nutrition while retaining initial unknown evidence', () => {
    const converted = applyDishSuggestion(newFoodItem('菜'), response([{ name: '青甜椒' }]));
    const original = converted.recipe!.ingredients[0];
    const corrected = buildItem(patchItemDraft(itemDraft(original), { amount: '70' }), 0);
    expect(corrected.quantity.amount).toBe(70);
    expect(corrected.preparation!.note).toContain('当前份量已手动修改');
    expect(corrected.preparation!.note).toContain('初始候选 未知g');
    expect(corrected.history[0].quantity?.amount).toBeNull();
    expect(calculateFoodItem(corrected).nutrients.energy.value).toBe(14);
  });
  it('lets a later explicit database reference fill an unknown candidate while retaining user facts', () => {
    const converted = applyDishSuggestion(newFoodItem('菜'), response([{ name: '猪里脊', estimatedPer100g: { energy: 300, protein: 30, fat: 15, carbs: 0, fiber: 0 }, nutritionReason: '部位待核对' }]));
    const child = converted.recipe!.ingredients[0];
    child.reference = { catalogId: 'usda:168249', preparationConfirmed: true, portionConfirmed: true, gramsPerUnit: null };
    expect(calculateFoodItem(child).nutrients.energy.value).toBeNull();
    child.quantity.amount = 100;
    expect(calculateFoodItem(child).nutrients.energy.value).toBe(109);
    child.manual.protein = { ...newFact('protein'), value: 12, source: 'manual' };
    expect(calculateFoodItem(child).nutrients.protein.value).toBe(12);
  });
  it.each(['甜椒', '青椒'])('keeps unspecified %s unconfirmed with nutrition unknown', name => {
    const converted = applyDishSuggestion(newFoodItem('椒菜'), response([{ name, estimatedPer100g: { energy: 55, protein: 1, fat: 0, carbs: 10, fiber: 1 }, nutritionReason: '具体颜色或甜辣品种未确认' }]));
    const child = buildItem(itemDraft(converted), 0).recipe!.ingredients[0];
    expect(child.reference).toBeNull();
    expect(child.preparation?.referenceSelection).toBe('none');
    expect(child.label).toBeNull();
    expect(calculateFoodItem(child).nutrients.energy.value).toBeNull();
    expect(findFoodCandidates(name).map(entry => entry.id)).toContain('usda:170427');
  });
  it.each([['青甜椒', 'usda:170427', 20], ['青辣椒', 'usda:170497', 40]] as const)('uses the exact %s raw reference before model nutrition', (name, id, kcal) => {
    const parent = newFoodItem('椒菜');
    parent.preparation = { method: '炒', note: `${name}100g` };
    const converted = applyDishSuggestion(parent, response([{ name, estimatedPer100g: { energy: 55, protein: 1, fat: 0, carbs: 10, fiber: 1 }, nutritionReason: '模型假设' }]));
    const child = buildItem(itemDraft(converted), 0).recipe!.ingredients[0];
    expect(child.reference?.catalogId).toBe(id);
    expect(child.label).toBeNull();
    expect(calculateFoodItem(child).nutrients.energy.value).toBe(kcal);
  });
});
