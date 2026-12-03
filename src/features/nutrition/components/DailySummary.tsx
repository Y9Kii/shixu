import { ReferenceDisplay } from "./ReferenceDisplay";
import { eligibleNutrientProfile, type ReferenceValue } from "../domain/recommendations";
import type { CSSProperties } from "react";
import { ArrowUpRight } from "lucide-react";
import type { DaySummary, NutrientKey } from "../domain/types";
import { displayUnit } from "../domain/nutrientSpecs";

export const numberText = (value: number) =>
  new Intl.NumberFormat("zh-CN", {
    maximumFractionDigits: 1,
    ...(Math.abs(value) >= 1e7 || (value !== 0 && Math.abs(value) < 0.01)
      ? { notation: "scientific" as const }
      : {}),
  }).format(value);
export function DailySummary({
  summary,
  references,
  count,
  target,
  onTarget,
  isToday = true,
}: {
  summary: DaySummary;
  references?: Partial<Record<NutrientKey, ReferenceValue>>;
  count: number;
  target: number | null;
  onTarget: () => void;
  isToday?: boolean;
}) {
  const energy = summary.energy!,
    rawPercentage =
      energy.knownTotal !== null && target !== null
        ? Math.round((energy.knownTotal / target) * 100)
        : null,
    percentage =
      rawPercentage !== null && Number.isFinite(rawPercentage)
        ? rawPercentage
        : null;
  const eligibleProfile = eligibleNutrientProfile(references ?? {});
  return (
    <>
      <section className="energy-card" aria-label="当日热量汇总">
        <div className="energy-main">
          <span className="energy-label">
            {energy.missingMeals
              ? "已知热量摄入"
              : isToday
                ? "今日已摄入"
                : "当日已摄入"}
          </span>
          <div
            className={`energy-value numeric ${energy.knownTotal === null ? "is-empty" : ""}`}
            data-testid="energy-total"
          >
            {energy.knownTotal === null
              ? count
                ? "待补充"
                : "待记录"
              : numberText(energy.knownTotal)}
          </div>
          <span className="energy-unit">
            {energy.knownTotal === null ? "营养随记录更新" : "kcal"}
            {energy.knownTotal !== null && target !== null && (
              <span>
                {" "}
                / 目标 <span className="numeric">{numberText(target)}</span>
              </span>
            )}
          </span>
        </div>
        <ReferenceDisplay reference={references?.energy} nutrient="energy" onSetup={onTarget} />
        {percentage !== null && (
          <div
            className="energy-ring"
            style={
              {
                "--progress": `${Math.max(0, Math.min(100, percentage)) * 3.6}deg`,
              } as CSSProperties
            }
            role="img"
            aria-label={`已知热量为目标的百分之${numberText(percentage)}`}
          >
            <span className="numeric">
              {numberText(percentage)}
              <small>%</small>
            </span>
          </div>
        )}
        {rawPercentage !== null && percentage === null && (
          <p className="helper">目标比例过大，暂不可用</p>
        )}
        <div className="energy-footer">
          <span className="online-dot" />
          <span>
            {count === 0
              ? "还没有记录"
              : energy.missingMeals
                ? `有 ${energy.missingMeals} 餐热量待补充`
                : energy.hasEstimate
                  ? "包含估算值，记录时可查看依据"
                  : `已记录 ${count} 餐`}
          </span>
          {target === null ? (
            <button className="text-button" onClick={onTarget}>
              设置目标
              <ArrowUpRight />
            </button>
          ) : (
            <span className="energy-target-note">按自己的节奏</span>
          )}
        </div>
      </section>
      <section className="nutrient-summary" aria-label="当日营养摄入">
        {(["protein", "carbs", "fat", "fiber"] as const).map((key) => {
          const item = summary[key]!;
          return (
            <div className="nutrient-stat" key={key}>
              <div>
                <span>{item.label}</span>
                {item.knownTotal !== null && item.missingMeals > 0 && (
                  <small>已知部分 · {item.missingMeals} 餐待补</small>
                )}
              </div>
              <strong className="numeric" data-testid={`${key}-total`}>
                {item.knownTotal === null ? (
                  <span className="unknown-value">待补充</span>
                ) : (
                  <>
                    {numberText(item.knownTotal)}
                    <small>{displayUnit(item.unit)}</small>
                  </>
                )}
              </strong>
              <ReferenceDisplay reference={references?.[key]} nutrient={key} eligibleProfile={eligibleProfile} hasEnergy={target !== null} onSetup={references?.[key] ? undefined : onTarget} />
            </div>
          );
        })}
      </section>
      {(Object.keys(summary).some((key) => key.startsWith("vitamin:")) ||
        Object.keys(references ?? {}).some((key) =>
          key.startsWith("vitamin:"),
        )) && (
        <details className="additional-summary">
          <summary>查看维生素摄入</summary>
          {Object.entries(references ?? {})
            .filter(([key]) => key.startsWith("vitamin:"))
            .map(([key, reference]) => (
              <div key={key}>
                <span>{key === "vitamin:c" ? "维生素 C" : "维生素 D"}</span>
                <ReferenceDisplay reference={reference} />
                {!summary[key as NutrientKey] && <small>摄入待补充</small>}
              </div>
            ))}
          <p className="helper">
            仅比较已核验C/D单位；A/E当量口径未匹配，不计算比例。缺项不视为零，单日记录不能判断营养缺乏。
          </p>
          {Object.entries(summary)
            .filter(([key]) => key.startsWith("vitamin:"))
            .map(
              ([key, item]) =>
                item && (
                  <div className="vitamin-row" key={key}>
                    <span>
                      {item.label}
                      {item.missingMeals > 0 && (
                        <small> · {item.missingMeals} 餐待补</small>
                      )}
                    </span>
                    <span className="numeric">
                      {item.knownTotal === null
                        ? "待补充"
                        : `${numberText(item.knownTotal)} ${displayUnit(item.unit)}`}
                    </span>
                  </div>
                ),
            )}
        </details>
      )}
    </>
  );
}
