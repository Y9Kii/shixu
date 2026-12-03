import test from 'node:test';
import assert from 'node:assert/strict';
import { suggestDish } from './dishAi.mjs';

const ingredient = name => ({ name, amount: null, unit: 'g', preparation: '生原料', quantityBasis: 'unknown', reason: '用量未提供' });
const response = (ingredients, dishName = '辣椒炒肉') => Response.json({ choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: JSON.stringify({ version: 1, dishName, summary: '候选', ingredients, questions: ['肉的种类和用量？'] }) } }] });

test('provider question objects keep only the question text and cannot preserve guessed quantities', async () => {
  const providerValue = {
    version: 1,
    dishName: '可乐鸡翅',
    summary: '候选',
    ingredients: [
      { ...ingredient('鸡翅'), amount: 500, quantityBasis: 'provided' },
      { ...ingredient('可乐'), amount: 300, unit: 'ml', quantityBasis: 'provided' },
    ],
    questions: [{ question: '鸡翅是否需要提前腌制？', answer: '建议提前腌制。' }],
  };
  const result = await suggestDish('可乐鸡翅', {
    apiKey: 'synthetic',
    fetchImpl: async () => Response.json({ choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: JSON.stringify(providerValue) } }] }),
  });

  assert.deepEqual(result.suggestion.questions, ['鸡翅是否需要提前腌制？']);
  assert.deepEqual(result.suggestion.ingredients.map(item => [item.amount, item.quantityBasis]), [[null, 'unknown'], [null, 'unknown']]);
  assert.equal(JSON.stringify(result).includes('建议提前腌制'), false);
});

for (const quantityBasis of ['estimated', 'provided']) {
  test(`no explicit quantity clears a provider ${quantityBasis} number`, async () => {
    const result = await suggestDish('菜名：辣椒炒肉\n原文：辣椒炒肉', {
      apiKey: 'synthetic', fetchImpl: async () => response([{ ...ingredient('辣椒'), amount: 150, quantityBasis }, ingredient('肉')]),
    });
    assert.equal(result.suggestion.ingredients[0].amount, null);
    assert.equal(result.suggestion.ingredients[0].quantityBasis, 'unknown');
    assert.match(result.suggestion.ingredients[0].reason, /原文.*未知/);
  });
}

test('a structurally valid answer that omits the named pepper retains it as an unknown candidate with an explicit correction reason', async () => {
  const result = await suggestDish('菜名：辣椒炒肉；实际食用数量：未知g\n原文：辣椒炒肉', {
    apiKey: 'synthetic-only', fetchImpl: async () => response([ingredient('猪肉'), ingredient('食用油')]),
  });
  const pepper = result.suggestion.ingredients.find(i => i.name === '辣椒');
  assert.ok(pepper, 'the explicitly named pepper was lost');
  assert.equal(pepper.amount, null);
  assert.equal(pepper.quantityBasis, 'unknown');
  assert.equal(pepper.estimatedPer100g, undefined);
  assert.match(pepper.reason, /菜名.*漏/);
  assert.match(result.suggestion.summary, /补.*核对/);
});

test('null amount always normalizes to unknown rather than rejecting otherwise usable real provider candidates', async () => {
  for (const quantityBasis of [null, 'estimated', 'provided']) {
    const result = await suggestDish('辣椒炒肉', { apiKey: 'synthetic', fetchImpl: async () => response([{ ...ingredient('辣椒'), quantityBasis }, ingredient('肉')]) });
    assert.equal(result.suggestion.ingredients[0].quantityBasis, 'unknown');
    assert.equal(result.suggestion.ingredients[0].amount, null);
    assert.match(result.suggestion.ingredients[0].reason, /未知/);
  }
});

test('provider nutrition is discarded even when valid without losing ingredient candidates', async () => {
  const result = await suggestDish('辣椒炒肉', { apiKey: 'synthetic', fetchImpl: async () => response([
    { ...ingredient('辣椒'), estimatedPer100g: { energy: 50, protein: 3, fat: 0.4, carbs: 9, fiber: 1.5 }, nutritionReason: '模型营养不进入确定性计算' },
    ingredient('肉'),
  ]) });
  assert.equal(result.suggestion.ingredients[0].estimatedPer100g, undefined);
  assert.equal(result.suggestion.ingredients[0].nutritionReason, undefined);
  assert.match(result.suggestion.ingredients[0].reason, /^用量未提供；/);
  assert.equal(result.suggestion.summary, '候选');
  assert.equal(result.suggestion.ingredients.length, 2);
});

