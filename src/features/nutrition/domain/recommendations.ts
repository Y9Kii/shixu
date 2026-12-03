import type { CoreKey, NutrientKey, Settings, Unit } from "./types";
import { isObject, validDate, validateTarget } from "./validation";
import {
  isOrdinaryAdultProfile,
  profileConditions,
  validateProfileConditions,
  type SpecialCondition,
} from "./profileConditions";
export interface PersonalProfile {
  ageYears?: number;
  sex?: "male" | "female";
  heightCm?: number;
  weightKg?: number;
  activity?: "light" | "moderate" | "heavy";
  healthyAdult?: boolean;
  pregnantOrLactating?: boolean;
  specialConditions?: SpecialCondition[];
}
export interface ReferenceValue {
  profileSnapshot?: PersonalProfile;
  value?: number;
  min?: number;
  max?: number;
  unit: Unit;
  kind: "estimate" | "RNI" | "AI" | "AMDR" | "custom";
  source: string;
  sourceUrl?: string;
}
export const referenceKindLabels: Record<ReferenceValue["kind"], string> = {
  estimate: "能量估算",
  RNI: "推荐摄入量",
  AI: "适宜摄入量",
  AMDR: "可接受范围",
  custom: "自定义目标",
};
export interface Recommendation {
  profileSnapshot?: PersonalProfile;
  methodId: "cn-bmr2023-pal2017-v1";
  energy?: ReferenceValue;
  bmrKcal?: number;
  pal?: number;
  nutrients: Partial<Record<NutrientKey, ReferenceValue>>;
  reasons: string[];
}
export interface TargetVersion {
  effectiveDate: string;
  origin: "reference" | "manual";
  reference?: Recommendation;
  manualOverrides: Partial<Record<CoreKey, number | null>>;
}
export interface PersonalSettings {
  profile?: PersonalProfile;
  versions: TargetVersion[];
  legacyTarget?: number | null;
}
const macroSource = "WS/T 578.1—2017（18–64岁一般健康成人）";
const macroUrl =
  "https://www.nhc.gov.cn/ewebeditor/uploadfile/2017/10/20171017152901174.pdf";
