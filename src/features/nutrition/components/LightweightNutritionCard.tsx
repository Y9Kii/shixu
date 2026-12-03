import type { Ref } from "react";
import type { LocalFoodMatchPresentation, LocalFoodMatchUnavailableReason } from "../domain/localFoodMatchPresentation";
import { coreKeys, nutrientSpecs } from "../domain/nutrientSpecs";
import type { NutrientInterval } from "../domain/nutritionRange";
import { numberText } from "./DailySummary";
import "./lightweightNutritionCard.css";
import { useChineseNutrition, nutritionUnit, useNumberOverflow } from "./NutritionPresentation";

const unavailableCopy: Record<LocalFoodMatchUnavailableReason, string> = {
  missingQuantity: "补充实际食用量后可计算",
  unsupportedUnit: "当前份量单位还不能换算营养",
  incompatibleDimension: "当前单位不能直接换算营养",
  missingConversion: "还缺少可食部或每个重量依据",
  noCandidates: "暂时没有可核对的本地食材参考",
  notSingleIngredient: "这更像一道菜，请先拆成食材再计算",
};

const nutrientKeys = coreKeys.filter(key => key !== "energy");

function IntervalAmount({ interval, unit }: { interval: NutrientInterval; unit: string }) {
  const chinese=useChineseNutrition();
  const { min, max, complete } = interval;
  const amount = min === max ? numberText(min) : `${numberText(min)}–${numberText(max)}`;
  const { numberRef, overflowing } = useNumberOverflow(amount, chinese);
  return (
    <>
      {chinese ? <span className="core-interval"><strong ref={numberRef} tabIndex={overflowing?0:undefined}>{amount}</strong><span>{nutritionUnit(unit,true)}</span></span> : <strong>{amount} {unit}</strong>}
      {chinese && overflowing && <small className="nutrition-overflow-hint">数值较长，可左右滑动核对</small>}
      {!complete && <small>已知范围</small>}
    </>
  );
}

export function LightweightNutritionCard({
  presentation, ref,
}: {
  ref?: Ref<HTMLElement>;
  presentation: Exclude<LocalFoodMatchPresentation, { status: "superseded" }>;
}) {
  return (
    <section className="lightweight-nutrition-card" aria-label="本餐营养" ref={ref} tabIndex={-1}>
      <div className="lightweight-energy">
        <p className="lightweight-label">能量</p>
        {presentation.status === "ready" ? (
          <IntervalAmount interval={presentation.range.energy} unit={nutrientSpecs.energy.unit} />
        ) : (
          <p>{unavailableCopy[presentation.reason]}</p>
        )}
      </div>

      <div>
        <p className="lightweight-label">营养物质</p>
        <dl className="lightweight-nutrients">
          {nutrientKeys.map(key => (
            <div key={key}>
              <dt>{nutrientSpecs[key].label}</dt>
              <dd>
                {presentation.status === "ready" ? (
                  <IntervalAmount interval={presentation.range[key]} unit={nutrientSpecs[key].unit} />
                ) : (
                  <span>待补</span>
                )}
              </dd>
            </div>
          ))}
        </dl>
      </div>

    </section>
  );
}
