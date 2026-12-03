# ModelScope 国内 Qwen 菜名验收活动 Implementation Plan

> 公开前技术阶段记录（已脱敏）。其中旧PR编号、旧SHA和机器操作属于私有开发阶段，不对应本公开仓库历史，也不是当前待执行任务；当前入口见仓库README与CURRENT。

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在保留旧 Groq 验收证据的同时，增加固定 ModelScope Qwen 适配器和独立 20 次国内模型验收活动，并在不发真实请求的前提下完成全部离线验证。

**Architecture:** 固定提供商适配层新增 `modelscope`，用已公开的 OpenAI 兼容端点和 `Qwen/Qwen3.8-27B`，关闭思考模式但不发送未经确认的 `response_format`。新的固定活动模块只允许 `bigmodel|modelscope`，命令行把它映射到独立 `.qa` 子目录，复用现有原子账本和 20 次硬上限，旧根账本保持不变。

**Tech Stack:** Node.js 24 ESM、原生 `fetch` / `AbortSignal`、内置 `node:test`、PowerShell、现有 `shared/aiDishContract.mjs` 与 `server/dishAi.mjs`。

## Global Constraints

- 实施分支保持 `codex/dish-llm-acceptance-design`，遵循 `docs/standards/git-and-releases.md`；不直接写远端 `main`。
- 旧 `.qa/dish-llm-evaluation/state.json` 与 `results.ndjson` 只读保留，不删除、不重置、不迁移、不从历史计数中减去 Groq 请求。
- 新活动 ID 只能是 `domestic-qwen-2026-11`，账本目录只能是 `.qa/dish-llm-evaluation/campaigns/domestic-qwen-2026-11/`。
- 新活动总上限 20 次，结构固定为 6 次智谱配对、6 次 ModelScope 配对、用户选定提供商后的 8 次扩展/复测；失败、超时、限流和已预占中断均计数。
- 新活动只允许 `bigmodel|modelscope`；`groq|siliconflow` 必须在账本预占与网络之前被拒绝。
- ModelScope 固定端点 `https://api-inference.modelscope.cn/v1/chat/completions`，固定模型 `Qwen/Qwen3.8-27B`，固定变量名 `MODELSCOPE_TOKEN`。
- ModelScope 请求固定关闭思考模式，不发送 `response_format`；并发 1、20 秒单次时限、65,536 字节响应上限、无自动重试或动态回退。
- 本实施阶段不得发出任何真实 ModelScope、智谱、Groq 或硅基流动请求；所有新增测试只能注入合成 `fetch` / `requestCandidate`。
- 不读取、搜索、输出或提交 `.env` 与任何 Key；`.env.example` 只能增加空白变量名。
- 不读取、修改、迁移或清理真实餐食数据；不修改 UI；不切换正式智谱服务；不注册账号、不绑卡、不部署、不发布。
- 生产 `server/dishAi.mjs` 的 401/403 行为不在本阶段修改；只修正离线验收适配层。

---

## File Structure

- Modify `scripts/dish-llm-providers.mjs`: 固定 ModelScope 配置、无 `response_format` 请求模式、401/403 分离。
- Modify `scripts/dish-llm-providers.node-test.mjs`: ModelScope 请求契约和安全错误映射测试。
- Create `scripts/dish-llm-campaigns.mjs`: 固定活动定义、提供商门禁与安全状态目录映射。
- Create `scripts/dish-llm-campaigns.node-test.mjs`: 活动名、路径和提供商边界测试。
- Modify `scripts/run-dish-llm-evaluation.mjs`: `--campaign` 参数、活动门禁、独立账本目录与 `access_forbidden` 停止行为。
- Modify `scripts/run-dish-llm-evaluation.node-test.mjs`: 新旧活动隔离、零调用拒绝、dry-run 和 403 停止测试。
- Modify `.env.example`: 增加空白 `MODELSCOPE_TOKEN`，不写真实值。
- Modify `docs/evaluation/dish-llm-acceptance.md`: 记录旧活动实际阻断证据、新活动命令和停点。
- Modify `docs/ai-service-options.md`: 记录 ModelScope 候选、Groq 本机策略阻断和硅基流动下线风险。

`scripts/dish-llm-run-state.mjs` 不修改。每个活动通过不同目录复用同一个 `openEvaluationState(stateDir)`，自然获得独立的 20 次上限，无需迁移或扩大账本格式。

