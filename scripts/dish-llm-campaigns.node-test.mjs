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

test("locks the follow-up provider as soon as an attempt is reserved", () => {
  const campaign = getEvaluationCampaign("domestic-qwen-2026-11");
  const pairedCaseIds = ["paired-a", "paired-b"];
  const followupCaseIds = ["follow-a", "follow-b"];
  const completedPairs = campaign.allowedProviders.flatMap((provider) =>
    pairedCaseIds.map((caseId) => ({ provider, caseId, status: "failed" })));
  const attempts = [
    ...completedPairs,
    { provider: "modelscope", caseId: "follow-a", status: "started" },
  ];

  assert.throws(() => assertCampaignStage(campaign, {
    batch: "followup", providerId: "bigmodel", attempts, pairedCaseIds, followupCaseIds,
  }), (error) => error.code === "winner_locked");
  assert.throws(() => assertCampaignStage(campaign, {
    batch: "paired", providerId: "bigmodel", attempts, pairedCaseIds, followupCaseIds,
  }), (error) => error.code === "paired_stage_closed");
});
