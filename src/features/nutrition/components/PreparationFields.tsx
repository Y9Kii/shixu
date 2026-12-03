import { SelectField } from "../../../shared/SelectField";
import type { ItemDraft } from "./foodEditorDraft";
import { unitNames } from "./foodEditorDraft";
import {
  preparationMethods,
  preparationCandidates,
  inferPreparation,
  selectedPreparationEntry,
} from "../domain/preparation";
import { foodCatalog, findFoodCandidates, localFoodCatalogSnapshot, type FoodCatalogEntry } from "../domain/foodCatalog";
import { currentClarification, clarificationLabels, dishRequestContext } from '../domain/dishRequestContext';
export function PreparationFields({
  row,
  index,
  changeRow,
  labelSize,
  hideReferencePicker = false,
}: {
  row: ItemDraft;
  index: number;
  changeRow: (index: number, patch: Partial<ItemDraft>) => void;
  hideReferencePicker?: boolean;
  labelSize?: { amount: number; unit: "g" | "ml" };
}) {
  const method = draftPreparationMethod(row);
  const reference = selectedPreparationEntry(row.item, row.name);
  const currentItem = { ...row.item, name: row.name };
  const answer = currentClarification(currentItem);
  function choose(method: string) {
    const entry = preparationCandidates(row.name, method)[0];
    changeRow(index, {
      item: {
        ...row.item,
        preparation: { ...row.item.preparation, method, methodDishName: row.name, clarification: undefined, referenceSelection: undefined, note: row.item.preparation?.note ?? "" },
        reference: null,
      },
      grams:
        row.unit === "piece" ? String(entry?.defaultGramsPerUnit ?? "") : "",
    });
  }
  return (
    <div className="reference-review">
      <div className="field">
        <span>做法</span>
        <SelectField
          label="做法"
          value={method}
          onChange={(value) => choose(value)}
          options={[
            ...preparationMethods.map((method) => ({ value: method, label: method })),
          ]}
        />
      </div>
      {answer && <p className="helper">已补充：{clarificationLabels[answer.style]}{answer.text ? ` · ${answer.text}` : ''}<button type="button" className="text-button" onClick={() => changeRow(index, { item: { ...row.item, preparation: { ...row.item.preparation!, clarification: undefined } } })}>重新选择</button></p>}
      <details
        className="preparation-note"
        open={method === "其他" || !!row.item.preparation?.note && !row.item.preparation.note.includes('AI候选')}
      >
        <summary>特殊菜名/做法（选填）</summary>
        <label className="field">
          <span>特殊说明</span>
          <input
            aria-label="特殊菜名/做法"
            value={dishRequestContext(currentItem).description}
            placeholder="例如：清水煮，不放油和辣椒"
            onChange={(event) =>
              changeRow(index, {
                item: {
                  ...row.item,
                  preparation: { ...row.item.preparation, method, clarification: undefined, note: row.item.preparation?.note.includes('AI候选') ? row.item.preparation.note : event.target.value, userDescription: { dishName: row.name, text: event.target.value } },
                },
              })
            }
          />
        </label>
      </details>
      {!hideReferencePicker && <NutritionReferenceField row={row} index={index} changeRow={changeRow} options={nutritionReferenceOptions(row.name)} />}
      {reference && (
        <>
          <p className="helper">
            数据库参考：{reference.name} · {reference.preparation}
          </p>
          {row.unit === "g" && (
            <p className="helper">
              数量按所选参考的生/熟可食部基准计算；生重不能当熟重，带壳重不能当可食肉重。
            </p>
          )}
          {labelSize && (
            <p className="helper">
              按标注容量换算：每{unitNames[row.unit]} {labelSize.amount}{" "}
              {labelSize.unit}；优先采用此依据。
            </p>
          )}
          {!["g", "ml"].includes(row.unit) && !labelSize && (
            <>
              <p className="helper">
                {row.unit === "piece" && row.grams
                  ? `按1个可食部约${row.grams}g估算，可修改；这是份量假设。`
                  : `请填写每${unitNames[row.unit]}可食部克重；不套用个重。`}
              </p>
              <label className="field">
                <span>每{unitNames[row.unit]}可食部（g）</span>
                <input
                  id={`${row.item.id}-grams`}
                  aria-label="每单位可食部克重"
                  inputMode="decimal"
                  value={row.grams}
                  onChange={(event) =>
                    changeRow(index, {
                      grams: event.target.value,
                      item: {
                        ...row.item,
                        preparation: row.item.preparation ?? {
                          method: "未说明",
                          note: "",
                        },
                      },
                    })
                  }
                />
              </label>
            </>
          )}
          {row.unit === "ml" && (
            <p className="helper">
              mL不能直接换算为可食部克重，参考营养暂未知。
            </p>
          )}
          <details className="reference-source">
            <summary>查看参考依据</summary>
            <p className="helper">{reference.portionNote}</p>
            <a href={reference.source.url} target="_blank" rel="noreferrer">
              {reference.source.name} · {reference.source.version}
            </a>
            （{reference.id}）
          </details>
        </>
      )}
    </div>
  );
}