---

### Task 1: 固定 ModelScope 适配与 401/403 分类

**Files:**
- Modify: `scripts/dish-llm-providers.mjs`
- Test: `scripts/dish-llm-providers.node-test.mjs`

**Interfaces:**
- Consumes: `DISH_SYSTEM_PROMPT` from `server/dishAi.mjs` and existing `requestEvaluationCandidate(providerId, input, options)`.
- Produces: `EVALUATION_PROVIDERS.modelscope`; `requestEvaluationCandidate("modelscope", input, options)`; stable `access_forbidden` error for HTTP 403.
- ModelScope result remains `{provider:"modelscope", model:"Qwen/Qwen3.8-27B", content:string, durationMs:number}`.

- [ ] **Step 1: Add a failing fixed-ModelScope request test**

In `scripts/dish-llm-providers.node-test.mjs`, add a test that names the concrete regression: any future endpoint/model override, accidental `response_format`, or failure to disable thinking must fail.

```js
test("uses the fixed ModelScope Qwen endpoint without an unverified response format", async () => {
  const { requestEvaluationCandidate } = await providerModule();
  let captured;
  const result = await requestEvaluationCandidate("modelscope", "豆腐脑", {
    apiKey: "synthetic-secret-marker",
    fetchImpl: async (url, init) => {
      captured = { url, init, body: JSON.parse(init.body) };
      return upstream(validContent("豆腐脑"));
    },
  });

  assert.equal(captured.url, "https://api-inference.modelscope.cn/v1/chat/completions");
  assert.equal(captured.body.model, "Qwen/Qwen3.8-27B");
  assert.equal(captured.body.stream, false);
  assert.equal(captured.body.max_tokens, 1600);
  assert.equal(captured.body.temperature, 0.1);
  assert.deepEqual(captured.body.chat_template_kwargs, { enable_thinking: false });
  assert.equal(Object.hasOwn(captured.body, "response_format"), false);
  assert.equal(captured.init.headers.Authorization, "Bearer synthetic-secret-marker");
  assert.equal(result.provider, "modelscope");
  assert.equal(result.model, "Qwen/Qwen3.8-27B");
});
```

- [ ] **Step 2: Replace the old combined auth test with failing 401/403 assertions**

Replace `maps authentication failures without exposing provider text` with separate literal expectations:

```js
test("keeps authentication and access policy failures distinct", async () => {
  const { requestEvaluationCandidate } = await providerModule();
  for (const [status, code] of [[401, "authentication_failed"], [403, "access_forbidden"]]) {
    await assert.rejects(requestEvaluationCandidate("modelscope", "菜", {
      apiKey: "synthetic-secret-marker",
      fetchImpl: async () => new Response("provider private error", { status }),
    }), (error) => error.code === code && error.status === status &&
        !JSON.stringify(error).includes("synthetic-secret-marker") &&
        !error.message.includes("provider private error"));
  }
});
```

The production change that must make this test fail is mapping 403 back to `authentication_failed` or status 401.

- [ ] **Step 3: Run the provider test and verify RED**

Run:

```powershell
node --test scripts/dish-llm-providers.node-test.mjs
```

Expected: FAIL because `modelscope` is unsupported and 403 still maps to `authentication_failed`.

- [ ] **Step 4: Add the fixed ModelScope provider definition**

In `EVALUATION_PROVIDERS`, add exactly:

```js
modelscope: Object.freeze({
  id: "modelscope",
  endpoint: "https://api-inference.modelscope.cn/v1/chat/completions",
  model: "Qwen/Qwen3.8-27B",
  keyEnv: "MODELSCOPE_TOKEN",
  mode: "prompt_json",
  pricingUrl: "https://modelscope.cn/posts/1409",
}),
```

Do not remove the old provider definitions; the new campaign gate in Task 2 decides which providers may run.

- [ ] **Step 5: Build the ModelScope body without `response_format`**

Replace the current unconditional body assembly with a fixed mode branch:

