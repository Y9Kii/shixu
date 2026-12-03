import { SelectField } from "../../../shared/SelectField";
import { useState } from "react";
import { Plus } from "lucide-react";
import type { NutrientKey, Unit, Source } from "../domain/types";
import {
  coreKeys,
  nutrientSpecs,
  nutrientKeys,
  displayUnit,
} from "../domain/nutrientSpecs";

interface Props {
  idPrefix?: string;
  errorId?: string;
  keys: NutrientKey[];
  values: Record<string, string>;
  units: Record<string, Unit>;
  sources: Record<string, Source>;
  source: "manual" | "label";
  onValue: (key: NutrientKey, value: string) => void;
  onUnit: (key: NutrientKey, unit: Unit) => void;
  onAdd: (key: NutrientKey) => void;
  onSource: (key: NutrientKey, source: "manual" | "label") => void;
}
export function NutrientFields({
  idPrefix = "",
  errorId,
  keys,
  values,
  units,
  sources,
  source,
  onValue,
  onUnit,
  onAdd,
  onSource,
}: Props) {
  const [vitamin, setVitamin] = useState("");
  return (
    <>
      <div className="form-grid nutrient-fields">
        {keys.map((key) => {
          const spec = nutrientSpecs[key];
          const label =
            key === "energy"
              ? units[key] === "kJ"
                ? "热量，千焦"
                : "热量，千卡"
              : `${spec.label}数值`;
          return (
            <div className="field" key={key}>
              <div className="nutrient-label">
                <label htmlFor={`${idPrefix}nutrient-${key}`}>
                  {spec.label}
                </label>
                {values[key] === "" ? (
                  <small>待补充</small>
                ) : (
                  <SelectField
                    className="source-select"
                    label={`${spec.label}来源`}
                    value={sources[key] ?? source}
                    onChange={(value) => onSource(key, value as "manual" | "label")}
                    options={[
                      { value: "manual", label: "手动" },
                      { value: "label", label: "标注" },
                      ...(sources[key] === "estimate"
                        ? [{ value: "estimate", label: "估算", disabled: true }]
                        : []),
                    ]}
                  />
                )}
              </div>
              <div className="nutrient-input">
                <input
                  id={`${idPrefix}nutrient-${key}`}
                  aria-label={label}
                  aria-invalid={
                    errorId === `${idPrefix}nutrient-${key}` || undefined
                  }
                  type="text"
                  min="0"
                  step="any"
                  inputMode="decimal"
                  value={values[key] ?? ""}
                  placeholder="留空"
                  onChange={(event) => onValue(key, event.target.value)}
                />
                <SelectField
                  label={`${spec.label}单位`}
                  value={units[key]}
                  onChange={(value) => onUnit(key, value as Unit)}
                  options={[
                    ...(key === "energy" ? ["kcal", "kJ"] : ["g", "mg", "ug"]).map(
                      (unit) => ({ value: unit, label: displayUnit(unit as Unit) }),
                    ),
                  ]}
                />
              </div>
            </div>
          );
        })}
      </div>
      <div className="add-nutrient">
        <label className="sr-only" htmlFor={`${idPrefix}vitamin-kind`}>
          维生素种类
        </label>
        <SelectField
          id={`${idPrefix}vitamin-kind`}
          value={vitamin}
          onChange={(value) => setVitamin(value)}
          label="维生素种类"
          options={[
            { value: "", label: "按需添加维生素" },
            ...nutrientKeys
              .filter((key) => !coreKeys.includes(key as (typeof coreKeys)[number]))
              .map((key) => ({ value: key, label: nutrientSpecs[key].label })),
          ]}
        />
        <button
          type="button"
          className="text-button"
          aria-label="添加维生素"
          disabled={!vitamin}
          onClick={() => {
            onAdd(vitamin as NutrientKey);
            setVitamin("");
          }}
        >
          <Plus aria-hidden="true" />
          添加
        </button>
      </div>
    </>
  );
}