export const macroRatios = {
  fat: { min: 0.2, max: 0.3, factor: 9, label: "20–30%E" },
  carbs: { min: 0.5, max: 0.65, factor: 4, label: "50–65%E" },
} as const;
export function macroReference(
  key: "fat" | "carbs",
  energy: ReferenceValue,
  profile: PersonalProfile,
): ReferenceValue {
  const ratio = macroRatios[key];
  return {
    min: (energy.value! * ratio.min) / ratio.factor,
    max: (energy.value! * ratio.max) / ratio.factor,
    unit: "g",
    kind: "AMDR",
    source: `${macroSource}；按${energy.kind === "custom" ? "手动目标" : "个人估算"}能量基准 ${energy.value} kcal 换算`,
    sourceUrl: macroUrl,
    profileSnapshot: structuredClone(profile),
  };
}
/** Only adopted nutrient inputs qualify; a current profile or energy alone cannot. */
export function eligibleNutrientProfile(
  references: Partial<Record<NutrientKey, ReferenceValue>>,
): PersonalProfile | undefined {
  for (const key of ["protein", "fiber", "carbs", "fat"] as const) {
    const reference = references[key];
    if (
      reference && reference.kind !== "custom" &&
      isOrdinaryAdultProfile(reference.profileSnapshot)
    ) return reference.profileSnapshot;
  }
}
export function validateProfile(p: PersonalProfile) {
  if (!isObject(p)) throw new Error("个人资料格式不正确。");
  for (const [key, min, max, integer] of [
    ["ageYears", 1, 120, true],
    ["heightCm", 50, 250, false],
    ["weightKg", 10, 500, false],
  ] as const) {
    const n = p[key];
    if (
      n !== undefined &&
      (typeof n !== "number" ||
        !Number.isFinite(n) ||
        n < min ||
        n > max ||
        (integer && !Number.isInteger(n)))
    )
      throw new Error(
        "年龄须为整数周岁，身高用 cm（50–250），体重用 kg（10–500），请核对数值与单位。",
      );
  }
  if (p.sex !== undefined && !["male", "female"].includes(String(p.sex)))
    throw new Error("请选择公式使用的性别。");
  if (
    p.activity !== undefined &&
    !["light", "moderate", "heavy"].includes(String(p.activity))
  )
    throw new Error("请选择总体活动水平。");
  for (const k of ["healthyAdult", "pregnantOrLactating"] as const)
    if (p[k] !== undefined && typeof p[k] !== "boolean")
      throw new Error("请核对适用人群。");
  validateProfileConditions(p);
}
export function recommend(p: PersonalProfile): Recommendation {
  validateProfile(p);
  const r: Recommendation = {
    methodId: "cn-bmr2023-pal2017-v1",
    profileSnapshot: structuredClone(p),
    nutrients: {},
    reasons: [],
  };
  if (
    !p.ageYears ||
    !p.sex ||
    !p.heightCm ||
    !p.weightKg ||
    !p.activity ||
    profileConditions(p).includes("unsure")
  )
    r.reasons.push("资料未完整，暂不生成个人能量参考；可跳过并手动填写。");
  else if (
    !isOrdinaryAdultProfile(p) ||
    p.ageYears < 18 ||
    p.ageYears > 45 ||
    p.weightKg / (p.heightCm / 100) ** 2 < 18.5 ||
    p.weightKg / (p.heightCm / 100) ** 2 >= 24
  )
    r.reasons.push(
      "暂不自动估能：研究仅适用18–45岁、18.5≤BMI<24的一般健康中国成人，且非孕期/哺乳期。BMI仅判断研究范围，不作健康诊断。",
    );
  else {
    r.bmrKcal =
      14.52 * p.weightKg - 155.88 * (p.sex === "female" ? 1 : 0) + 565.79;
    r.pal = { light: 1.5, moderate: 1.75, heavy: 2 }[p.activity];
    r.energy = {
      value: Math.round((r.bmrKcal * r.pal) / 50) * 50,
      unit: "kcal",
      kind: "estimate",
      source:
        "2023中国成人BMR研究 × WS/T 578.1—2017 PAL；产品组合估算，非整套模型验证",
      sourceUrl: "https://pmc.ncbi.nlm.nih.gov/articles/PMC10574416/",
    };
  }
  if (isOrdinaryAdultProfile(p)) {
    const point = (
      value: number,
      unit: Unit,
      kind: ReferenceValue["kind"],
      source = macroSource,
      sourceUrl = macroUrl,
    ): ReferenceValue => ({ value, unit, kind, source, sourceUrl });
    r.nutrients.protein = point(p.sex === "male" ? 65 : 55, "g", "RNI");
    r.nutrients.fiber = {
      min: 25,
      max: 30,
      unit: "g",
      kind: "AI",
      source: macroSource,
      sourceUrl: macroUrl,
    };
    if (r.energy?.value) {
      r.nutrients.fat = macroReference("fat", r.energy, p);
      r.nutrients.carbs = macroReference("carbs", r.energy, p);
    }
    r.nutrients["vitamin:c"] = point(
      100,
      "mg",
      "RNI",
      "WS/T 578.5—2018（维生素C）",
      "https://www.chaozhou.gov.cn/attachment/0/515/515745/3801410.pdf",
    );
    r.nutrients["vitamin:d"] = point(
      10,
      "ug",
      "RNI",
      "WS/T 578.4—2018（18–64岁）",
      "https://www.nhc.gov.cn/ewebeditor/uploadfile/2018/05/20180516113316628.pdf",
    );
  } else
    r.reasons.push(
      "营养表暂覆盖18–64岁一般健康、非孕期/哺乳期成人；其他人群可手动设目标。",
    );
  if (r.energy) r.energy.profileSnapshot = structuredClone(p);
  for (const reference of Object.values(r.nutrients)) {
    if (reference) reference.profileSnapshot = structuredClone(p);
  }
  return r;
}
function validateReferenceValue(value: unknown) {
  if (
    !isObject(value) ||
    !["g", "mg", "ug", "kcal"].includes(String(value.unit)) ||
    !["estimate", "RNI", "AI", "AMDR", "custom"].includes(String(value.kind)) ||
    typeof value.source !== "string" ||
    !value.source.trim() ||
    (value.sourceUrl !== undefined &&
      (typeof value.sourceUrl !== "string" ||
        !value.sourceUrl.startsWith("https://")))
  ) {
    throw new Error("营养参考格式无效。");
  }
  if (value.profileSnapshot !== undefined)
    validateProfile(value.profileSnapshot as PersonalProfile);
  const positive = (n: unknown) =>
    typeof n === "number" && Number.isFinite(n) && n > 0 && n <= 100000;
  const point = value.value !== undefined;
  if (
    point
      ? !positive(value.value) ||
        value.min !== undefined ||
        value.max !== undefined
      : !positive(value.min) ||
        !positive(value.max) ||
        Number(value.min) > Number(value.max)
  ) {
    throw new Error("营养参考数值或范围无效。");
  }
}
function validateRecommendation(reference: unknown) {
  if (
    !isObject(reference) ||
    reference.methodId !== "cn-bmr2023-pal2017-v1" ||
    !isObject(reference.nutrients) ||
    !Array.isArray(reference.reasons) ||
    reference.reasons.some((x) => typeof x !== "string")
  )
    throw new Error("营养参考版本无效。");
  if (reference.profileSnapshot !== undefined)
    validateProfile(reference.profileSnapshot as PersonalProfile);
  if (reference.energy !== undefined) {
    validateReferenceValue(reference.energy);
    if ((reference.energy as ReferenceValue).unit !== "kcal")
      throw new Error("能量参考单位无效。");
  }
  for (const [key, value] of Object.entries(reference.nutrients)) {
    if (
      !["protein", "fat", "carbs", "fiber", "vitamin:c", "vitamin:d"].includes(
        key,
      )
    )
      throw new Error("营养参考项目无效。");
    validateReferenceValue(value);
    const expectedUnit =
      key === "vitamin:c" ? "mg" : key === "vitamin:d" ? "ug" : "g";
    if ((value as ReferenceValue).unit !== expectedUnit)
      throw new Error("营养参考单位不匹配。");
  }
}
export function validatePersonal(s: PersonalSettings) {
  if (!isObject(s) || !Array.isArray(s.versions))
    throw new Error("目标版本格式不正确。");
  if (s.profile !== undefined) validateProfile(s.profile);
  if (s.legacyTarget !== undefined) validateTarget(s.legacyTarget);
  for (const v of s.versions) {
    if (
      !isObject(v) ||
      !validDate(v.effectiveDate) ||
      !["reference", "manual"].includes(String(v.origin)) ||
      !isObject(v.manualOverrides)
    ) {
      throw new Error("目标生效日期或来源不正确。");
    }
    for (const [key, value] of Object.entries(v.manualOverrides)) {
      if (
        !["energy", "protein", "fat", "carbs", "fiber"].includes(key) ||
        !(
          value === null ||
          (typeof value === "number" &&
            Number.isFinite(value) &&
            value > 0 &&
            value <= 100000)
        )
      ) {
        throw new Error("自定义目标须为正数或留空。");
      }
    }
    if (v.reference !== undefined) validateRecommendation(v.reference);
  }
}
export function targetsForDate(
  settings: Settings,
  date: string,
): Partial<Record<NutrientKey, ReferenceValue>> {
  const p = settings.personal;
  // The final saved version wins when several versions share an effective day.
  const v = p?.versions
    .filter((v) => v.effectiveDate <= date)
    .sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate))
    .at(-1);
  const legacy = p ? p.legacyTarget : settings.dailyEnergyTarget;
  if (!v)
    return legacy
      ? {
          energy: {
            value: legacy,
            unit: "kcal",
            kind: "custom",
            source: "旧版手动目标（原始生效日期未知）",
          },
        }
      : {};
  const targets = {
    ...v.reference?.nutrients,
    ...(v.reference?.energy ? { energy: v.reference.energy } : {}),
  };
  for (const [key, value] of Object.entries(v.manualOverrides)) {
    if (value === null) delete targets[key as CoreKey];
    else
      targets[key as CoreKey] = {
        value,
        unit: key === "energy" ? "kcal" : "g",
        kind: "custom",
        source: "自定义目标",
      };
  }
  // AMDR is an energy fraction: a custom energy target changes its gram range.
  const adoptedProfile = eligibleNutrientProfile(v.reference?.nutrients ?? {});
  for (const key of ["fat", "carbs"] as const) {
    if (Object.hasOwn(v.manualOverrides, key)) continue;
    const existing = targets[key];
    if (existing && existing.kind !== "AMDR") continue;
    const energy = targets.energy;
    if (!energy?.value) {
      if (existing?.kind === "AMDR") delete targets[key];
    } else if (existing?.kind === "AMDR") {
      const ratio = macroRatios[key];
      targets[key] = {
        ...existing,
        min: (energy.value * ratio.min) / ratio.factor,
        max: (energy.value * ratio.max) / ratio.factor,
        source: `${existing.source}；按${energy.kind === "custom" ? "手动目标" : "个人估算"}能量基准 ${energy.value} kcal 换算`,
      };
    } else if (adoptedProfile) {
      targets[key] = macroReference(key, energy, adoptedProfile);
    }
  }
  return targets;
}

