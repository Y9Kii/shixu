import { useEffect, useRef, useState } from "react";
import { ChevronRight, Repeat2, Trash2 } from "lucide-react";
import { ConfirmDialog } from "../../../app/ConfirmDialog";
import { useChineseNutrition } from "./NutritionPresentation";
import { BottomSheet } from "../../../shared/BottomSheet";
import type { PersonalFoodRepository, PersonalFoodTemplate } from "../data/PersonalFoodRepository";
import type { MealRecord } from "../domain/types";
import { mealLabels } from "../domain/nutrientSpecs";
import "./reuse.css";

function errorText(error: unknown) {
  return error instanceof Error ? error.message : "操作失败，请重试。输入已保留。";
}

/** Stores only an explicitly selected saved record, with a separate template name. */
export function SavePersonalFood({ record, repository, onClose, onSaved }: {
  record: MealRecord;
  repository: PersonalFoodRepository;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(record.input.name);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const nameInput = useRef<HTMLInputElement>(null);

  async function save() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await repository.create(name, record.input);
      onSaved();
    } catch (error) { setError(errorText(error)); }
    finally { setBusy(false); }
  }

  return (
    <BottomSheet open title="常吃命名" closeLabel="" initialFocusRef={nameInput}
      onClose={() => { if (!busy) onClose(); }}>
      <form className="personal-name-panel" onSubmit={event => {
        event.preventDefault();
        void save();
      }}>
        <label className="field">
          <span>常吃名称</span>
          <input ref={nameInput} value={name} disabled={busy} maxLength={120}
            onChange={event => { setName(event.target.value); setError(""); }} />
        </label>
        <p className="helper">可写店名或版本。保存整餐快照，同名常吃也会分别保留。</p>
        {error && <p className="error-message" role="alert">{error}</p>}
        <div className="reuse-actions">
          <button type="button" className="secondary-button" disabled={busy} onClick={onClose}>取消命名</button>
          <button type="submit" className="primary-button" disabled={busy}>{busy ? "正在保存…" : "保存常吃"}</button>
        </div>
      </form>
    </BottomSheet>
  );
}

/** Picks an entire meal snapshot; adoption stays explicit even for equal names. */
export function PersonalFoodPicker({ repository, onSelect, selectionVersion = 0, shortcut = false, disabled = false }: {
  repository: PersonalFoodRepository;
  onSelect: (template: PersonalFoodTemplate) => void;
  selectionVersion?: number;
  shortcut?: boolean;
  disabled?: boolean;
}) {
  const chinese=useChineseNutrition();
  const [open, setOpen] = useState(false), [templates, setTemplates] = useState<PersonalFoodTemplate[]>([]);
  const [loading, setLoading] = useState(false), [error, setError] = useState(""), [loadVersion, setLoadVersion] = useState(0);
  const [pending, setPending] = useState<PersonalFoodTemplate | null>(null), [busy, setBusy] = useState(false), [deleteError, setDeleteError] = useState("");
  useEffect(() => { setOpen(false); setPending(null); }, [selectionVersion]);
  const shouldLoad = shortcut || open;
  useEffect(() => {
    if (!shouldLoad) return;
    let live = true;
    setLoading(true);
    setError("");
    repository.list().then(values => { if (live) setTemplates(values); })
      .catch(error => { if (live) setError(errorText(error)); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [shouldLoad, repository, loadVersion]);
  async function remove() {
    if (!pending || busy) return;
    setBusy(true);
    setDeleteError("");
    try {
      await repository.remove(pending.id, pending.revision);
      setTemplates(values => values.filter(value => value.id !== pending.id));
      setPending(null);
    } catch (error) { setDeleteError(errorText(error)); }
    finally { setBusy(false); }
  }
  if (shortcut && !open && !templates.length) return null;
  return <>
    {shortcut ? <button type="button" className="recording-mode-choice" aria-haspopup="dialog"
      onClick={() => setOpen(true)} disabled={busy || disabled}>
      <span className="recording-mode-icon"><Repeat2 size={20} aria-hidden="true" /></span>
      <span className="recording-mode-copy"><span className="recording-mode-title">从常吃选择</span></span>
      <ChevronRight size={18} aria-hidden="true" />
    </button> : <button type="button" className="secondary-button personal-picker-toggle" aria-haspopup="dialog"
      onClick={() => setOpen(true)} disabled={busy || disabled}>
      <Repeat2 aria-hidden="true" /><span>从常吃选择</span>
    </button>}
    <BottomSheet closeLabel={shortcut || chinese?"关闭":undefined} open={open} title="从常吃选择" onClose={() => { if (!pending) setOpen(false); }}>
      <div className="personal-picker-body">
        <p className="helper">修改本餐不会更改常吃。</p>
        {loading ? <div className="reuse-loading" role="status"><span />正在读取常吃…</div>
          : error ? <div><p className="error-message" role="alert">{error}</p><button type="button" className="secondary-button" onClick={() => setLoadVersion(value => value + 1)}>重新读取常吃</button></div>
          : !templates.length ? <div className="personal-empty"><strong>还没有常吃</strong><p className="helper">在餐食的更多操作中选择「存为常吃」。</p></div>
          : <ul className="personal-template-list">{templates.map(template => <li key={template.id}>
            <button type="button" className="personal-template-select" aria-label={`使用常吃${template.name}`} onClick={() => {
              setOpen(false);
              onSelect(template);
            }}>
              <strong>{template.name}</strong><small>{template.input.name !== template.name && template.input.name + " · "}{mealLabels[template.input.mealType]} · {template.input.items?.length ? template.input.items.length + " 项食物" : "整餐标注"}</small>
              <span className="helper">{new Intl.DateTimeFormat("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Shanghai" }).format(new Date(template.createdAt))} 保存</span>
            </button>
            <button type="button" className="delete-button" aria-label={`删除常吃${template.name}`} onClick={() => { setPending(template); setDeleteError(""); }}><Trash2 aria-hidden="true" /></button>
          </li>)}</ul>}
      </div>
      {pending && <ConfirmDialog title="删除这项常吃？" description={`“${pending.name}”将从个人常吃中删除，已保存餐食和当前草稿会保留。`}
        confirm="删除这项常吃" busy={busy} error={deleteError} onConfirm={() => void remove()} onCancel={() => { if (!busy) setPending(null); }} />}
    </BottomSheet>
  </>;
}
