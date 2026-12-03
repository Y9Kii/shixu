import { describe, expect, it } from "vitest";
import {
  recommend,
  targetsForDate,
  type PersonalProfile,
} from "./recommendations";
import { createLocalRepository } from "../data/localRepository";
const profile: PersonalProfile = {
  ageYears: 30,
  sex: "male",
  heightCm: 175,
  weightKg: 65,
  activity: "light",
  healthyAdult: true,
  pregnantOrLactating: false,
};
it("derives absent macro grams from adopted eligible nutrient inputs and manual energy without changing history", () => {
  const reference = recommend({ ...profile, activity: undefined });
  const settings = { dailyEnergyTarget: 2250, personal: { profile: { ...profile, healthyAdult: false }, versions: [{ effectiveDate: "2026-10-27", origin: "reference" as const, reference, manualOverrides: {} }, { effectiveDate: "2026-10-28", origin: "manual" as const, reference, manualOverrides: { energy: 2250 } }] } };
  const before = JSON.stringify(settings);
  expect(targetsForDate(settings, "2026-10-28").fat).toMatchObject({ min: 50, max: 75, unit: "g", profileSnapshot: { ageYears: 30 } });
  expect(targetsForDate(settings, "2026-10-28").carbs).toMatchObject({ min: 281.25, max: 365.625 });
  expect(targetsForDate(settings, "2026-10-27").fat).toBeUndefined();
  expect(JSON.stringify(settings)).toBe(before);
});
it("never backfills explicit macro clears or manual grams and does not use current profile to qualify legacy energy", () => {
  const reference = recommend({ ...profile, activity: undefined });
  const version = { effectiveDate: "2026-10-28", origin: "manual" as const, reference, manualOverrides: { energy: 2250, fat: null, carbs: 200 } };
  const settings = { dailyEnergyTarget: 2250, personal: { profile, versions: [version] } };
  expect(targetsForDate(settings, "2026-10-28").fat).toBeUndefined();
  expect(targetsForDate(settings, "2026-10-28").carbs?.value).toBe(200);
  expect(targetsForDate({ ...settings, personal: { profile, versions: [] } }, "2026-10-28").fat).toBeUndefined();
  const unknown = structuredClone(reference);
  delete unknown.profileSnapshot;
  Object.values(unknown.nutrients).forEach((value) => { if (value) delete value.profileSnapshot; });
  expect(targetsForDate({ ...settings, personal: { profile, versions: [{ ...version, reference: unknown, manualOverrides: { energy: 2250 } }] } }, "2026-10-28").fat).toBeUndefined();
});
it("preserves unknown original macro inputs even beside a recorded eligible protein snapshot", () => {
  const reference = recommend(profile);
  delete reference.nutrients.fat!.profileSnapshot;
  const settings = { dailyEnergyTarget: 2250, personal: { versions: [{ effectiveDate: "2026-10-27", origin: "reference" as const, reference, manualOverrides: { energy: 1800 } }] } };
  expect(targetsForDate(settings, "2026-10-28").fat?.profileSnapshot).toBeUndefined();
  expect(targetsForDate(settings, "2026-10-28").fat).toMatchObject({ min: 40, max: 60 });
});
describe("personal maintenance references", () => {
  it("uses the verified BMR and PAL once, rounds display to 50 kcal, and keeps ranges", () => {
    const r = recommend(profile);
    expect(r.energy?.value).toBe(2250);
    expect(r.bmrKcal).toBeCloseTo(1509.59);
    expect(r.nutrients.protein).toMatchObject({ value: 65, kind: "RNI" });
    expect(r.nutrients.fat).toMatchObject({ min: 50, max: 75 });
    expect(r.nutrients.carbs).toMatchObject({ min: 281.25, max: 365.625 });
    expect(r.nutrients.fiber).toMatchObject({ min: 25, max: 30 });
  });
  it("enforces study age/BMI boundaries and does not infer missing profile", () => {
    for (const ageYears of [18, 45])
      expect(recommend({ ...profile, ageYears }).energy).toBeDefined();
    for (const ageYears of [17, 46])
      expect(recommend({ ...profile, ageYears }).energy).toBeUndefined();
    expect(
      recommend({ ...profile, heightCm: 200, weightKg: 74 }).energy,
    ).toBeDefined();
    expect(
      recommend({ ...profile, heightCm: 200, weightKg: 96 }).energy,
    ).toBeUndefined();
    expect(
      recommend({ ...profile, healthyAdult: false }).energy,
    ).toBeUndefined();
    expect(
      recommend({ ...profile, pregnantOrLactating: true }).energy,
    ).toBeUndefined();
    expect(recommend({}).energy).toBeUndefined();
    expect(() => recommend({ ...profile, ageYears: 30.5 })).toThrow();
    expect(() => recommend({ ...profile, heightCm: Infinity })).toThrow();
  });
  it("persists profile and adopted versions, keeps custom targets and historic dates", async () => {
    const memory = new Map<string, string>();
    const storage = {
      getItem: (k: string) => memory.get(k) ?? null,
      setItem: (k: string, v: string) => {
        memory.set(k, v);
      },
    };
    const repo = createLocalRepository(storage);
    await repo.savePersonalSettings(
      {
        profile,
        versions: [
          {
            effectiveDate: "2026-10-28",
            origin: "reference",
            reference: recommend(profile),
            manualOverrides: { energy: 2100, protein: 80 },
          },
        ],
      },
      "2026-10-28",
    );
    await repo.savePersonalSettings(
      {
        ...(await repo.load()).settings.personal!,
        profile: { ...profile, weightKg: 66 },
      },
      "2026-10-28",
    );
    const settings = (await createLocalRepository(storage).load()).settings;
    expect(settings.personal?.profile?.weightKg).toBe(66);
    expect(targetsForDate(settings, "2026-10-28").energy?.value).toBe(2100);
    expect(targetsForDate(settings, "2026-10-27").energy).toBeUndefined();
    await repo.setTarget(2200);
    expect((await repo.load()).settings.personal?.profile?.weightKg).toBe(66);
  });
  it("labels legacy goals without inventing their historic effective date", () => {
    expect(
      targetsForDate({ dailyEnergyTarget: 2000 }, "2020-01-01").energy,
    ).toMatchObject({
      value: 2000,
      source: "旧版手动目标（原始生效日期未知）",
    });
  });
});