```js
const body = {
  model: provider.model,
  stream: false,
  max_tokens: 1600,
  temperature: 0.1,
  messages: [{ role: "system", content: DISH_SYSTEM_PROMPT }, { role: "user", content: input }],
};

if (provider.mode === "json_schema") {
  body.response_format = {
    type: "json_schema",
    json_schema: { name: "dish_suggestion", strict: true, schema: DISH_RESPONSE_JSON_SCHEMA },
  };
} else if (provider.mode === "json_object") {
  body.response_format = { type: "json_object" };
} else if (provider.mode === "prompt_json") {
  body.chat_template_kwargs = { enable_thinking: false };
} else {
  throw new EvaluationProviderError(provider.id, 500, "invalid_provider_config", "验收提供商配置无效");
}
```

Do not accept a caller option for mode, endpoint, model, thinking, `response_format` or body extras.

- [ ] **Step 6: Separate HTTP 401 and 403 in `providerError`**

Implement exact stable errors without parsing the upstream body:

```js
if (response.status === 401) {
  return new EvaluationProviderError(provider.id, 401, "authentication_failed", "验收提供商认证失败");
}
if (response.status === 403) {
  return new EvaluationProviderError(provider.id, 403, "access_forbidden", "验收提供商拒绝当前访问");
}
```

Keep 429 and all other mappings unchanged. Continue cancelling the response body without reading it.

- [ ] **Step 7: Run focused and complete script tests**

Run:

```powershell
node --test scripts/dish-llm-providers.node-test.mjs
npm.cmd run test:scripts
```

Expected: all provider tests and the complete script suite pass with synthetic fetches only; no `.qa` file changes.

- [ ] **Step 8: Commit the provider boundary**

```powershell
git add -- scripts/dish-llm-providers.mjs scripts/dish-llm-providers.node-test.mjs
git diff --cached --check
git commit -m "test: 增加ModelScope固定验收适配层"
```

---

### Task 2: 固定国内 Qwen 活动与独立账本

**Files:**
- Create: `scripts/dish-llm-campaigns.mjs`
- Create: `scripts/dish-llm-campaigns.node-test.mjs`
- Modify: `scripts/run-dish-llm-evaluation.mjs`
- Modify: `scripts/run-dish-llm-evaluation.node-test.mjs`

**Interfaces:**
- Produces `EVALUATION_CAMPAIGNS`, `getEvaluationCampaign(id)`, `assertCampaignProvider(campaign, providerId)`, `assertCampaignStage(campaign, run)`, `evaluationCampaignStateDir(rootDir, campaign)`.
- `getEvaluationCampaign(null)` returns `null` for the existing legacy command; unknown non-null IDs throw `EvaluationCampaignError("invalid_campaign")`.
- `evaluationCampaignStateDir(rootDir, campaign)` returns the root unchanged for `null`, otherwise `<root>/campaigns/domestic-qwen-2026-11`.
- `runDishEvaluation` report adds `campaign: string | null` and continues returning `attempted`, `skipped`, `passed`, `failed`.

- [ ] **Step 1: Write failing campaign boundary tests**

Create `scripts/dish-llm-campaigns.node-test.mjs`:

