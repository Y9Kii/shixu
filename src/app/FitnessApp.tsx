import { Xiaoxu } from "../features/xiaoxu/Xiaoxu";
import { askXiaoxu } from "../features/xiaoxu/ask";
import { targetsForDate } from "../features/nutrition/domain/recommendations";
import { useEffect, useLayoutEffect, useState, useRef, type ReactNode } from "react";
import { ArrowLeft, Dumbbell, Plus } from "lucide-react";
import { DateField } from "../shared/DateField";
import { AppShell } from "./AppShell";
import { readModule, type ModuleId } from "./modules";
import { ConfirmDialog } from "./ConfirmDialog";
import type { MealRepository } from "../features/nutrition/data/MealRepository";
import type { LocalBackup } from "../features/nutrition/data/localBackup";
import type {
  MealRecord,
  MealInput,
  Settings,
  DaySummary,
} from "../features/nutrition/domain/types";
import { sumDay } from "../features/nutrition/domain/sumDay";
import { validDate } from "../features/nutrition/domain/validation";
import { DailyOverview } from "../features/nutrition/components/DailyOverview";
import { MealList } from "../features/nutrition/components/MealList";
import { FoodMealEditor } from "../features/nutrition/components/FoodMealEditor";
import { MealEditor } from "../features/nutrition/components/MealEditor";
import { SettingsView } from "../features/nutrition/components/SettingsView";
import { HistoryView, HistoryDateLabel } from "../features/nutrition/components/HistoryView";
import {usingPersonalNutrition} from "../features/nutrition/domain/nutritionMode";
import { createApiRepositories, resolvePersonalItems } from "../features/nutrition/data/apiRepository";
import type { PersonalFoodRepository } from "../features/nutrition/data/PersonalFoodRepository";
import { copyMealForDate } from "../features/nutrition/domain/mealReuse";
import { DietHome } from "../features/nutrition/components/DietHome";
import "../features/nutrition/components/coreEditorial.css";
import "../features/nutrition/components/nutritionEditorial.css";

type Pending =
  | { kind: "close" }
  | { kind: "navigate"; id: ModuleId }
  | { kind: "delete"; record: MealRecord };