// Invalid persisted references must fail closed, leaving the original snapshot intact.
describe("reference persistence validation", () => {
  it("rejects inverted ranges and unknown nutrient keys", async () => {
    const repo = createLocalRepository({
      getItem: () => null,
      setItem: () => {
        throw new Error("must not write");
      },
    });
    const reference = recommend(profile);
    reference.nutrients.fat = {
      min: 80,
      max: 20,
      unit: "g",
      kind: "AMDR",
      source: "invalid",
    };
    await expect(
      repo.savePersonalSettings(
        {
          versions: [
            {
              effectiveDate: "2026-10-28",
              origin: "reference",
              reference,
              manualOverrides: {},
            },
          ],
        },
        "2026-10-28",
      ),
    ).rejects.toThrow(/参考/);
  });
  it("uses latest same-day version and recalculates AMDR using manual energy", () => {
    const reference = recommend(profile);
    const settings = {
      dailyEnergyTarget: 2000,
      personal: {
        versions: [
          {
            effectiveDate: "2026-10-28",
            origin: "manual" as const,
            reference,
            manualOverrides: { energy: 2100 },
          },
          {
            effectiveDate: "2026-10-28",
            origin: "manual" as const,
            reference,
            manualOverrides: { energy: 1800 },
          },
        ],
      },
    };
    expect(targetsForDate(settings, "2026-10-28").energy?.value).toBe(1800);
    expect(targetsForDate(settings, "2026-10-28").fat).toMatchObject({
      min: 40,
      max: 60,
    });
  });
});

it("preserves corrupt personal storage and rejects unknown nutrient reference keys", async () => {
  const reference = recommend(profile);
  Object.assign(reference.nutrients, {
    "vitamin:unverified": {
      value: 4,
      unit: "mg",
      kind: "RNI",
      source: "unknown",
    },
  });
  const raw = JSON.stringify({
    version: 1,
    records: [],
    appliedRequests: {},
    settings: {
      dailyEnergyTarget: 2250,
      personal: {
        versions: [
          {
            effectiveDate: "2026-10-28",
            origin: "reference",
            reference,
            manualOverrides: {},
          },
        ],
      },
    },
  });
  let writes = 0;
  const repo = createLocalRepository({
    getItem: () => raw,
    setItem: () => {
      writes++;
    },
  });
  await expect(repo.load()).rejects.toThrow("原数据已保留");
  expect(writes).toBe(0);
});
it("keeps earlier dated targets when a new target is saved", async () => {
  const memory = new Map<string, string>();
  const repo = createLocalRepository({
    getItem: (k) => memory.get(k) ?? null,
    setItem: (k, v) => {
      memory.set(k, v);
    },
  });
  await repo.setTarget(1900, {
    personal: {
      versions: [
        {
          effectiveDate: "2026-10-27",
          origin: "manual",
          manualOverrides: { energy: 1900 },
        },
      ],
    },
    effectiveDate: "2026-10-27",
  });
  const personal = (await repo.load()).settings.personal!;
  await repo.setTarget(2100, {
    personal: {
      ...personal,
      versions: [
        ...personal.versions,
        {
          effectiveDate: "2026-10-28",
          origin: "manual",
          manualOverrides: { energy: 2100 },
        },
      ],
    },
    effectiveDate: "2026-10-28",
  });
  const settings = (await repo.load()).settings;
  expect(targetsForDate(settings, "2026-10-27").energy?.value).toBe(1900);
  expect(targetsForDate(settings, "2026-10-26").energy).toBeUndefined();
});

