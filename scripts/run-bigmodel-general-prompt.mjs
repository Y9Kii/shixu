import { createHash } from 'node:crypto';
import { readFileSync, existsSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { GENERAL_CASES } from './bigmodel-general-cases.mjs';
import { scorePromptOutput } from './bigmodel-general-score.mjs';
import { requestGeneralPromptCandidate } from './dish-llm-providers.mjs';
import { acquireEvaluationRequestLease, openEvaluationState, reserveAttempt, finishAttempt } from './dish-llm-run-state.mjs';

const fail = code => { const error = new Error(code); error.code = code; throw error; };
const todayChina = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
export function experimentFingerprint() {
  const files = ['../docs/evaluation/bigmodel-general-prompt-v1.md', './bigmodel-general-prompt.mjs', './bigmodel-general-cases.mjs', './bigmodel-general-score.mjs', './dish-llm-providers.mjs', './dish-llm-evaluator.mjs', './dish-llm-evaluation-cases.mjs', './run-bigmodel-general-prompt.mjs', './dish-llm-run-state.mjs', '../shared/aiDishContract.mjs', '../server/dishProviderResult.mjs', '../server/dishInputFacts.mjs', '../server/dishIdentity.mjs', '../server/dishIngredientNames.mjs', '../shared/dishPreparation.mjs', '../server/dishAi.mjs'];
  const hash = createHash('sha256');
  for (const file of files) hash.update(readFileSync(new URL(file, import.meta.url)).toString().replace(/\r\n/g, '\n'));
  return hash.digest('hex');
}

export async function runGeneralPrompt({ argv = [], env = process.env, root = resolve('.qa'), today = todayChina(), write = line => process.stdout.write(`${line}\n`), request = requestGeneralPromptCandidate } = {}) {
  const dry = argv.length === 1 && argv[0] === '--dry-run';
  if (!dry && !(argv.length === 2 && argv[0] === '--pricing-checked' && /^\d{4}-\d{2}-\d{2}$/.test(argv[1]))) fail('invalid_arguments');
  if (dry) { GENERAL_CASES.forEach(c => write(`${c.section}\t${c.id}\tdry-run`)); return { attempted: 0 }; }
  if (argv[1] !== today) fail('pricing_check_required');
  if (!env.BIGMODEL_API_KEY?.trim()) fail('not_configured');
  const dir = join(root, 'bigmodel-general-prompt-v1');
  const release = await acquireEvaluationRequestLease(join(root, 'dish-llm-evaluation'));
  let attempted = 0;
  try {
    const manifest = { version: 1, fingerprint: experimentFingerprint(), model: 'glm-4-flash-250414', maxRequests: 26 };
    const manifestPath = join(dir, 'manifest.json');
    const statePath = join(dir, 'state.json');
    if (existsSync(statePath) && !existsSync(manifestPath)) fail('manifest_missing');
    if (existsSync(manifestPath) && readFileSync(manifestPath, 'utf8').trim() !== JSON.stringify(manifest)) fail('experiment_changed');
    const state = await openEvaluationState(dir, { maxRequests: 26 });
    if (!existsSync(manifestPath)) writeFileSync(manifestPath, `${JSON.stringify(manifest)}\n`, { flag: 'wx' });
    for (const c of GENERAL_CASES) {
      if (experimentFingerprint() !== manifest.fingerprint) fail('experiment_changed');
      if (state.data.attempts.some(a => a.caseId === c.id)) { write(`${c.section}\t${c.id}\tskipped`); continue; }
      const attempt = await reserveAttempt(state, { caseId: c.id, provider: 'bigmodel', model: manifest.model });
      attempted++;
      let response;
      try { response = await request(c.input, { apiKey: env.BIGMODEL_API_KEY }); }
      catch (error) {
        const allowed = ['authentication_failed', 'access_forbidden', 'rate_limited', 'not_configured', 'timeout', 'invalid_response', 'provider_error'];
        const code = allowed.includes(error?.code) ? error.code : 'provider_error';
        await finishAttempt(state, attempt.id, { status: 'failed', code, durationMs: null, hardFailures: [code], candidate: null });
        write(`${c.section}\t${c.id}\tfailed\t${code}`);
        if (['authentication_failed', 'access_forbidden', 'rate_limited', 'not_configured'].includes(code)) fail(code);
        continue;
      }
      const score = scorePromptOutput(c, response.content, { provider: 'bigmodel', model: manifest.model, durationMs: response.durationMs });
      const result = score.calibrated;
      await finishAttempt(state, attempt.id, { status: result.passed ? 'passed' : 'failed', code: result.passed ? null : 'quality_gate_failed', durationMs: result.durationMs, hardFailures: result.hardFailures, candidate: result.candidate });
      // Only whitelisted derived score fields; never persist provider content.
      writeFileSync(join(dir, `${attempt.id}-score.json`), JSON.stringify({ caseId: c.id, section: c.section, legacyFailures: score.legacy.hardFailures, calibratedFailures: result.hardFailures, diagnostics: score.diagnostics }), { flag: 'wx' });
      write(`${c.section}\t${c.id}\t${result.passed ? 'passed' : 'failed'}\t${result.hardFailures.join(',') || 'ok'}`);
    }
    return { attempted };
  } finally { await release(); }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  runGeneralPrompt({ argv: process.argv.slice(2) }).catch(error => {
    const allowed = ['invalid_arguments', 'pricing_check_required', 'not_configured', 'experiment_changed', 'manifest_missing', 'authentication_failed', 'access_forbidden', 'rate_limited', 'invalid_state', 'request_budget_exhausted'];
    process.stderr.write(`实验停止：${allowed.includes(error?.code) ? error.code : 'local_error'}\n`);
    process.exitCode = 1;
  });
}
