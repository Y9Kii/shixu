import type { ReactNode } from "react";
import { SelectField } from "../../../shared/SelectField";
import { recipeRatio } from "../domain/recipe";
import { calculateFoodItem } from "../domain/foodCalculation";
import { dishRequestContext } from "../domain/dishRequestContext";
import { newMealInput } from "../domain/defaults";
import type { FoodItem, FoodUnit } from "../domain/food";
import { numberText } from "./DailySummary";
import { previewDraftItem } from "./NutritionAmounts";
import { unitNames, type ItemDraft } from "./foodEditorDraft";
import mushroom from "../../../assets/illustrations/dish-mushroom.webp";
import "./dishCookbook.css";
import { parseOptionalNumber } from '../domain/validation';

export type DishIssue = { id: string; name: string; reason: string; action: "amount" | "nutrition" | "basis" };

export function dishReviewState(row: ItemDraft, index: number) {
  const preview = previewDraftItem(row, index);
  const issues: DishIssue[] = [];
  const included: FoodItem[] = [];
  const ingredients = (row.recipeDraft?.ingredients ?? []).map(previewDraftItem);
  let total = 0;
  ingredients.forEach(({ item, needsReview }, position) => {
    if (!needsReview && item.quantity.amount === 0) return;
    total++;
    const identity = { id: row.recipeDraft!.ingredients[position].item.id, name: item.name };
    if (needsReview || item.quantity.amount === null) {
      issues.push({ ...identity, reason: needsReview ? "份量或格式待核对" : "份量待填写", action: "amount" });
    } else if (calculateFoodItem(item).nutrients.energy.value != null) {
      included.push(item);
    } else {
      issues.push(item.reference
        ? { ...identity, reason: "生熟状态或用量待核对", action: "basis" }
        : { ...identity, reason: "缺少对应食物的营养数据", action: "nutrition" });
    }
  });
  const recipe = preview.item.recipe;
  const item = issues.length && recipe
    ? { ...preview.item, recipe: { ...recipe, ingredients: included }, label: null, manual: {} }
    : preview.item;
  const ratio = recipe ? recipeRatio(recipe) : null;
  const weights = ingredients.map(({ item, needsReview }) =>
    !needsReview && item.quantity.unit === "g" ? item.quantity.amount : null);
  const grams = weights.length && weights.every(amount => amount !== null)
    ? weights.reduce<number>((sum, amount) => sum + (amount ?? 0), 0) : null;
  const nutrients = issues.length && !included.length ? newMealInput("").nutrients : calculateFoodItem(item).nutrients;
  return { nutrients, issues, included: included.map(item => item.name), total, ratio, grams };
}

export type DishReviewState = ReturnType<typeof dishReviewState>;

export function DishCompose({ row, update, dateControls, action, supplement, onManual }: {
  row: ItemDraft;
  update: (patch: Partial<ItemDraft>) => void;
  dateControls: ReactNode;
  action: ReactNode;
  supplement: ReactNode;
  onManual: () => void;
}) {
  const input = dishRequestContext({ ...row.item, name: row.name });
  let invalidWeight = false;
  try { parseOptionalNumber(row.amount); } catch { invalidWeight = true; }
  return <section className="cookbook-compose">
    <header className="cookbook-hero">
      <img className="cookbook-mushroom" src={mushroom} alt="" />
      {dateControls}
      <h2>今天吃了<br />什么？</h2>
    </header>
    <div className="cookbook-fields">
      <label className="field">
        <span>菜名</span>
        <input id={`${row.item.id}-name`} aria-label="食物名称" value={row.name === "待命名菜品" ? "" : row.name}
          placeholder="例如：番茄炒蛋" onChange={e => update({ name: e.target.value })} />
      </label>
      <div className="field cookbook-weight-field">
        <label htmlFor={`${row.item.id}-amount`}>这份成品重量</label>
        <div className="cookbook-amount">
          <input id={`${row.item.id}-amount`} aria-describedby={`${row.item.id}-weight-note${invalidWeight ? ` ${row.item.id}-weight-error` : ''}`} inputMode="decimal" value={row.amount}
            style={{ width: `${Math.max(row.amount ? 3 : 6, Math.min(20, row.amount.length))}ch` }}
            aria-invalid={invalidWeight || undefined}
            placeholder="可留空" onChange={e => update({ amount: e.target.value })} />
          {row.unit === "g" ? <span aria-hidden="true">克</span> : <SelectField label="食用单位" value={row.unit}
            onChange={unit => update({ unit: unit as FoodUnit })} options={Object.entries(unitNames).map(([value, label]) => ({ value, label }))} />}
        </div>
        <p id={`${row.item.id}-weight-note`} className="cookbook-weight-note">成品重量仅作记录，热量按原料用量计算。<span>若填整锅原料，请在核对时选择本人食用比例。</span><span className="sr-only">重量单位：{unitNames[row.unit]}。</span></p>
        {invalidWeight && <p id={`${row.item.id}-weight-error`} className="cookbook-weight-error" role="alert">请输入零或正数，可带小数；不确定时可留空。</p>}
      </div>
      <details className="cookbook-note">
        <summary>补充做法与用量</summary>
        <textarea aria-label="特殊菜名/做法" rows={2} maxLength={700} value={input.description}
          placeholder="例如：鸡胸肉120g，杏鲍菇80g，没放油"
          onChange={e => update({ item: { ...row.item, preparation: {
            method: "未说明", ...row.item.preparation, note: e.target.value, clarification: undefined,
            userDescription: { dishName: row.name, text: e.target.value },
          } } })} />
        {supplement}
      </details>
    </div>
    <div className="cookbook-compose-actions">
      {action}
      <button type="button" className="text-button" onClick={onManual}>自己逐项填</button>
    </div>
  </section>;
}

const macroLabels = [["protein", "蛋白质"], ["fat", "脂肪"], ["carbs", "碳水"], ["fiber", "膳食纤维"]] as const;
export function CookbookNutrition({ review }: { review: DishReviewState }) {
  const { nutrients, included, total } = review;
  const incomplete = review.issues.length > 0;
  const energy = nutrients.energy.value;
  const partial = incomplete || nutrients.energy.coverage === "partial";
  return <section className={`cookbook-nutrition${partial ? " cookbook-nutrition-partial" : ""}`} aria-label="本菜营养 · 本人份额">
    <div className="cookbook-energy" aria-live="polite" data-testid="meal-preview">
      {energy == null ? <span>待补全食材后计算</span>
        : partial ? <span>已计入 {included.length} / {total} 项 · 约 {numberText(Math.round(energy))} 千卡</span>
        : <><span>这份餐的估算热量</span><div>约 <strong>{numberText(Math.round(energy))}</strong> 千卡</div></>}
    </div>
    {partial && energy != null && included.length > 0 && <p className="cookbook-coverage">含{included.join("、")}</p>}
    {energy != null && <dl>{macroLabels.map(([key, label]) => (
      <div key={key}>
        <dt>{label}</dt>
        <dd>{nutrients[key].value == null ? "待补" : <><strong>{numberText(nutrients[key].value)}</strong><span className="cookbook-nutrient-unit">克</span></>}
          {!partial && nutrients[key].value != null && nutrients[key].coverage === "partial" && <small>已计入部分</small>}
        </dd>
      </div>
    ))}</dl>}
  </section>;
}
