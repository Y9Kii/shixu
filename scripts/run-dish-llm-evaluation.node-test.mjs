import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { EvaluationProviderError } from "./dish-llm-providers.mjs";

async function loadRunner() {
  try {
    return await import("./run-dish-llm-evaluation.mjs");
  } catch (error) {
    if (error?.code === "ERR_MODULE_NOT_FOUND") return {};
    throw error;
  }
}

function tempState(t) {
  const dir = mkdtempSync(join(tmpdir(), "food-sequence-dish-run-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

async function runner() {
  const module = await loadRunner();
  assert.equal(typeof module.runDishEvaluation, "function", "dish evaluation runner is not implemented");
  return module.runDishEvaluation;
}

const candidate = (dishName) => JSON.stringify({
  version: 1,
  dishName,
  summary: "候选待核对",
  ingredients: [{ name: "番茄", amount: null, unit: "g", preparation: "生原料", quantityBasis: "unknown", reason: "数量未提供" }],
  questions: [],
});

const syntheticCandidate = async (provider, input) => ({
  provider,
  model: provider === "modelscope" ? "Qwen/Qwen3.8-27B" :
    provider === "bigmodel" ? "glm-4-flash-250414" : "qwen/qwen3.8-27b",
  content: candidate(input),
  durationMs: 12,
});

async function completeDomesticPairs(runDishEvaluation, stateDir) {
  for (const [provider, env] of [
    ["bigmodel", { BIGMODEL_API_KEY: "synthetic-secret-marker" }],
    ["modelscope", { MODELSCOPE_TOKEN: "synthetic-secret-marker" }],
  ]) {
    await runDishEvaluation({
      argv: ["--campaign", "domestic-qwen-2026-11", "--batch", "paired", "--provider", provider, "--pricing-checked", "2026-11-24"],
      env, stateDir, today: "2026-11-24", write: () => {}, requestCandidate: syntheticCandidate,
    });
  }
}

test("dry-run lists the approved cases without network or ledger writes", async (t) => {
  const runDishEvaluation = await runner();
  const stateDir = tempState(t);
  let calls = 0;
  const output = [];
  const report = await runDishEvaluation({
    argv: ["--dry-run", "--batch", "paired", "--provider", "groq"],
    env: {}, stateDir, today: "2026-11-24", write: (line) => output.push(line),
    requestCandidate: async () => { calls++; throw new Error("dry-run reached network"); },
  });
  assert.equal(calls, 0);
  assert.equal(report.dryRun, true);
  assert.equal(report.caseIds.length, 6);
  assert.equal(output.length, 6);
  assert.equal(existsSync(join(stateDir, "state.json")), false);
});

test("dry-run lists the fixed domestic campaign batches without creating state", async (t) => {
  const runDishEvaluation = await runner();
  const stateDir = tempState(t);
  for (const [provider, batch, pairedReviewed, count] of [
    ["bigmodel", "paired", false, 6],
    ["modelscope", "paired", false, 6],
    ["modelscope", "followup", true, 8],
  ]) {
    const argv = ["--campaign", "domestic-qwen-2026-11", "--dry-run", "--batch", batch, "--provider", provider];
    if (pairedReviewed) argv.push("--paired-reviewed");
    const report = await runDishEvaluation({ argv, env: {}, stateDir, today: "2026-11-24", write: () => {} });
    assert.equal(report.caseIds.length, count);
    assert.equal(report.campaign, "domestic-qwen-2026-11");
  }
  assert.equal(existsSync(join(stateDir, "campaigns")), false);
});

test("rejects Groq before state or network in the domestic Qwen campaign", async (t) => {
  const runDishEvaluation = await runner();
  const stateDir = tempState(t);
  let calls = 0;
  await assert.rejects(runDishEvaluation({
    argv: ["--campaign", "domestic-qwen-2026-11", "--dry-run", "--batch", "paired", "--provider", "groq"],
    env: {}, stateDir, today: "2026-11-24", write: () => {},
    requestCandidate: async () => { calls++; },
  }), (error) => error.code === "provider_not_allowed");
  assert.equal(calls, 0);
  assert.equal(existsSync(join(stateDir, "state.json")), false);
  assert.equal(existsSync(join(stateDir, "campaigns")), false);
});

test("keeps the domestic campaign ledger isolated from the legacy ledger", async (t) => {
  const runDishEvaluation = await runner();
  const stateDir = tempState(t);
  await runDishEvaluation({
    argv: ["--batch", "paired", "--provider", "groq", "--pricing-checked", "2026-11-24"],
    env: { GROQ_API_KEY: "synthetic-secret-marker" }, stateDir, today: "2026-11-24", write: () => {},
    requestCandidate: syntheticCandidate,
  });
  const legacyBefore = readFileSync(join(stateDir, "state.json"), "utf8");

  const report = await runDishEvaluation({
    argv: ["--campaign", "domestic-qwen-2026-11", "--batch", "paired", "--provider", "modelscope", "--pricing-checked", "2026-11-24"],
    env: { MODELSCOPE_TOKEN: "synthetic-secret-marker" }, stateDir, today: "2026-11-24", write: () => {},
    requestCandidate: syntheticCandidate,
  });

  assert.equal(report.campaign, "domestic-qwen-2026-11");
  assert.equal(report.attempted, 6);
  assert.equal(readFileSync(join(stateDir, "state.json"), "utf8"), legacyBefore);
  const campaignState = JSON.parse(readFileSync(join(stateDir, "campaigns", "domestic-qwen-2026-11", "state.json"), "utf8"));
  assert.equal(campaignState.attempts.length, 6);
  assert.equal(campaignState.attempts.every((value) => value.provider === "modelscope"), true);
});

test("requires both domestic paired providers before follow-up", async (t) => {
  const runDishEvaluation = await runner();
  const stateDir = tempState(t);
  let calls = 0;
  await assert.rejects(runDishEvaluation({
    argv: ["--campaign", "domestic-qwen-2026-11", "--batch", "followup", "--provider", "modelscope", "--pricing-checked", "2026-11-24", "--paired-reviewed"],
    env: { MODELSCOPE_TOKEN: "synthetic-secret-marker" }, stateDir, today: "2026-11-24", write: () => {},
    requestCandidate: async () => { calls++; },
  }), (error) => error.code === "paired_campaign_incomplete");
  assert.equal(calls, 0);
});

test("counts an access denial once and locks the domestic follow-up winner", async (t) => {
  const runDishEvaluation = await runner();
  const stateDir = tempState(t);
  await completeDomesticPairs(runDishEvaluation, stateDir);
  let deniedCalls = 0;
  await assert.rejects(runDishEvaluation({
    argv: ["--campaign", "domestic-qwen-2026-11", "--batch", "followup", "--provider", "modelscope", "--pricing-checked", "2026-11-24", "--paired-reviewed"],
    env: { MODELSCOPE_TOKEN: "synthetic-secret-marker" }, stateDir, today: "2026-11-24", write: () => {},
    requestCandidate: async () => {
      deniedCalls++;
      throw new EvaluationProviderError("modelscope", 403, "access_forbidden", "safe");
    },
  }), (error) => error.code === "access_forbidden");
  assert.equal(deniedCalls, 1);

  let switchedCalls = 0;
  await assert.rejects(runDishEvaluation({
    argv: ["--campaign", "domestic-qwen-2026-11", "--batch", "followup", "--provider", "bigmodel", "--pricing-checked", "2026-11-24", "--paired-reviewed"],
    env: { BIGMODEL_API_KEY: "synthetic-secret-marker" }, stateDir, today: "2026-11-24", write: () => {},
    requestCandidate: async () => { switchedCalls++; },
  }), (error) => error.code === "winner_locked");
  assert.equal(switchedCalls, 0);

  const state = JSON.parse(readFileSync(join(stateDir, "campaigns", "domestic-qwen-2026-11", "state.json"), "utf8"));
  assert.equal(state.attempts.length, 13);
  assert.equal(state.attempts.at(-1).code, "access_forbidden");
});

test("runs six paired requests sequentially and persists no credentials", async (t) => {
  const runDishEvaluation = await runner();
  const stateDir = tempState(t);
  const output = [];
  let calls = 0; let active = 0; let maximumActive = 0;
  const report = await runDishEvaluation({
    argv: ["--batch", "paired", "--provider", "groq", "--pricing-checked", "2026-11-24"],
    env: { GROQ_API_KEY: "synthetic-secret-marker" }, stateDir, today: "2026-11-24", write: (line) => output.push(line),
    requestCandidate: async (_provider, input) => {
      calls++; active++; maximumActive = Math.max(maximumActive, active);
      await Promise.resolve();
      active--;
      return { provider: "groq", model: "qwen/qwen3.8-27b", content: candidate(input), durationMs: 12 };
    },
  });
  assert.equal(calls, 6);
  assert.equal(maximumActive, 1);
  assert.equal(report.attempted, 6);
  const serialized = readFileSync(join(stateDir, "state.json"), "utf8");
  assert.equal(JSON.parse(serialized).attempts.length, 6);
  assert.equal(serialized.includes("synthetic-secret-marker"), false);
  assert.equal(output.join("\n").includes("synthetic-secret-marker"), false);
});

test("serializes provider requests across concurrent evaluation runs", async (t) => {
  const runDishEvaluation = await runner();
  const stateDir = tempState(t);
  let active = 0;
  let maximumActive = 0;
  const requestCandidate = async (provider, input) => {
    active++;
    maximumActive = Math.max(maximumActive, active);
    try {
      await new Promise((resolvePromise) => setTimeout(resolvePromise, 15));
      return syntheticCandidate(provider, input);
    } finally {
      active--;
    }
  };

  const [bigmodel, modelscope] = await Promise.all([
    runDishEvaluation({
      argv: ["--campaign", "domestic-qwen-2026-11", "--batch", "paired", "--provider", "bigmodel", "--pricing-checked", "2026-11-24"],
      env: { BIGMODEL_API_KEY: "synthetic-secret-marker" }, stateDir, today: "2026-11-24", write: () => {}, requestCandidate,
    }),
    runDishEvaluation({
      argv: ["--campaign", "domestic-qwen-2026-11", "--batch", "paired", "--provider", "modelscope", "--pricing-checked", "2026-11-24"],
      env: { MODELSCOPE_TOKEN: "synthetic-secret-marker" }, stateDir, today: "2026-11-24", write: () => {}, requestCandidate,
    }),
  ]);

  assert.equal(bigmodel.attempted, 6);
  assert.equal(modelscope.attempted, 6);
  assert.equal(maximumActive, 1);
});

test("rejects a missing key before creating a ledger", async (t) => {
  const runDishEvaluation = await runner();
  const stateDir = tempState(t);
  await assert.rejects(runDishEvaluation({
    argv: ["--batch", "paired", "--provider", "groq", "--pricing-checked", "2026-11-24"],
    env: {}, stateDir, today: "2026-11-24", write: () => {},
    requestCandidate: async () => assert.fail("missing key reached request boundary"),
  }), (error) => error.code === "not_configured" && !JSON.stringify(error).includes("synthetic-secret-marker"));
  assert.equal(existsSync(join(stateDir, "state.json")), false);
});

test("requires paired review before follow-up", async (t) => {
  const runDishEvaluation = await runner();
  await assert.rejects(runDishEvaluation({
    argv: ["--batch", "followup", "--provider", "groq", "--pricing-checked", "2026-11-24"],
    env: { GROQ_API_KEY: "synthetic-secret-marker" }, stateDir: tempState(t), today: "2026-11-24", write: () => {},
  }), (error) => error.code === "paired_review_required");
});

test("rejects stale pricing checks and all override flags before network", async (t) => {
  const runDishEvaluation = await runner();
  let calls = 0;
  await assert.rejects(runDishEvaluation({
    argv: ["--batch", "paired", "--provider", "groq", "--pricing-checked", "2026-11-23"],
    env: { GROQ_API_KEY: "synthetic-secret-marker" }, stateDir: tempState(t), today: "2026-11-24", write: () => {},
    requestCandidate: async () => { calls++; },
  }), (error) => error.code === "pricing_check_required");
  await assert.rejects(runDishEvaluation({
    argv: ["--dry-run", "--batch", "paired", "--provider", "groq", "--url", "https://example.invalid"],
    env: {}, stateDir: tempState(t), today: "2026-11-24", write: () => {},
  }), (error) => error.code === "invalid_arguments");
  assert.equal(calls, 0);
});

test("stops the batch after one rate limit and keeps the attempt counted", async (t) => {
  const runDishEvaluation = await runner();
  const stateDir = tempState(t);
  let calls = 0;
  await assert.rejects(runDishEvaluation({
    argv: ["--batch", "paired", "--provider", "groq", "--pricing-checked", "2026-11-24"],
    env: { GROQ_API_KEY: "synthetic-secret-marker" }, stateDir, today: "2026-11-24", write: () => {},
    requestCandidate: async () => { calls++; throw new EvaluationProviderError("groq", 429, "rate_limited", "safe"); },
  }), (error) => error.code === "rate_limited");
  assert.equal(calls, 1);
  const attempts = JSON.parse(readFileSync(join(stateDir, "state.json"), "utf8")).attempts;
  assert.equal(attempts.length, 1);
  assert.equal(attempts[0].status, "failed");
});

test("resumes a stopped batch without repeating an already counted case", async (t) => {
  const runDishEvaluation = await runner();
  const stateDir = tempState(t);
  const argv = ["--batch", "paired", "--provider", "groq", "--pricing-checked", "2026-11-24"];
  const env = { GROQ_API_KEY: "synthetic-secret-marker" };

  await assert.rejects(runDishEvaluation({
    argv, env, stateDir, today: "2026-11-24", write: () => {},
    requestCandidate: async () => {
      throw new EvaluationProviderError("groq", 401, "authentication_failed", "safe");
    },
  }), (error) => error.code === "authentication_failed");

  const resumedInputs = [];
  const output = [];
  const report = await runDishEvaluation({
    argv, env, stateDir, today: "2026-11-24", write: (line) => output.push(line),
    requestCandidate: async (_provider, input) => {
      resumedInputs.push(input);
      return { provider: "groq", model: "qwen/qwen3.8-27b", content: candidate(input), durationMs: 12 };
    },
  });

  assert.equal(resumedInputs.length, 5);
  assert.equal(resumedInputs.includes("番茄炒鸡蛋"), false);
  assert.equal(report.attempted, 5);
  assert.equal(report.skipped, 1);
  assert.match(output[0], /^tomato-eggs\tgroq\/qwen\/qwen3\.8-27b\tskipped\talready_counted$/);
  assert.equal(JSON.parse(readFileSync(join(stateDir, "state.json"), "utf8")).attempts.length, 6);
});

test("continues after counted timeouts without retrying a case", async (t) => {
  const runDishEvaluation = await runner();
  const stateDir = tempState(t);
  let calls = 0;
  const report = await runDishEvaluation({
    argv: ["--batch", "paired", "--provider", "groq", "--pricing-checked", "2026-11-24"],
    env: { GROQ_API_KEY: "synthetic-secret-marker" }, stateDir, today: "2026-11-24", write: () => {},
    requestCandidate: async () => { calls++; throw new EvaluationProviderError("groq", 504, "timeout", "safe"); },
  });
  assert.equal(calls, 6);
  assert.equal(report.failed, 6);
  assert.equal(JSON.parse(readFileSync(join(stateDir, "state.json"), "utf8")).attempts.length, 6);
});
