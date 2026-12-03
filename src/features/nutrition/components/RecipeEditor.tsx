import { SelectField } from "../../../shared/SelectField";
import type { ItemDraft } from "./foodEditorDraft";
import { itemDraft, buildItem, patchItemDraft, unitNames } from "./foodEditorDraft";
import { newFoodItem } from "../domain/food";
import { FoodItemRow } from "./FoodItemRow";
import { PreparationFields } from "./PreparationFields";
import { useEffect, useRef, useState, type ReactNode, type Ref } from "react";
import { createPortal } from "react-dom";
import type { FoodItem, FoodUnit } from "../domain/food";
import { parseFoodText } from "../domain/foodParser";
import { recipeTemplate } from "../domain/recipeTemplates";
import { dishRequestContext } from "../domain/dishRequestContext";
import { createId } from "../../../shared/createId";
import { ConfirmDialog } from "../../../app/ConfirmDialog";
import { ItemAnnotations } from "./ItemAnnotations";
import "./recipe.css";
import { DishSuggestion, dishSuggestionPatch, manualDishEntryPatch } from './DishSuggestion';
import { NutritionAmounts, previewDraftItem } from './NutritionAmounts';
import { calculateFoodItem } from '../domain/foodCalculation';
import { completeRecipeReferences, isReferenceCandidate, hasLocalIngredientReference, deriveRecipeReferenceOptions } from '../domain/ingredientNutritionReference';
import { isNoAddedOil } from "../../../../shared/dishPreparation.mjs";
import { numberText } from "./DailySummary";
import { CookbookNutrition, type DishReviewState } from "./DishCookbook";
import { useDishReviewMotion } from './useDishReviewMotion';

type IngredientReplacement = { ingredients: FoodItem[]; instructions: string[] };

