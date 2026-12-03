import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, existsSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openEvaluationState, reserveAttempt } from './dish-llm-run-state.mjs';
import * as providers from './dish-llm-providers.mjs';

test('an existing twenty-slot ledger cannot be reopened with a larger budget', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'dish-budget-'));
  await openEvaluationState(dir);
  await assert.rejects(openEvaluationState(dir, { maxRequests: 26 }), e => e.code === 'invalid_state');
});

test('the independent twenty-six-slot ledger refuses its twenty-seventh reservation', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'dish-budget26-'));
  const state = await openEvaluationState(dir, { maxRequests: 26 });
  for (let i = 0; i < 26; i++) await reserveAttempt(state, { caseId: `case-${i}`, provider: 'bigmodel', model: 'glm-4-flash-250414' });
  await assert.rejects(reserveAttempt(state, { caseId: 'case-27', provider: 'bigmodel', model: 'glm-4-flash-250414' }), e => e.code === 'request_budget_exhausted');
  assert.equal(JSON.parse(readFileSync(join(dir, 'state.json'))).attempts.length, 26);
  await assert.rejects(openEvaluationState(dir), e => e.code === 'invalid_state');
});

test('the prompt experiment sends examples and deterministic parameters without altering baseline requests', async () => {
  assert.equal(typeof providers.requestGeneralPromptCandidate, 'function');
  for (const experiment of [true, false]) {
    const request = experiment ? providers.requestGeneralPromptCandidate : (text, options) => providers.requestEvaluationCandidate('bigmodel', text, options);
    await request('合成菜描述', { apiKey: 'synthetic-secret', fetchImpl: async (url, init) => {
      const body = JSON.parse(init.body);
      assert.equal(url, 'https://open.bigmodel.cn/api/paas/v4/chat/completions');
      assert.equal(body.model, 'glm-4-flash-250414');
      assert.deepEqual(body.response_format, { type: 'json_object' });
      assert.equal(body.messages.at(-1).content, '合成菜描述');
      assert.equal(body.messages.length, experiment ? 8 : 2);
      assert.equal(body.do_sample, experiment ? false : undefined);
      assert.equal(body.temperature, experiment ? undefined : 0.1);
      return Response.json({ choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: '{}' } }] });
    } });
  }
});

test('diagnostics never preserve arbitrary fields or values and calibrated scoring recognizes pork cuts', async () => {
  const { diagnoseOutput, scorePromptOutput } = await import('./bigmodel-general-score.mjs');
  assert.deepEqual(diagnoseOutput('not json'), ['json_syntax:$']);
  const sample = { version: 1, dishName: '鱼香肉丝', summary: '待核对', ingredients: [{ name: '猪里脊肉', amount: null, unit: 'g', preparation: '切丝', quantityBasis: 'unknown', reason: '常见组成，需核对' }], questions: [] };
  const score = scorePromptOutput({ id: 'pork', input: '鱼香肉丝', requiredGroups: [['猪肉', '肉丝']] }, JSON.stringify(sample), { provider: 'bigmodel', model: 'synthetic', durationMs: 1 });
  assert.ok(score.legacy.hardFailures.includes('missing_required_ingredient'));
  assert.equal(score.calibrated.passed, true);
  const bad = structuredClone(sample);
  bad.ingredients[0].unit = 'sensitive-value';
  bad['sensitive-secret-key'] = 'sensitive-value';
  const diagnostic = diagnoseOutput(JSON.stringify(bad));
  assert.ok(diagnostic.includes('extra_field:$'));
  assert.ok(diagnostic.includes('enum:$.ingredients[].unit'));
  assert.equal(JSON.stringify(diagnostic).includes('sensitive'), false);
  delete bad.summary;
  assert.ok(diagnoseOutput(JSON.stringify(bad)).includes('missing:$.summary'));
});

test('dry-run has twenty-six entries and missing credentials cannot create a ledger', async () => {
  const { runGeneralPrompt } = await import('./run-bigmodel-general-prompt.mjs');
  const root = mkdtempSync(join(tmpdir(), 'dish-prompt-'));
  const lines = [];
  const result = await runGeneralPrompt({ argv: ['--dry-run'], root, env: {}, write: line => lines.push(line) });
  assert.equal(result.attempted, 0);
  assert.equal(lines.length, 26);
  assert.equal(existsSync(join(root, 'bigmodel-general-prompt-v1')), false);
  await assert.rejects(runGeneralPrompt({ argv: ['--pricing-checked', '2026-11-25'], today: '2026-11-25', root, env: {}, write: () => {} }), e => e.code === 'not_configured');
  assert.equal(existsSync(join(root, 'bigmodel-general-prompt-v1')), false);
});

test('an access denial is counted once and resume completes only the remaining twenty-five entries', async () => {
  const { runGeneralPrompt } = await import('./run-bigmodel-general-prompt.mjs');
  const root = mkdtempSync(join(tmpdir(), 'dish-prompt-resume-'));
  const options = { argv: ['--pricing-checked', '2026-11-25'], today: '2026-11-25', root, env: { BIGMODEL_API_KEY: 'secret-marker' }, write: () => {} };
  let calls = 0;
  await assert.rejects(runGeneralPrompt({ ...options, request: async () => { calls++; const error = new Error('unsafe raw body'); error.code = 'access_forbidden'; throw error; } }), e => e.code === 'access_forbidden');
  assert.equal(calls, 1);
  const sample = { version: 1, dishName: '合成', summary: '待核对', ingredients: [], questions: ['组成是什么？'] };
  const result = await runGeneralPrompt({ ...options, request: async () => { calls++; return { content: JSON.stringify(sample), durationMs: 1 }; } });
  assert.equal(result.attempted, 25);
  assert.equal(calls, 26);
  const path = join(root, 'bigmodel-general-prompt-v1', 'state.json');
  const state = JSON.parse(readFileSync(path));
  assert.equal(state.attempts.length, 26);
  assert.equal(new Set(state.attempts.map(a => a.caseId)).size, 26);
  assert.equal(readFileSync(path, 'utf8').includes('secret-marker'), false);
  assert.equal((await runGeneralPrompt({ ...options, request: () => assert.fail('completed campaign called network') })).attempted, 0);
  writeFileSync(join(root, 'bigmodel-general-prompt-v1', 'manifest.json'), '{}');
  await assert.rejects(runGeneralPrompt({ ...options, request: () => assert.fail('changed campaign called network') }), e => e.code === 'experiment_changed');
});

test('a stale pricing date stops before state or network and unknown options cannot override the model', async () => {
  const { runGeneralPrompt } = await import('./run-bigmodel-general-prompt.mjs');
  const root = mkdtempSync(join(tmpdir(), 'dish-prompt-date-'));
  for (const [argv, code] of [[['--pricing-checked', '2026-11-24'], 'pricing_check_required'], [['--model', 'paid'], 'invalid_arguments']]) {
    await assert.rejects(runGeneralPrompt({ argv, root, today: '2026-11-25', env: { BIGMODEL_API_KEY: 'secret-marker' }, request: () => assert.fail('invalid request called network') }), e => e.code === code);
  }
  assert.equal(existsSync(join(root, 'bigmodel-general-prompt-v1')), false);
});
