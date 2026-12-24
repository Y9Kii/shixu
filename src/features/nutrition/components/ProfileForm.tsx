import { nutritionUnit } from "./NutritionPresentation";
import { SelectField } from "../../../shared/SelectField";
import { useState } from "react";
import {
  recommend,
  referenceKindLabels,
  adoptReference,
  targetsForDate,
  type PersonalProfile,
  type PersonalSettings,
  type Recommendation,
} from "../domain/recommendations";
import { numberText } from "./DailySummary";
import {
  applyProfileConditions,
  isOrdinaryAdultProfile,
  profileConditions,
} from "../domain/profileConditions";
import { SpecialConditions } from "./SpecialConditions";
import { ReferenceDisplay } from "./ReferenceDisplay";
const previewLabels = {
  protein: "蛋白质",
  carbs: "碳水",
  fat: "脂肪",
  fiber: "膳食纤维",
  "vitamin:c": "维生素 C",
  "vitamin:d": "维生素 D",
} as const;
export function ProfileForm({
  personal,
  target,
  today,
  onSave,
  onDirty,
  editorial = false,
}: {
  editorial?: boolean;
  personal?: PersonalSettings;
  target: number | null;
  today: string;
  onSave: (personal: PersonalSettings) => Promise<void>;
  onDirty: (dirty: boolean) => void;
}) {
  const [draft, setDraft] = useState<Record<string, string>>({
    ageYears: String(personal?.profile?.ageYears ?? ""),
    heightCm: String(personal?.profile?.heightCm ?? ""),
    weightKg: String(personal?.profile?.weightKg ?? ""),
  });
  const [profile, setProfile] = useState<PersonalProfile>(
      personal?.profile ?? {},
    ),
    [conditions, setConditions] = useState(() =>
      profileConditions(personal?.profile),
    ),
    [preview, setPreview] = useState<Recommendation>(),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  function edit(next: PersonalProfile) {
    setProfile(next);
    setPreview(undefined);
    setMessage("");
    onDirty(true);
  }
  function readProfile() {
    const p = applyProfileConditions(profile, conditions);
    for (const key of ["ageYears", "heightCm", "weightKg"] as const) {
      const text = draft[key].trim();
      if (text !== "" && !/^\d+(\.\d+)?$/.test(text))
        throw new Error("资料请填写数字，年龄用周岁、身高用 cm、体重用 kg。");
      p[key] = text === "" ? undefined : Number(text);
    }
    recommend(p);
    return p;
  }
  const previewProfile = preview?.profileSnapshot;
  // Resolve the same proposed version that the explicit adoption will save.
  const proposed = preview && previewProfile
    ? adoptReference({ dailyEnergyTarget: target, personal }, preview, today, previewProfile)
    : undefined;
  const proposedTargets = proposed
    ? targetsForDate({ dailyEnergyTarget: target, personal: proposed }, today)
    : {};
  const previewEnergy = proposedTargets.energy;
  const previewNutrients = { ...preview?.nutrients };
  if (isOrdinaryAdultProfile(previewProfile)) {
    for (const key of ["fat", "carbs"] as const)
      previewNutrients[key] = proposedTargets[key];
  }
  async function save(adopt: boolean) {
    setError("");
    setBusy(true);
    try {
      const p = readProfile();
      const value: PersonalSettings = {
        ...personal,
        profile: p,
        versions: personal?.versions ?? [],
      };
      if (adopt && preview) {
        Object.assign(
          value,
          adoptReference(
            { dailyEnergyTarget: target, personal },
            preview,
            today,
            p,
          ),
        );
      }
      await onSave(value);
      onDirty(false);
      setMessage(
        adopt ? "参考已采用，从今天生效。" : "资料已保存，已有目标保持原样。",
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "保存失败");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel personal-profile">
      <span className="eyebrow">可选 · 个人营养参考</span>
      <h2 className="content-heading">只为维持体重，先看参考再决定。</h2>
      <p className="helper">
        可以跳过，直接使用下面的手动目标。已保存的资料由当前食序服务保管；修改资料不会覆盖已有目标。
      </p>
      <div className="personal-profile-grid">
        {(
          [
            ["ageYears", "年龄 · 周岁"],
            ["heightCm", editorial ? "身高 · 厘米" : "身高 · cm"],
            ["weightKg", editorial ? "体重 · 千克" : "体重 · kg"],
          ] as const
        ).map(([key, label]) => (
          <label className="field" key={key}>
            <span>{label}</span>
            <input
              aria-label={label}
              inputMode="decimal"
              value={draft[key]}
              disabled={busy}
              onChange={(e) => {
                setDraft({ ...draft, [key]: e.target.value });
                setPreview(undefined);
                onDirty(true);
              }}
            />
          </label>
        ))}
        <div className="field">
          <span>公式使用的性别</span>
          <SelectField
            label="公式使用的性别"
            value={profile.sex ?? ""}
            onChange={(value) =>
              edit({
                ...profile,
                sex: (value as PersonalProfile["sex"]) || undefined,
              })
            }
            options={[
              { value: "", label: "暂不填写" },
              { value: "male", label: "男" },
              { value: "female", label: "女" },
            ]}
          />
        </div>
        <div className="field">
          <span>日常总体活动</span>
          <SelectField
            label="日常总体活动"
            value={profile.activity ?? ""}
            onChange={(value) =>
              edit({
                ...profile,
                activity: (value as PersonalProfile["activity"]) || undefined,
              })
            }
            options={[
              { value: "", label: "暂不填写" },
              { value: "light", label: "轻 · 以坐姿为主" },
              { value: "moderate", label: "中 · 日常较多走动" },
              { value: "heavy", label: "重 · 持续体力活动" },
            ]}
          />
        </div>
      </div>
      <p className="helper">
        按全天的工作、出行和锻炼选择活动档，不只看某一次训练。
      </p>
      <SpecialConditions
        value={conditions}
        disabled={busy}
        onChange={(next) => {
          setConditions(next);
          edit(applyProfileConditions(profile, next));
        }}
      />
      <div className="form-actions">
        <button
          className="secondary-button"
          disabled={busy}
          onClick={() => {
            try {
              setError("");
              setPreview(recommend(readProfile()));
            } catch (e) {
              setError(e instanceof Error ? e.message : "资料无效");
            }
          }}
        >
          预览维持体重参考
        </button>
        <button
          className="text-button"
          disabled={busy}
          onClick={() => void save(false)}
        >
          仅保存资料
        </button>
      </div>
      {preview && (
        <div className="personal-preview">
          <h3>参考预览</h3>
          {previewEnergy ? (
            <p>
              能量基准：{previewEnergy.kind === "custom" ? "手动目标" : "个人估算（维持体重）"}{" "}
              {numberText(previewEnergy.value!)} {nutritionUnit("kcal", editorial)} / 日
            </p>
          ) : (
            <ReferenceDisplay chineseUnits={editorial} nutrient="energy" preview eligibleProfile={previewProfile} />
          )}
          {(["protein", "carbs", "fat", "fiber", "vitamin:c", "vitamin:d"] as const).map((key) => {
            const r = previewNutrients[key];
            const cleared = (key === "fat" || key === "carbs") &&
              isOrdinaryAdultProfile(previewProfile) &&
              proposed?.versions.at(-1)?.manualOverrides[key] === null;
            if (key.startsWith("vitamin:") && !r) return null;
            return (
              <div key={key} className="personal-preview-item">
                <p>
                  {previewLabels[key]}
                  {r && (
                    <>：{r.value !== undefined ? numberText(r.value) : `${numberText(r.min!)}–${numberText(r.max!)}`} {r.unit === "ug" ? "μg" : nutritionUnit(r.unit, editorial)} · {referenceKindLabels[r.kind]}</>
                  )}
                </p>
                {!r && cleared && <p className="helper">已手动清除，采用后保持为空；可在手动目标中重新设置。</p>}
                {!r && !cleared && (
                  <ReferenceDisplay
                    chineseUnits={editorial}
                    nutrient={key === "vitamin:c" || key === "vitamin:d" ? undefined : key}
                    preview
                    eligibleProfile={previewProfile}
                    hasEnergy={!!previewEnergy}
                  />
                )}
              </div>
            );
          })}
          {preview.reasons.map((reason) => (
            <p className="helper" key={reason}>
              {reason}
            </p>
          ))}
          {Object.keys(preview.nutrients).length > 0 && (
            <button
              className="primary-button"
              disabled={busy}
              onClick={() => void save(true)}
            >
              采用这份参考
            </button>
          )}
        </div>
      )}
      <details className="personal-sources">
        <summary>适用范围与来源版本</summary>
        <p>
          能量：2023中国成人BMR原始研究 × 2017
          PAL；仅18–45岁、18.5≤BMI&lt;24的一般健康中国成人。BMI只判断研究范围，不作健康诊断。组合估算未经整套模型验证，结果按50
          kcal舍入，可手动调整。
        </p>
        <p>
          营养表：WS/T
          578.1—2017、578.4/5—2018，暂覆盖18–64岁。未取得2023完整参考表，不称最新版。RNI/AI为膳食参考，一天记录不能判断缺乏，也不是补剂剂量。
        </p>
        <a
          href="https://pmc.ncbi.nlm.nih.gov/articles/PMC10574416/"
          target="_blank"
          rel="noreferrer"
        >
          BMR原始论文
        </a>{" "}
        ·{" "}
        <a
          href="https://www.nhc.gov.cn/ewebeditor/uploadfile/2017/10/20171017152901174.pdf"
          target="_blank"
          rel="noreferrer"
        >
          2017能量与宏量营养标准
        </a>
      </details>
      {error && (
        <p role="alert" className="error-message">
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="success-message">
          {message}
        </p>
      )}
    </section>
  );
}