it("rejects mismatched reference units before saving", async () => {
  const reference = recommend(profile);
  reference.nutrients["vitamin:c"]!.unit = "ug";
  const repo = createLocalRepository({
    getItem: () => null,
    setItem: () => {},
  });
  await expect(
    repo.savePersonalSettings(
      {
        versions: [
          {
            effectiveDate: "2026-10-28",
            origin: "reference",
            reference,
            manualOverrides: {},
          },
        ],
      },
      "2026-10-28",
    ),
  ).rejects.toThrow(/单位/);
});

it("legacy setter updates today's effective target and clear without rewriting older dates", async () => {
  const data = new Map<string, string>();
  const storage = {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      data.set(k, v);
    },
  };
  const repo = createLocalRepository(
    storage,
    () => new Date("2026-10-29T02:00:00Z"),
  );
  await repo.setTarget(2100, {
    personal: {
      profile,
      versions: [
        {
          effectiveDate: "2026-10-28",
          origin: "manual",
          manualOverrides: { energy: 2100, protein: 80, fat: 60 },
        },
      ],
    },
    effectiveDate: "2026-10-28",
  });
  await repo.setTarget(2200);
  let settings = (await repo.load()).settings;
  expect(targetsForDate(settings, "2026-10-29").energy?.value).toBe(2200);
  expect(targetsForDate(settings, "2026-10-28").energy?.value).toBe(2100);
  expect(targetsForDate(settings, "2026-10-29").protein?.value).toBe(80);
  expect(settings.personal?.profile).toEqual(profile);
  await repo.setTarget(null);
  settings = (await createLocalRepository(storage).load()).settings;
  expect(settings.dailyEnergyTarget).toBeNull();
  expect(targetsForDate(settings, "2026-10-29").energy).toBeUndefined();
  expect(targetsForDate(settings, "2026-10-29").fat?.value).toBe(60);
  expect(targetsForDate(settings, "2026-10-28").energy?.value).toBe(2100);
});

it("keeps generated input snapshots through profile-only updates and partial adoption", async () => {
  const { adoptReference } = await import("./recommendations");
  const data = new Map<string, string>();
  const repo = createLocalRepository({
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => {
      data.set(k, v);
    },
  });
  const input = { ...profile };
  const generated = recommend(input);
  input.weightKg = 80;
  expect(generated.profileSnapshot?.weightKg).toBe(65);
  expect(generated.energy?.profileSnapshot).toEqual(profile);
  await repo.savePersonalSettings(
    adoptReference(
      { dailyEnergyTarget: null },
      generated,
      "2026-10-27",
      profile,
    ),
    "2026-10-27",
  );
  let settings = (await repo.load()).settings;
  await repo.savePersonalSettings(
    { ...settings.personal!, profile: { ...profile, weightKg: 66 } },
    "2026-10-28",
  );
  settings = (await repo.load()).settings;
  expect(
    settings.personal?.versions[0].reference?.profileSnapshot?.weightKg,
  ).toBe(65);
  const older = { ...profile, ageYears: 50 };
  await repo.savePersonalSettings(
    adoptReference(settings, recommend(older), "2026-10-28", older),
    "2026-10-28",
  );
  settings = (await repo.load()).settings;
  expect(settings.personal?.profile?.ageYears).toBe(50);
  expect(
    targetsForDate(settings, "2026-10-28").energy?.profileSnapshot?.ageYears,
  ).toBe(30);
  expect(
    targetsForDate(settings, "2026-10-28").protein?.profileSnapshot?.ageYears,
  ).toBe(50);
  expect(
    targetsForDate(settings, "2026-10-27").energy?.profileSnapshot?.weightKg,
  ).toBe(65);
});
it("rejects malformed snapshots and keeps old references without inventing snapshots", async () => {
  const reference = recommend(profile);
  delete reference.profileSnapshot;
  delete reference.energy!.profileSnapshot;
  Object.values(reference.nutrients).forEach((v) => {
    if (v) delete v.profileSnapshot;
  });
  const data = new Map<string, string>();
  const repo = createLocalRepository({
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => {
      data.set(k, v);
    },
  });
  const personal = {
    versions: [
      {
        effectiveDate: "2026-10-28",
        origin: "reference" as const,
        reference,
        manualOverrides: {},
      },
    ],
  };
  await repo.savePersonalSettings(personal, "2026-10-28");
  expect(
    targetsForDate((await repo.load()).settings, "2026-10-28").energy
      ?.profileSnapshot,
  ).toBeUndefined();
  reference.energy!.profileSnapshot = { ...profile, ageYears: 30.5 };
  await expect(
    repo.savePersonalSettings(personal, "2026-10-28"),
  ).rejects.toThrow();
});
