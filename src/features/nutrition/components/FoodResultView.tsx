import { useChineseNutrition } from "./NutritionPresentation";
import type { Ref } from "react";
import { SelectField } from "../../../shared/SelectField";
import { DateField } from "../../../shared/DateField";
import type { FoodItem } from "../domain/food";
import type { energyBreakdown } from "../domain/foodCalculation";
import { catalogEntryById } from "../domain/foodCatalog";
import type { LocalFoodMatchPresentation } from "../domain/localFoodMatchPresentation";
import { mealLabels, nutrientSpecs } from "../domain/nutrientSpecs";
import type { MealType, Nutrients } from "../domain/types";
import { FoodClarificationTrigger } from "./FoodClarificationSheet";
import { numberText } from "./DailySummary";
import { unitNames, type ItemDraft } from "./foodEditorDraft";
import { LightweightNutritionCard } from "./LightweightNutritionCard";
import { NutritionAmounts } from "./NutritionAmounts";

export type WholeMealEvidence = "applied" | "pending" | null;

export interface FoodResultViewProps {
  nutritionResultRef?: Ref<HTMLElement>;
  editButtonRef?: Ref<HTMLButtonElement>;
  row: ItemDraft;
  item?: FoodItem;
  presentation: Exclude<LocalFoodMatchPresentation, { status: "superseded" }> | null;
  wholeMealEvidence?: WholeMealEvidence;
  candidateNames?: readonly string[];
  preview: Nutrients | undefined;
  breakdown: ReturnType<typeof energyBreakdown> | null;
  mealDate: string;
  today: string;
  dateInvalid?: boolean;
  disabled?: boolean;
  mealType: MealType;
  onMealDateChange: (date: string) => void;
  onMealTypeChange: (mealType: MealType) => void;
  onEditFood: () => void;
  onEditWholeMeal: () => void;
  onRequestClarification: () => void;
}

export function FoodResultView({
  nutritionResultRef, editButtonRef, row, item, presentation, wholeMealEvidence, candidateNames, preview, breakdown, mealDate, today, dateInvalid, disabled, mealType,
  onMealDateChange, onMealTypeChange, onEditFood, onEditWholeMeal, onRequestClarification,
}: FoodResultViewProps) {
  const chinese=useChineseNutrition();
  const names = new Set(candidateNames ?? presentation?.candidateNames ?? []);
  const reference = item?.reference && catalogEntryById(item.reference.catalogId);
  if (reference) names.add(reference.name);
  const unit = row.unit === "g" ? "克" : row.unit === "ml" ? "毫升" : unitNames[row.unit];
  const portion = row.amount ? row.amount + " " + unit : row.item.portionText?.trim() || "份量待补";
  const method = item?.preparation?.method;
  const hasManual = Object.values(item?.manual ?? {}).some(fact => fact?.value != null);
  return <section className="food-result panel">
    <div className="food-result-meta">
      <div className="field"><span>用餐日期</span><DateField closeLabel={chinese?"关闭":undefined} id="meal-date" label="用餐日期" value={mealDate}
        today={today} invalid={dateInvalid} disabled={disabled} onChange={onMealDateChange} /></div>
      <div className="field"><span>餐次</span><SelectField label="餐次" value={mealType}
        options={Object.entries(mealLabels).map(([value, label]) => ({ value, label }))}
        onChange={value => onMealTypeChange(value as MealType)} /></div>
    </div>
    <div className="food-result-summary">
      <h2>{row.name} · {portion}{method && method !== "未说明" && " · " + method}</h2>
      <button type="button" className="text-button" ref={editButtonRef} onClick={onEditFood}>修改</button>
    </div>
    {presentation ? <LightweightNutritionCard ref={nutritionResultRef} presentation={presentation} />
      : <NutritionAmounts title="本次摄入预览" nutrients={preview} portions={item && !wholeMealEvidence ? {items:[item]} : undefined} energyTestId="meal-preview" />}
    {presentation?.clarification && <FoodClarificationTrigger onClick={onRequestClarification} />}
    <details className="lightweight-reference"><summary>供能构成</summary>
      {breakdown?.complete ? <dl className="lightweight-nutrients">
        {(["protein", "fat", "carbs", "other"] as const).map(key => <div key={key}>
          <dt>{key === "other" ? "其他" : nutrientSpecs[key].label}供能</dt>
          <dd>{breakdown[key] == null ? "—" : numberText(breakdown[key]) + "%"}</dd>
        </div>)}
      </dl> : <p className="helper">部分营养资料缺失，暂时无法计算完整比例。</p>}
      {breakdown?.warnings.map(warning => <p className="helper" key={warning}>{warning}</p>)}
    </details>
    <details className="lightweight-reference"><summary>食物依据</summary>
      {wholeMealEvidence === "pending" && <p>已填写整餐标注，补充实际食用量后参与计算。</p>}
      {wholeMealEvidence === "applied" && <p>已采用你填写的整餐标注计算本次摄入。</p>}
      {!!names.size && <><p>本地参考食材</p><ul>{Array.from(names, name => <li key={name}>{name}</li>)}</ul></>}
      {item?.label && <p>含已填写的食品营养标注。</p>}
      {hasManual && <p>含手动填写的营养值。</p>}
      {!names.size && !item?.label && !hasManual && <p>暂无可核对的食材参考。</p>}
      <button type="button" className="text-button" onClick={onEditWholeMeal}>编辑整餐标注</button>
    </details>
  </section>;
}
