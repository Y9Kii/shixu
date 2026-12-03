import { CalendarDays, ChevronDown } from "lucide-react";
import type { MealRecord } from "../domain/types";
import { MealList } from "./MealList";
import { numberText } from "./DailySummary";
import { sumDay } from "../domain/sumDay";
import type { PersonalFoodRepository } from "../data/PersonalFoodRepository";
import type { ReactNode } from "react";
export function HistoryView({
  records,
  date,
  onEdit,
  onDelete,
  onRepeat,
  personalRepository,
  presentation,
  dateControl,
  onRecord,
}: {
  records: MealRecord[];
  date: string;
  onEdit: (record: MealRecord) => void;
  onDelete: (record: MealRecord) => void;
  onRepeat?: (record: MealRecord) => void;
  personalRepository?: PersonalFoodRepository;
  presentation?: "editorial";
  dateControl?: ReactNode;
  onRecord?: () => void;
}) {
  const meals = records.filter((record) => record.input.date === date);
  let energy;
  try {
    energy = sumDay(records, date).energy;
  } catch {
    /* Keep records available for repair. */
  }
  if (presentation === "editorial") {
    const value = energy?.knownTotal;
    return <section className="history-journal" data-density="standard">
      <header className="history-journal-heading"><h1>饮食记录</h1><p>一日一餐，留在这里。</p></header>
      <div className="history-date-spread">{dateControl ?? <HistoryDateLabel date={date} />}</div>
      <section className="history-result" aria-label="当日记录概览">
        <p>{meals.length ? `${meals.length} 餐记录${energy?.hasEstimate ? " · 含估算" : ""}` : "尚未记录餐食"}</p>
        {!meals.length ? <h2>这一天，还没写下餐食。</h2> : !energy ? <p role="alert">当日合计过大，请编辑数值或删除记录后重试。原记录已保留。</p>
          : value == null ? <h2>热量待补充</h2> : <><p>{energy.missingMeals ? "已知热量 · 仍有餐食待补" : "这些餐食的热量"}</p><div className="history-result-value" tabIndex={0} aria-label={`${numberText(value)} 千卡`}><strong>{numberText(value)}</strong><span>千卡</span></div>{numberText(value).length > 8 && <small>较长数字可左右滑动核对</small>}</>}
      </section>
      <div className="history-meals-heading"><h2>这天吃了什么</h2>{onRecord && <button type="button" className="primary-button" onClick={onRecord}>记一餐</button>}</div>
      {meals.length ? <MealList records={meals} onEdit={onEdit} onDelete={onDelete} onRepeat={onRepeat} personalRepository={personalRepository} presentation="journal" energyUnit="千卡" editorialDetails /> : <p className="history-empty">记下吃过的食物；份量和营养可以继续核对。</p>}
    </section>;
  }
  return (
    <>
      <div className="history-note">
        <span>{meals.length} 餐记录</span>
        {energy ? (
          <span className="numeric">
            {energy.knownTotal === null
              ? "热量待补充"
              : `${numberText(energy.knownTotal)} kcal`}
            {energy.knownTotal !== null && energy.missingMeals > 0 && " · 已知部分"}
          </span>
        ) : (
          <p role="alert">当日合计过大，请编辑数值或删除记录后重试。原记录已保留。</p>
        )}
      </div>
      <MealList records={meals} onEdit={onEdit} onDelete={onDelete} onRepeat={onRepeat} personalRepository={personalRepository} />
    </>
  );
}

/** Display content only; the existing DateField owns all selection and focus behavior. */
export function HistoryDateLabel({date}:{date:string}){
 const stamp=new Date(`${date}T12:00:00Z`);
 const month=new Intl.DateTimeFormat("zh-CN",{year:"numeric",month:"long",timeZone:"Asia/Shanghai"}).format(stamp);
 const weekday=new Intl.DateTimeFormat("zh-CN",{weekday:"long",timeZone:"Asia/Shanghai"}).format(stamp);
 return <><span className="history-date-number"><span><span>{month}</span><span>{weekday}</span></span><strong><span className="history-day-digits">{date.slice(-2)}</span><small>日</small></strong></span><span className="history-date-affordance"><CalendarDays aria-hidden="true"/>选择日期<ChevronDown aria-hidden="true"/></span></>;
}
