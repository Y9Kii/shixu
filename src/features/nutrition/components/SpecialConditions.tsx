import { useChoicePanel } from "../../../shared/ChoicePanel";
import {
  specialConditionLabels,
  type SpecialCondition,
} from "../domain/profileConditions";

export function SpecialConditions({
  value,
  onChange,
  disabled,
}: {
  value: SpecialCondition[];
  onChange: (value: SpecialCondition[]) => void;
  disabled: boolean;
}) {
  const choice = useChoicePanel(disabled);
  const summary = value.length
    ? value.map((condition) => specialConditionLabels[condition]).join("、")
    : "无特殊情况";
  function toggle(condition: SpecialCondition | "none") {
    if (condition === "none") return onChange([]);
    if (condition === "unsure") return onChange(["unsure"]);
    const current = value.filter(
      (item) =>
        item !== "unsure" &&
        !(
          ["pregnancy", "lactation"].includes(condition) &&
          item === "legacyPregnancyLactation"
        ),
    );
    onChange(
      current.includes(condition)
        ? current.filter((item) => item !== condition)
        : [...current, condition],
    );
  }
  return (
    <div className="special-conditions">
      <button
        ref={choice.trigger}
        type="button"
        className="special-conditions-trigger"
        aria-expanded={choice.open}
        aria-controls={choice.id}
        aria-haspopup="dialog"
        disabled={disabled}
        onClick={() => (choice.open ? choice.close() : choice.show())}
      >
        <span>特殊情况</span>
        <strong>{summary}</strong>
        <span aria-hidden="true">{choice.open ? "收起" : "选择"}</span>
      </button>
      <p className="helper">
        无特殊情况用于普通成人参考，可直接修改；此选择不作为医学诊断。
      </p>
      {choice.surface(
        <fieldset disabled={disabled} className="choice-checkboxes">
          <legend>选择特殊情况（特殊状态可多选）</legend>
          <label>
            <input
              type="checkbox"
              checked={!value.length}
              onChange={() => toggle("none")}
            />
            无特殊情况（默认）
          </label>
          {(Object.keys(specialConditionLabels) as SpecialCondition[])
            .filter(
              (condition) =>
                condition !== "legacyPregnancyLactation" ||
                value.includes(condition),
            )
            .map((condition) => (
              <label key={condition}>
                <input
                  type="checkbox"
                  checked={value.includes(condition)}
                  onChange={() => toggle(condition)}
                />
                {specialConditionLabels[condition]}
              </label>
            ))}
        </fieldset>,
        "特殊情况",
        true,
      )}
    </div>
  );
}
