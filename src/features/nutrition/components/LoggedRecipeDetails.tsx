import type { Recipe } from "../domain/recipe";
import { recipeRatio } from "../domain/recipe";
import { foodCatalog } from "../domain/foodCatalog";
import { displayUnit } from "../domain/nutrientSpecs";
import { numberText } from "./DailySummary";
import { unitNames, basisNames } from "./foodEditorDraft";
import { AiEnergyCaution } from './AiEnergyCaution';
import { useChineseNutrition, nutritionUnit } from "./NutritionPresentation";
export function recipePortionText(recipe: Recipe, chinese = false) {
  const p = recipe.portion;
  return `${numberText(p.amount)}/${numberText(p.total!)}${p.kind === "cookedWeight" ? `${nutritionUnit("g",chinese)}熟成品` : "份"} · ${numberText(recipeRatio(recipe) * 100)}%`;
}
export function LoggedRecipeDetails({ recipe }: { recipe: Recipe }) {
  const chinese=useChineseNutrition();
  return (
    <details className="saved-food-detail">
      <summary>配料与营养依据</summary>
      <p className="helper">
        本人份额：{recipePortionText(recipe,chinese)}
        。按录入全部原料合计估算，未调整烹饪损耗或维生素保留；油按输入量计入。
      </p>
      {recipe.ingredients.map((item) => {
        const entry = foodCatalog.find(
          (e) => e.id === item.reference?.catalogId,
        );
        const known = Object.values({
          ...item.label?.nutrients,
          ...item.manual,
        }).filter((f) => f?.value != null);
        const aiOrigin = item.preparation?.note.includes('AI候选');
        const aiEstimate = Object.values(item.label?.nutrients ?? {}).some(f => f?.note.includes('AI候选'));
        return (
          <div key={item.id} className="recipe-source-evidence">
            <AiEnergyCaution item={item} />
            <p className="helper">
              {item.name}：
              {item.quantity.amount === null
                ? "原料数量未知"
                : `${numberText(item.quantity.amount)}${nutritionUnit(unitNames[item.quantity.unit],chinese)}`}
              ；
              {entry
                ? entry.preparation
                : known.length
                  ? aiEstimate ? 'AI营养推断，估算待核对' : "使用已填写标注"
                  : aiEstimate ? 'AI营养推断，数值未知' : "营养未知"}
              {item.preparation?.note ? `；${aiOrigin ? item.preparation.note.split('；')[0] : item.preparation.note}` : ""}
            </p>
            {aiOrigin && <details className="source-history"><summary>查看 AI 初始候选依据</summary>
              <p className="helper">{item.preparation?.note}</p>
              {[...new Set(Object.values(item.label?.nutrients ?? {}).map(f => f?.note).filter(Boolean))].map(note => <p className="helper" key={note}>{note}</p>)}
            </details>}
            {entry && (
              <p className="helper">
                {entry.portionNote}{" "}
                <a href={entry.source.url} target="_blank" rel="noreferrer">
                  {entry.source.name} · {entry.source.version}
                </a>
                （{entry.id}）
                {!item.reference?.preparationConfirmed ||
                !item.reference.portionConfirmed
                  ? "；参考基准/可食份量未确认，尚未计入"
                  : ""}
              </p>
            )}
            {item.label && (
              <p className="helper">
                {aiEstimate ? 'AI营养推断基准（估算）' : '原始标注基准'}：{basisNames[item.label.basis.kind]}；
                {Object.values(item.label.nutrients)
                  .filter((f) => f?.value != null)
                  .map(
                    (f) =>
                      `${f!.label} ${numberText(f!.value!)}${displayUnit(f!.unit)}`,
                  )
                  .join("，")}
              </p>
            )}
            {Object.values(item.manual).some((f) => f?.value != null) && (
              <p className="helper">
                手工标注（本次摄入覆盖）：
                {Object.values(item.manual)
                  .filter((f) => f?.value != null)
                  .map(
                    (f) =>
                      `${f!.label} ${numberText(f!.value!)}${displayUnit(f!.unit)}`,
                  )
                  .join("，")}
              </p>
            )}
            {item.rawText && <p className="helper">原料原文：{item.rawText}</p>}
          </div>
        );
      })}
    </details>
  );
}