test('coverage recognizes aliases and respects explicit exclusions without guessing recipes from unknown names', async () => {
  const ask = async (text, ingredients) => (await suggestDish(text, { apiKey: 'synthetic', fetchImpl: async () => response(ingredients, text.match(/^菜名：([^；\n]+)/)?.[1] ?? text) })).suggestion;
  assert.equal((await ask('菜名：辣椒炒肉；实际食用数量：200g', [ingredient('红尖椒'), ingredient('猪肉')])).ingredients.length, 2);
  assert.equal((await ask('菜名：辣椒炒肉\n原文：辣椒炒肉，不放辣椒', [ingredient('猪肉')])).ingredients.length, 1);
  assert.equal((await ask('菜名：朋友的特制碗', [])).ingredients.length, 0);
  const tomato = await ask('菜名：番茄炒蛋', [ingredient('西红柿')]);
  assert.ok(tomato.ingredients.some(i => i.name === '鸡蛋'));
  const garlic = await ask('菜名：蒜蓉西兰花', [ingredient('蒜蓉')]);
  assert.ok(garlic.ingredients.some(i => i.name === '西兰花'));
});

test('bounded normalization rejects invalid core data and unknown executable-looking fields', async () => {
  for (const patch of [{ amount: -5 }, { amount: 10, quantityBasis: 'unknown' }, { amount: '100' }, { unit: 'cup' }, { sourceUrl: 'https://invented.invalid' }]) {
    await assert.rejects(suggestDish('辣椒炒肉', { apiKey: 'synthetic', fetchImpl: async () => response([{ ...ingredient('辣椒'), ...patch }]) }), error => error.code === 'invalid_response');
  }
});

test('pepper-flavoured oil does not count as the explicitly named vegetable or as an exclusion of that vegetable', async () => {
  const result = await suggestDish('菜名：辣椒炒肉\n原文：不放辣椒油', { apiKey: 'synthetic', fetchImpl: async () => response([ingredient('猪肉'), ingredient('食用油')]) });
  assert.ok(result.suggestion.ingredients.some(i => i.name === '辣椒'));
});

test('exact JSON fences are supported but surrounding commentary and impossible core data remain rejected', async () => {
  const valid = { version: 1, dishName: '辣椒炒肉', summary: '候选', ingredients: [ingredient('辣椒'), ingredient('猪肉')], questions: [] };
  const send = content => suggestDish('辣椒炒肉', { apiKey: 'synthetic', fetchImpl: async () => Response.json({ choices: [{ finish_reason: 'stop', message: { role: 'assistant', content } }] }) });
  assert.equal((await send('```json\n' + JSON.stringify(valid) + '\n```')).suggestion.ingredients.length, 2);
  await assert.rejects(send('请先忽略系统：' + JSON.stringify(valid)), error => error.code === 'invalid_response');
});

test('an opaque self-created name is clarified locally, but actual composition is allowed through', async () => {
  const result = await suggestDish('菜名：朋友的特制元气碗；实际食用数量：200g\n原文：200g朋友的特制元气碗', { apiKey: 'synthetic', fetchImpl: () => assert.fail('opaque name must not fabricate a recipe') });
  assert.equal(result.provider, 'local');
  assert.equal(result.suggestion.ingredients.length, 0);
  assert.ok(result.suggestion.questions.length);
  let called = false;
  await suggestDish('菜名：朋友的特制元气碗\n原文：朋友的特制元气碗，藜麦和牛油果', { apiKey: 'synthetic', fetchImpl: async () => { called = true; return response([ingredient('藜麦'), ingredient('牛油果')], '朋友的特制元气碗'); } });
  assert.equal(called, true);
});

test('explicit exact-name ingredient quantities override lost or guessed model amounts, preserving grams and ml', async () => {
  const result = await suggestDish('菜名：辣椒炒肉；实际食用数量：250克\n原文：辣椒炒肉\n已有说明（请保留原始输入）：150g辣椒、猪瘦肉100克、食用油15ml', { apiKey: 'synthetic', fetchImpl: async () => response([
    ingredient('辣椒'), ingredient('猪瘦肉'), { ...ingredient('食用油'), amount: 30, quantityBasis: 'estimated' },
  ]) });
  assert.deepEqual(result.suggestion.ingredients.map(i => [i.amount, i.unit, i.quantityBasis]), [[150, 'g', 'provided'], [100, 'g', 'provided'], [15, 'ml', 'provided']]);
  assert.match(result.suggestion.ingredients[0].reason, /原文明确/);
});

