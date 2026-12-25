import { AllergenNote, PersonalEvidence, PersonalReference, PortionNote } from "./PersonalReference";
import type { Ref, ReactNode } from "react";
import type { FoodItem } from "../domain/food";
import type { energyBreakdown } from "../domain/foodCalculation";
import { catalogEntryById } from "../domain/foodCatalog";
import type { LocalFoodMatchPresentation } from "../domain/localFoodMatchPresentation";
import { nutrientSpecs } from "../domain/nutrientSpecs";
import type { Nutrients } from "../domain/types";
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
  mealControls: ReactNode;
  onChange: (patch: Partial<ItemDraft>) => void;
  onEditFood: () => void;
  onEditWholeMeal: () => void;
  onRequestClarification: () => void;
}

export function FoodResultView({
  nutritionResultRef, editButtonRef, row, item, presentation, wholeMealEvidence, candidateNames, preview, breakdown, mealControls, onChange, onEditFood, onEditWholeMeal, onRequestClarification,
}: FoodResultViewProps) {
  const snapshot = item?.label?.personal;
  const choice = snapshot?.productChoice;
  const compact = item && snapshot && !wholeMealEvidence;
  const names = new Set(candidateNames ?? presentation?.candidateNames ?? []);
  const reference = item?.reference && catalogEntryById(item.reference.catalogId);
  if (reference) names.add(reference.name);
  const unit = row.unit === "g" ? "克" : row.unit === "ml" ? "毫升" : unitNames[row.unit];
  const portion = row.amount ? row.amount + " " + unit : row.item.portionText?.trim() || "份量待补";
  const method = item?.preparation?.method;
  const hasManual = Object.values(item?.manual ?? {}).some(fact => fact?.value != null);
  const breakdownDetails = (
    <details className="lightweight-reference"><summary>供能构成</summary>
      {breakdown?.complete ? <dl className="lightweight-nutrients">
        {(["protein", "fat", "carbs", "other"] as const).map(key => <div key={key}>
          <dt>{key === "other" ? "其他" : nutrientSpecs[key].label}供能</dt>
          <dd>{breakdown[key] == null ? "—" : numberText(breakdown[key]) + "%"}</dd>
        </div>)}
      </dl> : <p className="helper">部分营养资料缺失，暂时无法计算完整比例。</p>}
      {breakdown?.warnings.map(warning => <p className="helper" key={warning}>{warning}</p>)}
    </details>
  );
  return <section className="food-result panel">
    {mealControls}
    <div className="food-result-summary">
      <h2>{row.name}{!snapshot && " · " + portion}{method && method !== "未说明" && " · " + method}</h2>
      <button type="button" className="text-button" ref={editButtonRef} onClick={onEditFood}>修改</button>
    </div>
    {snapshot && <div className="personal-summary">
      {choice?.kind==="confirmed" && <p>{choice.product.title} · {choice.product.pack} · 已确认商品</p>}
      {choice?.kind==="estimate" && <p>同类商品估算 · {choice.ranges.energy.count} 款 · {numberText(choice.ranges.energy.min!)}–{numberText(choice.ranges.energy.max!)} 千卡</p>}
      {compact && <p className="personal-energy">本次 <strong data-testid="meal-preview">{preview?.energy.value == null
        ? snapshot.values.energy==="trace" ? "微量" : "—"
        : numberText(preview.energy.value)+" 千卡"}</strong>{preview?.energy.source==="estimate" && " · 含估算"}</p>}
      <PortionNote snapshot={snapshot}/>
      <AllergenNote snapshot={snapshot}/>
    </div>}
    <PersonalReference direct row={row} change={onChange}/>
    {compact ? <details className="lightweight-reference">
      <summary>营养明细{snapshot.values.fiber==="trace" && " · 纤维微量"}</summary>
      <NutritionAmounts title="本次摄入预览" nutrients={preview} portions={{items:[item]}} />
      <p className="helper">钠 {snapshot.values.sodium==="trace"?"微量":snapshot.values.sodium==null?"—":numberText(snapshot.values.sodium)+" 毫克"}</p>
      {breakdownDetails}
    </details> : presentation ? <LightweightNutritionCard ref={nutritionResultRef} presentation={presentation} />
      : <NutritionAmounts title="本次摄入预览" nutrients={preview} portions={item && !wholeMealEvidence ? {items:[item]} : undefined} energyTestId="meal-preview" />}
    {presentation?.clarification && <FoodClarificationTrigger onClick={onRequestClarification} />}
    {!compact && breakdownDetails}
    <details className="lightweight-reference"><summary>食物依据</summary>
      {wholeMealEvidence === "pending" && <p>已填写整餐标注，补充实际食用量后参与计算。</p>}
      {wholeMealEvidence === "applied" && <p>已采用你填写的整餐标注计算本次摄入。</p>}
      {!!names.size && <><p>本地参考食材</p><ul>{Array.from(names, name => <li key={name}>{name}</li>)}</ul></>}
      {snapshot ? <PersonalEvidence snapshot={snapshot}/> : item?.label && <p>含已填写的食品营养标注。</p>}
      {hasManual && <p>含手动填写的营养值。</p>}
      {!names.size && !item?.label && !hasManual && <p>暂无可核对的食材参考。</p>}
      <button type="button" className="text-button" onClick={onEditWholeMeal}>编辑整餐标注</button>
    </details>
  </section>;
}
