import { SelectField } from "../../../shared/SelectField";
import { Plus } from "lucide-react";
import type { FoodLabel } from "../domain/food";
import { FactsFields } from "./FactsFields";
import { basisNames, type ItemDraft } from "./foodEditorDraft";

/** The same annotation fields serve ordinary foods, ingredients and existing dish overrides. */
export function ItemAnnotations({ row, index, changeRow, errorId, alwaysOpen = false }: {
  row: ItemDraft;
  index: number;
  changeRow: (index: number, patch: Partial<ItemDraft>) => void;
  errorId: string;
  alwaysOpen?: boolean;
}) {
  const prefix = `${row.item.id}-`;
  return <>
{!alwaysOpen && <>
      <button
        type="button"
        className="text-button annotation-toggle"
        aria-expanded={row.expanded}
        onClick={() => changeRow(index, { expanded: !row.expanded })}
      >
        <Plus aria-hidden="true" />
        补充营养标注
      </button>
</>}
      {(alwaysOpen || row.expanded) && (
        <div className="item-annotation">
          <p className="helper">只填已知的一项即可；留空不会自动视为零。</p>
          {row.item.kind === "food" || row.item.label ? (
            <>
              <div className="field">
                <span>标注基准</span>
                <SelectField
                  label="标注基准"
                  value={row.basis}
                  onChange={(value) =>
                    changeRow(index, {
                      basis: value as FoodLabel["basis"]["kind"],
                    })
                  }
                  options={[
                    ...Object.entries(basisNames).map(([k, v]) => ({ value: k, label: v })),
                  ]}
                />
              </div>
              {(row.basis === "perServing" || row.basis === "perPackage") && (
                <div className="form-grid">
                  <label className="field">
                    <span>
                      每{row.basis === "perServing" ? "份" : "包"}
                      对应容量（跨单位时填写）
                    </span>
                    <input
                      id={`${prefix}size`}
                      aria-label="每份或包容量"
                      value={row.size}
                      inputMode="decimal"
                      onChange={(e) =>
                        changeRow(index, { size: e.target.value })
                      }
                    />
                  </label>
                  <div className="field">
                    <span>容量单位</span>
                    <SelectField
                      label="份包容量单位"
                      value={row.sizeUnit}
                      onChange={(value) =>
                        changeRow(index, {
                          sizeUnit: value as "g" | "ml",
                        })
                      }
                      options={[
                        { value: "g", label: "g" },
                        { value: "ml", label: "ml" },
                      ]}
                    />
                  </div>
                </div>
              )}
            </>
          ) : (
            <p className="helper">本次摄入量 · 独立营养项</p>
          )}
          <FactsFields
            prefix={prefix}
            draft={row.facts}
            errorId={errorId}
            onChange={(facts) => changeRow(index, { facts })}
          />
          {row.manualFacts && (
            <fieldset className="manual-overlay" aria-label="本次手动覆盖">
              <legend>本次手动覆盖</legend>
              <p className="helper">
                以下数值覆盖本次摄入，不随食品份量缩放；上方保留原始包装标注。
              </p>
              <FactsFields
                prefix={`${prefix}manual-`}
                draft={row.manualFacts}
                errorId={errorId}
                onChange={(manualFacts) => changeRow(index, { manualFacts })}
              />
            </fieldset>
          )}
        </div>
      )}

</>;
}
