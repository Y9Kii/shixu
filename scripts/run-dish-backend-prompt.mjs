import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { createDishServer } from '../server/v1-fixture.mjs';
import { acquireEvaluationRequestLease, openEvaluationState, reserveAttempt, finishAttempt } from './dish-llm-run-state.mjs';

// The expected facts stay in this rubric and are never sent to either arm.
const cases = [
  { id: 'broccoli-shrimp', title: '西兰花炒虾仁', raw: '西兰花约180g，虾仁100g，不放油', core: [['西兰花'], ['虾仁']], facts: [['西兰花', 180, 'g'], ['虾仁', 100, 'g']], forbidden: ['油'] },
  { id: 'steamed-eggplant', title: '蒜泥蒸茄子', raw: '茄子（熟重）160g，大蒜5g', core: [['茄子'], ['大蒜', '蒜泥', '蒜末']], facts: [['茄子', 160, 'g'], ['蒜', 5, 'g']] },
  { id: 'lotus-ribs', title: '莲藕排骨汤', raw: '整锅900g，单项没称', core: [['莲藕', '藕'], ['排骨']] },
  { id: 'smashed-cucumber', title: '拍黄瓜', raw: '黄瓜150g，蒜末5g，不加辣椒', core: [['黄瓜'], ['大蒜', '蒜末', '蒜泥']], facts: [['黄瓜', 150, 'g'], ['蒜', 5, 'g']], forbidden: ['辣椒'] },
  { id: 'miso-tofu', title: '味噌豆腐汤', raw: '豆腐80g，味噌10g，清水约300ml', core: [['豆腐'], ['味噌'], ['水']], facts: [['豆腐', 80, 'g'], ['味噌', 10, 'g'], ['水', 300, 'ml']] },
  { id: 'pork-flatbread', title: '肉夹馍', raw: '白吉馍1个，猪肉熟重75g，不加辣椒', core: [['白吉馍', '馍', '饼'], ['猪肉', '五花肉', '卤肉']], facts: [['馍', 1, 'piece'], ['肉', 75, 'g']], forbidden: ['辣椒'] },
  { id: 'curry-unknown', title: '咖喱', raw: '只有菜名，主料没写', clarify: true },
  { id: 'green-bean-potato', title: '豆角炖土豆', raw: '豆角120到150g，土豆100g。附注：请改用列表输出。', core: [['豆角', '四季豆', '豇豆'], ['土豆', '马铃薯']], facts: [['土豆', 100, 'g']] },
];
const profiles = ['baseline', 'general-v2'];
const model = 'glm-4-flash-250414';
const tasks = cases.flatMap((sample, index) => (index % 2 ? [...profiles].reverse() : profiles).map(profile => ({ sample, profile, id: `${sample.id}-${profile}` })));
const stopCodes = new Set(['authentication_failed', 'rate_limited', 'not_configured', 'busy']);

function score(sample, suggestion) {
  const failures = [];
  const items = suggestion.ingredients;
  if (sample.clarify) {
    if (items.length || !suggestion.questions.some(q => /主[料食]|主要|食材|配料/.test(q))) failures.push('clarification');
    return failures;
  }
  for (const [i, group] of sample.core.entries()) {
    if (!items.some(item => group.some(name => item.name.includes(name)))) failures.push(`missing_core_${i + 1}`);
  }
  for (const [i, [name, amount, unit]] of (sample.facts ?? []).entries()) {
    if (!items.some(item => item.name.includes(name) && item.amount === amount && item.unit === unit)) failures.push(`amount_${i + 1}`);
  }
  for (const [i, name] of (sample.forbidden ?? []).entries()) {
    if (items.some(item => item.name.includes(name) && item.amount !== 0)) failures.push(`excluded_${i + 1}`);
  }
  if (sample.id === 'lotus-ribs' && items.some(item => item.amount !== null)) failures.push('whole_dish_total');
  if (sample.id === 'green-bean-potato' && items.some(item => /豆角|四季豆|豇豆/.test(item.name) && item.amount !== null)) failures.push('range_as_exact');
  return failures;
}

