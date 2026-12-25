import { coverageDetails, factNote } from "../domain/nutrientCoverage";
import { flushSync } from "react-dom";
import { BottomSheet } from "../../../shared/BottomSheet";
import type { MealRecord } from "../domain/types";
import { MealRecordDetails } from "./MealRecordDetails";
import { ChineseNutritionPresentation } from "./NutritionPresentation";
import { numberText } from "./DailySummary";
import { mealLabels } from "../domain/nutrientSpecs";

export function MealDetailSheet({ record, onClose, onEdit, editorial = false }: {
  record: MealRecord | null;
  onClose: () => void;
  onEdit: (record: MealRecord) => void;
  editorial?: boolean;
}) {
  if (!record) return null;
  const foods=record.input.items?.slice(0,3).map(item=>item.name).join("、");
  const title=editorial && foods && record.input.name===mealLabels[record.input.mealType]
    ? foods+(record.input.items!.length>3 ? `等 ${record.input.items!.length} 项` : "") : record.input.name;

  return (
    <BottomSheet open title={title} closeLabel={editorial?"关闭":undefined} onClose={onClose} className={editorial ? "core-overlay meal-detail-editorial" : undefined}>
      <ChineseNutritionPresentation value={editorial}>
      {editorial && <section className="meal-detail-result" aria-label="这餐营养结果">
        <p>{record.input.date} · {mealLabels[record.input.mealType]}</p>
        <p className={record.consumed.energy.coverage === "partial" ? "detail-coverage" : undefined}>{record.consumed.energy.value === null ? "热量 —" : record.consumed.energy.coverage === "partial" ? `热量 · 已知小计${record.consumed.energy.source === "estimate" ? " · 含估算" : ""}` : record.consumed.energy.source === "estimate" ? "这餐的估算热量" : "这餐的热量"}</p>
        {record.consumed.energy.value !== null && <><div className="meal-detail-energy" tabIndex={numberText(record.consumed.energy.value).length>8 ? 0 : undefined} aria-label={`${numberText(record.consumed.energy.value)} 千卡`}><strong>{numberText(record.consumed.energy.value)}</strong><span>千卡</span></div>{numberText(record.consumed.energy.value).length > 8 && <small>较长数字可左右滑动核对</small>}</>}
        <dl>{(["protein","fat","carbs","fiber"] as const).map(key => {
          const fact = record.consumed[key];
          const { traces, missing } = coverageDetails(record.input, key);
          const note = factNote(fact, traces);
          return <div key={key}><dt>{fact.label}</dt>
            <dd>{fact.value === null ? traces ? "微量" : "—" : <><strong>{numberText(fact.value)}</strong> 克</>}
              {note && <small>{note}</small>}
              {!!missing && (fact.value == null || fact.coverage === "partial") && <small>{missing} 项缺少{fact.label}数据</small>}
            </dd>
          </div>;
        })}</dl>
      </section>}
      <MealRecordDetails record={record} />
      {record.input.rawText && (
        <button type="button" className="text-button meal-review" onClick={() => {
          flushSync(onClose);
          onEdit(record);
        }}>
          核对食物、份量和标注
        </button>
      )}
      </ChineseNutritionPresentation>
    </BottomSheet>
  );
}
