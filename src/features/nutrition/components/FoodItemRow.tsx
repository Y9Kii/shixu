import { PersonalReference } from "./PersonalReference";
import { SelectField } from "../../../shared/SelectField";
import { useChineseNutrition, nutritionUnit } from "./NutritionPresentation";
import { ChevronRight, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { foodQuantityHint } from "../domain/foodParser";
import { selectedPreparationEntry } from "../domain/preparation";
import type { FoodItem, FoodUnit } from "../domain/food";
import { NutritionReferenceField, PreparationFields, nutritionReferenceOptions } from "./PreparationFields";
import { calculateFoodItem } from "../domain/foodCalculation";
import {
  coreKeys,
  nutrientSpecs,
  sourceLabels,
  displayUnit,
} from "../domain/nutrientSpecs";
import { numberText } from "./DailySummary";
import { ItemAnnotations } from "./ItemAnnotations";
import { unitNames, basisNames, type ItemDraft } from "./foodEditorDraft";
import { AiEnergyCaution } from './AiEnergyCaution';
import { ingredientReferenceHint } from '../domain/ingredientNutritionReference';
import type { DishIssue } from "./DishCookbook";

export function FoodItemRow({
  row,
  index,
  rows,
  item,
  errorId,
  changeRow,
  attribute,
  onRemove,
  compact = false,
  showCompactNutrition = true,
  onPackage,
  cookbook = false,
  dishIssue,
}: {
  row: ItemDraft;
  index: number;
  rows: ItemDraft[];
  item?: FoodItem;
  errorId: string;
  changeRow: (index: number, patch: Partial<ItemDraft>) => void;
  attribute: (index: number, independent: boolean) => void;
  onRemove: () => void;
  compact?: boolean;
  showCompactNutrition?: boolean;
  onPackage?: () => void;
  cookbook?: boolean;
  dishIssue?: DishIssue;
}) {
  const chinese=useChineseNutrition();
  const [detailsOpen, setDetailsOpen] = useState(false);
  const prefix = `${row.item.id}-`;
  const showDetails = detailsOpen || errorId.startsWith(prefix) || row.item.attribution === 'pending';
  useEffect(() => {
    if (errorId.startsWith(prefix)) setDetailsOpen(true);
  }, [errorId, prefix]);
  const hint = foodQuantityHint({ ...row.item, name: row.name });
  const entry = selectedPreparationEntry(row.item, row.name);
  const aiEstimate = Object.values(row.item.label?.nutrients ?? {}).some(fact => fact?.note.includes('AI候选'));
  const calculation = item ? calculateFoodItem(item) : null;
  const quantityMissing = compact && row.name !== "待命名原料" && !row.amount.trim();
  const nutritionMissing = compact && row.item.kind === "food" && !!row.amount.trim() &&
    item?.quantity.amount !== 0 && coreKeys.some(key => calculation?.nutrients[key]?.value == null);
  const personal = row.item.label?.personal;
  const inlineAnnotation = compact && !personal && row.item.kind === "food" && (nutritionMissing || row.expanded);
  const referenceNote = row.item.preparation?.note ?? "";
  const weightState = referenceNote.includes("本人注明熟重") || /(?:^熟|熟重|[（(]熟[）)])/.test(row.name) ? "cooked" : "raw";
  const inlineReferences = compact && !showDetails && row.item.kind === "food" && row.unit === "g" &&
    ((!entry && nutritionMissing) || row.item.reference?.matchMethod === "manual") &&
    !referenceNote.includes("生熟基准待核对")
    ? nutritionReferenceOptions(row.name).filter(option => option.attributes.state === weightState)
    : [];
  const referenceHint = ingredientReferenceHint(item ?? row.item);
  const labelSize =
    row.unit === "serving"
      ? item?.label?.servingSize
      : row.unit === "package"
        ? item?.label?.packageSize
        : undefined;
  const removeButton = (
    <button type="button" className="delete-button" aria-label={`移除食物 ${index + 1}`} onClick={onRemove}>
      <Trash2 aria-hidden="true" />
    </button>
  );
  const referencePicker = inlineReferences.length > 0 && <div data-dish-nutrition>
    <NutritionReferenceField row={row} index={index} changeRow={changeRow} options={inlineReferences}
      inline inlineLabel={cookbook ? "选择对应食物" : undefined} />
  </div>;
  const amountText = row.amount.trim() ? `${row.amount} ${row.unit === "g" ? "克" : unitNames[row.unit]}` : "份量待填";
  const detailsButton = <button type="button" className="text-button ingredient-details-toggle"
    aria-expanded={showDetails} aria-controls={`${prefix}details`}
    aria-label={cookbook ? `编辑${row.name}，${amountText}` : undefined}
    onClick={() => setDetailsOpen(!detailsOpen)}>{cookbook ? <>
      <span>{row.name}</span>
      <span className="cookbook-row-amount">{amountText}
        <ChevronRight size={16} aria-hidden="true" />
      </span>
    </> : "详情"}</button>;
  return (
    <fieldset
      key={row.item.id}
      className={`food-draft-row${compact ? " compact-food-row" : ""}`}
      aria-label={`食物 ${index + 1}`}
    >
      {!compact && <div className="food-row-heading">
        <span className="eyebrow">
          {String(index + 1).padStart(2, "0")} /{" "}
          {row.item.kind === "nutrient" ? "营养补充项" : "食物"}
        </span>
        {removeButton}
      </div>}
      {cookbook && detailsButton}
      <div className="food-row-fields" hidden={cookbook && !showDetails}>
        <label className="field">
          <span>食物名称</span>
          <input
            id={`${prefix}name`}
            aria-label="食物名称"
            value={row.name}
            onChange={(e) => changeRow(index, { name: e.target.value })}
          />
        </label>
        <label className="field">
          <span>
            {row.item.kind === "nutrient" ? "食物份量（可选）" : quantityMissing ? "份量待补" : "数量"}
          </span>
          <input
            id={`${prefix}amount`}
            aria-label="食用数量"
            inputMode="decimal"
            value={row.amount}
            placeholder="未知"
            onChange={(e) => changeRow(index, { amount: e.target.value })}
          />
        </label>
        <div className="field">
          <span>单位</span>
          <SelectField
            label="食用单位"
            value={row.unit}
            onChange={(value) => changeRow(index, { unit: value as FoodUnit })}
            options={[
              ...Object.entries(unitNames).map(([k, v]) => ({ value: k, label: cookbook && k === "g" ? "克" : nutritionUnit(v,chinese) })),
            ]}
          />
        </div>
      </div>
      {(!compact || showDetails || (!personal && !quantityMissing)) &&
        <PersonalReference row={row} change={patch=>changeRow(index,patch)}/>}
      {row.item.portionText && <p className="user-portion"><span>{row.item.portionText}</span>{!row.amount.trim() && <small>份量待估</small>}</p>}
      {hint && <p className="helper quantity-hint">{hint}</p>}
      {dishIssue ? <div className="cookbook-issue-line">
        <p className="cookbook-issue"><strong>这项还没算进去</strong> <span>{dishIssue.reason}</span></p>
        {dishIssue.action === "nutrition" && (referencePicker || <button type="button" data-dish-nutrition
          className="text-button" onClick={() => setDetailsOpen(true)}>补充营养标注</button>)}
        {dishIssue.action === "amount" && <button type="button" className="text-button"
          data-dish-amount onClick={() => {
            setDetailsOpen(true);
            requestAnimationFrame(() => document.getElementById(`${prefix}amount`)?.focus());
          }}>填写份量</button>}
        {dishIssue.action === "basis" && <button type="button" className="text-button"
          onClick={() => setDetailsOpen(true)}>核对换算</button>}
      </div> : !cookbook && referencePicker}
      {referenceHint && (!cookbook || showDetails) && <div className="ingredient-reference-note">
        <p className="helper ingredient-reference-hint">{referenceHint}</p>
        <button type="button" className="text-button" onClick={() => setDetailsOpen(true)}>{compact ? "修改参考基准" : "核对食物依据"}</button>
      </div>}
      <AiEnergyCaution item={item ?? row.item} />
      {inlineAnnotation && (!cookbook || showDetails) && <ItemAnnotations row={row} index={index} changeRow={changeRow} errorId={errorId} />}
      {row.item.preparation?.note.includes('AI候选') && <>
        {!compact && <p className="helper">{row.item.preparation.note.split('；')[0]} · AI候选，待核对</p>}
        {showDetails && <details className="source-history"><summary>查看 AI 初始候选依据</summary>
          <p className="helper">{row.item.preparation.note}</p>
          {[...new Set(Object.values(row.item.label?.nutrients ?? {}).map(fact => fact?.note).filter(Boolean))].map(note => <p className="helper" key={note}>{note}</p>)}
        </details>}
      </>}
      {(
        <>
          {showDetails && <p className="helper compact-basis">
            {entry && row.item.preparation?.method === "生食" ? "原料按生的可食部 · " : ""}
            {personal ? "个人库 · 已按本次份量核算"
              : aiEstimate ? entry ? "数据库参考优先；AI初始营养推断保留供追溯" : "AI每100g营养推断 · 估算，可修改"
              : Object.values(row.facts.values).some(value => value !== "") || row.manualFacts
              ? "使用已填标注 / 手动数值；其余项目按可用参考"
              : entry ? `${entry.name} · ${entry.preparation} · 参考估算` : "暂无营养依据"}
            {entry && !["g", "ml"].includes(row.unit) ? row.grams
              ? ` · 每${unitNames[row.unit]}可食部按${row.grams}g估算，可修改`
              : " · 每单位可食部克重待补" : ""}
          </p>}
          {!cookbook && detailsButton}
          {compact && (!cookbook || showDetails) && removeButton}
          {row.item.kind === 'food' && onPackage && <button type="button" className="text-button package-shortcut" onClick={onPackage}>按包装补充</button>}
        </>
      )}
      <div id={`${prefix}details`} className="food-row-details" hidden={!showDetails}>
      {cookbook && dishIssue?.action !== "nutrition" && referencePicker}
      <p className="raw-fragment">原文：{row.item.rawText}</p>
      {row.item.portionText !== undefined && <label className="field">
        <span>本人描述的份量</span>
        <input aria-label="本人描述的份量" value={row.item.portionText}
          onChange={event => changeRow(index, { item: { ...row.item, portionText: event.target.value } })} />
      </label>}
      {row.item.kind === "nutrient" && (
        <p className="known-nutrient">
          已识别：
          {row.facts.keys
            .filter(
              (k) =>
                row.facts.values[k] !== "" && row.facts.values[k] !== undefined,
            )
            .map(
              (k) =>
                `${nutrientSpecs[k].label} ${row.facts.values[k]} ${displayUnit(row.facts.units[k])}`,
            )
            .join(" · ")}
          {row.item.attribution === "pending" ? " · 归属待确认" : ""}
          <small>上方可选份量指食物的实际量，不是营养素克数。</small>
        </p>
      )}
      {row.item.attribution === "pending" && (
        <div className="attribution-panel">
          <strong>这项营养属于哪种食物？</strong>
          <p className="helper">
            绑定会覆盖食品的同项数值；额外摄入请确认为独立项。
          </p>
          <div className="field">
            <span>对应食品</span>
            <SelectField
              id={`${prefix}target`}
              label="营养归属食品"
              value={row.target}
              onChange={(value) => changeRow(index, { target: value })}
              options={[
                { value: "", label: "请选择食品" },
                ...rows
                  .filter((r) => r.item.kind === "food")
                  .map((r) => ({ value: r.item.id, label: r.name })),
              ]}
            />
          </div>
          <div className="inline-actions">
            <button
              type="button"
              className="secondary-button"
              disabled={!row.target}
              onClick={() => attribute(index, false)}
            >
              绑定到食品
            </button>
            <button
              type="button"
              className="secondary-button"
              onClick={() => attribute(index, true)}
            >
              确认为独立项
            </button>
          </div>
        </div>
      )}
      {row.item.attribution === "independent" && (
        <p className="status-note">已确认：额外独立摄入</p>
      )}
      {row.item.kind === "food" && (
        <PreparationFields
          row={row}
          index={index}
          changeRow={changeRow}
          labelSize={labelSize}
          hideReferencePicker={inlineReferences.length > 0}
        />
      )}
      {!inlineAnnotation && !row.item.label?.personal && <ItemAnnotations row={row} index={index} changeRow={changeRow} errorId={errorId} />}
      </div>
      {calculation && ((!cookbook && showCompactNutrition) || showDetails) && row.item.attribution !== "pending" && (
        <div className="food-result">
          <strong>
            {calculation.nutrients.energy.value === null
              ? "热量 —"
              : `${numberText(calculation.nutrients.energy.value)} ${nutritionUnit("kcal",chinese)}${calculation.nutrients.energy.coverage === "partial" ? " · 已知小计" : ""}`}
          </strong>
          {showDetails && <p className="helper">
            {coreKeys
              .filter((k) => k !== "energy")
              .map(
                (k) =>
                  `${nutrientSpecs[k].label} ${calculation.nutrients[k]?.value == null ? personal?.values[k] === "trace" ? "微量" : "—" : `${numberText(calculation.nutrients[k]!.value!)} ${nutritionUnit(displayUnit(calculation.nutrients[k]!.unit),chinese)}`}`,
              )
              .join(" · ")}
          </p>}
          {showDetails && calculation.warnings.map((warning, i) => (
            <p className="review-warning" key={i}>
              {warning}
            </p>
          ))}
        </div>
      )}
      {showDetails && row.item.label && (
        <p className="helper">
          {aiEstimate ? 'AI营养推断（估算）' : '原始标注'}：{basisNames[row.item.label.basis.kind]}；
          {Object.values(row.item.label.nutrients)
            .filter((f) => f?.value !== null)
            .map((f) => f && `${f.label} ${f.value} ${f.unit}`)
            .join(" · ")}
          。本次按实际量换算。
        </p>
      )}
      {showDetails && row.item.history.length > 0 && (
        <details className="source-history">
          <summary>查看此前依据（{row.item.history.length} 次）</summary>
          {row.item.history.map((history, i) => (
            <div key={i}>
              <p>{history.note}</p>
              {history.rawText && (
                <p className="helper">原文：{history.rawText}</p>
              )}
              {history.quantity && (
                <p className="helper">
                  原份量：{history.quantity.amount ?? "未知"}{" "}
                  {unitNames[history.quantity.unit]}
                </p>
              )}
              {history.label && (
                <p className="helper">
                  原标注：{basisNames[history.label.basis.kind]} ·{" "}
                  {Object.values(history.label.nutrients)
                    .filter((f) => f?.value != null)
                    .map((f) => f && `${f.label} ${f.value}${f.unit}`)
                    .join("；")}
                </p>
              )}
              {history.nutrients && (
                <p className="helper">
                  {Object.values(history.nutrients)
                    .filter((f) => f?.value != null)
                    .map(
                      (f) =>
                        f &&
                        `${f.label} ${f.value}${f.unit} · ${sourceLabels[f.source]}`,
                    )
                    .join("；")}
                </p>
              )}
            </div>
          ))}
        </details>
      )}
    </fieldset>
  );
}
