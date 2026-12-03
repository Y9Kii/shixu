import test from 'node:test';
import assert from 'node:assert/strict';
import { localDishClarification, parseProviderDish } from './dishProviderResult.mjs';
import { suggestDish } from './dishAi.mjs';

const request = (extra = '', name = '水煮鲈鱼') => `菜名：${name}\n原文：${name}${extra ? `\n${extra}` : ''}`;
const ingredient = (name, preparation = '生原料') => ({ name, preparation, amount: null, unit: 'g', quantityBasis: 'unknown', reason: '数量未提供' });
const candidate = (names, preparation = '生原料', dishName = '水煮鲈鱼') => JSON.stringify({ version: 1, dishName, summary: '候选', ingredients: names.map(name => ingredient(name, preparation)), questions: [] });

test('bare water-boiled fish and a generic boil are clarified locally before the provider', async () => {
  for (const text of [request(), request('本人选择的做法：煮')]) {
    assert.ok(localDishClarification(text)?.questions.length);
    const result = await suggestDish(text, { apiKey: 'synthetic', fetchImpl: () => assert.fail('must clarify locally') });
    assert.equal(result.provider, 'local');
  }
});

test('uncertain fish produces only its supported primary with an unknown amount locally', async () => {
  const text = request('做法澄清：做法暂不确定');
  const result = await suggestDish(text, { apiKey: 'synthetic', fetchImpl: () => assert.fail('uncertain preparation must stay local') });
  assert.equal(result.provider, 'local');
  assert.deepEqual(result.suggestion.ingredients.map(i => [i.name, i.amount, i.quantityBasis]), [['鲈鱼', null, 'unknown']]);
  assert.match(result.suggestion.summary, /未知|不确定/);
});

test('shared preparation policy uses current fact lines and bounded fish names', async () => {
  const { dishPreparationPolicy, uncertainFishSuggestion } = await import('../shared/dishPreparation.mjs');
  for (const [text, needsClarification, style] of [
    [request(), true, null], [request('本人选择的做法：煮'), true, null],
    [request('做法澄清：清水煮'), false, 'clear'], [request('做法澄清：川式麻辣'), false, 'spicy'],
    [request('做法澄清：做法暂不确定'), false, 'unknown'], [request('做法澄清：其他：番茄汤煮'), false, 'other'],
    [request('做法澄清：其他：'), true, null], [request('本人选择的做法：蒸'), false, 'other'],
    [request('本人选择的做法：焖'), false, 'other'], [request('本人选择的做法：炸'), false, 'other'], [request('本人选择的做法：生食'), false, 'other'],
    [request('已有说明（请保留原始输入）：清水煮'), false, 'clear'],
    [request('已有说明（含AI假设，未经本人确认）：川式麻辣'), true, null],
    [request('做法澄清：清水煮', '川式麻辣水煮鱼'), false, 'clear'],
    [request('已有说明（请保留原始输入）：这次川式麻辣\n做法澄清：清水煮'), false, 'clear'],
    [request('本人选择的做法：蒸\n做法澄清：清水煮'), false, 'clear'],
    [request('做法澄清：清水煮', '清水煮鸡胸'), false, null],
  ]) assert.deepEqual(dishPreparationPolicy(text), { needsClarification, style }, text);
  assert.equal(uncertainFishSuggestion(request()), null);
  assert.equal(uncertainFishSuggestion(request('做法澄清：做法暂不确定', '番茄炒蛋')), null);
});

test('explicit current exclusions reject oil, peppercorn and chilli before ingredient supplementation', () => {
  for (const [fact, excluded] of [['不放油', '食用油'], ['不放油', '花椒油'], ['不放花椒', '花椒'], ['不放辣椒', '干辣椒'], ['不放油、花椒和辣椒', '辣椒'], ['食用油0g', '食用油']]) {
    assert.throws(() => parseProviderDish(candidate(['鲈鱼', excluded]), request(`已有说明（请保留原始输入）：清水煮，${fact}`)), error => error.code === 'dish_mismatch', fact);
  }
});

test('exclusion boundaries preserve oil subtypes, fish sauce, negative quantities and generated notes', () => {
  for (const [fact, names] of [
    ['不放花椒油', ['鲈鱼', '食用油']], ['不放辣椒油', ['鲈鱼', '辣椒']],
    ['不放鱼露', ['鲈鱼']], ['食用油-10g', ['鲈鱼', '食用油']],
    ['食用油10g', ['鲈鱼', '食用油']], ['清水煮', ['鲈鱼', '食用油']],
  ]) assert.doesNotThrow(() => parseProviderDish(candidate(names), request(`已有说明（请保留原始输入）：${fact}`)), fact);
  assert.doesNotThrow(() => parseProviderDish(candidate(['鲈鱼', '油']), request('已有说明（含AI假设，未经本人确认）：不放油')));
  assert.throws(() => parseProviderDish(candidate(['猪肉']), request('原文：不放鱼露')), error => error.code === 'dish_mismatch');
});

test('explicit boiling styles reject a clearly steamed fish candidate but not a raw primary', () => {
  for (const style of ['清水煮', '川式麻辣']) {
    const text = request(`做法澄清：${style}`);
    assert.throws(() => parseProviderDish(candidate(['鲈鱼'], '清蒸'), text), error => error.code === 'dish_mismatch');
    assert.doesNotThrow(() => parseProviderDish(candidate(['鲈鱼']), text));
  }
});

test('other preparation and its exclusions reach the provider without a Sichuan default', async () => {
  const text = request('做法澄清：其他：番茄汤煮，不放花椒');
  const result = await suggestDish(text, { apiKey: 'synthetic', fetchImpl: async () => Response.json({ choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: candidate(['鲈鱼', '番茄']) } }] }) });
  assert.equal(result.provider, 'bigmodel');
  assert.throws(() => parseProviderDish(candidate(['鲈鱼', '花椒']), text), error => error.code === 'dish_mismatch');
});

