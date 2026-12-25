import { PersonalEvidence, PortionNote, AllergenNote } from "./PersonalReference";
import type { JSX } from "react";
import { calculateFoodItem } from "../domain/foodCalculation";
import { foodCatalog } from "../domain/foodCatalog";
import { displayUnit, mealLabels } from "../domain/nutrientSpecs";
import type { MealRecord } from "../domain/types";
import { numberText } from "./DailySummary";
import { LoggedRecipeDetails, recipePortionText } from "./LoggedRecipeDetails";
import { useChineseNutrition, nutritionUnit } from "./NutritionPresentation";

const basisNames = {
  unspecified: '基准待选',
  consumed: "本次吃下的量",
  per100g: "每100g",
  per100ml: "每100ml",
  perServing: "每份",
  perPackage: "每包",
};
const units = { g: "g", ml: "ml", piece: "个", serving: "份", package: "包" };

export function MealRecordDetails({ record }: { record: MealRecord }): JSX.Element {
  const chinese = useChineseNutrition();
  return (
    <div className="meal-record-details">
      {!record.input.items?.length && !record.input.rawText && (
        <p className="helper">{mealLabels[record.input.mealType]}</p>
      )}
      {record.input.inputNotes?.length ? (
        <p className="helper">已保留说明：{record.input.inputNotes.join("；")}</p>
      ) : null}
      {record.input.items?.map((item) => {
        const reference = foodCatalog.find(
            (r) => r.id === item.reference?.catalogId,
          ),
          result = calculateFoodItem(item),
          labelSize =
            item.quantity.unit === "serving"
              ? item.label?.servingSize
              : item.quantity.unit === "package"
                ? item.label?.packageSize
                : undefined;
        const portionBasis =
          item.quantity.unit === "g"
            ? "按实际克重"
            : item.quantity.unit === "ml"
              ? "体积未换算为可食重量"
              : labelSize
                ? `标注容量 ${numberText(labelSize.amount)}${labelSize.unit}/${units[item.quantity.unit]}`
                : item.reference?.portionConfirmed &&
                    item.quantity.unit ===
                      (item.reference.gramsPerUnitUnit ?? "piece")
                  ? `可食部 ${item.reference.gramsPerUnit === null ? "待核对" : numberText(item.reference.gramsPerUnit)}g/${units[item.quantity.unit]}`
                  : "可食部待核对";
        return (
          <div className="logged-food" key={item.id} data-coverage={result.nutrients.energy.value === null ? "unknown" : result.nutrients.energy.coverage}>
            <span className="logged-food-name">
              <strong>{item.name}</strong>
              <small>
                {item.attribution === "independent"
                  ? "独立营养项"
                  : reference && item.reference?.preparationConfirmed
                    ? `${reference.preparation} · ${portionBasis}`
                    : item.label?.personal
                      ? item.label.personal.productChoice?.kind==="confirmed" ? "已确认商品" : "含估算"
                    : item.label
                      ? "营养标注"
                      : result.nutrients.energy.value === null
                        ? "暂无热量数据"
                        : "已知营养"}
                {result.nutrients.energy.coverage === "partial"
                  ? " · 部分已知"
                  : ""}
              </small>
            </span>
            <span className="food-quantity numeric">
              {item.recipe
                ? recipePortionText(item.recipe,chinese)
                : item.kind === "nutrient"
                  ? Object.values({
                      ...item.label?.nutrients,
                      ...item.manual,
                    })
                      .filter((f) => f?.value != null)
                      .map(
                        (f) =>
                          f &&
                          `${f.label} ${numberText(f.value!)} ${displayUnit(f.unit)}`,
                      )
                      .join(" · ")
                  : item.quantity.amount === null
                    ? item.portionText || "份量待补"
                    : `${numberText(item.quantity.amount)} ${nutritionUnit(units[item.quantity.unit], chinese)}`}
            </span>
          </div>
        );
      })}
      {record.input.items
        ?.filter((item) => item.recipe)
        .map((item) => (
          <LoggedRecipeDetails key={item.id} recipe={item.recipe!} />
        ))}
      {(record.input.rawText || chinese && record.input.items?.some(item => !item.recipe)) && (
        <details className="saved-food-detail">
          <summary>查看原文与营养依据</summary>
          {record.input.rawText && <p className="helper">原文：{record.input.rawText}</p>}
          {record.input.items?.map((item) => {
            const entry=foodCatalog.find(e=>e.id===item.reference?.catalogId);
            return <div key={item.id} className="food-source-evidence">
              <p className="helper">
                {item.name}：
                {item.label
                  ? `原始基准 ${basisNames[item.label.basis.kind]}；`
                  : ""}
                {item.reference
                  ? `参考 ${item.reference.catalogId}；`
                  : ""}
                {item.history.length > 0
                  ? `保留 ${item.history.length} 次修改依据。`
                  : ""}
              </p>
              {chinese && !item.recipe && entry && <p className="helper">{entry.preparation} · {entry.portionNote}<br /><a href={entry.source.url} target="_blank" rel="noreferrer">{entry.source.name} · {entry.source.version}</a> <code>{entry.id}</code></p>}
              {item.label?.personal && <>
                <PortionNote snapshot={item.label.personal} />
                <AllergenNote snapshot={item.label.personal} />
                <PersonalEvidence snapshot={item.label.personal} />
              </>}
              {chinese && item.label && <p className="helper">原始标注：{Object.values(item.label.nutrients).filter(f=>f?.value!=null).map(f=>`${f!.label} ${item.label?.personal ? numberText(f!.value!) : String(f!.value)} ${displayUnit(f!.unit)}`).join("；")}</p>}
              {chinese && Object.values(item.manual).some(f=>f?.value!=null) && <p className="helper">手动标注：{Object.values(item.manual).filter(f=>f?.value!=null).map(f=>`${f!.label} ${String(f!.value)} ${displayUnit(f!.unit)}`).join("；")}</p>}
            </div>;
          })}
        </details>
      )}
    </div>
  );
}
