import { expect, test } from 'vitest';
import { newFoodItem } from './food';
import { dishRequestContext, buildDishRequestText } from './dishRequestContext';
import { itemDraft, patchItemDraft, buildItem } from '../components/foodEditorDraft';
import { applyDishSuggestion } from './dishSuggestion';
import { validateFoodItem } from './foodValidation';
import { completeIngredientReference } from './ingredientNutritionReference';
import { parseFoodText } from './foodParser';

test('local reference provenance never becomes legacy user context; explicit and real legacy descriptions survive', () => {
  const cola={...newFoodItem('可乐'),quantity:{amount:100,unit:'ml' as const}};
  const completed=completeIngredientReference(cola);
  expect(dishRequestContext(completed).description).toBe('');
  expect(buildDishRequestText(completed)).not.toContain('通用营养参考');
  expect(buildDishRequestText(completed)).not.toContain('https:');
  const legacy=completeIngredientReference({...cola,preparation:{method:'未说明',note:'本人用量100ml'}});
  expect(dishRequestContext(legacy).description).toBe('本人用量100ml');
  const explicit={...completed,preparation:{...completed.preparation!,userDescription:{dishName:'可乐',text:'通用营养参考：这是本人主动说明'}}};
  expect(dishRequestContext(explicit).description).toBe('通用营养参考：这是本人主动说明');
  expect(dishRequestContext({...legacy,name:'牛奶'}).description).toBe('');
});

test('retains original history but selects only the currently named dish and its user-authored description', () => {
  const item = { ...newFoodItem('水煮鲈鱼'), rawText: '250g青椒炒肉', preparation: { method: '煮', note: '猪肉100g', userDescription: { dishName: '青椒炒肉', text: '猪肉100g' } } };
  expect(dishRequestContext(item)).toEqual({ rawText: '水煮鲈鱼', description: '', historicalRawOmitted: true });
  expect(item.rawText).toBe('250g青椒炒肉');
});
test('a shorter renamed dish cannot inherit raw text from a longer dish that merely contains its name', () => {
  for (const name of ['炒肉', '肉']) {
    const item = {
      ...newFoodItem(name),
      rawText: '250g辣椒炒肉',
      preparation: { method: '未说明', note: '旧菜本人说明' },
    };
    expect(dishRequestContext(item)).toEqual({
      rawText: name,
      description: '',
      historicalRawOmitted: true,
    });
    expect(buildDishRequestText(item)).not.toContain('250g辣椒炒肉');
    expect(buildDishRequestText(item)).not.toContain('旧菜本人说明');
  }
  const unchanged = { ...newFoodItem('辣椒炒肉'), rawText: '250g辣椒炒肉' };
  expect(dishRequestContext(unchanged).rawText).toBe('250g辣椒炒肉');
});
test('a current dish keeps an explicit quantity when its split raw fragment starts with a conjunction', () => {
  const parsed = parseFoodText('米饭和100g青椒炒肉');
  const dish = parsed.items[1];
  expect(dish).toMatchObject({
    name: '青椒炒肉',
    rawText: '和100g青椒炒肉',
    quantity: { amount: 100, unit: 'g' },
  });
  expect(dishRequestContext(dish)).toMatchObject({
    rawText: '和100g青椒炒肉',
    historicalRawOmitted: false,
  });
  expect(buildDishRequestText(dish)).toContain('原文：和100g青椒炒肉');
});
test('keeps current manual notes across AI adoption and excludes generated provenance from later input', () => {
  const parent = { ...newFoodItem('水煮鲈鱼'), preparation: { method: '煮', note: '鲈鱼片200g、油10g' } };
  const applied = applyDishSuggestion(parent, { provider: 'synthetic', model: 'test', suggestion: { version: 1, dishName: parent.name, summary: '不可回填的新AI假设', ingredients: [{ name: '鲈鱼片', amount: null, unit: 'g', preparation: '', quantityBasis: 'unknown', reason: '待核对' }], questions: [] } });
  expect(dishRequestContext(JSON.parse(JSON.stringify(applied)))).toMatchObject({ description: '鲈鱼片200g、油10g' });
  expect(dishRequestContext(applied).description).not.toContain('AI假设');
  validateFoodItem(applied);
});
test('explicitly clearing a current user description never revives an older note', () => {
  const item = { ...newFoodItem('水煮鲈鱼'), preparation: { method: '煮', note: '旧说明', userDescription: { dishName: '水煮鲈鱼', text: '' } } };
  expect(dishRequestContext(item).description).toBe('');
});
test('legacy items stay readable, malformed new description metadata is rejected', () => {
  const item = { ...newFoodItem('水煮鲈鱼'), preparation: { method: '煮', note: '鲈鱼200g' } };
  expect(() => validateFoodItem(item)).not.toThrow();
  expect(dishRequestContext(item).description).toBe('鲈鱼200g');
  expect(() => validateFoodItem({ ...item, preparation: { ...item.preparation, userDescription: { dishName: 123, text: 'abc' } } })).toThrow();
});

test('unit edits preserve cooking answers while renaming keeps them out of the next request', () => {
  const item = newFoodItem('水煮鲈鱼');
  item.preparation = { method: '煮', methodDishName: item.name, note: '', clarification: { dishName: item.name, style: 'clear', text: '' } };
  const changed = patchItemDraft(itemDraft(item), { unit: 'serving' });
  const request = buildDishRequestText(buildItem(changed, 0));
  expect(request).toContain('本人选择的做法：煮');
  expect(request).toContain('做法澄清：清水煮');
  const renamed = patchItemDraft(changed, { name: '水煮草鱼' });
  const nextRequest = buildDishRequestText(buildItem(renamed, 0));
  expect(nextRequest).not.toContain('清水煮');
  expect(nextRequest).not.toContain('本人选择的做法');
});

test('legacy unscoped or AI-inferred methods never become current user facts', () => {
  const item = { ...newFoodItem('鱼'), preparation: { method: '蒸', note: 'AI候选；清蒸' } };
  expect(buildDishRequestText(item)).not.toContain('本人选择的做法');
  expect(buildDishRequestText(item)).not.toContain('AI候选');
});

test('malformed answer metadata is rejected and legacy records need no migration', () => {
  const item = newFoodItem('鱼');
  expect(() => validateFoodItem(item)).not.toThrow();
  for (const clarification of [{ dishName: '鱼', style: 'invented', text: '' }, { dishName: '鱼', style: 'clear', text: 0 }]) {
    expect(() => validateFoodItem({ ...item, preparation: { method: '煮', note: '', clarification } })).toThrow();
  }
});

test('a round trip through another dish name never labels a newly inferred method as a user selection', () => {
  const item = newFoodItem('水煮鲈鱼');
  item.preparation = { method: '炸', methodDishName: item.name, note: '' };
  const renamed = patchItemDraft(itemDraft(item), { name: '水煮草鱼' });
  const returned = patchItemDraft(renamed, { name: '水煮鲈鱼' });
  expect(buildDishRequestText(buildItem(returned, 0))).not.toContain('本人选择的做法：煮');
});
