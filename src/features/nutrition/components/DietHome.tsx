import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUpRight, Plus } from "lucide-react";
import type { DietHomePresentationProps } from "../../../app/FitnessApp";
import { numberText } from "./DailySummary";
import { EmptyMealsIllustration, DecorativeMotif } from "../../../shared/DecorativeMotif";
import { NumericValue } from "../../../design-system/NumericValue";
import { macroKeys, sharedMacroCoverage } from "./homeCoverage";
import "../../../design-system/numeric.css";
import "./dietHome.css";

export function DietHome({ header, className = "sx-journal-final", date, today, records, summary, target, dateControl, recordsContent, onRecord, onSetup, onHistory }: DietHomePresentationProps & { header?: ReactNode; className?: string }) {
  const coreKeys = ["energy", ...macroKeys] as const;
  const empty = records.length === 0;
  const unknown = !empty && coreKeys.every(key => summary?.[key]?.knownTotal == null && !summary?.[key]?.traces);
  const partial = !empty && !unknown && coreKeys.some(key => summary?.[key]?.knownTotal == null || summary[key]!.missingMeals > 0);
  const state = empty ? "empty" : unknown ? "unknown" : partial ? "partial" : "complete";
  const energy = summary?.energy;
  const value = energy?.knownTotal ?? null;
  const shown = value === null ? null : numberText(value);
  const coverage = macroKeys.some(k => summary?.[k]?.traces) ? null : sharedMacroCoverage(records);
  const numberWindow = useRef<HTMLDivElement>(null);
  const [pan, setPan] = useState(false);
  useLayoutEffect(() => {
    const node = numberWindow.current;
    if (!node) return;
    const measure = () => setPan(node.scrollWidth > node.clientWidth + 1);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(node);
    if (node.firstElementChild) observer?.observe(node.firstElementChild);
    measure();
    return () => observer?.disconnect();
  }, [shown, state]);
  const percentage = value !== null && !energy?.missingMeals && target !== null ? Math.round(value / target * 100) : null;
  const anyEstimate = coreKeys.some(key => summary?.[key]?.hasEstimate);
  return <div className={`sx-journal ${className}`} data-state={state}>
    {header ?? <header className="sx-journal-header">
      <div className="sx-journal-date">{dateControl}</div>
      <h1>{empty ? <>{date === today ? "今天的" : "那一天的"}<br />饮食手记</> : <><span>{date === today ? "今天的" : "那一天的"}</span>饮食手记</>}</h1>
      {!empty && <DecorativeMotif name="rice" className="sx-home-grain" />}
    </header>}
    {empty ? <section className="sx-journal-empty" aria-label="尚未记录餐食">
      <div className="sx-empty-illustration"><EmptyMealsIllustration /></div>
      <h2>第一笔，<br />留给这一餐。</h2>
      <p>先记吃了什么，<br />份量和营养可以慢慢补。</p>
      <button type="button" className="primary-button" onClick={onRecord}><Plus aria-hidden="true" />记下第一餐</button>
      <button type="button" className="text-button sx-reference-link" aria-label="设置营养参考" onClick={onSetup}>营养参考 <ArrowUpRight aria-hidden="true" /></button>
    </section> : <>
      <section className="sx-journal-intake" aria-label={date === today ? "今日摄入" : "当日摄入"} data-coverage={state}>
        <div className="sx-journal-status">
          <span>{date === today ? "今日" : "当日"}已记录</span>
          <span>{records.length} 条餐食{anyEstimate ? " · 含估算" : ""}</span>
        </div>
        {summary === undefined ? <p role="alert">当日合计过大，请编辑记录后重试。原记录已保留。</p>
          : unknown ? <div className="sx-unknown-intake"><h2>餐食已记下，<br />暂无营养数据。</h2><p>热量 —</p></div>
          : <>
            <p className="sx-energy-label">{energy?.missingMeals ? "热量 · 已知小计" : value === null ? "暂无热量数据" : energy?.hasEstimate ? "这些餐食的估算热量" : "这些餐食的热量"}</p>
            {value === null ? <h2 className="sx-unknown-energy">—</h2> : <div className="sx-energy-result" data-number-width={(shown?.length ?? 0) > 6 ? "long" : "regular"}>
              <div className="sx-number-window" ref={numberWindow} tabIndex={pan ? 0 : undefined}
                role={pan ? "region" : undefined} aria-label={pan ? `完整热量 ${shown} 千卡，可横向滚动` : undefined}>
                <NumericValue value={shown} unit="" prominent />
              </div>
              <span className="sx-energy-unit">千卡</span>
              {pan && <p className="sx-pan-hint">数值较长，可左右滑动查看完整数字</p>}
            </div>}
            {value !== null && (!energy?.hasEstimate || pan) && <details className="sx-precise-value"><summary>查看完整数值</summary>
              <div tabIndex={0} role="region" aria-label="完整计算数值，可横向滚动"><span>{String(value)}</span> 千卡</div>
            </details>}
          </>}
        {summary && <section className="sx-journal-macros" aria-label={date === today ? "今日营养" : "当日营养"}>
          {coverage && <p className="sx-shared-coverage">四项营养均为已知小计 · {coverage.missingMeals} 餐数据不全</p>}
          <dl>{macroKeys.map(key => {
            const fact = summary[key];
            return <div key={key}><dt>{key === "protein" ? "蛋白质" : key === "carbs" ? "碳水" : key === "fat" ? "脂肪" : "膳食纤维"}</dt>
              <dd>{fact?.knownTotal == null ? fact?.traces ? "微量" : "—" : <NumericValue value={numberText(fact.knownTotal)} unit="克" />}
                {fact?.knownTotal != null && (fact.hasEstimate || !coverage && fact.missingMeals > 0) && <small>
                  {[!coverage && fact.missingMeals > 0 && "已知小计", !!fact.traces && "另含微量", fact.hasEstimate && "含估算"].filter(Boolean).join(" · ")}
                </small>}
              </dd></div>;
          })}</dl>
        </section>}
        <div className="sx-journal-reference">
          <p>{percentage !== null && Number.isFinite(percentage) ? <>
            已记录热量相当于目标 {numberText(percentage)}%<br />
          </> : null}{target !== null ? <>参考目标 {numberText(target)} 千卡</> : "可按需设置营养参考"}</p>
          <button type="button" className="text-button" aria-label="设置营养参考" onClick={onSetup}>营养参考 <ArrowUpRight aria-hidden="true" /></button>
        </div>
      </section>
      <section className="sx-journal-meals" aria-labelledby="sx-meals-heading">
        <header><div><span>{date === today ? "今天吃了什么" : "那天吃了什么"}</span><h2 id="sx-meals-heading">餐食手记</h2></div>
          <button type="button" className="primary-button" onClick={onRecord}><Plus aria-hidden="true" />记一餐</button></header>
        {recordsContent}
        <button type="button" className="text-button sx-history-link" onClick={onHistory}>查看全部记录 <ArrowDown aria-hidden="true" /></button>
      </section>
    </>}
  </div>;
}
