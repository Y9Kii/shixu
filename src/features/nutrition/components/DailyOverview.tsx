import type { JSX } from "react";
import { DecorativeMotif } from "../../../shared/DecorativeMotif";
import { displayUnit } from "../domain/nutrientSpecs";
import type { ReferenceValue } from "../domain/recommendations";
import type { DaySummary, NutrientKey } from "../domain/types";
import { numberText } from "./DailySummary";

const nutrientKeys = ["protein", "carbs", "fat", "fiber"] as const;

export interface DailyOverviewProps {
  summary: DaySummary;
  references: Partial<Record<NutrientKey, ReferenceValue>>;
  count: number;
  target: number | null;
  onSetup: () => void;
  isToday?: boolean;
}

export function DailyOverview({
  summary,
  references,
  count,
  target,
  onSetup,
  isToday = true,
}: DailyOverviewProps): JSX.Element {
  const label = isToday ? "今日摄入" : "当日摄入";
  const energy = summary.energy!;
  const hasKnownEnergy = energy.knownTotal !== null;
  const hasCompleteSetup = target !== null && nutrientKeys.every((key) => references[key] !== undefined);
  const percentage =
    energy.knownTotal !== null && !energy.missingMeals && target !== null
      ? Math.round((energy.knownTotal / target) * 100)
      : null;

  return (
    <section className="daily-overview" aria-label={label}
      data-coverage={!hasKnownEnergy ? "unknown" : energy.missingMeals > 0 ? "partial" : "complete"}>
      <div className="daily-overview-intake">
        <span className="daily-overview-label">{label}</span>
        <div className="daily-overview-energy-line">
          <strong
            className="daily-overview-energy numeric"
            data-unknown={!hasKnownEnergy || undefined}
            data-testid="energy-total"
          >
            {energy.knownTotal === null ? (count ? "—" : "未记录") : numberText(energy.knownTotal)}
          </strong>
          {hasKnownEnergy && <span className="daily-overview-label">{displayUnit(energy.unit)}</span>}
          {hasKnownEnergy && (energy.missingMeals > 0 || energy.hasEstimate) && (
            <small className="daily-overview-note">
              {energy.missingMeals > 0 && `已知小计 · ${energy.missingMeals} 餐数据不全`}
              {energy.missingMeals > 0 && energy.hasEstimate && " · "}
              {energy.hasEstimate && "含估算值"}
            </small>
          )}
        </div>
        <DecorativeMotif name="rice" className="daily-overview-motif" />
      </div>
      {percentage !== null && target !== null && (
        <p className="daily-overview-note">
          {Number.isFinite(percentage)
            ? `目标进度 ${numberText(percentage)}% · 目标 ${numberText(target)} kcal`
            : "目标比例过大，暂不可用"}
        </p>
      )}
      <dl className="daily-overview-nutrients">
        {nutrientKeys.map((key) => {
          const item = summary[key]!;
          return (
            <div key={key}>
              <dt>{item.label}</dt>
              <dd>
                <strong className="numeric" data-testid={`${key}-total`}>
                  {item.knownTotal === null ? item.traces ? "微量" : "—" : numberText(item.knownTotal) + displayUnit(item.unit)}
                </strong>
                {item.knownTotal !== null && (item.missingMeals > 0 || item.hasEstimate) && (
                  <small className="daily-overview-note">{[item.missingMeals > 0 && "已知小计", !!item.traces && "另含微量", item.hasEstimate && "含估算"].filter(Boolean).join(" · ")}</small>
                )}
              </dd>
            </div>
          );
        })}
      </dl>
      {!hasCompleteSetup && (
        <button type="button" className="text-button" onClick={onSetup}>设置营养参考</button>
      )}
    </section>
  );
}