function draftPreparationMethod(row: ItemDraft) {
  return row.item.preparation?.method ??
    (row.item.reference?.preparationConfirmed
      ? inferPreparation(
          foodCatalog.find(
            (entry) => entry.id === row.item.reference?.catalogId,
          )?.name ?? "",
        )
      : "未说明");
}

export function nutritionReferenceOptions(name: string) {
  const relevant = findFoodCandidates(name);
  return /^(清蒸|水煮|蒸|煮|熟)?(螃蟹|蟹|蟹肉|蓝蟹肉?)$/.test(
    name.trim(),
  )
    ? foodCatalog.filter((e) => e.id === "usda:174205")
    : relevant;
}

export function NutritionReferenceField({ row, index, changeRow, options, inline = false, inlineLabel = "选择营养参考" }: {
  row: ItemDraft;
  index: number;
  changeRow: (index: number, patch: Partial<ItemDraft>) => void;
  options: readonly FoodCatalogEntry[];
  inline?: boolean;
  inlineLabel?: string;
}) {
  const method = draftPreparationMethod(row);
  const reference = selectedPreparationEntry(row.item, row.name);
  return options.length ? (
    <div className={inline ? "field ingredient-reference-picker" : "field"}>
      {!inline && <span>营养参考来源（主动选用）</span>}
      <SelectField
        label="营养参考来源"
        value={reference?.id ?? ""}
        onChange={(value) =>
          changeRow(index, {
            item: {
              ...row.item,
              preparation: {
                ...row.item.preparation,
                method,
                note: row.item.preparation?.note ?? "",
                ...(row.item.preparation?.userDescription ? { userDescription: row.item.preparation.userDescription } : {}),
                referenceSelection: value ? "explicit" : "none",
              },
              reference: value
                ? {
                    catalogId: value,
                    preparationConfirmed: true,
                    portionConfirmed: row.unit === "g",
                    gramsPerUnit: null,
                    catalogSnapshot: localFoodCatalogSnapshot.version,
                    matchMethod: 'manual',
                  }
                : null,
            },
            grams:
              row.unit === "piece"
                ? String(
                    foodCatalog.find((e) => e.id === value)?.defaultGramsPerUnit ??
                      "",
                  )
                : "",
          })
        }
        options={[
          { value: "", label: inline ? inlineLabel : "未选择；营养未知" },
          ...options.map((entry) => ({
            value: entry.id,
            label: inline && entry.attributes.species === "chicken" && entry.attributes.cut === "breast" && entry.attributes.skin === "skinless"
              ? "去皮鸡胸肉" : entry.name,
            ...(inline ? { description: entry.attributes.state === "raw" ? "生重参考" : "熟重参考" } : {}),
          })),
        ]}
      />
    </div>
      ) : null;
}
