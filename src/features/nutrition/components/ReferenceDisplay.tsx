import { nutritionUnit } from "./NutritionPresentation";
import type { PersonalProfile, ReferenceValue } from "../domain/recommendations";
import { macroRatios, referenceKindLabels } from "../domain/recommendations";
import {
  isOrdinaryAdultProfile,
  profileConditions,
  specialConditionLabels,
} from "../domain/profileConditions";
import type { CoreKey } from "../domain/types";
import { numberText } from "./DailySummary";
export function ReferenceDisplay({
  reference,
  nutrient,
  eligibleProfile,
  hasEnergy = false,
  preview = false,
  onSetup,
  chineseUnits = false,
}: {
  chineseUnits?: boolean;
  reference?: ReferenceValue;
  nutrient?: CoreKey;
  eligibleProfile?: PersonalProfile;
  hasEnergy?: boolean;
  preview?: boolean;
  onSetup?: () => void;
}) {
  if (!reference) {
    const ordinary = isOrdinaryAdultProfile(eligibleProfile);
    const ratio =
      ordinary && !hasEnergy && (nutrient === "fat" || nutrient === "carbs")
        ? macroRatios[nutrient]
        : undefined;
    let explanation = "尚无已采用的普通成人营养参考，或此项目已清除；可手动设目标。";
    if (nutrient === "energy")
      explanation = "暂无能量基准，可补充身体数据或设置手动目标。";
    if (preview)
      explanation = ordinary
        ? "暂无能量基准，可补充资料或使用手动目标。"
        : "资料未完整或不适用普通成人参考，可使用手动目标。";
    if (ratio)
      explanation = `${ratio.label} · 供能比例；补充能量基准后可换算为${nutritionUnit("g", chineseUnits)}（WS/T 578.1—2017）`;
    return (
      <div className="personal-reference personal-reference-missing">
        <p>{explanation}</p>
        {onSetup && (
          <button className="text-button" onClick={onSetup}>
            {nutrient === "energy" ? "设置能量参考或目标" : "设置营养参考或目标"}
          </button>
        )}
      </div>
    );
  }
  return (
    <div className="personal-reference">
      {reference.kind === "custom" ? "自定义" : "参考"}{" "}
      {reference.value !== undefined
        ? numberText(reference.value)
        : `${numberText(reference.min!)}–${numberText(reference.max!)}`}{" "}
      {reference.unit === "ug" ? "μg" : nutritionUnit(reference.unit, chineseUnits)}
      <details>
        <summary>来源</summary>
        <p>
          {referenceKindLabels[reference.kind]} · {reference.source}
        </p>
        {reference.kind !== "custom" &&
          (reference.profileSnapshot ? (
            <p>
              {reference.unit === "kcal" ? "当时估能资料" : "当时参考资料"}：
              {reference.profileSnapshot.ageYears ?? "未填"} 周岁 ·{" "}
              {reference.profileSnapshot.sex === "male"
                ? "男"
                : reference.profileSnapshot.sex === "female"
                  ? "女"
                  : "性别未填"}{" "}
              · {reference.profileSnapshot.heightCm ?? "未填"} cm ·{" "}
              {reference.profileSnapshot.weightKg ?? "未填"} kg · 活动
              {(
                { light: "轻", moderate: "中", heavy: "重" } as Record<
                  string,
                  string
                >
              )[reference.profileSnapshot.activity ?? ""] ?? "未填"}{" "}
              · 一般健康成人
              {reference.profileSnapshot.healthyAdult === undefined
                ? "未确认"
                : reference.profileSnapshot.healthyAdult
                  ? "是"
                  : "否"}{" "}
              · 孕期或哺乳期
              {reference.profileSnapshot.pregnantOrLactating === undefined
                ? "未确认"
                : reference.profileSnapshot.pregnantOrLactating
                  ? "是"
                  : "否"}
              {reference.profileSnapshot.specialConditions !== undefined && (
                <> · 特殊情况：{profileConditions(reference.profileSnapshot)
                  .map((condition) => specialConditionLabels[condition])
                  .join("、") || "无特殊情况"}</>
              )}
            </p>
          ) : (
            <p>当时资料未记录，不能用当前资料还原旧参考依据。</p>
          ))}
        {reference.sourceUrl && (
          <a href={reference.sourceUrl} target="_blank" rel="noreferrer">
            查看原始来源
          </a>
        )}
      </details>
    </div>
  );
}