test('conflicting provider preparation is exposed as dish_mismatch without automatic retries', async () => {
  let calls = 0;
  await assert.rejects(suggestDish(request('做法澄清：川式麻辣'), { apiKey: 'synthetic', fetchImpl: async () => {
    calls++;
    return Response.json({ choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: candidate(['鲈鱼'], '清蒸') } }] });
  } }), error => error.code === 'dish_mismatch');
  assert.equal(calls, 1);
});

test('plain descriptions and repeated exclusions retain their literal scope', () => {
  for (const text of ['水煮鲈鱼，不放油', request('已有说明（请保留原始输入）：不放油、不放花椒、不放辣椒')]) {
    for (const name of text.includes('花椒') ? ['食用油', '花椒', '辣椒'] : ['食用油']) {
      const title = text.startsWith('菜名') ? '水煮鲈鱼' : text;
      assert.throws(() => parseProviderDish(candidate(['鲈鱼', name], '生原料', title), text), error => error.code === 'dish_mismatch');
    }
  }
});

test('zero is an exclusion only for an explicit ingredient quantity, preserving provider zero and label context', () => {
  for (const raw of ['0g食用油', '食用油0.0毫升']) assert.throws(() => parseProviderDish(candidate(['鲈鱼', '食用油']), request(`已有说明（请保留原始输入）：${raw}`)), error => error.code === 'dish_mismatch');
  for (const raw of ['食用油0.1g', '-0g食用油', '−0g食用油', '标签：食用油0g']) assert.doesNotThrow(() => parseProviderDish(candidate(['鲈鱼', '食用油']), request(`已有说明（请保留原始输入）：${raw}`)));
  const oil = { ...ingredient('食用油'), amount: 0, quantityBasis: 'provided' };
  const value = JSON.parse(candidate(['鲈鱼']));
  value.ingredients.push(oil);
  assert.equal(parseProviderDish(JSON.stringify(value), request('已有说明（请保留原始输入）：食用油0g')).ingredients[1].amount, 0);
});

test('ingredient coverage respects coordinated current exclusions and ignores generated exclusions', () => {
  const title = '辣椒炒肉';
  const source = candidate(['猪肉'], '生原料', title);
  const excluded = parseProviderDish(source, request('已有说明（请保留原始输入）：不放油和辣椒', title));
  assert.deepEqual(excluded.ingredients.map(item => item.name), ['猪肉']);
  const generated = parseProviderDish(source, request('已有说明（含AI假设，未经本人确认）：不放辣椒', title));
  assert.ok(generated.ingredients.some(item => item.name === '辣椒'));
});

test('negated preparation descriptions cannot contradict affirmative clear-water facts', async () => {
  const { dishPreparationPolicy } = await import('../shared/dishPreparation.mjs');
  assert.deepEqual(dishPreparationPolicy(request('已有说明（请保留原始输入）：清水煮，不是川式，不麻辣')), { needsClarification: false, style: 'clear' });
});

test('no cooking oil does not exclude sauce or vegetables whose names contain the oil character', () => {
  for (const name of ['酱油', '蚝油', '油麦菜', '奶油生菜']) {
    assert.doesNotThrow(() => parseProviderDish(candidate(['鲈鱼', name]), request('已有说明（请保留原始输入）：清水煮，不放油')), name);
  }
});

test('literal exclusions in the dish title remain facts after a cooking clarification', () => {
  const title = '无油水煮鲈鱼';
  assert.throws(() => parseProviderDish(candidate(['鲈鱼', '食用油'], '生原料', title), request('做法澄清：清水煮', title)), error => error.code === 'dish_mismatch');
});

test('clear-water wording attached to the current name in the original input is not truncated', async () => {
  const { dishPreparationPolicy } = await import('../shared/dishPreparation.mjs');
  assert.deepEqual(dishPreparationPolicy(request('原文：清水煮鲈鱼')), { needsClarification: false, style: 'clear' });
});

test('uncertain and other preparation keep explicit ingredient quantities without borrowing cooked dish weight', () => {
  const prefix = '菜名：水煮鲈鱼；实际食用数量：250g\n原文：水煮鲈鱼';
  const uncertain = localDishClarification(`${prefix}\n已有说明（请保留原始输入）：鲈鱼200g\n做法澄清：做法暂不确定`);
  assert.deepEqual([uncertain.ingredients[0].amount, uncertain.ingredients[0].quantityBasis], [200, 'provided']);
  const unknown = localDishClarification(`${prefix}\n做法澄清：做法暂不确定`);
  assert.equal(unknown.ingredients[0].amount, null);
  const other = parseProviderDish(candidate(['鲈鱼']), `${prefix}\n做法澄清：其他：番茄汤煮，鲈鱼200g`);
  assert.deepEqual([other.ingredients[0].amount, other.ingredients[0].quantityBasis], [200, 'provided']);
  assert.equal(parseProviderDish(candidate(['鲈鱼']), `${prefix}\n做法澄清：其他：番茄汤煮`).ingredients[0].amount, null);
});

test('a candidate that explicitly says it is not steamed is not rejected as steamed', () => {
  assert.doesNotThrow(() => parseProviderDish(candidate(['鲈鱼'], '清水煮，不是清蒸'), request('做法澄清：清水煮')));
  assert.throws(() => parseProviderDish(candidate(['鲈鱼'], '清蒸'), request('做法澄清：清水煮')), error => error.code === 'dish_mismatch');
});
