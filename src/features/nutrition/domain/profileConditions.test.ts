import { describe, expect, it } from "vitest";
import * as conditions from "./profileConditions";
import { recommend, validateProfile, type PersonalProfile } from "./recommendations";
import { createLocalRepository } from "../data/localRepository";

describe("special condition compatibility", () => {
  it("defaults only a new profile to none and keeps loaded unknown uncertain", () => {
    expect(conditions.profileConditions(undefined)).toEqual([]);
    expect(conditions.profileConditions({})).toEqual(["unsure"]);
    expect(conditions.profileConditions({ healthyAdult: true })).toEqual(["unsure"]);
    expect(conditions.profileConditions({ healthyAdult: true, pregnantOrLactating: false })).toEqual([]);
  });
  it("retains known legacy special states without inventing their stage", () => {
    expect(conditions.profileConditions({ healthyAdult: false })).toEqual(["medicalDiet"]);
    expect(conditions.profileConditions({ pregnantOrLactating: true })).toEqual(["legacyPregnancyLactation"]);
    expect(conditions.profileConditions({ healthyAdult: false, pregnantOrLactating: true })).toEqual(["medicalDiet", "legacyPregnancyLactation"]);
  });
  it("maps explicit none and combined states back to compatible flags without mutation", () => {
    const original = { weightKg: 65 };
    expect(conditions.applyProfileConditions(original, [])).toEqual({ weightKg: 65, specialConditions: [], healthyAdult: true, pregnantOrLactating: false });
    expect(conditions.applyProfileConditions(original, ["pregnancy", "medicalDiet"])).toMatchObject({ healthyAdult: false, pregnantOrLactating: true });
    expect(original).toEqual({ weightKg: 65 });
    expect(conditions.applyProfileConditions(original, ["unsure"])).toMatchObject({ specialConditions: ["unsure"], healthyAdult: undefined, pregnantOrLactating: undefined });
  });
  it("rejects invalid persisted enums, duplicates, exclusive choices and contradictions", () => {
    for (const specialConditions of [null, "pregnancy", ["invalid"], ["pregnancy", "pregnancy"], ["unsure", "pregnancy"], ["legacyPregnancyLactation", "lactation"]]) {
      expect(() => validateProfile({ specialConditions } as unknown as PersonalProfile)).toThrow(/特殊情况/);
    }
    for (const profile of [
      { specialConditions: [], healthyAdult: false },
      { specialConditions: ["pregnancy"], pregnantOrLactating: false },
      { specialConditions: ["medicalDiet"], healthyAdult: true },
    ]) expect(() => validateProfile(profile as PersonalProfile)).toThrow(/特殊情况/);
  });
  it("blocks ordinary references for every special state while explicit none works", () => {
    const adult = { ageYears: 30, sex: "male" as const, heightCm: 175, weightKg: 65, activity: "light" as const };
    expect(recommend(conditions.applyProfileConditions(adult, [])).energy?.value).toBe(2250);
    for (const state of ["pregnancy", "lactation", "medicalDiet", "unsure", "legacyPregnancyLactation"] as const) {
      const p = conditions.applyProfileConditions(adult, [state]);
      expect(conditions.isOrdinaryAdultProfile(p)).toBe(false);
      expect(recommend(p).nutrients).toEqual({});
      expect(recommend(p).energy).toBeUndefined();
    }
  });
  it("reads legacy profiles without migration or storage writeback", async () => {
    const raw = JSON.stringify({ version: 1, records: [], appliedRequests: {}, settings: { dailyEnergyTarget: null, personal: { profile: { healthyAdult: false, pregnantOrLactating: true }, versions: [] } } });
    let writes = 0;
    const repo = createLocalRepository({ getItem: () => raw, setItem: () => { writes++; } });
    const loaded = await repo.load();
    expect(conditions.profileConditions(loaded.settings.personal?.profile)).toEqual(["medicalDiet", "legacyPregnancyLactation"]);
    expect(loaded.settings.personal?.profile).toEqual({ healthyAdult: false, pregnantOrLactating: true });
    expect(writes).toBe(0);
  });
});