```js
import test from "node:test";
import assert from "node:assert/strict";
import { join, resolve } from "node:path";
import {
  assertCampaignProvider,
  assertCampaignStage,
  evaluationCampaignStateDir,
  getEvaluationCampaign,
} from "./dish-llm-campaigns.mjs";

test("locks the domestic Qwen campaign to its two providers and directory", () => {
  const campaign = getEvaluationCampaign("domestic-qwen-2026-11");
  assert.equal(campaign.id, "domestic-qwen-2026-11");
  assert.deepEqual(campaign.allowedProviders, ["bigmodel", "modelscope"]);
  assert.doesNotThrow(() => assertCampaignProvider(campaign, "bigmodel"));
  assert.doesNotThrow(() => assertCampaignProvider(campaign, "modelscope"));
  assert.throws(() => assertCampaignProvider(campaign, "groq"), (error) => error.code === "provider_not_allowed");
  assert.throws(() => assertCampaignProvider(campaign, "siliconflow"), (error) => error.code === "provider_not_allowed");
  assert.equal(
    evaluationCampaignStateDir("C:/qa-root", campaign),
    resolve(join("C:/qa-root", "campaigns", "domestic-qwen-2026-11")),
  );
});

test("keeps the legacy state root and rejects arbitrary campaign names", () => {
  assert.equal(getEvaluationCampaign(null), null);
  assert.equal(evaluationCampaignStateDir("C:/qa-root", null), resolve("C:/qa-root"));
  assert.throws(() => getEvaluationCampaign("another-run"), (error) => error.code === "invalid_campaign");
  assert.throws(() => getEvaluationCampaign("../escape"), (error) => error.code === "invalid_campaign");
});

test("requires both paired providers before follow-up and locks the winner", () => {
  const campaign = getEvaluationCampaign("domestic-qwen-2026-11");
  const pairedCaseIds = ["paired-a", "paired-b"];
  const followupCaseIds = ["follow-a", "follow-b"];
  const completedPairs = campaign.allowedProviders.flatMap((provider) =>
    pairedCaseIds.map((caseId) => ({ provider, caseId, status: "failed" })));

  assert.throws(() => assertCampaignStage(campaign, {
    batch: "followup", providerId: "modelscope", attempts: completedPairs.slice(0, 2), pairedCaseIds, followupCaseIds,
  }), (error) => error.code === "paired_campaign_incomplete");
  assert.doesNotThrow(() => assertCampaignStage(campaign, {
    batch: "followup", providerId: "modelscope", attempts: completedPairs, pairedCaseIds, followupCaseIds,
  }));
  assert.throws(() => assertCampaignStage(campaign, {
    batch: "followup", providerId: "bigmodel",
    attempts: [...completedPairs, { provider: "modelscope", caseId: "follow-a", status: "passed" }],
    pairedCaseIds, followupCaseIds,
  }), (error) => error.code === "winner_locked");
  assert.throws(() => assertCampaignStage(campaign, {
    batch: "paired", providerId: "bigmodel",
    attempts: [...completedPairs, { provider: "modelscope", caseId: "follow-a", status: "passed" }],
    pairedCaseIds, followupCaseIds,
  }), (error) => error.code === "paired_stage_closed");
});
```

- [ ] **Step 2: Run the new test and verify RED**

Run:

```powershell
node --test scripts/dish-llm-campaigns.node-test.mjs
```

Expected: FAIL because the campaign module does not exist.

- [ ] **Step 3: Implement the fixed campaign module**

Create `scripts/dish-llm-campaigns.mjs` with no dynamic registration API:

```js
import { join, resolve } from "node:path";

export class EvaluationCampaignError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "EvaluationCampaignError";
    this.code = code;
  }
}

export const EVALUATION_CAMPAIGNS = Object.freeze({
  "domestic-qwen-2026-11": Object.freeze({
    id: "domestic-qwen-2026-11",
    allowedProviders: Object.freeze(["bigmodel", "modelscope"]),
  }),
});

export function getEvaluationCampaign(id) {
  if (id === null) return null;
  const campaign = EVALUATION_CAMPAIGNS[id];
  if (!campaign) throw new EvaluationCampaignError("invalid_campaign", "验收活动无效");
  return campaign;
}

export function assertCampaignProvider(campaign, providerId) {
  if (campaign && !campaign.allowedProviders.includes(providerId)) {
    throw new EvaluationCampaignError("provider_not_allowed", "当前验收活动不允许该提供商");
  }
}

export function assertCampaignStage(campaign, {
  batch, providerId, attempts, pairedCaseIds, followupCaseIds,
}) {
  if (!campaign) return;
  const completed = attempts.filter((attempt) => attempt.status !== "started");
  const followupAttempts = completed.filter((attempt) => followupCaseIds.includes(attempt.caseId));
  if (batch === "paired" && followupAttempts.length) {
    throw new EvaluationCampaignError("paired_stage_closed", "复测开始后不能返回配对阶段");
  }
  if (batch !== "followup") return;
  const pairedComplete = campaign.allowedProviders.every((provider) =>
    pairedCaseIds.every((caseId) => completed.some((attempt) => attempt.provider === provider && attempt.caseId === caseId)));
  if (!pairedComplete) {
    throw new EvaluationCampaignError("paired_campaign_incomplete", "两个提供商的配对验收尚未完成");
  }
  const lockedProvider = followupAttempts[0]?.provider;
  if (lockedProvider && lockedProvider !== providerId) {
    throw new EvaluationCampaignError("winner_locked", "复测提供商已经锁定");
  }
}

export function evaluationCampaignStateDir(rootDir, campaign) {
  const root = resolve(rootDir);
  return campaign ? resolve(join(root, "campaigns", campaign.id)) : root;
}
```

