import { nutritionUnit } from "./NutritionPresentation";
import type { CoreKey } from "../domain/types";
export const manualKeys = ["protein", "fat", "carbs", "fiber"] as const;
export function TargetFields({
  values,
  onChange,
  disabled,
  editorial = false,
}: {
  editorial?: boolean;
  values: Partial<Record<CoreKey, string>>;
  onChange: (key: CoreKey, value: string) => void;
  disabled: boolean;
}) {
  return (
    <div className="personal-profile-grid">
      {manualKeys.map((key) => (
        <label className="field" key={key}>
          <span>
            {
              {
                protein: "蛋白质",
                fat: "脂肪",
                carbs: "碳水",
                fiber: "膳食纤维",
              }[key]
            }
            目标 · {nutritionUnit("g", editorial)}（自定义）
          </span>
          <input
            aria-label={`${{ protein: "蛋白质", fat: "脂肪", carbs: "碳水", fiber: "膳食纤维" }[key]}目标`}
            inputMode="decimal"
            value={values[key] ?? ""}
            disabled={disabled}
            onChange={(e) => onChange(key, e.target.value)}
          />
        </label>
      ))}
    </div>
  );
}