/** Adopt only supplied reference items; absent items retain their effective goals. */
export function adoptReference(
  settings: Settings,
  reference: Recommendation,
  effectiveDate: string,
  profile: PersonalProfile,
): PersonalSettings {
  const personal = settings.personal;
  const previous = personal?.versions
    .filter((v) => v.effectiveDate <= effectiveDate)
    .sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate))
    .at(-1);
  const manualOverrides = { ...previous?.manualOverrides };
  if (
    !reference.energy &&
    manualOverrides.energy === undefined &&
    !previous?.reference?.energy
  ) {
    const existing = targetsForDate(settings, effectiveDate).energy?.value;
    if (existing !== undefined) manualOverrides.energy = existing;
  }
  const suppliedKeys = [
    ...Object.keys(reference.nutrients),
    ...(reference.energy ? ["energy"] : []),
  ];
  for (const key of suppliedKeys) delete manualOverrides[key as CoreKey];
  const mergedReference: Recommendation = {
    ...reference,
    energy: reference.energy ?? previous?.reference?.energy,
    nutrients: { ...previous?.reference?.nutrients, ...reference.nutrients },
  };
  return {
    ...personal,
    profile,
    versions: [
      ...(personal?.versions ?? []),
      {
        effectiveDate,
        origin: "reference",
        reference: mergedReference,
        manualOverrides,
      },
    ],
  };
}