Because the campaign object comes only from the frozen map, the join cannot contain caller-controlled path segments.

- [ ] **Step 4: Run the campaign test and verify GREEN**

Run:

```powershell
node --test scripts/dish-llm-campaigns.node-test.mjs
```

Expected: 2 tests pass.

- [ ] **Step 5: Add failing runner tests for fixed campaign rules**

In `scripts/run-dish-llm-evaluation.node-test.mjs`, add three focused tests.

First, dry-run must reject Groq before network and ledger creation:

```js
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
```

Second, a campaign run must use an independent nested ledger while leaving the legacy ledger unchanged. Run a legacy dry synthetic batch first, record its serialized state, then run a synthetic ModelScope campaign batch:

```js
test("keeps the domestic campaign ledger isolated from the legacy ledger", async (t) => {
  const runDishEvaluation = await runner();
  const stateDir = tempState(t);
  const requestCandidate = async (provider, input) => ({
    provider,
    model: provider === "modelscope" ? "Qwen/Qwen3.8-27B" : "qwen/qwen3.8-27b",
    content: candidate(input),
    durationMs: 12,
  });

  await runDishEvaluation({
    argv: ["--batch", "paired", "--provider", "groq", "--pricing-checked", "2026-11-24"],
    env: { GROQ_API_KEY: "synthetic-secret-marker" }, stateDir, today: "2026-11-24", write: () => {}, requestCandidate,
  });
  const legacyBefore = readFileSync(join(stateDir, "state.json"), "utf8");

  const report = await runDishEvaluation({
    argv: ["--campaign", "domestic-qwen-2026-11", "--batch", "paired", "--provider", "modelscope", "--pricing-checked", "2026-11-24"],
    env: { MODELSCOPE_TOKEN: "synthetic-secret-marker" }, stateDir, today: "2026-11-24", write: () => {}, requestCandidate,
  });

  assert.equal(report.campaign, "domestic-qwen-2026-11");
  assert.equal(report.attempted, 6);
  assert.equal(readFileSync(join(stateDir, "state.json"), "utf8"), legacyBefore);
  const campaignState = JSON.parse(readFileSync(join(stateDir, "campaigns", "domestic-qwen-2026-11", "state.json"), "utf8"));
  assert.equal(campaignState.attempts.length, 6);
  assert.equal(campaignState.attempts.every((value) => value.provider === "modelscope"), true);
});
```

Third, `access_forbidden` must stop after one counted campaign attempt:

```js
test("stops a domestic campaign after one counted access denial", async (t) => {
  const runDishEvaluation = await runner();
  const stateDir = tempState(t);
  let calls = 0;
  await assert.rejects(runDishEvaluation({
    argv: ["--campaign", "domestic-qwen-2026-11", "--batch", "paired", "--provider", "modelscope", "--pricing-checked", "2026-11-24"],
    env: { MODELSCOPE_TOKEN: "synthetic-secret-marker" }, stateDir, today: "2026-11-24", write: () => {},
    requestCandidate: async () => {
      calls++;
      throw new EvaluationProviderError("modelscope", 403, "access_forbidden", "safe");
    },
  }), (error) => error.code === "access_forbidden");
  assert.equal(calls, 1);
  const state = JSON.parse(readFileSync(join(stateDir, "campaigns", "domestic-qwen-2026-11", "state.json"), "utf8"));
  assert.equal(state.attempts.length, 1);
  assert.equal(state.attempts[0].code, "access_forbidden");
});
```

- [ ] **Step 6: Run runner tests and verify RED**

Run:

```powershell
node --test scripts/run-dish-llm-evaluation.node-test.mjs
```

Expected: FAIL because `--campaign` is rejected and `access_forbidden` is not a stop code.

- [ ] **Step 7: Add strict `--campaign` parsing and activity gates**

In `parseArguments`, add `campaign: null` and map `--campaign` to `campaign`. After `safeProvider`, resolve and enforce the activity before the dry-run branch:

```js
const campaign = getEvaluationCampaign(args.campaign);
assertCampaignProvider(campaign, provider.id);
```

Import the campaign functions and select the state directory only after pricing and local credential validation:

```js
const state = openEvaluationState(evaluationCampaignStateDir(stateDir, campaign));
```

After opening the real-run state, enforce the fixed `6 + 6 + 8` order before reserving any request:

