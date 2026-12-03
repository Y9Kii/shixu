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
  const followupAttempts = attempts.filter((attempt) => followupCaseIds.includes(attempt.caseId));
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
