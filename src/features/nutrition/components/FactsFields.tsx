import { SelectField } from "../../../shared/SelectField";
import { newFact } from "../domain/defaults";
import { NutrientFields } from "./NutrientFields";
import type { FactsDraft } from "./foodEditorDraft";

export function FactsFields({
  draft,
  onChange,
  prefix = "",
  errorId,
}: {
  draft: FactsDraft;
  onChange: (d: FactsDraft) => void;
  prefix?: string;
  errorId?: string;
}) {
  return (
    <>
      <div className="field">
        <span>新增数值默认来源</span>
        <SelectField
          label="填写来源"
          value={draft.source}
          onChange={(value) =>
            onChange({ ...draft, source: value as "manual" | "label" })
          }
          options={[
            { value: "manual", label: "手动填写" },
            { value: "label", label: "包装 / 商家标注" },
          ]}
        />
      </div>
      <NutrientFields
        idPrefix={prefix}
        errorId={errorId}
        {...draft}
        onValue={(key, value) =>
          onChange({
            ...draft,
            values: { ...draft.values, [key]: value },
            sources: {
              ...draft.sources,
              [key]:
                value === ""
                  ? "unknown"
                  : draft.baseline[key]?.value != null
                    ? "manual"
                    : draft.sources[key] && draft.sources[key] !== "unknown"
                      ? draft.sources[key]
                      : draft.source,
            },
          })
        }
        onUnit={(key, unit) =>
          onChange({
            ...draft,
            units: { ...draft.units, [key]: unit },
            sources: {
              ...draft.sources,
              [key]:
                draft.baseline[key]?.value != null
                  ? "manual"
                  : draft.sources[key],
            },
          })
        }
        onSource={(key, source) =>
          onChange({ ...draft, sources: { ...draft.sources, [key]: source } })
        }
        onAdd={(key) => {
          if (draft.keys.includes(key)) {
            document.getElementById(`${prefix}nutrient-${key}`)?.focus();
            return;
          }
          onChange({
            ...draft,
            keys: [...draft.keys, key],
            values: { ...draft.values, [key]: "" },
            units: { ...draft.units, [key]: newFact(key).unit },
          });
        }}
      />
    </>
  );
}
