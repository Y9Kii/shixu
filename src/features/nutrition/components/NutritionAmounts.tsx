import { coverageDetails, factNote, type Portions } from "../domain/nutrientCoverage";
import type { FoodItem } from '../domain/food';
import type { ReactNode, Ref } from 'react';
import { newFoodItem } from '../domain/food';
import type { Nutrients } from '../domain/types';
import { calculateFoodItem } from '../domain/foodCalculation';
import { buildItem, itemDraft, type ItemDraft } from './foodEditorDraft';
import { numberText } from './DailySummary';
import './nutritionAmounts.css';
import { useChineseNutrition, nutritionUnit, useNumberOverflow } from './NutritionPresentation';

/** Read-only preview: invalid ingredients remain unknown, while valid siblings still count.
 * These temporary items never replace the draft or enter the save path. */
export function previewDraftItem(row: ItemDraft, index: number): { item: FoodItem; needsReview: boolean } {
  try {
    const item = buildItem(row, index);
    calculateFoodItem(item);
    return { item, needsReview: false };
  } catch {
    if (row.recipeDraft) {
      const children = row.recipeDraft.ingredients.map(previewDraftItem);
      try {
        const item = buildItem({ ...row, recipeDraft: { ...row.recipeDraft, ingredients: children.map(child => itemDraft(child.item)) } }, index);
        calculateFoodItem(item);
        return { item, needsReview: true };
      } catch { /* Invalid parent share or annotation cannot safely be used. */ }
    }
    return { item: { ...newFoodItem(row.name.trim() || '待核对食物'), id: row.item.id }, needsReview: true };
  }
}


function NutritionPoint({value,unit}:{value:number;unit:string}) {
  const text = numberText(value);
  const { numberRef, overflowing } = useNumberOverflow(text);
  return <><strong><span ref={numberRef} className="nutrition-point-value" tabIndex={overflowing ? 0 : undefined}>{text}</span>{" "}<span className="nutrition-point-unit">{nutritionUnit(unit,true)}</span></strong>{overflowing && <small className="nutrition-overflow-hint">数值较长，可左右滑动核对</small>}</>;
}

const fields = [['energy', '能量', 'kcal'], ['protein', '蛋白质', 'g'], ['fat', '脂肪', 'g'], ['carbs', '碳水', 'g'], ['fiber', '纤维', 'g']] as const;
export function NutritionAmounts({ portions, nutrients, title, needsReview = false, energyTestId, missingEnergyItems = 0, summaryRef, review }: {
  nutrients?: Nutrients;
  portions?: Portions;
  title: string;
  needsReview?: boolean;
  energyTestId?: string;
  missingEnergyItems?: number;
  summaryRef?: Ref<HTMLElement>;
  review?: { context?: ReactNode; details?: ReactNode; detailNote?: string };
}) {
  const estimated = fields.some(([key]) => nutrients?.[key]?.value != null && nutrients[key].source === 'estimate');
  const chinese=useChineseNutrition();
  const renderField = ([key, label, unit]: typeof fields[number]) => {
    const fact = nutrients?.[key];
    const { traces, missing } = portions ? coverageDetails(portions, key) : {traces: 0, missing: 0};
    const note = fact && factNote(fact, traces, missing !== 0);
    return <div key={key} className={key === 'energy' ? 'nutrition-amount-energy' : undefined}>
      <dt>{review && key === "energy" ? title : label}</dt><dd data-testid={key === 'energy' ? energyTestId : undefined}>{chinese && fact?.value != null ? <NutritionPoint value={fact.value} unit={unit}/> : <strong>{fact?.value == null ? traces ? '微量' : '—' : `${numberText(fact.value)} ${unit}`}</strong>}{note && <small>{note}</small>}</dd>
    </div>;
  };
  return <section className={review ? "nutrition-amounts intake-review" : "nutrition-amounts"} aria-label={title} ref={summaryRef} tabIndex={summaryRef ? -1 : undefined}>
    {!review && <div className="nutrition-amounts-heading"><span>{title}</span><span className="nutrition-amounts-status">{needsReview && <span>待核对</span>}{estimated && <span>含估算</span>}</span></div>}
    {review && needsReview && <p className="nutrition-amounts-gap">待核对</p>}
    {missingEnergyItems > 0 && <p className="nutrition-amounts-gap" role="status">{missingEnergyItems} 项未计入热量</p>}
    <dl className="nutrition-amounts-list">{fields.filter(([key]) => !review || key !== "fiber").map(renderField)}</dl>
    {review && <>
      {review.context}
      <details className="lightweight-reference">
        <summary>营养明细{review.detailNote}</summary>
        <dl className="nutrition-amounts-list">{renderField(fields[4])}</dl>
        {review.details}
      </details>
    </>}
  </section>;
}
