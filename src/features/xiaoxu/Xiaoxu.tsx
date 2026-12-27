import { useId, useLayoutEffect, useRef, useState } from "react";
import { ArrowUpRight, BookOpen, CalendarDays, ChevronDown, CircleHelp, Package, Sprout, Utensils } from "lucide-react";
import { BottomSheet } from "../../shared/BottomSheet";
import type { Reply } from "./types";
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
}

type Status = "idle" | "pending" | "failed" | "cancelled";
const limit = 300;
const historyLimit = 6;

function Sources({ sources, generated }: { sources: Reply["sources"]; generated?: boolean }) {
  if (!sources.length) return null;
  return <details className="xiaoxu-sources" onToggle={event => {
    if (event.currentTarget.open) event.currentTarget.scrollIntoView?.({ block: "nearest" });
  }}>
    <summary>
      <BookOpen aria-hidden="true" />{generated ? "查看来源原文" : "查看来源"}（{sources.length}）<ChevronDown aria-hidden="true" />
    </summary>
    <ol className={generated ? "xiaoxu-citations" : undefined} role="list" aria-label={generated ? "引用原文" : "来源"}>
      {sources.map(({ title, location, excerpt }, index) => <li key={index}>
        {generated && <span>[{index + 1}] </span>}<strong>{title}</strong>
        <p>{location}</p>
        {excerpt && <p>{excerpt}</p>}
      </li>)}
    </ol>
  </details>;
}

function Answer({ question, reply }: Turn) {
  const generated = reply.mode === "synthesis";
  const local = generated && reply.local;
  return <article className="xiaoxu-turn">
    <p className="xiaoxu-question"><span className="sr-only">你问</span>{question}</p>
    {local && <>
      <p className="xiaoxu-attribution">本机统计</p>
      <p className="xiaoxu-answer">{local.text}</p>
      <Sources sources={local.sources} />
    </>}
    {generated && <p className="xiaoxu-attribution">本机模型生成，请核对原文。</p>}
    <p className="xiaoxu-answer"><span className="sr-only">小序回答</span>{reply.text}</p>
    <Sources sources={reply.sources} generated={generated} />
  </article>;
}

export function Xiaoxu({ ask }: {
  ask: (question: string, signal: AbortSignal, previousQuestion?: string) => Promise<Reply>;
}) {
  const [open, setOpen] = useState(false);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const request = useRef<AbortController | null>(null);
  const feed = useRef<HTMLDivElement>(null);
  const presets = useRef<HTMLDetailsElement>(null);
  const questionId = useId();
  const statusId = useId();
  const pending = status === "pending";
  const retry = status === "failed" || status === "cancelled";
  const hasAnswers = turns.length > 0;
  const length = Array.from(draft).length;
  const tooLong = length > limit;

  useLayoutEffect(() => () => request.current?.abort(), []);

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
    feed.current?.focus({ preventScroll: true });
    setDraft(value);
    setStatus("pending");
    try {
      const reply = await ask(question, controller.signal, turns.at(-1)?.question);
      if (controller.signal.aborted) return;
      setTurns(previous => [
        ...previous,
        { id: (previous.at(-1)?.id ?? 0) + 1, question, reply },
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
    {examples.map(([question, Icon]) => <button key={question} type="button"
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
      onClose={() => { cancel(); setOpen(false); }}>
      <div className="xiaoxu-feed" ref={feed} role="region" aria-label="小序对话" tabIndex={0}>
        {!hasAnswers && <>
          <p className="xiaoxu-intro">记录在本机统计。通用问题会发给食序服务，请别填个人信息。</p>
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
        <div className="xiaoxu-caption">
          <label htmlFor={questionId}>{hasAnswers ? "继续提问" : "你的问题"}</label>
          <span>{length} / {limit}</span>
        </div>
        <div className="xiaoxu-controls">
          <textarea id={questionId} rows={1} value={draft} aria-invalid={tooLong}
            placeholder="输入问题…" readOnly={pending} enterKeyHint="send" autoComplete="off"
            aria-describedby={statusId}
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
