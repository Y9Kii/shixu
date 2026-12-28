import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { ArrowUpRight, BookOpen, CalendarDays, ChevronDown, CircleHelp, Package, Sprout, Utensils } from "lucide-react";
import { BottomSheet } from "../../shared/BottomSheet";
import { availableMode } from "./ask";
import { isLocalGuide } from "./operationHelp";
import type { AskOptions, Reply, SearchMode } from "./types";
import "./xiaoxu.css";

const examples = [
  ["今天吃了多少蛋白质？", Utensils],
  ["近7天的热量怎么样？", CalendarDays],
  ["缺项为什么不能算零？", CircleHelp],
  ["包装上每份怎么换算？", Package],
] as const;

interface Turn {
  id: number;
  question: string;
  reply: Reply;
  mode?: SearchMode;
}

type Status = "idle" | "pending" | "failed" | "cancelled";
const limit = 300;
const historyLimit = 6;

function Sources({ sources, mode, library }: {
  sources: Reply["sources"]; mode?: Reply["mode"]; library?: boolean;
}) {
  if (!sources.length) return null;
  const label = library ? "本机资料片段" : mode === "model" ? "引用资料" : mode === "synthesis" ? "引用原文" : "来源";
  return <details className="xiaoxu-sources" open={library} onToggle={event => {
    if (!library && event.currentTarget.open) event.currentTarget.scrollIntoView?.({ block: "nearest" });
  }}>
    <summary>
      <BookOpen aria-hidden="true" />查看{mode === "synthesis" ? "来源原文" : label}（{sources.length}）<ChevronDown aria-hidden="true" />
    </summary>
    <ol className={mode ? "xiaoxu-citations" : undefined} role="list" aria-label={label}>
      {sources.map(({ title, location, excerpt }, index) => <li key={index}>
        {mode && <span>[{index + 1}] </span>}<strong>{title}</strong>
        <p>{location}</p>
        {excerpt && <p>{excerpt}</p>}
      </li>)}
    </ol>
  </details>;
}

function Answer({ question, reply, mode }: Turn) {
  const positionHintId = useId();
  const local = reply.local;
  const guide = isLocalGuide(reply);
  const positions = reply.kind === "locate" ? reply.sources : reply.positions;
  return <article className="xiaoxu-turn">
    <p className="xiaoxu-question"><span className="sr-only">你问</span>{question}</p>
    {local && <>
      <p className="xiaoxu-attribution">本机统计</p>
      <p className="xiaoxu-answer">{local.text}</p>
      <Sources sources={local.sources} />
    </>}
    {reply.mode === "model" && <p className="xiaoxu-attribution">DeepSeek 生成，请核对引用资料。</p>}
    {reply.mode === "synthesis" && <p className="xiaoxu-attribution">本机模型生成，请核对原文。</p>}
    {reply.kind === "library" && <p className="xiaoxu-attribution">本机检索，未调用生成模型。</p>}
    {reply.kind === "guidance" && <p className="xiaoxu-attribution">资料不足，以下为 DeepSeek 的核实建议。</p>}
    {guide && <p className="xiaoxu-attribution">本机说明</p>}
    {mode && !guide && reply.kind === "answer" && !reply.mode && <p className="xiaoxu-attribution">本机统计</p>}
    {local && !guide && !reply.mode && reply.kind !== "locate" && <p className="xiaoxu-attribution">
      {reply.kind === "safety" ? "安全提醒"
        : reply.kind === "clarify" ? "请补充信息" : "资料说明"}
    </p>}
    <p className="xiaoxu-answer"><span className="sr-only">小序回答</span>{reply.text}</p>
    {reply.kind !== "locate" && <Sources sources={reply.sources} mode={reply.mode} library={reply.kind === "library"} />}
    {reply.mode === "model" && reply.guidance && <div className="xiaoxu-guidance" role="note" aria-label="补充建议">
      <p className="xiaoxu-attribution">DeepSeek 补充建议，需另行核实。</p>
      <p className="xiaoxu-answer">{reply.guidance}</p>
    </div>}
    {positions && <div className="xiaoxu-sources xiaoxu-positions">
      <p className="xiaoxu-attribution">资料位置</p>
      <p className="xiaoxu-attribution" id={positionHintId}>位置仅供查阅，条文及适用条件请核对相应版本原文。</p>
      <ul role="list" aria-label="资料位置" aria-describedby={positionHintId}>
        {positions.map(({ title, location }, index) => <li key={index}>
          <strong>{title}</strong>
          <p>{location}</p>
        </li>)}
      </ul>
    </div>}
  </article>;
}

