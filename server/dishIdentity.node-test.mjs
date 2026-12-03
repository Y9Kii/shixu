import test from 'node:test';
import assert from 'node:assert/strict';
import { parseProviderDish } from './dishProviderResult.mjs';
import { suggestDish } from './dishAi.mjs';
const ingredient = name => ({ name, amount: null, unit: 'g', preparation: '', quantityBasis: 'unknown', reason: '用量未知' });
const value = (dishName, names) => JSON.stringify({ version: 1, dishName, summary: '候选待核对', ingredients: names.map(ingredient), questions: [] });

test('rejects an answer belonging to the previous dish instead of appending clues to it', () => {
  assert.throws(() => parseProviderDish(value('青椒炒肉', ['青椒', '猪肉', '油']), '菜名：水煮鲈鱼\n原文：水煮鲈鱼'), error => error.code === 'dish_mismatch');
});
test('matching title is insufficient when the explicit fish or beef primary ingredient is absent', () => {
  for (const name of ['水煮鲈鱼', '小炒黄牛肉']) assert.throws(() => parseProviderDish(value(name, ['青椒', '猪肉', '油']), `菜名：${name}\n原文：${name}`), error => error.code === 'dish_mismatch');
});
test('supports fresh fish and beef candidates without requiring a pepper, and does not read fish-flavour as fish meat', () => {
  for (const [name, names] of [['水煮鲈鱼', ['鲈鱼片', '辣椒', '花椒']], ['小炒黄牛肉', ['黄牛肉', '芹菜']], ['鱼香茄子', ['茄子', '蒜']]]) {
    assert.deepEqual(parseProviderDish(value(name, names), `菜名：${name}\n原文：${name}`).ingredients.map(i => i.name), names);
  }
});
test('the provider boundary returns a safe specific mismatch error and never retries a wrong dish', async () => {
  let calls = 0;
  await assert.rejects(suggestDish('菜名：水煮鲈鱼\n原文：水煮鲈鱼\n做法澄清：川式麻辣', { apiKey: 'synthetic-only', fetchImpl: async () => { calls++; return Response.json({ choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: value('青椒炒肉', ['青椒', '猪肉']) } }] }); } }), error => error.status === 502 && error.code === 'dish_mismatch');
  assert.equal(calls, 1);
});

test('respects explicit current-user primary exclusions without disabling dish identity', () => {
  const text = '菜名：猪肉炖粉条\n原文：猪肉炖粉条，不放猪肉';
  assert.deepEqual(parseProviderDish(value('猪肉炖粉条', ['粉条', '白菜', '油']), text).ingredients.map(i => i.name), ['粉条', '白菜', '油']);
  assert.throws(() => parseProviderDish(value('另一道菜', ['粉条']), text), error => error.code === 'dish_mismatch');
});
test('excluding fish sauce does not waive a fish primary, nor do old generated notes waive it', () => {
  for (const extra of ['原文：水煮鲈鱼，不放鱼露', '原文：水煮鲈鱼\n已有说明（含AI假设，未经本人确认）：不放鱼']) {
    assert.throws(() => parseProviderDish(value('水煮鲈鱼', ['猪肉', '青椒']), '菜名：水煮鲈鱼\n' + extra), error => error.code === 'dish_mismatch');
  }
});
test('allows ordinary meat cut names in a matching primary family', () => {
  for (const [name, ingredient] of [['小炒黄牛肉', '牛肩胛肉'], ['猪肉炖粉条', '猪瘦肉']]) assert.deepEqual(parseProviderDish(value(name, [ingredient]), `菜名：${name}\n原文：${name}`).ingredients.map(i => i.name), [ingredient]);
});
test('avocado flesh cannot satisfy an explicitly requested beef primary', () => {
  assert.throws(() => parseProviderDish(value('小炒黄牛肉', ['牛油果肉', '芹菜', '油']), '菜名：小炒黄牛肉\n原文：小炒黄牛肉'), error => error.code === 'dish_mismatch');
});
