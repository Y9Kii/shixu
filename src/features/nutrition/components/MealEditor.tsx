import { ChineseNutritionPresentation } from "./NutritionPresentation";
import { SelectField } from "../../../shared/SelectField";
import { DateField } from "../../../shared/DateField";
import { useRef, useState, type FormEvent } from "react";
import { createId } from "../../../shared/createId";
import { ArrowLeft, Check, Info } from "lucide-react";
import type {
  MealInput,
  MealRecord,
  NutrientKey,
  Nutrients,
  Unit,
  IntakeBasis,
  MealType,
  Source,
} from "../domain/types";
import { newMealInput, newFact } from "../domain/defaults";
import { editFact, parseOptionalNumber } from "../domain/validation";
import { normalizeIntake } from "../domain/normalizeIntake";
import { mealLabels } from "../domain/nutrientSpecs";
import { NutrientFields } from "./NutrientFields";
import { numberText } from "./DailySummary";

export function MealEditor({
  record,
  editorial = false,
  date,
  reuseDate = date,
  onDirty,
  onSave,
  onCancel,
}: {
  record?: MealRecord;
  editorial?: boolean;
  date: string;
  reuseDate?: string;
  onDirty: () => void;
  onSave: (input: MealInput, requestId: string) => Promise<void>;
  onCancel: () => void;
}) {
  const [baseline] = useState(() =>
    structuredClone(record?.input ?? newMealInput(date)),
  );
  const [name, setName] = useState(baseline.name),
    [mealDate, setDate] = useState(baseline.date),
    [mealType, setMealType] = useState(baseline.mealType);
  const [kind, setKind] = useState(baseline.basis.kind),
    [amount, setAmount] = useState(
      baseline.basis.kind === "consumed"
        ? ""
        : String(baseline.basis.amount ?? ""),
    );
  const [keys, setKeys] = useState(
    () => Object.keys(baseline.nutrients) as NutrientKey[],
  );
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      Object.entries(baseline.nutrients).map(([key, fact]) => [
        key,
        String(fact?.value ?? ""),
      ]),
    ),
  );
  const [units, setUnits] = useState<Record<string, Unit>>(() =>
    Object.fromEntries(
      Object.entries(baseline.nutrients).map(([key, fact]) => [
        key,
        fact!.unit,
      ]),
    ),
  );
  const [source, setSource] = useState<"manual" | "label">("manual"),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [factSources, setFactSources] = useState<Record<string, Source>>(() =>
    Object.fromEntries(
      Object.entries(baseline.nutrients).map(([key, fact]) => [
        key,
        fact!.source,
      ]),
    ),
  );
  const request = useRef<{ id: string; signature: string } | null>(null);
  function mark() {
    onDirty();
    setError("");
  }
  function buildInput(): MealInput {
    const nutrients = {} as Nutrients;
    for (const key of keys) {
      const value = parseOptionalNumber(values[key] ?? ""),
        previous = baseline.nutrients[key];
      if (record && previous) {
        const fact = editFact(previous, value);
        if (
          units[key] !== previous.unit ||
          (value !== null && factSources[key] !== previous.source)
        ) {
          if (value === previous.value)
            fact.history.push({
              value: previous.value,
              unit: previous.unit,
              source: previous.source,
            });
        }
        nutrients[key] = { ...fact, unit: units[key] };
      } else
        nutrients[key] = {
          ...newFact(key),
          value,
          unit: units[key],
          source: value === null ? "unknown" : source,
        };
      nutrients[key]!.source =
        value === null ? "unknown" : (factSources[key] ?? source);
    }
    const basis: IntakeBasis =
      kind === "consumed"
        ? { kind }
        : { kind, amount: parseOptionalNumber(amount) };
    return { name: name.trim(), date: mealDate, mealType, basis, nutrients };
  }
  let preview: number | null | undefined;
  try {
    preview = normalizeIntake(buildInput()).energy.value;
  } catch {
    preview = undefined;
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError("");
    try {
      const input = buildInput();
      normalizeIntake(input);
      const signature = JSON.stringify(input);
      if (request.current?.signature !== signature)
        request.current = { id: createId(), signature };
      setBusy(true);
      await onSave(input, request.current!.id);
    } catch (error) {
      setError(
        `保存失败：${error instanceof Error ? error.message : "请检查输入后重试。"}`,
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <ChineseNutritionPresentation value={editorial}><section className={"editor-view"+(editorial?" nutrition-editor-journal":"")} data-density={editorial?"compact":undefined}>
      <button
        className="text-button back-button"
        disabled={busy}
        onClick={onCancel}
      >
        <ArrowLeft aria-hidden="true" />
        返回
      </button>
      <div className="page-heading">
        <div>
          <span className="eyebrow">
            {record ? "修改餐食记录" : "记下这一餐"}
          </span>
          <h1>整餐营养标注</h1>
        </div>
      </div>
      <form onSubmit={submit} noValidate>
        <fieldset disabled={busy}>
          <div className="panel meal-basics">
            <label className="field">
              <span>餐名</span>
              <input
                aria-label="餐名"
                type="text"
                maxLength={120}
                value={name}
                placeholder="例如：鸡肉杂粮饭"
                autoFocus
                onChange={(event) => {
                  setName(event.target.value);
                  mark();
                }}
              />
            </label>
            <div className="form-grid">
              <div className="field">
                <span>用餐日期</span>
                <DateField
                  closeLabel={editorial?"关闭":undefined}
                  label="用餐日期"
                  value={mealDate}
                  today={reuseDate}
                  disabled={busy}
                  onChange={(value) => {
                    setDate(value);
                    mark();
                  }}
                />
              </div>
              <div className="field">
                <span>餐次</span>
                <SelectField
                  label="餐次"
                  value={mealType}
                  onChange={(value) => {
                    setMealType(value as MealType);
                    mark();
                  }}
                  options={[
                    ...Object.entries(mealLabels).map(([value, label]) => ({
                      value: value,
                      label: label,
                    })),
                  ]}
                />
              </div>
            </div>
          </div>
          <div className="section-heading">
            <h2>营养数值</h2>
            <span>不知道的可以留空</span>
          </div>
          <div className="panel">
            <div className="form-grid basis-fields">
              <div className="field">
                <span>数值对应</span>
                <SelectField
                  label="数值对应"
                  value={kind}
                  onChange={(value) => {
                    setKind(value as IntakeBasis["kind"]);
                    mark();
                  }}
                  options={[
                    { value: "consumed", label: "本次吃下的整餐" },
                    { value: "per100g", label: "每 100 克" },
                    { value: "perServing", label: "每份 / 每盒" },
                  ]}
                />
              </div>
              <div className="field">
                <span>新增数值默认来源</span>
                <SelectField
                  label="填写来源"
                  value={source}
                  onChange={(value) => {
                    setSource(value as "manual" | "label");
                    mark();
                  }}
                  options={[
                    { value: "manual", label: "手动填写" },
                    { value: "label", label: "包装 / 商家标注" },
                  ]}
                />
              </div>
            </div>
            {kind !== "consumed" && (
              <label className="field portion-field">
                <span>
                  {kind === "per100g"
                    ? "本次实际吃了多少克"
                    : "本次实际吃了多少份 / 盒"}
                </span>
                <input
                  type="text"
                  aria-label="实际食用量"
                  min="0"
                  step="any"
                  inputMode="decimal"
                  value={amount}
                  placeholder="不知道可以留空"
                  onChange={(event) => {
                    setAmount(event.target.value);
                    mark();
                  }}
                />
                <small>
                  会从上面的原始数值换算，不会在上次结果上重复累乘。
                </small>
              </label>
            )}
            <NutrientFields
              keys={keys}
              values={values}
              units={units}
              sources={factSources}
              source={source}
              onValue={(key, value) => {
                setValues({ ...values, [key]: value });
                const previous = record?.input.nutrients[key];
                setFactSources({
                  ...factSources,
                  [key]:
                    value === ""
                      ? "unknown"
                      : previous?.value !== null &&
                          previous?.value !== undefined
                        ? "manual"
                        : factSources[key] && factSources[key] !== "unknown"
                          ? factSources[key]
                          : source,
                });
                mark();
              }}
              onUnit={(key, unit) => {
                setUnits({ ...units, [key]: unit });
                if (
                  record?.input.nutrients[key]?.value !== null &&
                  record?.input.nutrients[key]?.value !== undefined
                )
                  setFactSources({ ...factSources, [key]: "manual" });
                mark();
              }}
              onSource={(key, value) => {
                setFactSources({ ...factSources, [key]: value });
                mark();
              }}
              onAdd={(key) => {
                if (keys.includes(key)) {
                  document.getElementById(`nutrient-${key}`)?.focus();
                  return;
                }
                setKeys([...keys, key]);
                setValues({ ...values, [key]: "" });
                setUnits({ ...units, [key]: newFact(key).unit });
                mark();
              }}
            />
            {record &&
              Object.values(record.input.nutrients).some(
                (fact) => fact?.history.length,
              ) && (
                <details className="source-history">
                  <summary>查看此前修改依据</summary>
                  {Object.values(record.input.nutrients)
                    .filter((fact) => fact?.history.length)
                    .map(
                      (fact) =>
                        fact && (
                          <p className="helper" key={fact.label}>
                            {fact.label}：保留 {fact.history.length}{" "}
                            次原值与来源，当前为手动确认后的记录。
                          </p>
                        ),
                    )}
                </details>
              )}
          </div>
          <div className="intake-preview">
            <div>
              <span className="eyebrow">本次摄入预览</span>
              <strong className="numeric">
                {preview === undefined
                  ? "填写后核对"
                  : preview === null
                    ? "热量待补充"
                    : numberText(preview)}
                {typeof preview === "number" && <small>{editorial?"千卡":"kcal"}</small>}
              </strong>
            </div>
            <Check aria-hidden="true" />
          </div>
          <p className="helper editor-helper">
            <Info aria-hidden="true" />
            只有确认保存后，才会计入每日汇总。缺失项会明确保留。
          </p>
        </fieldset>
        {error && (
          <div className="error-message" role="alert">
            {error}
          </div>
        )}
        <div className="form-actions">
          <button
            className="secondary-button"
            type="button"
            disabled={busy}
            onClick={onCancel}
          >
            取消
          </button>
          <button className="primary-button" type="submit" disabled={busy}>
            <Check aria-hidden="true" />
            {busy ? "正在保存…" : editorial ? "保存修改" : "确认记录"}
          </button>
        </div>
      </form>
    </section></ChineseNutritionPresentation>
  );
}