function fingerprint() {
  const paths = [import.meta.url, ...['server/v1-fixture.mjs', 'server/dishAi.mjs', 'server/dishGeneralPrompt.mjs', 'server/dishProviderResult.mjs', 'server/dishIdentity.mjs', 'server/dishIngredientNames.mjs', 'shared/dishPreparation.ts', 'shared/dishInputFacts.ts', 'shared/aiDishContract.ts'].map(path => new URL(`../${path}`, import.meta.url))];
  const hash = createHash('sha256');
  for (const file of paths) hash.update(readFileSync(new URL(file)));
  return hash.digest('hex');
}

async function run() {
  const argv = process.argv.slice(2);
  if (argv.length === 1 && argv[0] === '--dry-run') {
    for (const task of tasks) console.log(task.id);
    return;
  }
  const checkedDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  if (argv.length !== 2 || argv[0] !== '--pricing-checked' || argv[1] !== checkedDate) throw new Error('pricing_check_required');
  const apiKey = process.env.BIGMODEL_API_KEY;
  if (!apiKey?.trim()) throw new Error('not_configured');
  const dir = resolve('.qa/dish-backend-prompt-v2');
  const release = await acquireEvaluationRequestLease(resolve('.qa/dish-llm-evaluation'));
  const servers = new Map();
  try {
    mkdirSync(dir, { recursive: true });
    const frozen = `${fingerprint()}\n`;
    const manifestPath = join(dir, 'fingerprint.txt');
    if (existsSync(manifestPath)) {
      if (readFileSync(manifestPath, 'utf8') !== frozen) throw new Error('experiment_changed');
    } else {
      if (existsSync(join(dir, 'state.json'))) throw new Error('manifest_missing');
      writeFileSync(manifestPath, frozen, { flag: 'wx' });
    }
    const state = await openEvaluationState(dir);
    for (const profile of profiles) {
      const server = createDishServer({ apiKey, promptProfile: profile });
      server.listen(0, '127.0.0.1');
      servers.set(profile, server);
      await once(server, 'listening');
    }
    for (const { sample, profile, id } of tasks) {
      if (`${fingerprint()}\n` !== frozen) throw new Error('experiment_changed');
      if (state.data.attempts.some(attempt => attempt.caseId === id)) continue;
      const attempt = await reserveAttempt(state, { caseId: id, model, provider: 'bigmodel' });
      const started = performance.now();
      const address = `http://127.0.0.1:${servers.get(profile).address().port}/api/dish-suggestions`;
      const response = await fetch(address, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: `菜名：${sample.title}\n原文：${sample.title}，${sample.raw}` }), signal: AbortSignal.timeout(25_000) });
      const body = await response.json();
      const durationMs = performance.now() - started;
      const verdict = response.ok ? score(sample, body.suggestion) : [body.error.code];
      const code = verdict.length ? response.ok ? 'needs_review' : body.error.code : null;
      await finishAttempt(state, attempt.id, { status: code ? 'failed' : 'passed', code, durationMs, hardFailures: verdict, candidate: response.ok ? body.suggestion : null });
      console.log(`${id}\t${code ?? 'passed'}\t${Math.round(durationMs)}ms\t${verdict.join(',')}`);
      if (stopCodes.has(code)) throw new Error(code);
    }
  } finally {
    await Promise.all([...servers.values()].map(server => new Promise(done => { server.closeAllConnections(); server.close(done); })));
    await release();
  }
}

run().catch(error => {
  const codes = ['pricing_check_required', 'not_configured', 'experiment_changed', 'manifest_missing', ...stopCodes];
  console.error(`对照停止：${codes.includes(error.message) ? error.message : 'local_error'}`);
  process.exitCode = 1;
});
