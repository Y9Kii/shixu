import test from 'node:test';
import assert from 'node:assert/strict';
import * as contract from '../shared/aiDishContract.mjs';

const ingredient = () => ({ name: '合成食材', amount: null, unit: 'g', preparation: '生重', quantityBasis: 'unknown', reason: '尚未提供数量' });
const suggestion = () => ({ version: 1, dishName: '合成菜', summary: '等待核对', ingredients: [ingredient()], questions: ['请提供重量'] });

test('request carries only the bounded current text and preserves explicit quantities', () => {
  assert.deepEqual(contract.parseAiDishRequest({ text: '  合成食材0g  ' }), { text: '合成食材0g' });
  for (const value of [null, [], {}, { text: null }, { text: ' ' }, { text: 'a'.repeat(1001) }, { text: 'a', profile: {} }, { text: 'a', model: 'paid' }]) {
    assert.throws(() => contract.parseAiDishRequest(value));
  }
  assert.equal(contract.parseAiDishRequest({ text: 'a'.repeat(1000) }).text.length, 1000);
});

test('unknown quantities stay null, ml stays ml, and zero can be explicitly provided', () => {
  assert.equal(contract.parseAiDishSuggestion(suggestion()).ingredients[0].amount, null);
  const value = suggestion();
  value.ingredients[0] = { ...ingredient(), amount: 0, unit: 'ml', quantityBasis: 'provided', reason: '用户明确写0ml' };
  assert.deepEqual(contract.parseAiDishSuggestion(value), value);
});

test('ambiguity may return questions without inventing ingredients', () => {
  assert.deepEqual(contract.parseAiDishSuggestion({ ...suggestion(), ingredients: [] }).ingredients, []);
  assert.throws(() => contract.parseAiDishSuggestion({ ...suggestion(), ingredients: [], questions: [] }));
});

test('rejects structurally invalid, unexplained, contradictory, or physically impossible model output', () => {
  const badIngredients = [
    { unit: 'cup' }, { amount: -1 }, { amount: Infinity }, { amount: NaN },
    { amount: 1, quantityBasis: 'unknown' }, { amount: null, quantityBasis: 'provided' },
    { amount: null, quantityBasis: 'estimated' }, { reason: '' }, { reason: null }, { name: '' },
    { preparation: null }, { quantityBasis: 'database' }, { sourceUrl: 'https://invented.invalid' },
  ];
  for (const patch of badIngredients) assert.throws(() => contract.parseAiDishSuggestion({ ...suggestion(), ingredients: [{ ...ingredient(), ...patch }] }));
  for (const patch of [{ version: 2 }, { summary: null }, { questions: [null] }, { ingredients: null }, { extra: true }]) {
    assert.throws(() => contract.parseAiDishSuggestion({ ...suggestion(), ...patch }));
  }
});

test('nutrition estimates require reasons, nullable unknowns, and sane per100g numbers', () => {
  const nutrition = { energy: 150, protein: 5, fat: 10, carbs: 10, fiber: 2 };
  const withNutrition = (patch = {}, extra = {}) => ({ ...suggestion(), ingredients: [{ ...ingredient(), estimatedPer100g: { ...nutrition, ...patch }, nutritionReason: '合成示例：按食材生重估算，油量偏高', ...extra }] });
  assert.equal(contract.parseAiDishSuggestion(withNutrition({ protein: null })).ingredients[0].estimatedPer100g.protein, null);
  for (const patch of [{ energy: 1001 }, { protein: 101 }, { fat: -1 }, { carbs: '10' }, { fiber: 11 }, { energy: Infinity }, { protein: 90 }, { energy: null, fat: NaN }]) {
    assert.throws(() => contract.parseAiDishSuggestion(withNutrition(patch)));
  }
  assert.throws(() => contract.parseAiDishSuggestion(withNutrition({}, { nutritionReason: '' })));
  assert.throws(() => contract.parseAiDishSuggestion(withNutrition({}, { nutritionReason: null })));
  assert.throws(() => contract.parseAiDishSuggestion({ ...suggestion(), ingredients: [{ ...ingredient(), estimatedPer100g: { energy: 10 }, nutritionReason: '估算' }] }));
});

test('browser response and status parsers reject unknown or incomplete envelopes', () => {
  assert.deepEqual(contract.parseAiDishResponse({ suggestion: suggestion(), provider: 'bigmodel', model: 'glm-4.7-flash' }).suggestion, suggestion());
  assert.throws(() => contract.parseAiDishResponse({ suggestion: suggestion() }));
  assert.throws(() => contract.parseAiDishResponse({ suggestion: suggestion(), provider: 'bigmodel', model: 'glm-4.7-flash', key: 'secret' }));
  assert.deepEqual(contract.parseAiStatus({ configured: false }), { configured: false });
  assert.throws(() => contract.parseAiStatus({ configured: 'yes' }));
  assert.throws(() => contract.parseAiStatus({ configured: true, apiKey: 'secret' }));
});
