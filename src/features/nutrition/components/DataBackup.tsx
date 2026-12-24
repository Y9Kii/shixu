import { useId, useRef, useState } from "react";
import type { BackupDomain, BackupPreview, LocalBackup } from "../data/localBackup";
import { ConfirmDialog } from "../../../app/ConfirmDialog";
import "./dataBackup.css";

const labels = { meals: "餐食与资料目标", personalFoods: "个人常吃" };
function readFile(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("文件读取失败，请重新选择备份。"));
    reader.readAsText(file, "UTF-8");
  });
}
function message(error: unknown) { return error instanceof Error ? error.message : "操作失败，请保留备份后重试。"; }

export function DataBackup({ backup, onRestored, settingsDirty = false }: {
  backup: LocalBackup;
  onRestored: (domain: BackupDomain) => Promise<void>;
  settingsDirty?: boolean;
}) {
  const inputId = useId(), selection = useRef(0);
  const [preview, setPreview] = useState<BackupPreview>();
  const [filename, setFilename] = useState("");
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [status, setStatus] = useState("");
  const [confirming, setConfirming] = useState<BackupDomain>();
  const [restored, setRestored] = useState<BackupDomain[]>([]);

  async function download() {
    setBusy(true); setError(""); setStatus("");
    try {
      const text = await backup.exportFile();
      const url = URL.createObjectURL(new Blob([text], { type: "application/json;charset=utf-8" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `shixu-backup-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
      document.body.append(link);
      try { link.click(); } finally { link.remove(); setTimeout(() => URL.revokeObjectURL(url), 60_000); }
      setStatus("备份下载已发起，请确认浏览器已保存文件。");
    } catch (error) { setError(message(error)); }
    finally { setBusy(false); }
  }
  async function choose(file: File | undefined) {
    const version = ++selection.current;
    setPreview(undefined); setRestored([]); setError(""); setStatus("");
    if (!file) { setFilename(""); return; }
    setFilename(file.name); setBusy(true);
    try {
      if (file.size > 10 * 1024 * 1024) throw new Error("备份超过10 MiB，请选择受支持的备份文件。");
      const result = await backup.preview(await readFile(file));
      if (selection.current === version) setPreview(result);
    } catch (error) { if (selection.current === version) setError(message(error)); }
    finally { if (selection.current === version) setBusy(false); }
  }
  async function restore() {
    if (!preview || !confirming || settingsDirty || busy) return;
    const domain = confirming;
    setBusy(true); setError(""); setStatus("");
    try {
      await backup.restore(preview, domain);
      setRestored(current => [...current, domain]);
      setConfirming(undefined);
      setStatus(`${labels[domain]}已恢复。重复记录不会再次计入。`);
      try { await onRestored(domain); }
      catch { setError("备份已写入，但页面重新读取失败。请刷新页面核对，勿清空浏览器数据。"); }
    } catch (error) { setError(message(error)); }
    finally { setBusy(false); }
  }
  return <section className="settings-group data-backup" data-density="compact" aria-labelledby={`${inputId}-heading`}>
    <h2 id={`${inputId}-heading`}>数据备份</h2>
    <p className="helper" id={`${inputId}-help`}>下载已保存的餐食、原料与营养来源、个人资料目标及常吃。备份未加密，可能包含身体资料，请妥善保管；不会自动上传。</p>
    <p className="helper">不包含未保存草稿、外观和服务端配置。恢复前请关闭其他食序标签页。</p>
    <div className="form-actions">
      <button type="button" className="secondary-button" disabled={busy} onClick={() => void download()}>下载本机备份</button>
      <label className="field backup-file-field" htmlFor={inputId}>
        <span>选择食序备份</span>
        <input id={inputId} type="file" accept=".json,application/json" aria-describedby={`${inputId}-help`} disabled={busy} onChange={event => {
          const file = event.target.files?.[0];
          void choose(file);
          event.target.value = "";
        }}/>
      </label>
    </div>
    {busy && !confirming && <p role="status" className="helper">正在校验备份…</p>}
    {settingsDirty && <p className="helper backup-draft-note">请先保存当前资料或目标，或离开后放弃草稿，再恢复。下载仅包含已保存的数据。</p>}
    {preview && <div className="backup-preview">
      <h3>备份预览</h3>
      <p className="helper backup-filename">{filename}</p>
      <p className="helper">导出时间：{new Date(preview.exportedAt).toLocaleString("zh-CN", { timeZone: "Asia/Shanghai" })}（北京时间）</p>
      {(["meals", "personalFoods"] as const).map(domain => <div className="backup-domain" key={domain}>
        <h4>{labels[domain]}</h4>
        <p className="helper">备份含 {preview[domain].incoming} {domain === "meals" ? "条餐食" : "项常吃"}；将补入 {preview[domain].added} 项，跳过 {preview[domain].skipped} 项相同记录。</p>
        {domain === "meals" && <p className="helper">{preview.meals.settings === "restore" ? "当前资料与目标为空，将采用备份中的资料与目标。" : "现有资料与目标保持不变。"}</p>}
        {preview[domain].error && <p className="error-message">{preview[domain].error}</p>}
        <button type="button" className="secondary-button" disabled={busy || settingsDirty || !preview[domain].canRestore || !!preview[domain].error || restored.includes(domain)} onClick={() => { setError(""); setConfirming(domain); }}>
          {restored.includes(domain) ? `${labels[domain]}已恢复` : `恢复${labels[domain]}`}
        </button>
        {!preview[domain].canRestore && !preview[domain].error && <p className="helper">没有需要补入的数据。</p>}
      </div>)}
      <p className="helper">两类数据分别确认、分别保存；同ID内容冲突时停止该类恢复，不覆盖已有内容。</p>
    </div>}
    {error && !confirming && <p role="alert" className="error-message">{error}</p>}
    {status && <p role="status" className="success-message">{status}</p>}
    {confirming && preview && <ConfirmDialog className="backup-confirm" title={`恢复${labels[confirming]}？`} description={`将补入${preview[confirming].added}项，跳过${preview[confirming].skipped}项相同记录。${confirming === "meals" ? (preview.meals.settings === "restore" ? "将采用备份中的资料与目标。" : "现有资料与目标保持不变。") : "常吃模板保留原有ID和来源。"}仅将当前确认的这一类数据提交到食序服务。`} confirm="确认恢复" busy={busy} error={error} onConfirm={() => void restore()} onCancel={() => { if (!busy) { setConfirming(undefined); setError(""); } }} />}
  </section>;
}
