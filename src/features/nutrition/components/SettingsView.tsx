import "./settingsEditorial.css";
import { nutritionUnit } from "./NutritionPresentation";
import { ProfileForm } from "./ProfileForm";
import { TargetFields, manualKeys } from "./TargetFields";
import type { CoreKey } from "../domain/types";
import { type PersonalSettings } from "../domain/recommendations";
import { useState, useEffect, type FormEvent } from "react";
import { Check, Info } from "lucide-react";
import { parseOptionalNumber, validateTarget } from "../domain/validation";
import type { BackupDomain, LocalBackup } from "../data/localBackup";
import { DataBackup } from "./DataBackup";

export function SettingsView({
  target,
  personal,
  today,
  onPersonal,
  onSave,
  onDirty,
  editorial = false,
  backup,
  onRestored,
}: {
  backup?: LocalBackup;
  onRestored?: (domain: BackupDomain) => Promise<void>;
  editorial?: boolean;
  target: number | null;
  personal?: PersonalSettings;
  today?: string;
  onPersonal?: (value: PersonalSettings) => Promise<void>;
  onSave: (target: number | null, personal?: PersonalSettings) => Promise<void>;
  onDirty: (dirty: boolean) => void;
}) {
  const [text, setText] = useState(target === null ? "" : String(target)),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [saved, setSaved] = useState(false);
  const [profileDirty, setProfileDirty] = useState(false);
  const [targetDirty, setTargetDirty] = useState(false);
  const [restoreVersion, setRestoreVersion] = useState(0);
  useEffect(() => {
    onDirty(profileDirty || targetDirty);
  }, [profileDirty, targetDirty, onDirty]);
  const date =
    today ??
    new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Shanghai" });
  const [extras, setExtras] = useState<Partial<Record<CoreKey, string>>>(() =>
    Object.fromEntries(
      manualKeys
        .map((k) => [k, personal?.versions.at(-1)?.manualOverrides[k] ?? ""])
        .map(([k, v]) => [k, String(v)]),
    ),
  );
  useEffect(() => {
    if (targetDirty) return;
    setText(target === null ? "" : String(target));
    setExtras(
      Object.fromEntries(
        manualKeys.map((k) => [
          k,
          String(personal?.versions.at(-1)?.manualOverrides[k] ?? ""),
        ]),
      ),
    );
  }, [target, personal, targetDirty]);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setSaved(false);
    setBusy(true);
    try {
      const value = parseOptionalNumber(text);
      validateTarget(value);
      if (onPersonal) {
        const manualOverrides: Partial<Record<CoreKey, number | null>> = {
          energy: value,
        };
        for (const key of manualKeys) {
          const n = parseOptionalNumber(extras[key] ?? "");
          validateTarget(n);
          if (n !== null) manualOverrides[key] = n;
        }
        const previous = personal?.versions
          .filter((v) => v.effectiveDate <= date)
          .sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate))
          .at(-1);
        await onSave(value, {
          ...personal,
          versions: [
            ...(personal?.versions ?? []).filter(
              (v) => v.effectiveDate !== date,
            ),
            {
              effectiveDate: date,
              origin: "manual",
              reference: previous?.reference,
              manualOverrides,
            },
          ],
        });
      } else await onSave(value);
      setTargetDirty(false);
      setSaved(true);
    } catch (error) {
      setError(error instanceof Error ? error.message : "保存失败，请重试。");
    } finally {
      setBusy(false);
    }
  }
  const content = (
    <>
      {onPersonal && (
        <ProfileForm
          key={restoreVersion}
          editorial={editorial}
          personal={personal}
          target={target}
          today={date}
          onSave={onPersonal}
          onDirty={setProfileDirty}
        />
      )}
      <section className="panel settings-targets">
        <span className="eyebrow">个人目标</span>
        <h2 className="content-heading">按自己的需要设定。</h2>
        <p className="helper">填入你已有的每日热量目标，也可以保持空白。</p>
        <form className="target-form" onSubmit={submit} noValidate>
          <label className="field">
            <span>每日热量目标 · {nutritionUnit("kcal", editorial)}</span>
            <input
              aria-label="每日热量目标"
              type="text"
              inputMode="decimal"
              min="0"
              step="any"
              value={text}
              placeholder="不设置可以留空"
              disabled={busy}
              onChange={(event) => {
                setText(event.target.value);
                setTargetDirty(true);
                setSaved(false);
              }}
            />
          </label>
          {onPersonal && (
            <TargetFields
              editorial={editorial}
              values={extras}
              disabled={busy}
              onChange={(key, value) => {
                setExtras({ ...extras, [key]: value });
                setTargetDirty(true);
                setSaved(false);
              }}
            />
          )}
          {editorial && <p className="helper settings-effective-date">生效日期：{date}</p>}
          <p className="helper">
            手动值标为自定义；新目标从今天生效，不回填到此前日期。
          </p>
          {error && (
            <div className="error-message" role="alert">
              {error}
            </div>
          )}
          <div className="form-actions">
            <button className="primary-button" disabled={busy}>
              {busy ? "正在保存…" : "保存目标"}
            </button>
            <button
              type="button"
              className="text-button"
              disabled={busy}
              onClick={() => {
                setText("");
                setTargetDirty(true);
                setSaved(false);
              }}
            >
              清空
            </button>
          </div>
          {saved && (
            <p className="success-message" role="status">
              <Check />
              目标已保存
            </p>
          )}
        </form>
      </section>
      <section className="settings-group">
        <h2>估算偏好</h2>
        <div className="preference-note">
          <Info aria-hidden="true" />
          <p>
            信息不完整时，热量采用有依据的适度偏高情景，并显示理由。已有标注值保持原样，蛋白质等不统一抬高。
            <span>{editorial ? "菜名可用 AI 辅助拆分为食材候选；营养按所选参考与实际用量计算，保存前仍需核对。" : "AI 识别与估算将在后续阶段接入。"}</span>
          </p>
        </div>
      </section>
      <section className="settings-group">
        <h2>当前记录范围</h2>
        <p className="helper">
          本阶段记录仅保存在当前浏览器，清除网站数据会丢失记录。云端保存、账号与跨设备访问还未接入；多标签同时编辑尚未验证。
        </p>
      </section>
      {backup && onRestored && <DataBackup backup={backup} settingsDirty={profileDirty || targetDirty} onRestored={async domain => {
        await onRestored(domain);
        if (domain === "meals") {
          setProfileDirty(false);
          setRestoreVersion(value => value + 1);
        }
      }} />}
    </>
  );
  return editorial ? <div className="settings-editorial" data-density="standard">{content}</div> : content;
}