```js
assertCampaignStage(campaign, {
  batch: args.batch,
  providerId: provider.id,
  attempts: state.data.attempts,
  pairedCaseIds: casesForBatch("paired").map((value) => value.id),
  followupCaseIds: casesForBatch("followup").map((value) => value.id),
});
```

Add `campaign: campaign?.id ?? null` to dry-run and real reports. Keep a missing `--campaign` mapped to the legacy root for backward compatibility; reject repeated or unknown activity flags with the existing safe CLI error handling.

Add `access_forbidden` to the stop set:

```js
const stopCodes = new Set([
  "authentication_failed",
  "access_forbidden",
  "rate_limited",
  "not_configured",
]);
```

Wrap `EvaluationCampaignError` as an `EvaluationCliError` only if the CLI entry needs a uniform safe exit; preserve `code` exactly so tests and terminal output remain stable. Do not print `error.message`.

- [ ] **Step 8: Add campaign dry-run coverage for 6, 6 and 8 cases**

Extend the existing dry-run test with literal commands for `bigmodel`, `modelscope`, and ModelScope follow-up:

```js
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
```

- [ ] **Step 9: Run campaign, runner and complete script tests**

Run:

```powershell
node --test scripts/dish-llm-campaigns.node-test.mjs scripts/run-dish-llm-evaluation.node-test.mjs
npm.cmd run test:scripts
```

Expected: all pass; no real network access; the synthetic campaign uses its nested ledger; both paired providers are required before follow-up; the first follow-up provider locks the remaining seven requests; existing legacy tests remain green.

- [ ] **Step 10: Commit the campaign boundary**

```powershell
git add -- scripts/dish-llm-campaigns.mjs scripts/dish-llm-campaigns.node-test.mjs scripts/run-dish-llm-evaluation.mjs scripts/run-dish-llm-evaluation.node-test.mjs
git diff --cached --check
git commit -m "test: 增加国内Qwen独立验收活动"
```

---

### Task 3: 本机说明、离线演练与完整回归

**Files:**
- Modify: `.env.example`
- Modify: `docs/evaluation/dish-llm-acceptance.md`
- Modify: `docs/ai-service-options.md`

**Interfaces:**
- Consumes: fixed `domestic-qwen-2026-11` CLI from Task 2.
- Produces: empty `MODELSCOPE_TOKEN` configuration name, auditable legacy evidence, exact dry-run and future real-run commands.

- [ ] **Step 1: Add only the empty ModelScope variable**

Append beside the other evaluation-only variables in `.env.example`:

```dotenv
# 仅供国内Qwen独立验收；由用户本机填写，不被正式AI服务读取。
MODELSCOPE_TOKEN=
```

Do not remove or populate existing variables. Do not open `.env`.

- [ ] **Step 2: Update the acceptance document with observed legacy evidence**

In `docs/evaluation/dish-llm-acceptance.md`, replace the stale “真实模型批次尚未开始” statement with an explicit historical section:

- legacy activity consumed 9 attempts: 6 Bigmodel quality-gate failures and 3 Groq policy denials;
- the old ledger remains local and ignored, with no keys or real meals;
- Groq authenticated and unauthenticated model-list probes both returned policy-denied 403 on the current network, so those attempts do not measure Qwen quality;
- SiliconFlow Xing is excluded because its announced shutdown is 2026-12-04;
- the new activity starts a separate 20-attempt ledger and does not rewrite history.

Add exact dry-run commands:

```powershell
npm.cmd run eval:dish-llm -- --campaign domestic-qwen-2026-11 --dry-run --batch paired --provider bigmodel
npm.cmd run eval:dish-llm -- --campaign domestic-qwen-2026-11 --dry-run --batch paired --provider modelscope
npm.cmd run eval:dish-llm -- --campaign domestic-qwen-2026-11 --dry-run --batch followup --provider modelscope --paired-reviewed
```

Document future real commands but mark them “do not run during implementation”:

```powershell
$chinaDate = [TimeZoneInfo]::ConvertTimeBySystemTimeZoneId([DateTime]::UtcNow, 'China Standard Time').ToString('yyyy-MM-dd')
npm.cmd run eval:dish-llm -- --campaign domestic-qwen-2026-11 --batch paired --provider bigmodel --pricing-checked $chinaDate
npm.cmd run eval:dish-llm -- --campaign domestic-qwen-2026-11 --batch paired --provider modelscope --pricing-checked $chinaDate
```

