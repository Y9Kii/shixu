import type { PersonalProfile } from "./recommendations";

export const specialConditionLabels = {
  pregnancy: "孕期",
  lactation: "哺乳期",
  medicalDiet: "有疾病或需遵医嘱饮食",
  unsure: "暂不确定",
  legacyPregnancyLactation: "孕期或哺乳期（旧记录）",
} as const;
export type SpecialCondition = keyof typeof specialConditionLabels;

/** Undefined is a new form; an existing empty profile is still unconfirmed. */
export function profileConditions(
  profile: PersonalProfile | undefined,
): SpecialCondition[] {
  if (!profile) return [];
  if (profile.specialConditions !== undefined)
    return [...profile.specialConditions];
  const conditions: SpecialCondition[] = [];
  if (profile.healthyAdult === false) conditions.push("medicalDiet");
  if (profile.pregnantOrLactating === true)
    conditions.push("legacyPregnancyLactation");
  if (conditions.length) return conditions;
  return profile.healthyAdult === true && profile.pregnantOrLactating === false
    ? []
    : ["unsure"];
}

export function applyProfileConditions(
  profile: PersonalProfile,
  conditions: SpecialCondition[],
): PersonalProfile {
  const unsure = conditions.includes("unsure");
  return {
    ...profile,
    specialConditions: [...conditions],
    healthyAdult: unsure ? undefined : !conditions.includes("medicalDiet"),
    pregnantOrLactating: unsure
      ? undefined
      : conditions.some((condition) =>
          ["pregnancy", "lactation", "legacyPregnancyLactation"].includes(condition),
        ),
  };
}

export function validateProfileConditions(profile: PersonalProfile) {
  const conditions = profile.specialConditions;
  if (conditions === undefined) return;
  if (
    !Array.isArray(conditions) ||
    conditions.some((condition) => !Object.hasOwn(specialConditionLabels, condition)) ||
    new Set(conditions).size !== conditions.length ||
    (conditions.includes("unsure") && conditions.length > 1) ||
    (conditions.includes("legacyPregnancyLactation") &&
      (conditions.includes("pregnancy") || conditions.includes("lactation")))
  ) {
    throw new Error("特殊情况选择无效，请重新选择。");
  }
  const mapped = applyProfileConditions(profile, conditions);
  for (const key of ["healthyAdult", "pregnantOrLactating"] as const) {
    if (profile[key] !== undefined && profile[key] !== mapped[key])
      throw new Error("特殊情况与旧版适用人群不一致，请重新选择。");
  }
}

/** Nutrition-table eligibility; auto energy has a narrower research scope. */
export function isOrdinaryAdultProfile(
  profile: PersonalProfile | undefined,
): boolean {
  if (!profile) return false;
  try {
    validateProfileConditions(profile);
  } catch {
    return false;
  }
  return (
    profileConditions(profile).length === 0 &&
    profile.ageYears !== undefined &&
    profile.ageYears >= 18 &&
    profile.ageYears < 65 &&
    (profile.sex === "male" || profile.sex === "female")
  );
}
