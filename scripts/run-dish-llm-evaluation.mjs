import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import {
  assertCampaignProvider,
  assertCampaignStage,
  evaluationCampaignStateDir,
  getEvaluationCampaign,
} from "./dish-llm-campaigns.mjs";
import { casesForBatch } from "./dish-llm-evaluation-cases.mjs";
import { evaluateDishOutput } from "./dish-llm-evaluator.mjs";
import { getEvaluationProvider, requestEvaluationCandidate } from "./dish-llm-providers.mjs";
import { acquireEvaluationRequestLease, finishAttempt, openEvaluationState, reserveAttempt } from "./dish-llm-run-state.mjs";

export class EvaluationCliError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "EvaluationCliError";
    this.code = code;
  }
}

function parseArguments(argv) {
  const result = { campaign: null, batch: null, provider: null, pricingChecked: null, dryRun: false, pairedReviewed: false };
  const seen = new Set();
  const valueFlags = new Map([
    ["--campaign", "campaign"],
    ["--batch", "batch"],
    ["--provider", "provider"],
    ["--pricing-checked", "pricingChecked"],
  ]);
  const booleanFlags = new Map([
    ["--dry-run", "dryRun"],
    ["--paired-reviewed", "pairedReviewed"],
  ]);

  for (let index = 0; index < argv.length; index++) {
    const flag = argv[index];
    if (seen.has(flag)) throw new EvaluationCliError("invalid_arguments", "验收参数重复");
    if (booleanFlags.has(flag)) {
      seen.add(flag);
      result[booleanFlags.get(flag)] = true;
      continue;
    }
    if (valueFlags.has(flag)) {
      const value = argv[index + 1];
      if (!value || value.startsWith("--")) throw new EvaluationCliError("invalid_arguments", "验收参数缺少值");
      seen.add(flag);
      result[valueFlags.get(flag)] = value;
      index++;
      continue;
    }
    throw new EvaluationCliError("invalid_arguments", "验收参数不受支持");
  }

  if (!['paired', 'followup'].includes(result.batch) || !result.provider) {
    throw new EvaluationCliError("invalid_arguments", "验收批次或提供商无效");
  }
  if (result.batch === "followup" && !result.pairedReviewed) {
    throw new EvaluationCliError("paired_review_required", "复测前必须完成人工配对审阅");
  }
  return result;
}

function chinaToday() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function safeProvider(providerId) {
  try {
    return getEvaluationProvider(providerId);
  } catch {
    throw new EvaluationCliError("invalid_arguments", "验收提供商无效");
  }
}

export async function runDishEvaluation({
  argv,
  env = process.env,
  fetchImpl = fetch,
  stateDir = resolve(".qa/dish-llm-evaluation"),
  write = (line) => process.stdout.write(`${line}\n`),
  today = chinaToday(),
  requestCandidate = requestEvaluationCandidate,
} = {}) {
  const args = parseArguments(argv ?? []);
  const provider = safeProvider(args.provider);
  const campaign = getEvaluationCampaign(args.campaign);
  assertCampaignProvider(campaign, provider.id);
  const cases = casesForBatch(args.batch);

  if (args.dryRun) {
    for (const caseDefinition of cases) write(`${caseDefinition.id}\t${provider.id}/${provider.model}\tdry-run`);
    return {
      dryRun: true,
      campaign: campaign?.id ?? null,
      batch: args.batch,
      provider: provider.id,
      model: provider.model,
      caseIds: cases.map((value) => value.id),
      attempted: 0,
      skipped: 0,
      passed: 0,
      failed: 0,
    };
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(args.pricingChecked ?? "") || args.pricingChecked !== today) {
    throw new EvaluationCliError("pricing_check_required", "真实调用前必须完成当日免费状态核对");
  }
  const apiKey = env?.[provider.keyEnv];
  if (typeof apiKey !== "string" || !apiKey.trim()) {
    throw new EvaluationCliError("not_configured", "验收提供商尚未在本机配置");
  }

  const state = await openEvaluationState(evaluationCampaignStateDir(stateDir, campaign));
  const validateStage = (attempts) => assertCampaignStage(campaign, {
    batch: args.batch,
    providerId: provider.id,
    attempts,
    pairedCaseIds: casesForBatch("paired").map((value) => value.id),
    followupCaseIds: casesForBatch("followup").map((value) => value.id),
  });
  validateStage(state.data.attempts);
  let attempted = 0;
  let skipped = 0;
  let passed = 0;
  let failed = 0;
  const stopCodes = new Set(["authentication_failed", "access_forbidden", "rate_limited", "not_configured"]);

  for (const caseDefinition of cases) {
    const releaseRequestLease = await acquireEvaluationRequestLease(stateDir);
    try {
      state.data = (await openEvaluationState(state.dir)).data;
      const alreadyCounted = state.data.attempts.some((attempt) =>
        attempt.caseId === caseDefinition.id && attempt.provider === provider.id);
      if (alreadyCounted) {
        skipped++;
        write(`${caseDefinition.id}\t${provider.id}/${provider.model}\tskipped\talready_counted`);
        continue;
      }
      const attempt = await reserveAttempt(state, {
        caseId: caseDefinition.id,
        provider: provider.id,
        model: provider.model,
      }, { validateAttempts: validateStage });
      attempted++;
      let response;
      try {
        response = await requestCandidate(provider.id, caseDefinition.input, { apiKey, fetchImpl });
      } catch (error) {
        const code = typeof error?.code === "string" ? error.code : "provider_error";
        await finishAttempt(state, attempt.id, { status: "failed", code, durationMs: null, hardFailures: [code], candidate: null });
        failed++;
        write(`${caseDefinition.id}\t${provider.id}/${provider.model}\tfailed\t${code}`);
        if (stopCodes.has(code)) throw error;
        continue;
      }

      const evaluation = evaluateDishOutput(caseDefinition, response.content, {
        provider: response.provider,
        model: response.model,
        durationMs: response.durationMs,
      });
      const status = evaluation.passed ? "passed" : "failed";
      const code = evaluation.passed ? null : "quality_gate_failed";
      await finishAttempt(state, attempt.id, {
        status,
        code,
        durationMs: evaluation.durationMs,
        hardFailures: evaluation.hardFailures,
        candidate: evaluation.candidate,
      });
      if (evaluation.passed) passed++;
      else failed++;
      write(`${caseDefinition.id}\t${provider.id}/${provider.model}\t${status}\t${evaluation.hardFailures.join(",") || "ok"}`);
    } finally {
      await releaseRequestLease();
    }
  }

  return {
    dryRun: false,
    campaign: campaign?.id ?? null,
    batch: args.batch,
    provider: provider.id,
    model: provider.model,
    caseIds: cases.map((value) => value.id),
    attempted,
    skipped,
    passed,
    failed,
  };
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  runDishEvaluation({ argv: process.argv.slice(2) })
    .catch((error) => {
      process.stderr.write(`验收停止：${typeof error?.code === "string" ? error.code : "local_error"}\n`);
      process.exitCode = 1;
    });
}