export function Xiaoxu({ ask }: {
  ask: (question: string, signal: AbortSignal, options?: AskOptions) => Promise<Reply>;
}) {
  const [open, setOpen] = useState(false);
  const [available, setAvailable] = useState<SearchMode>();
  const [cloud, setCloud] = useState(false);
  const library = available === "library";
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const request = useRef<AbortController | null>(null);
  const feed = useRef<HTMLDivElement>(null);
  const presets = useRef<HTMLDetailsElement>(null);
  const questionId = useId();
  const statusId = useId();
  const noticeId = useId();
  const pending = status === "pending";
  const retry = status === "failed" || status === "cancelled";
  const hasAnswers = turns.length > 0;
  const length = Array.from(draft).length;
  const tooLong = length > limit;

  useLayoutEffect(() => () => request.current?.abort(), []);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    void availableMode(controller.signal).then(enabled => {
      if (!controller.signal.aborted) setAvailable(enabled);
    });
    return () => controller.abort();
  }, [open]);

  // Mobile keyboards can shrink the visual viewport without changing dvh.
  useLayoutEffect(() => {
    const viewport = window.visualViewport;
    const layer = feed.current?.closest<HTMLElement>(".overlay-layer");
    if (!open || !viewport || !layer) return;
    const fit = () => {
      layer.style.top = viewport.scale === 1 ? viewport.offsetTop + "px" : "";
      layer.style.height = viewport.scale === 1 ? viewport.height + "px" : "";
    };
    fit();
    viewport.addEventListener("resize", fit);
    viewport.addEventListener("scroll", fit);
    return () => {
      viewport.removeEventListener("resize", fit);
      viewport.removeEventListener("scroll", fit);
    };
  }, [open]);

  useLayoutEffect(() => {
    const list = feed.current;
    const latest = list?.querySelector<HTMLElement>(".xiaoxu-turn:last-child");
    if (list && latest) list.scrollTop = latest.offsetTop;
  }, [open, turns]);

  function cancel() {
    if (!request.current) return;
    request.current.abort();
    request.current = null;
    setStatus("cancelled");
  }

  async function send(value: string) {
    const question = value.trim();
    if (!question || Array.from(value).length > limit || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    if (presets.current) presets.current.open = false;
    // At large text sizes the composer can scroll the entire conversation out of view.
    feed.current?.focus();
    setDraft(value);
    setStatus("pending");
    try {
      const previous = turns.at(-1);
      const mode: SearchMode | undefined = cloud ? "cloud" : library ? "library" : undefined;
      const previousLocal = previous?.mode === mode && previous?.reply.kind === "answer" &&
        !previous.reply.mode && !isLocalGuide(previous.reply);
      const options: AskOptions | undefined = mode
        ? previousLocal ? { mode, previous: previous.question } : { mode }
        : previous?.mode ? undefined : previous?.question;
      const reply = await ask(question, controller.signal, options);
      if (controller.signal.aborted) return;
      setTurns(previous => [
        ...previous,
        { id: (previous.at(-1)?.id ?? 0) + 1, question, reply, mode },
      ].slice(-historyLimit));
      setStatus("idle");
      setDraft("");
    } catch {
      if (!controller.signal.aborted) setStatus("failed");
    } finally {
      if (request.current === controller) request.current = null;
    }
  }

  const suggestions = <div className="xiaoxu-suggestions">
    {(cloud ? examples.slice(2) : examples).map(([question, Icon]) => <button key={question} type="button"
      disabled={pending} onClick={() => void send(question)}>
      <Icon aria-hidden="true" /><span>{question}</span><ArrowUpRight aria-hidden="true" />
    </button>)}
  </div>;

  return <>
    <button type="button" className="xiaoxu-launcher" aria-haspopup="dialog" aria-expanded={open}
      onClick={() => setOpen(true)}>
      <Sprout aria-hidden="true" />小序
    </button>
    <BottomSheet open={open} className="core-overlay xiaoxu-sheet" title="问问小序" closeLabel="关闭"
      onClose={() => { cancel(); setCloud(false); setAvailable(undefined); setOpen(false); }}>
      <div className="xiaoxu-feed" ref={feed} role="region" aria-label="小序对话" tabIndex={0}>
        {!hasAnswers && <>
          <p className="xiaoxu-intro">{cloud ? "先在本机查资料，不联网搜索。个人记录由本机统计。"
            : library ? "记录在本机统计。通用问题可查阅本机资料。"
            : "记录在本机统计。通用问题会发给食序服务，请别填个人信息。"}</p>
          {suggestions}
        </>}
        <div role="log" aria-label="最近的问答">
          {turns.map(turn => <Answer key={turn.id} {...turn} />)}
        </div>
        {hasAnswers && <details className="xiaoxu-more" ref={presets} onToggle={event => {
          if (event.currentTarget.open) event.currentTarget.scrollIntoView?.({ block: "nearest" });
        }}>
          <summary>常见问题<ChevronDown aria-hidden="true" /></summary>
          {suggestions}
        </details>}
      </div>
      <form className="xiaoxu-compose" onSubmit={event => { event.preventDefault(); void send(draft); }}>
        {library && <p id={noticeId}>仅查本机资料，不调用生成模型。</p>}
        {available === "cloud" && <>
          <label className="xiaoxu-cloud">
            <input type="checkbox" checked={cloud} disabled={pending} aria-describedby={cloud ? noticeId : undefined}
              onChange={event => setCloud(event.target.checked)} />
            本次对话使用 DeepSeek
          </label>
          {cloud && <p id={noticeId}>每题最多调用 DeepSeek 3 次，可能分别计费。发送通用原问或独立子句、累计最多十二条不同的获准片段和出处，按需附定位索引、本题中间推算和待复核草稿。资料不足时也可能调用。不联网搜索，不附餐史、档案或设置。请勿填写个人信息。</p>}
        </>}
        <div className="xiaoxu-caption">
          <label htmlFor={questionId}>{hasAnswers ? "继续提问" : "你的问题"}</label>
          <span>{length} / {limit}</span>
        </div>
        <div className="xiaoxu-controls">
          <textarea id={questionId} rows={1} value={draft} aria-invalid={tooLong}
            placeholder="输入问题…" readOnly={pending} enterKeyHint="send" autoComplete="off"
            aria-describedby={cloud || library ? noticeId + " " + statusId : statusId}
            onChange={event => { setDraft(event.target.value); setStatus("idle"); }}
            onKeyDown={event => {
              if (event.nativeEvent.isComposing || event.keyCode === 229) {
                event.stopPropagation();
                return;
              }
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                void send(draft);
              }
            }} />
          {pending
            ? <button type="button" className="secondary-button" onClick={event => { event.preventDefault(); cancel(); }}>取消</button>
            : <button type="submit" className="primary-button" disabled={!draft.trim() || tooLong}>{retry ? "重试" : "发送"}</button>}
        </div>
        <p id={statusId} role={tooLong || status === "failed" ? "alert" : "status"}>
          {tooLong && `请把问题缩短到 ${limit} 字以内。`}
          {pending && "正在查找…"}
          {status === "failed" && "这次查询失败了，问题已保留。"}
          {status === "cancelled" && "已取消，问题已保留。"}
        </p>
      </form>
    </BottomSheet>
  </>;
}