export function RecipeEditor({
  row,
  index,
  changeRow,
  onRemove,
  onProblem,
  errorId,
  suggestionVersion = 0,
  summaryRef,
  review,
  reviewActions,
}: {
  row: ItemDraft;
  index: number;
  changeRow: (index: number, patch: Partial<ItemDraft>) => void;
  onRemove: () => void;
  onProblem: (error: unknown) => void;
  errorId: string;
  suggestionVersion?: number;
  summaryRef?: Ref<HTMLElement>;
  review?: DishReviewState;
  reviewActions?: ReactNode;
}) {
  const recipe = row.recipeDraft!;
  const nutritionPreview = previewDraftItem(row, index);
  const nutrients = calculateFoodItem(nutritionPreview.item).nutrients;
  const missingEnergyItems = nutrients.energy.value == null || nutrients.energy.coverage === "partial"
    ? nutritionPreview.item.recipe?.ingredients.filter(ingredient =>
      ingredient.name !== "待命名原料" && ingredient.quantity.amount !== 0 &&
      calculateFoodItem(ingredient).nutrients.energy.value == null).length ?? 0
    : 0;
  const root = useRef<HTMLElement>(null);
  useDishReviewMotion(root, review ? JSON.stringify([review.issues, review.nutrients, recipe.ingredients.map(item => [item.item.id, item.name, item.amount])]) : '', review?.issues.map(issue => issue.id) ?? []);
  const bulkPanel = useRef<HTMLDetailsElement>(null);
  const bulk = row.recipeBulkText ?? "";
  const [bulkOpen, setBulkOpen] = useState(() => row.recipeBulkText !== undefined);
  const bulkDescription = bulkOpen ? dishRequestContext({ ...row.item, name: row.name }).description : "";
  useEffect(() => {
    if (bulkOpen) bulkPanel.current?.scrollIntoView?.({ block: "nearest" });
  }, [bulkOpen]);
  const [pending, setPending] = useState<IngredientReplacement | null>(null);
  const [bulkNote, setBulkNote] = useState("");
  const [quantityRevealed, setQuantityRevealed] = useState(false);
  const [referenceOptionsOpen, setReferenceOptionsOpen] = useState(false);
  const [wingKind, setWingKind] = useState<'unknown' | 'mid' | 'whole'>(()=>deriveRecipeReferenceOptions(nutritionPreview.item).wingKind??'unknown');
  const [colaType, setColaType] = useState<'unknown' | 'regular' | 'zero'>(()=>deriveRecipeReferenceOptions(nutritionPreview.item).colaType??'unknown');
  const referenceCandidates = recipe.ingredients.map((ingredient, i) => {
    try { return buildItem(ingredient, i); }
    catch { return { ...ingredient.item, name: ingredient.name, quantity: { ...ingredient.item.quantity, unit: ingredient.unit } }; }
  }).filter(item => isReferenceCandidate(item) || hasLocalIngredientReference(item));
  const needsWingChoice = referenceCandidates.some(item => item.quantity.unit === 'piece' && /鸡翅|翅中|全翅/i.test(item.name) && !/翅根|翅尖/.test(item.name));
  const namedMid=referenceCandidates.some(item=>/翅中/.test(item.name));
  const namedWhole=referenceCandidates.some(item=>/完整鸡翅|全翅/.test(item.name));
  const needsColaChoice = referenceCandidates.some(item => /可乐|cola/i.test(item.name));
  const quantityError = errorId === `${row.item.id}-amount`;
  useEffect(() => {
    // Keep the correction field mounted when editing clears the save error.
    if (quantityError) setQuantityRevealed(true);
  }, [quantityError]);
  const template = recipeTemplate(row.name);
  // Unsaved annotations live in the shared draft, not the saved item snapshot.
  // Keep an opened editor available even after the last value is cleared.
  const annotated = row.expanded || !!row.item.label || !!row.manualFacts ||
    Object.keys(row.item.manual).length > 0 ||
    Object.values(row.facts.values).some(value => value !== "");
  const preset = recipe.sharePreset ?? (recipe.kind === "fraction" && recipe.amount === "1"
    ? recipe.total === "1" ? "whole" : recipe.total === "2" ? "half" : "custom" : "custom");
  const update = (patch: Partial<typeof recipe>) =>
    changeRow(index, { recipeDraft: { ...recipe, ...patch } });
  function applyReplacement({ ingredients, instructions }: IngredientReplacement) {
    const patch: Partial<ItemDraft> = {};
    if (ingredients.length) patch.recipeDraft = { ...recipe, ingredients: ingredients.map(itemDraft) };
    if (instructions.length) {
      const { description } = dishRequestContext({ ...row.item, name: row.name });
      const existing = description.split(/[，、,；;。\n]/).map(clause => clause.trim());
      const additional = [...new Set(instructions)].filter(clause => !existing.includes(clause));
      patch.item = { ...row.item, preparation: {
        method: "未说明", note: "", ...row.item.preparation,
        userDescription: { dishName: row.name, text: [description, ...additional].filter(Boolean).join("；") },
      } };
    }
    changeRow(index, patch);
  }
  function replaceIngredients(ingredients: FoodItem[], instructions: string[] = []) {
    const replacement = { ingredients, instructions };
    if (!ingredients.length) { applyReplacement(replacement); return; }
    const filled = recipe.ingredients.some((ingredient, i) => {
      try {
        const item = buildItem(ingredient, i);
        return item.name !== "待命名原料" || item.rawText !== "待命名原料" ||
          item.quantity.amount !== null || item.quantity.unit !== "g" ||
          !!item.preparation || !!item.reference || !!item.label || !!item.recipe ||
          Object.keys(item.manual).length > 0 || item.history.length > 0;
      } catch {
        // An invalid edited field is still user content and must not be discarded silently.
        return true;
      }
    });
    if (filled) setPending(replacement);
    else applyReplacement(replacement);
  }
  function changeIngredient(i: number, patch: Partial<ItemDraft>) {
    update({
      ingredients: recipe.ingredients.map((r, n) =>
        n === i ? patchItemDraft(r, patch) : r,
      ),
    });
  }
  const nameInput = <label className="field recipe-name">
        <span>菜名</span>
        <input
          aria-label="菜名"
          id={`${row.item.id}-name`}
          value={row.name}
          onChange={(e) => changeRow(index, { name: e.target.value })}
        />
      </label>;
  return (
    <section ref={root} className={`recipe-editor panel${review ? " cookbook-review" : ""}`} aria-label="按食材算菜">
      {review ? <header className="cookbook-review-head" ref={summaryRef} tabIndex={-1}>
        <h2>{row.name}</h2>
        {row.amount.trim() && <p>本次食用 {row.amount} {row.unit === "g" ? "克" : unitNames[row.unit]}</p>}
      </header> : <>
        {nameInput}
        <NutritionAmounts title="本菜营养 · 本人份额" nutrients={nutrients} needsReview={nutritionPreview.needsReview} missingEnergyItems={missingEnergyItems} summaryRef={summaryRef} />
      </>}
      {review && <div className="cookbook-list-intro">
        <div className="cookbook-ingredients-heading"><h3>{preset === "whole" ? "我这份的原料" : "整锅的原料"}</h3>
          {review.grams !== null && <p className="cookbook-raw-total"><span>原料合计</span><strong>{numberText(review.grams)}</strong> 克</p>}</div>
        <p>
          {review.ratio === 1
            ? "营养按以下原料计算，成品重量仅用于记录。"
            : review.ratio !== null && `营养按原料计算，再乘以你设定的食用比例（${numberText(review.ratio * 100)}%）。`}
        </p>
      </div>}
      {recipe.ingredients.map((ingredient, i) => {
        let built;
        try {
          built = buildItem(ingredient, i);
        } catch {
          /* incomplete draft */
        }
        return (
          <div className="recipe-ingredient" key={ingredient.item.id}
            id={review ? `dish-review-${ingredient.item.id}` : undefined} style={review ? { animationDelay: `${Math.min(i, 2) * 40}ms` } : undefined}>
            <FoodItemRow
              compact
              cookbook={!!review}
              dishIssue={review?.issues.find(issue => issue.id === ingredient.item.id)}
              row={ingredient}
              index={i}
              rows={recipe.ingredients}
              item={built}
              errorId={errorId}
              changeRow={changeIngredient}
              attribute={() => {}}
              onRemove={() =>
                update({
                  ingredients: recipe.ingredients.filter((_, n) => n !== i),
                })
              }
            />
          </div>
        );
      })}
      <button
        type="button"
        className={review ? "text-button cookbook-add" : "text-button"}
        onClick={() =>
          update({
            ingredients: [
              ...recipe.ingredients,
              itemDraft(newFoodItem("待命名原料")),
            ],
          })
        }
      >
        {review ? "＋ 添加原料" : "添加原料 / 油 / 配料"}
      </button>
      {review && <CookbookNutrition review={review} />}
      {reviewActions}
      <details className="recipe-preparation">
        <summary>{review ? "修改菜名与做法" : "菜品做法与说明"}</summary>
        {review && nameInput}
        <PreparationFields row={row} index={index} changeRow={changeRow} />
      </details>
      {(annotated || quantityError || quantityRevealed) && <>
        <details className="recipe-annotations" open={quantityRevealed || errorId.startsWith(`${row.item.id}-`) && !errorId.endsWith("-share") && !errorId.endsWith("-total") || undefined}>
          <summary>{annotated ? "本菜营养标注" : "菜品数量"}</summary>
          <div className="recipe-portion">
            <label className="field">
              <span>{annotated ? "标注对应的实际食用数量" : "菜品实际食用数量（可留空）"}</span>
              <input id={`${row.item.id}-amount`} aria-label={annotated ? "标注实际数量" : "菜品实际数量"} inputMode="decimal" value={row.amount}
                aria-invalid={quantityError || undefined}
                onChange={e => changeRow(index, { amount: e.target.value })} placeholder="未知" />
            </label>
            <div className="field">
              <span>实际数量单位</span>
              <SelectField
                label={annotated ? "标注实际单位" : "菜品实际单位"}
                value={row.unit}
                onChange={(value) => changeRow(index, { unit: value as FoodUnit })}
                options={[
                  ...Object.entries(unitNames).map(([value, label]) => ({
                    value: value,
                    label: label,
                  })),
                ]}
              />
            </div>
          </div>
          {annotated && <ItemAnnotations row={row} index={index} changeRow={changeRow} errorId={errorId} alwaysOpen />}
        </details>
      </>}
      {template ? (
        <div className="recipe-template-suggestion">
          <button type="button" className="text-button" onClick={() => {
            const { description } = dishRequestContext({ ...row.item, name: row.name });
            replaceIngredients(recipeTemplate(row.name, description)!.ingredients);
          }}>套用食材模板</button>
        </div>
      ) : null}
      <DishSuggestion row={row} invalidationKey={suggestionVersion} onPreparationChange={preparation => changeRow(index, { item: { ...row.item, preparation } })} onApply={candidate => changeRow(index, dishSuggestionPatch(row, candidate))}
        onManual={() => {
          changeRow(index, manualDishEntryPatch(row));
          setBulkOpen(true);
        }} />
      {referenceCandidates.length > 0 && <div className="recipe-reference-completion">
        <button type="button" className="text-button" aria-expanded={referenceOptionsOpen} onClick={() => {
          if (!referenceOptionsOpen) {
            const selected=deriveRecipeReferenceOptions(nutritionPreview.item);
            setWingKind(selected.wingKind??'unknown'); setColaType(selected.colaType??'unknown');
          }
          setReferenceOptionsOpen(open => !open);
        }}>补全营养参考</button>
        <p className="helper">参考值为估算，已有标注优先</p>
        {referenceOptionsOpen && <div>
          {needsWingChoice && <div className="field"><span>鸡翅规格</span><SelectField label="鸡翅规格" value={wingKind} onChange={value => setWingKind(value as typeof wingKind)} options={[
            { value: 'unknown', label: '待核对' }, { value: 'mid', label: '翅中', disabled:namedWhole }, { value: 'whole', label: '完整鸡翅', disabled:namedMid },
          ]} /></div>}
          {needsWingChoice && wingKind === 'mid' && <p className="helper">翅中按25g可食部/个的产品估算情景，非统计来源或本人称重；采用后可在原料中修改。</p>}
          {needsWingChoice && wingKind === 'whole' && <p className="helper">完整鸡翅按CNF参考49g可食部/个，不适用于翅中；采用后可修改。</p>}
          {needsColaChoice && <div className="field"><span>可乐参考类型</span><SelectField label="可乐参考类型" value={colaType} onChange={value => setColaType(value as typeof colaType)} options={[
            { value: 'unknown', label: '待核对' }, { value: 'regular', label: '普通含糖参考' }, { value: 'zero', label: '无糖参考' },
          ]} /></div>}
          {needsColaChoice && <p className="helper">糖类型未核对时保留未知；选择的参考情景不是本人包装标注。</p>}
          <button type="button" className="secondary-button" onClick={() => {
            try {
              const current = buildItem(row, index);
              const completed = completeRecipeReferences(current, { wingKind, colaType });
              changeRow(index, { recipeDraft: itemDraft(completed).recipeDraft });
              setReferenceOptionsOpen(false);
            } catch (error) { onProblem(error); }
          }}>采用营养参考</button>
        </div>}
      </div>}
      <details ref={bulkPanel} className="recipe-manual" open={bulkOpen} onToggle={event => setBulkOpen(event.currentTarget.open)}><summary>批量填写配料</summary><div className="recipe-bulk">
        {bulkDescription && bulkDescription !== bulk && <p className="helper">原说明：{bulkDescription}</p>}
        <label className="field">
          <span>快速输入配料</span>
          <textarea aria-label="快速输入配料" value={bulk}
            placeholder="番茄200g、鸡蛋2个、橄榄油10g"
            onChange={e => changeRow(index, { recipeBulkText: e.target.value })} />
        </label>
        <button type="button" className="secondary-button" disabled={!bulk.trim()} onClick={() => {
          const parsed = parseFoodText(bulk);
          if (Object.keys(parsed.mealOverrides).length || parsed.items.some(item => item.kind !== "food")) {
            setBulkNote("配料请填写食物与数量；营养标注请在对应原料的详情中补充。原文已保留。");
            return;
          }
          const instructions = parsed.items.filter(item => isNoAddedOil(item.rawText)).map(item => item.rawText.trim());
          const ingredients = parsed.items.filter(item => !isNoAddedOil(item.rawText));
          setBulkNote(parsed.unrecognized.length ? `未识别的原文已保留：${parsed.unrecognized.join("；")}` : "");
          if (ingredients.length || instructions.length) replaceIngredients(ingredients.map(item => ({ ...item, id: createId() })), instructions);
        }}>整理配料</button>
        {bulkNote && <p className="helper">{bulkNote}</p>}
      </div></details>
      <details className="recipe-calculation-note"><summary>计算说明</summary><p className="helper">按全部原料合计，再乘本人份额；已有标注优先。原料重量不是熟菜重量，油量未知可留空，明确无油填0。估算未调整烹饪损耗，可逐项修改。</p></details>
      <div className="field">
        <span>本人份额</span>
        <SelectField
          label="本人份额"
          value={preset}
          onChange={(value) => {
            const choice = value as "whole" | "half" | "custom";
            update(
              choice === "custom"
                ? { sharePreset: choice }
                : {
                    sharePreset: choice,
                    kind: "fraction",
                    amount: "1",
                    total: choice === "whole" ? "1" : "2",
                  },
            );
          }}
          options={[
            { value: "whole", label: "整份" },
            { value: "half", label: "一半" },
            { value: "custom", label: "自定义" },
          ]}
        />
      </div>
      {preset === "custom" && <>
      <div className="field">
        <span>本人份量方式</span>
        <SelectField
          label="本人份量方式"
          value={recipe.kind}
          onChange={(value) =>
            update({
              kind: value as typeof recipe.kind,
              amount: "1",
              total: value === "fraction" ? "1" : "",
            })
          }
          options={[
            { value: "fraction", label: "按比例 / 份数（默认整份100%）" },
            { value: "cookedWeight", label: "按熟成品克重" },
          ]}
        />
      </div>
      <div className="recipe-portion">
        <label className="field">
          <span>
            {recipe.kind === "fraction"
              ? "本人食用份数"
              : "本人吃下的熟成品（g）"}
          </span>
          <input
            id={`${row.item.id}-share`}
            aria-label={
              recipe.kind === "fraction" ? "本人食用份数" : "本人熟成品克重"
            }
            inputMode="decimal"
            value={recipe.amount}
            onChange={(e) => update({ amount: e.target.value })}
          />
        </label>
        <label className="field">
          <span>
            {recipe.kind === "fraction"
              ? "整锅总份数"
              : "整锅熟成品总重（g，必填）"}
          </span>
          <input
            id={`${row.item.id}-total`}
            aria-label={
              recipe.kind === "fraction" ? "整锅总份数" : "整锅熟成品总重"
            }
            inputMode="decimal"
            value={recipe.total}
            onChange={(e) => update({ total: e.target.value })}
          />
        </label>
      </div>
      {recipe.kind === "cookedWeight" && (
        <p className="helper">须填写整锅熟成品总重；不能用原料合重代替。</p>
      )}
      </>}
      <button type="button" className="text-button" onClick={onRemove}>移除这道菜</button>

      {pending && createPortal(<ConfirmDialog title="替换当前配料？"
        description="当前配料、用量和手动标注将被替换；菜名与本人份额会保留，请核对后确认。"
        confirm="替换配料" onConfirm={() => {
          applyReplacement(pending);
          setPending(null);
        }} onCancel={() => setPending(null)} />, root.current?.closest(".app-frame") ?? document.body)}
    </section>
  );
}