State that ModelScope login, Alibaba Cloud binding and real-name verification are user-only actions; no payment method or paid service is authorized.

- [ ] **Step 3: Update AI service options without promising a formal switch**

In `docs/ai-service-options.md`:

- keep `glm-4-flash-250414` as the only formal provider;
- add ModelScope `Qwen/Qwen3.8-27B` as evaluation-only, with endpoint and official model/free-resource links;
- record that ModelScope does not receive `response_format` because public API-Inference support is unconfirmed;
- record Groq as unavailable from the current network due to pre-auth policy 403, not as a Qwen model failure;
- record the SiliconFlow shutdown date and remove it as the active fallback recommendation;
- state that a production switch requires a new design after evidence and 目标 Android 手机 acceptance.

- [ ] **Step 4: Run all three campaign dry-runs**

Before running, verify only the new campaign state is absent; do not delete anything:

```powershell
Test-Path -LiteralPath '.qa\dish-llm-evaluation\campaigns\domestic-qwen-2026-11\state.json'
```

Expected before and after dry-runs: `False`.

Run:

```powershell
npm.cmd run eval:dish-llm -- --campaign domestic-qwen-2026-11 --dry-run --batch paired --provider bigmodel
npm.cmd run eval:dish-llm -- --campaign domestic-qwen-2026-11 --dry-run --batch paired --provider modelscope
npm.cmd run eval:dish-llm -- --campaign domestic-qwen-2026-11 --dry-run --batch followup --provider modelscope --paired-reviewed
```

Expected: 6, 6 and 8 safe lines; zero network calls; old root ledger unchanged; new state file absent.

- [ ] **Step 5: Run complete offline verification**

Run:

```powershell
npm.cmd run test:scripts
npm.cmd run test:server
npm.cmd test -- --maxWorkers=2
npm.cmd run typecheck
npm.cmd run build
git diff --check
git status --short
```

Expected:

- all suites pass;
- Vite may retain its existing chunk-size warning, but build exits 0;
- only `.env.example`, `docs/evaluation/dish-llm-acceptance.md`, and `docs/ai-service-options.md` remain intended changes;
- neither `.env` nor `.qa` appears in Git status;
- no real provider request was sent.

- [ ] **Step 6: Commit the operator documentation**

```powershell
git add -- .env.example docs/evaluation/dish-llm-acceptance.md docs/ai-service-options.md
git diff --cached --name-only
git diff --cached --check
git commit -m "docs: 补充国内Qwen验收运行说明"
```

- [ ] **Step 7: Stop at the user configuration checkpoint**

Report:

- exact commits and verification counts;
- the new campaign state path remains absent;
- legacy evidence remains untouched;
- no real call or formal provider switch occurred;
- the user may now create/configure `MODELSCOPE_TOKEN` locally without sharing it.

Do not start the 12 real paired requests in this implementation plan. A later user-confirmed execution turn must re-check ModelScope and Bigmodel official free status on that date, confirm the new campaign ledger is absent, then run the two six-case batches separately.

---

## Self-Review Result

- Spec coverage: fixed ModelScope endpoint/model/key name, prompt-only JSON, disabled thinking, 401/403 separation, fixed campaign name, provider gate, enforced `6 + 6 + 8` stage order, independent 20-call ledger, legacy preservation, dry-run, documentation and explicit real-call stop are each assigned to a task.
- Scope: no production provider switch, UI work, real API call, account automation, deployment or meal-data operation appears in the plan.
- Type consistency: provider ID is exactly `modelscope`; campaign ID is exactly `domestic-qwen-2026-11`; state root is passed consistently through `evaluationCampaignStateDir`; the runner report uses `campaign: string | null`.
- Budget consistency: old 9-attempt ledger is immutable; the new campaign gets its own unchanged `MAX_REAL_REQUESTS=20`; no reset or arbitrary campaign name is exposed.
- Secret boundary: only the runner resolves `MODELSCOPE_TOKEN` after local validation; tests use `synthetic-secret-marker`; docs and outputs never contain a real value.
- Test integrity: every production behavior is preceded by a focused failing test, uses injected network doubles, and is followed by focused and full regression commands.