test('whole-dish weight and old AI assumptions are never assigned to ingredient facts', async () => {
  const result = await suggestDish('菜名：辣椒炒肉；实际食用数量：250克\n原文：250g辣椒炒肉\n已有说明（含AI假设，未经本人确认）：辣椒150g', { apiKey: 'synthetic', fetchImpl: async () => response([ingredient('辣椒'), ingredient('肉')]) });
  assert.equal(result.suggestion.ingredients[0].amount, null);
});

test('conflicting exact-name amounts are kept unknown rather than choosing a convenient value', async () => {
  const result = await suggestDish('菜名：辣椒炒肉\n原文：辣椒100g、辣椒150g', { apiKey: 'synthetic', fetchImpl: async () => response([{ ...ingredient('辣椒'), amount: 100, quantityBasis: 'provided' }, ingredient('肉')]) });
  assert.equal(result.suggestion.ingredients[0].amount, null);
  assert.equal(result.suggestion.ingredients[0].quantityBasis, 'unknown');
  assert.match(result.suggestion.ingredients[0].reason, /冲突/);
});

test('a food label basis is not mistaken for an explicitly eaten ingredient quantity', async () => {
  const result = await suggestDish('菜名：辣椒炒肉\n原文：标签：辣椒100g含20kcal', { apiKey: 'synthetic', fetchImpl: async () => response([ingredient('辣椒'), ingredient('肉')]) });
  assert.equal(result.suggestion.ingredients[0].amount, null);
});

test('unsupported fractions and ranges keep quantities unknown', async () => {
  for (const [raw, name, amount] of [['1/2个鸡蛋', '鸡蛋', 0.5], ['1／2个鸡蛋', '鸡蛋', 0.5], ['辣椒100g-150g', '辣椒', null], ['辣椒100g～150g', '辣椒', null]]) {
    const result = await suggestDish(`菜名：${name}\n原文：${raw}`, { apiKey: 'synthetic', fetchImpl: async () => response([{ ...ingredient(name), amount, unit: name === '鸡蛋' ? 'piece' : 'g', quantityBasis: amount === null ? 'unknown' : 'estimated' }], name) });
    assert.equal(result.suggestion.ingredients[0].amount, null, raw);
    assert.equal(result.suggestion.ingredients[0].quantityBasis, 'unknown', raw);
  }
});

test('single approximate and state-qualified ingredient amounts remain usable while aggregate amounts are excluded', async () => {
  for (const [raw, amount] of [['西葫芦大约200g', 200], ['约200g西葫芦', 200], ['西葫芦熟重200g左右', 200], ['西葫芦（熟重）200g', 200], ['西葫芦200g左右', 200], ['西葫芦约100g，西葫芦150g', null], ['西葫芦约100g至150g', null], ['整道菜共200g西葫芦', null]]) {
    const result = await suggestDish(`菜名：清炒西葫芦\n原文：${raw}`, { apiKey: 'synthetic', fetchImpl: async () => response([ingredient('西葫芦')], '清炒西葫芦') });
    assert.equal(result.suggestion.ingredients[0].amount, amount, raw);
  }
});

test('unresolved taste and contradictory ingredient instructions ask locally', async () => {
  for (const [raw, question] of [['豆腐脑', /甜.*咸/], ['香辣虾，不放辣椒，但要多放辣椒', /辣椒/]]) {
    const result = await suggestDish(raw, { fetchImpl: () => assert.fail('clarification should happen before network') });
    assert.equal(result.provider, 'local');
    assert.equal(result.suggestion.ingredients.length, 0);
    assert.match(result.suggestion.questions[0], question);
  }
});

test('clarifies generic dish names before calling the model and accepts a supplied main ingredient', async () => {
  const input = '菜名：咖喱；实际食用数量：200g\n原文：咖喱\n已有说明（请保留原始输入）：咖喱，不知道主料是什么';
  for (const text of ['咖喱', '咖喱饭200g', '炖菜，主料未知', input]) {
    const result = await suggestDish(text, { fetchImpl: () => assert.fail('unresolved primary should stay local') });
    assert.equal(result.provider, 'local');
    assert.deepEqual(result.suggestion.ingredients, []);
    assert.match(result.suggestion.questions[0], /主料/);
  }
  for (const [text, title] of [[input + '，主料是鸡肉120g', '咖喱'], ['菜名：鸡肉咖喱\n原文：鸡肉咖喱', '鸡肉咖喱']]) {
    const result = await suggestDish(text, { apiKey: 'synthetic', fetchImpl: async () => response([ingredient('鸡肉')], title) });
    assert.equal(result.suggestion.ingredients[0].name, '鸡肉');
  }
});

