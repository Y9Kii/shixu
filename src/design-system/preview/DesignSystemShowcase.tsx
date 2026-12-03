import { useEffect, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { SelectField } from "../../shared/SelectField";
import { DateField } from "../../shared/DateField";
import { BottomSheet } from "../../shared/BottomSheet";
import { ConfirmDialog } from "../../app/ConfirmDialog";
import { DishCompose, dishReviewState } from "../../features/nutrition/components/DishCookbook";
import { RecipeEditor } from "../../features/nutrition/components/RecipeEditor";
import { patchItemDraft } from "../../features/nutrition/components/foodEditorDraft";
import { createDishSpecimen } from "./specimens";
import { NumericValue } from "../NumericValue";
import "../numeric.css";
import "./showcase.css";

const palette = [
  ["页面", "background"], ["正文", "text-primary"], ["操作", "brand-primary"],
  ["辅助文字", "text-secondary"], ["分隔", "border-subtle"], ["待补边注", "warning"],
] as const;

export function DesignSystemShowcase() {
  const [theme, setTheme] = useState("light");
  const [large, setLarge] = useState(false);
  const [width, setWidth] = useState("390");
  const [date, setDate] = useState("2026-12-01");
  const [row, setRow] = useState(createDishSpecimen);
  const [step, setStep] = useState<"input" | "review">("input");
  const [sheet, setSheet] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    const previous = document.documentElement.style.fontSize;
    document.documentElement.style.fontSize = large ? "32px" : "16px";
    return () => { document.documentElement.style.fontSize = previous; };
  }, [large]);
  const review = dishReviewState(row, 0);
  return <div className="app-frame sx-showcase" data-theme={theme} data-design="editorial">
    <a className="skip-link" href="#showcase-main">跳到主要内容</a>
    <header className="sx-showcase-head">
      <p>食序 / 公共设计基础</p>
      <h1>让功能，<br />长出自己的表情。</h1>
      <p>组件实物与状态检查。合成数据，不写入个人记录，不连接模型。</p>
    </header>
    <div className="sx-showcase-tools" aria-label="展示设置">
      <SelectField label="展示主题" value={theme} onChange={setTheme} options={[
        { value: "light", label: "浅色" }, { value: "dark", label: "暗色" }, { value: "auto", label: "跟随系统" },
      ]} />
      <SelectField label="内容限宽" value={width} onChange={setWidth}
        options={["320", "360", "390", "430"].map(value => ({ value, label: value + " px" }))} />
      <button type="button" className="secondary-button" aria-pressed={large} onClick={() => setLarge(!large)}>字号 {large ? "200%" : "100%"}</button>
    </div>
    <p className="sx-lab-caption">限宽用于组件检查；真实媒体断点请调整浏览器窗口。字号使用根字号模拟，不能替代系统字号实测。</p>
    <nav className="sx-showcase-index" aria-label="组件目录">
      <a href="#foundations">视觉基础</a><a href="#inputs">输入与核对</a><a href="#controls">选择与浮层</a><a href="#feedback">反馈状态</a>
    </nav>
    <main id="showcase-main">
      <section id="foundations" className="sx-lab-section">
        <div className="sx-section-label"><span>01</span><h2>同一种语言，不同的轻重</h2></div>
        <div className="sx-palette">{palette.map(([label, token]) => <div key={token}>
          <span className="sx-swatch" style={{ background: `var(--sx-${token})` }} aria-hidden="true" />
          <span>{label}</span><code>--sx-{token}</code>
        </div>)}</div>
        <div className="sx-type-specimen"><p>完整结果 / 展示层排版样本</p><NumericValue value="241" unit="千卡" prominent />
          <div><span>蛋白质 </span><NumericValue value="29.9" unit="克" /></div>
          <div><span>长数值排版样本 </span><NumericValue value="1,428.75" unit="千卡" /></div>
          <p className="helper">数字原子不计算营养；下面的核对结果由正式领域程序计算。</p>
        </div>
      </section>
      <section id="inputs" className="sx-lab-section">
        <div className="sx-section-label"><span>02</span><h2>输入也是构图</h2></div>
        <p className="sx-lab-description">实际 DishCompose 与 RecipeEditor。可输入错误或小数重量、补齐参考、修改原料，再观察真实计算。</p>
        <div className="sx-step-actions">
          <button type="button" className="text-button" aria-pressed={step === "input"} onClick={() => setStep("input")}>记餐输入</button>
          <button type="button" className="text-button" aria-pressed={step === "review"} onClick={() => setStep("review")}>原料核对</button>
          <button type="button" className="text-button" onClick={() => { setRow(createDishSpecimen()); setError(""); setFeedback("合成原料已重置。"); }}>重置样本</button>
        </div>
        <div className="sx-product-specimen food-editor cookbook-dish" style={{ maxWidth: Number(width) }}>
          {step === "input" ? <DishCompose row={row} update={patch => setRow(current => patchItemDraft(current, patch))}
            dateControls={<p className="helper">{date} · 午餐</p>}
            supplement={null} onManual={() => setStep("review")}
            action={<button type="button" className="primary-button" onClick={() => setStep("review")}>核对合成原料</button>} />
            : <RecipeEditor row={row} index={0} changeRow={(_, patch) => setRow(current => patchItemDraft(current, patch))}
              onRemove={() => setFeedback("此为组件样本；使用重置样本恢复，不删除个人记录。")}
              onProblem={problem => setError(problem instanceof Error ? problem.message : "请检查输入。")}
              errorId="specimen-error" review={review}
              reviewActions={<button type="button" className="primary-button" onClick={() => setFeedback("展示页仅核对，不保存餐食。")}>结束核对演示</button>} />}
        </div>
        {error && <p id="specimen-error" className="error-message" role="alert">{error}</p>}
      </section>
      <section id="controls" className="sx-lab-section">
        <div className="sx-section-label"><span>03</span><h2>动作清楚，来去有序</h2></div>
        <div className="sx-control-specimens">
          <DateField label="样本日期" value={date} today="2026-12-01" onChange={setDate} />
          <SelectField label="禁用选择器" value="disabled" onChange={() => {}} disabled options={[{ value: "disabled", label: "暂不可用" }]} />
          <button type="button" className="secondary-button" onClick={() => setSheet(true)}>打开底部面板</button>
          <button type="button" className="secondary-button" onClick={() => setConfirm(true)}>打开确认对话框</button>
          <button type="button" className="primary-button" disabled>正在处理…</button>
          <a className="sx-text-link" href="#inputs">回到输入 <ArrowUpRight aria-hidden="true" /></a>
        </div>
      </section>
      <section id="feedback" className="sx-lab-section">
        <div className="sx-section-label"><span>04</span><h2>每一种状态，都说实话</h2></div>
        <div className="sx-feedback-specimens">
          <div><h3>还没记下今天的第一餐</h3><p>空态样本 · 下一步指向真实输入。</p><a className="sx-text-link" href="#inputs">开始填写</a></div>
          <div className="sx-annotation"><strong>已计入 2 / 3 项</strong><p>部分结果应先说明计入范围，再呈现小计。</p></div>
          <div><p className="error-message">失败样本：读取失败时保留输入，并提供重试入口。</p></div>
          <div aria-label="加载外观样本"><p>正在整理记录…（静态加载样本）</p><span className="sx-loading-line" aria-hidden="true" /></div>
        </div>
      </section>
      <section id="density" className="sx-lab-section">
        <div className="sx-section-label"><span>05</span><h2>语言一致，密度随任务变化</h2></div>
        <p>组距和段距变化；正文字号、触控目标、状态语义保持。下列为合成组件样本。</p>
        <div className="sx-density-examples">
          {([['spacious','舒展型：情绪与概览'],['standard','标准型：内容与回看'],['compact','紧凑型：输入与核对']] as const).map(([density,label])=><section key={density} data-density={density}>
            <h3>{label}</h3><p>已知部分应保留覆盖说明，未知不表示零。</p>
            <button type="button" className="secondary-button" onClick={()=>setFeedback(label+'组件样本已操作，不保存数据。')}>体验{label.slice(0,3)}操作</button>
          </section>)}
        </div>
      </section>
      <p className="sx-lab-feedback" role="status">{feedback}</p>
    </main>
    <footer className="sx-lab-caption">1.0.0 设计基础 · 当前展示不代表全部页面已迁移。训练记录、图表与撤销未实现。</footer>
    <BottomSheet open={sheet} title="共享底部面板" onClose={() => setSheet(false)}>
      <p>复用正式焦点管理、滚动锁和关闭返回。长文本按面板实际空间滚动。</p>
      <button type="button" className="primary-button" onClick={() => { setSheet(false); setFeedback("底部面板已关闭。"); }}>完成面板演示</button>
    </BottomSheet>
    {confirm && <ConfirmDialog title="重置合成样本？" description="只重置此展示页的输入，不影响个人记录。"
      confirm="重置样本" onCancel={() => setConfirm(false)} onConfirm={() => { setRow(createDishSpecimen()); setConfirm(false); setFeedback("合成样本已重置。"); }} />}
  </div>;
}