export interface DietHomePresentationProps {
  date: string;
  today: string;
  records: MealRecord[];
  summary?: DaySummary;
  target: number | null;
  dateControl: ReactNode;
  recordsContent: ReactNode;
  onRecord: () => void;
  onSetup: () => void;
  onHistory: () => void;
}
export function FitnessApp({
  repository,
  personalRepository,
  backup,
  today,
  renderDietHome,
  homeDesign = "legacy",
  coreDesign = "legacy",
}: {
  repository: MealRepository;
  personalRepository?: PersonalFoodRepository;
  backup?: LocalBackup;
  today: string;
  renderDietHome?: (props: DietHomePresentationProps) => ReactNode;
  homeDesign?: "legacy" | "converged";
  coreDesign?: "legacy" | "editorial";
}) {
  const homePresentation = renderDietHome ?? (homeDesign === "converged" ? (props: DietHomePresentationProps) => <DietHome {...props} /> : undefined);
  // The composition root supplies the only writable store. Never switch stores on error.
  const [defaultPersonal] = useState(() => personalRepository ?? createApiRepositories(() => today).personalRepository);
  const personal = personalRepository ?? defaultPersonal;
  const [active, setActive] = useState(readModule);
  const [records, setRecords] = useState<MealRecord[]>([]),
    [settings, setSettings] = useState<Settings>({ dailyEnergyTarget: null });
  const [loading, setLoading] = useState(true),
    [loadError, setLoadError] = useState(""),
    [loadVersion, setLoadVersion] = useState(0);
  const [selectedDate, setDate] = useState(today),
    [editor, setEditor] = useState<{
      record?: MealRecord;
      seed?: MealInput;
      date: string;
    } | null>(null),
    [dirty, setDirty] = useState(false);
  const previousToday = useRef(today);
  useEffect(() => {
    const previous = previousToday.current;
    previousToday.current = today;
    setDate((current) => (current === previous ? today : current));
  }, [today]);
  const [pending, setPending] = useState<Pending | null>(null),
    [busy, setBusy] = useState(false),
    [actionError, setActionError] = useState(""),
    [status, setStatus] = useState("");
  const editing = editor !== null;
  useLayoutEffect(() => {
    if (coreDesign !== "editorial") return;
    document.getElementById("main-content")?.focus({ preventScroll: true });
    document.scrollingElement?.scrollTo?.({ top: 0, behavior: "auto" });
  }, [active, editing, loading, coreDesign]);
  let summary;
  try {
    summary = sumDay(records, selectedDate);
  } catch {
    /* Keep edit/delete recovery available. */
  }
  useEffect(() => {
    let live = true;
    setLoading(true);
    setLoadError("");
    repository
      .load()
      .then((snapshot) => {
        if (live) {
          setRecords(snapshot.records);
          setSettings(snapshot.settings);
        }
      })
      .catch((error) => {
        if (live)
          setLoadError(
            error instanceof Error ? error.message : "读取失败，请重试。",
          );
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [repository, loadVersion]);
  function performNavigation(id: ModuleId) {
    setActive(id);
    setEditor(null);
    setDirty(false);
    setStatus("");
    if (window.location.hash !== `#${id}`)
      window.history.pushState(null, "", `#${id}`);
  }
  function navigate(id: ModuleId) {
    if (id === active && editor === null) return;
    if (busy) return;
    if (dirty && (editor !== null || active === "settings")) {
      setPending({ kind: "navigate", id });
      return;
    }
    performNavigation(id);
  }
  useEffect(() => {
    function change() {
      const next = readModule();
      if (next === active) return;
      if (busy || (dirty && (editor !== null || active === "settings"))) {
        window.history.replaceState(null, "", `#${active}`);
        if (!busy) setPending({ kind: "navigate", id: next });
        return;
      }
      setActive(next);
      setEditor(null);
      setDirty(false);
    }
    window.addEventListener("hashchange", change);
    window.addEventListener("popstate", change);
    return () => {
      window.removeEventListener("hashchange", change);
      window.removeEventListener("popstate", change);
    };
  }, [active, editor, dirty, busy]);
  function openEditor(record?: MealRecord) {
    setEditor({ record, date: record?.input.date ?? selectedDate });
    setDirty(false);
    setStatus("");
  }
  async function repeatMeal(record: MealRecord) {
    const seed=copyMealForDate(record.input,today);
    if(usingPersonalNutrition()){
      setBusy(true);
      try { await resolvePersonalItems(seed.items??[],window.localStorage,record.input.items) }
      catch { setStatus("个人营养查询失败，原记录未改变。");return }
      finally { setBusy(false) }
    }
    setEditor({ seed, date: today });
    setDirty(true);
    setStatus("");
  }
  function closeEditor() {
    if (busy) return;
    if (dirty) setPending({ kind: "close" });
    else setEditor(null);
  }
  async function save(input: MealInput, requestId: string) {
    setBusy(true);
    try {
      const record = editor?.record
        ? await repository.update(
            editor.record.id,
            input,
            editor.record.revision,
          )
        : await repository.create(input, requestId);
      setRecords((previous) =>
        previous.some((existing) => existing.id === record.id)
          ? previous.map((existing) =>
              existing.id === record.id ? record : existing,
            )
          : [...previous, record],
      );
      setEditor(null);
      setDirty(false);
      setDate(record.input.date);
      performNavigation("today");
      setStatus("这一餐已保存，汇总已更新。");
    } finally {
      setBusy(false);
    }
  }
  async function confirmPending() {
    if (!pending || busy) return;
    setActionError("");
    if (pending.kind === "delete") {
      setBusy(true);
      try {
        await repository.remove(pending.record.id, pending.record.revision);
        setRecords((previous) =>
          previous.filter((record) => record.id !== pending.record.id),
        );
        setPending(null);
        setStatus("记录已删除，汇总已更新。");
      } catch (error) {
        setActionError(
          error instanceof Error ? error.message : "删除失败，请重试。",
        );
      } finally {
        setBusy(false);
      }
    } else {
      setEditor(null);
      setDirty(false);
      if (pending.kind === "navigate") performNavigation(pending.id);
      setPending(null);
    }
  }
  const title = {
    today: "食物日志",
    meals: "饮食记录",
    training: "训练",
    settings: "我的设置",
  }[active];
  const dayRecords = records.filter(
    (record) => record.input.date === selectedDate,
  );
  const references = active === "today" ? targetsForDate(settings, selectedDate) : {};
  const onDelete = (record: MealRecord) => {
    setActionError("");
    setPending({ kind: "delete", record });
  };
  const Editor =
    editor?.record && editor.record.input.items === undefined
      ? MealEditor
      : FoodMealEditor;
  return (
    <AppShell active={active} onNavigate={navigate} coreDesign={coreDesign}>
      {loading ? (
        <div className={"loading-state" + (coreDesign === "editorial" ? " core-status" : "")} role="status" aria-label="正在读取记录">
          <div />
          <div />
          <span>正在读取你的记录…</span>
        </div>
      ) : loadError ? (
        <div className={coreDesign === "editorial" ? "core-status" : undefined}>
          <h1 className="content-heading">暂时无法读取记录</h1>
          <div className="error-message" role="alert">
            {loadError}
          </div>
          <button
            className="secondary-button"
            onClick={() => setLoadVersion((value) => value + 1)}
          >
            重新读取
          </button>
        </div>
      ) : editor ? (
        <Editor
          key={editor.record?.id ?? "new"}
          record={editor.record}
          seed={editor.seed}
          date={editor.date}
          reuseDate={today}
          personalRepository={personal}
          onDirty={() => setDirty(true)}
          onCancel={closeEditor}
          onSave={save}
          editorial={coreDesign === "editorial"}
        />
      ) : (
        <>
          {active === "meals" && (
            <button
              type="button"
              className="text-button"
              onClick={() => navigate("today")}
            >
              <ArrowLeft aria-hidden="true" />
              返回饮食
            </button>
          )}
          {!(active === "today" && homePresentation || active === "meals" && coreDesign === "editorial") && <section className={active === "today" ? "page-heading diet-heading" : "page-heading"}>
            <div>
              {active !== "today" && (
                <span className="eyebrow">
                  {active === "meals"
                    ? new Intl.DateTimeFormat("zh-CN", {
                        month: "long",
                        day: "numeric",
                        weekday: "long",
                        timeZone: "Asia/Shanghai",
                      }).format(new Date(selectedDate + "T12:00:00Z"))
                    : "食序 · 轻盈日常"}
                </span>
              )}
              <h1>{title}</h1>
            </div>
            {(active === "today" || active === "meals") && (
              <div className="date-control">
                <DateField
                  label="查看日期"
                  value={selectedDate}
                  today={today}
                  onChange={(value) => {
                    if (validDate(value)) {
                      setDate(value);
                      setStatus("");
                    }
                  }}
                />
                {(active === "meals" || selectedDate !== today) && (
                  <button type="button" onClick={() => setDate(today)}>今天</button>
                )}
              </div>
            )}
          </section>}
          {active === "today" && (homePresentation ? homePresentation({
            date: selectedDate, today, records: dayRecords, summary, target: references.energy?.value ?? null,
            dateControl: <DateField label="查看日期" value={selectedDate} today={today} onChange={value => {
              if (validDate(value)) { setDate(value); setStatus(""); }
            }} />,
            recordsContent: <MealList records={dayRecords} onEdit={openEditor} onDelete={onDelete}
              onRepeat={repeatMeal} personalRepository={personal} presentation="journal" editorialDetails={coreDesign === "editorial"} energyUnit={homeDesign === "converged" && !renderDietHome ? "千卡" : "kcal"} />,
            onRecord: () => openEditor(), onSetup: () => navigate("settings"), onHistory: () => navigate("meals"),
          }) : (
            <div className="diet-home">
              {summary ? (
                <DailyOverview
                  summary={summary}
                  count={dayRecords.length}
                  target={references.energy?.value ?? null}
                  references={references}
                  onSetup={() => navigate("settings")}
                  isToday={selectedDate === today}
                />
              ) : (
                <p role="alert">
                  当日合计过大，请编辑数值或删除记录后重试。原记录已保留。
                </p>
              )}
              <button
                type="button"
                className="primary-button record-button"
                onClick={() => openEditor()}
              >
                <Plus aria-hidden="true" />
                <span>记一餐</span>
              </button>
              <section aria-labelledby="diet-meals-heading">
                <div className="section-heading">
                  <h2 id="diet-meals-heading">{selectedDate === today ? "今天" : "当天"}</h2>
                  {dayRecords.length > 0 && <span>{dayRecords.length} 条记录</span>}
                </div>
                {dayRecords.length > 0 ? (
                  <MealList
                    records={dayRecords}
                    onEdit={openEditor}
                    onDelete={onDelete}
                    onRepeat={repeatMeal}
                    personalRepository={personal}
                  />
                ) : (
                  <p className="diet-empty">还没有记录</p>
                )}
              </section>
              <button type="button" className="text-button" onClick={() => navigate("meals")}>
                查看全部记录
              </button>
            </div>
          ))}
          {active === "meals" && (
            <>
              {coreDesign !== "editorial" && <button
                className="primary-button history-add"
                onClick={() => openEditor()}
              >
                <Plus />
                记一餐
              </button>}
              <HistoryView
                records={records}
                date={selectedDate}
                onEdit={openEditor}
                onDelete={onDelete}
                onRepeat={repeatMeal}
                personalRepository={personal}
                presentation={coreDesign === "editorial" ? "editorial" : undefined}
                dateControl={<div className="date-control"><DateField label="查看日期" value={selectedDate} today={today} triggerContent={<HistoryDateLabel date={selectedDate}/>} triggerClassName="history-date-trigger" closeLabel="关闭" onChange={value => {
                  if (validDate(value)) { setDate(value); setStatus(""); }
                }} />{selectedDate !== today && <button type="button" onClick={() => setDate(today)}>今天</button>}</div>}
                onRecord={() => openEditor()}
              />
            </>
          )}
          {active === "training" && (
            <section className={coreDesign === "editorial" ? "core-status" : undefined} data-density="standard">
              <div className="training-intro">
                <span className="empty-icon">
                  <Dumbbell aria-hidden="true" />
                </span>
                <h2>
                  先照顾好今天，
                  <br />
                  再一起规划下一步。
                </h2>
                <p>
                  这里为训练计划与训练记录预留位置。
                  <br />
                  当前先把每天的饮食记清楚。
                </p>
              </div>
              <div className="feature-row">
                <span>AI 每日训练计划</span>
                <span>后续功能</span>
              </div>
              <div className="feature-row">
                <span>训练记录</span>
                <span>后续功能</span>
              </div>
            </section>
          )}
          {active === "settings" && (
            <SettingsView
              backup={backup}
              onRestored={async () => {
                const snapshot = await repository.load();
                setRecords(snapshot.records);
                setSettings(snapshot.settings);
              }}
              editorial={coreDesign === "editorial"}
              target={settings.dailyEnergyTarget}
              personal={settings.personal}
              today={today}
              onPersonal={
                repository.savePersonalSettings
                  ? async (value) => {
                      setBusy(true);
                      try {
                        await repository.savePersonalSettings!(value, today);
                        setSettings((await repository.load()).settings);
                      } finally {
                        setBusy(false);
                      }
                    }
                  : undefined
              }
              onDirty={setDirty}
              onSave={async (value, personal) => {
                setBusy(true);
                try {
                  await repository.setTarget(
                    value,
                    personal ? { personal, effectiveDate: today } : undefined,
                  );
                  setSettings((await repository.load()).settings);
                } finally {
                  setBusy(false);
                }
              }}
            />
          )}
          {status && (
            <p role="status" className="success-message">
              {status}
            </p>
          )}
        </>
      )}
      {import.meta.env.VITE_XIAOXU !== "off" && coreDesign === "editorial" && !renderDietHome &&
        (active === "today" || active === "meals") && !editing && !busy && !pending && !loading && !loadError && (
          <Xiaoxu
            key={active + selectedDate + today}
            ask={(question, signal, previous) =>
              askXiaoxu(question, signal, { records, settings, selectedDate, today }, previous)}
          />
        )}
      {pending && (
        <ConfirmDialog
          title={
            pending.kind === "delete" ? "删除这一餐？" : "放弃尚未保存的修改？"
          }
          description={
            pending.kind === "delete"
              ? `“${pending.record.input.name}”将从记录中删除，对应日期的汇总也会更新。`
              : "已填写的内容还没有保存。你可以返回继续编辑。"
          }
          confirm={pending.kind === "delete" ? "删除这条记录" : "放弃修改"}
          cancel={pending.kind === "delete" ? "取消" : "继续编辑"}
          busy={busy}
          error={actionError}
          onConfirm={() => void confirmPending()}
          onCancel={() => {
            if (!busy) {
              setPending(null);
              setActionError("");
            }
          }}
        />
      )}
    </AppShell>
  );
}