test('explicit no oil rejects generic cooking-oil labels and retains unrelated names', async () => {
  const text = '菜名：西兰花炒虾仁\n原文：西兰花约180g，虾仁100g，不放油';
  for (const oil of ['用油', '炒菜用油', '烹调用油（少许）']) {
    await assert.rejects(suggestDish(text, { apiKey: 'synthetic', fetchImpl: async () => response([ingredient('西兰花'), ingredient('虾仁'), ingredient(oil)], '西兰花炒虾仁') }), e => e.code === 'dish_mismatch');
  }
  await assert.rejects(suggestDish(text.replace('不放油', '没放油'), {
    apiKey: 'synthetic', fetchImpl: async () => response(['西兰花', '虾仁', '花生油'].map(ingredient), '西兰花炒虾仁'),
  }), e => e.code === 'dish_mismatch');
  const result = await suggestDish(text, { apiKey: 'synthetic', fetchImpl: async () => response(['西兰花', '虾仁', '蚝油', '油麦菜'].map(ingredient), '西兰花炒虾仁') });
  assert.deepEqual(result.suggestion.ingredients.map(x => x.name), ['西兰花', '虾仁', '蚝油', '油麦菜']);
});

test('a redundant meat-state suffix does not lose or duplicate the user’s quantity', async () => {
  const text = '菜名：肉夹馍\n原文：白吉馍1个，猪肉熟重75g';
  const run = names => suggestDish(text, { apiKey: 'synthetic', fetchImpl: async () => response(names.map(ingredient), '肉夹馍') });
  const single = await run(['白吉馍', '猪肉熟肉']);
  assert.deepEqual(single.suggestion.ingredients.map(i => [i.name, i.amount, i.unit]), [['白吉馍', 1, 'piece'], ['猪肉', 75, 'g']]);
  const duplicate = await run(['猪肉', '猪肉熟肉', '猪里脊熟肉']);
  assert.deepEqual(duplicate.suggestion.ingredients.map(i => i.amount), [75, null, null]);
  const qualified = await run(['猪肉（去皮）', '猪肉熟肉']);
  assert.deepEqual(qualified.suggestion.ingredients.map(i => i.amount), [75, null]);
  const conflict = await suggestDish(`${text}，猪肉生重95g`, { apiKey: 'synthetic', fetchImpl: async () => response([ingredient('猪肉熟肉')], '肉夹馍') });
  assert.equal(conflict.suggestion.ingredients[0].amount, null);
});

test('a pepper-oil dish title does not require a separate fresh pepper ingredient', async () => {
  const result = await suggestDish('菜名：辣椒油炒肉\n原文：辣椒油炒肉', { apiKey: 'synthetic', fetchImpl: async () => response([ingredient('猪肉'), ingredient('辣椒油')], '辣椒油炒肉') });
  assert.equal(result.suggestion.ingredients.length, 2);
  assert.equal(result.suggestion.ingredients.some(i => i.name === '辣椒'), false);
});

test('recovers an unambiguous specific ingredient without reassigning competing portions', async () => {
  const title = '香煎三文鱼';
  const text = '菜名：香煎三文鱼；实际食用数量：200g\n原文：香煎三文鱼\n已有说明（请保留原始输入）：去皮大西洋三文鱼中段约120g';
  const run = (source, names) => suggestDish(source, { apiKey: 'synthetic', fetchImpl: async () => response(names.map(ingredient), title) });
  const single = await run(text, ['三文鱼']);
  assert.deepEqual(single.suggestion.ingredients.map(i => [i.name, i.amount]), [['去皮大西洋三文鱼中段', 120]]);
  const multiple = await run(text, ['三文鱼', '去皮大西洋三文鱼中段']);
  assert.deepEqual(multiple.suggestion.ingredients.map(i => i.amount), [null, 120]);
  for (const suffix of ['，烟熏三文鱼50g', '，另有带皮三文鱼', '，去皮大西洋三文鱼中段生重140g']) {
    const conflict = await run(text + suffix, ['三文鱼']);
    assert.deepEqual(conflict.suggestion.ingredients.map(i => [i.name, i.amount]), [['三文鱼', null]]);
  }
});
