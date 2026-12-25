import "../../../test/fictionalCatalog";
import { describe, expect, it } from "vitest";
import { catalogEntryById } from "./foodCatalog";
import type { LocalFoodEntry } from "./localFoodKnowledge";
import { rangeForCandidates, scaleNutritionRange, sumNutritionRanges } from "./nutritionRange";

const fixture: LocalFoodEntry = {
  id: "fixture:wing", name: "虚构云翼尖", aliases: [],
  attributes: { category: "肉", state: "raw", skin: "withSkin", edibleBasis: "boneIn" },
  basis: { amount: 100, unit: "g" },
  nutrients: { energy: 200, protein: 20, fat: 10, carbs: 4, fiber: 1 },
  portions: [{ unit: "piece", edibleGrams: { min: 15, max: 25 } }],
  edibleRatio: { min: 0.5, max: 0.75 },
  source: { name: "固定测试夹具", version: "1", url: "https://example.com" },
};
const edible100 = { amount: 100, unit: "g", basis: "edible" } as const;

describe("nutrition intervals", () => {
  it("scales exact 200g synthetic sample to a point interval", () => {
    const apple = catalogEntryById("test:c")!;
    const result = rangeForCandidates([apple], { amount: 200, unit: "g", basis: "edible" });
    expect(result.energy).toMatchObject({ min: 160, max: 160, complete: true });
  });

  it("uses candidate extrema and scales the whole meal share", () => {
    const pork = [catalogEntryById("test:a")!, catalogEntryById("test:b")!];
    const range = rangeForCandidates(pork, { amount: 100, unit: "g", basis: "edible" });
    expect(range.energy).toMatchObject({ min: 71, max: 82 });
    expect(scaleNutritionRange(sumNutritionRanges([range, range]), 0.5).energy)
      .toMatchObject({ min: 71, max: 82 });
  });

  it("converts gross bone-in weight using both edible ratio bounds", () => {
    const result = rangeForCandidates([fixture], { ...edible100, amount: 200, basis: "gross" });
    expect(result.energy).toEqual({ min: 200, max: 300, complete: true, sourceIds: ["fixture:wing"] });
    expect(result.protein).toMatchObject({ min: 20, max: 30 });
    expect(rangeForCandidates([fixture], edible100).energy).toMatchObject({ min: 200, max: 200 });
  });

  it("uses edible grams for eight wings without applying gross ratio again", () => {
    for (const basis of ["edible", "gross"] as const) {
      expect(rangeForCandidates([fixture], { amount: 8, unit: "piece", basis }).energy)
        .toMatchObject({ min: 240, max: 400 });
    }
  });

  it("uses shell-on ratios before selecting candidate extrema", () => {
    const shell = {
      ...fixture, id: "fixture:shell",
      attributes: { ...fixture.attributes, edibleBasis: "shellOn" as const },
      edibleRatio: { min: 0.2, max: 0.8 },
      nutrients: { ...fixture.nutrients, energy: 100 },
    };
    expect(rangeForCandidates([fixture, shell], { ...edible100, basis: "gross" }).energy)
      .toEqual({ min: 20, max: 150, complete: true, sourceIds: ["fixture:shell", "fixture:wing"] });
  });

  it("envelopes all portion rules rather than selecting the first", () => {
    const entry = { ...fixture, portions: [...fixture.portions, { unit: "piece" as const, edibleGrams: { min: 10, max: 30 } }] };
    expect(rangeForCandidates([entry], { amount: 1, unit: "piece", basis: "edible" }).energy)
      .toMatchObject({ min: 20, max: 60 });
  });

  it("computes each nutrient's extrema independently and sorts unique provenance", () => {
    const alternative = { ...fixture, id: "fixture:a", nutrients: { ...fixture.nutrients, energy: 300, protein: 5 } };
    const result = rangeForCandidates([fixture, alternative, fixture], edible100);
    expect(result.energy).toEqual({ min: 200, max: 300, complete: true, sourceIds: ["fixture:a", "fixture:wing"] });
    expect(result.protein).toMatchObject({ min: 5, max: 20 });
  });

  it("allows matching mL quantities and rejects incompatible dimensions", () => {
    const liquid = { ...fixture, basis: { amount: 100 as const, unit: "ml" as const } };
    expect(rangeForCandidates([liquid], { ...edible100, amount: 50, unit: "ml" }).energy)
      .toMatchObject({ min: 100, max: 100 });
    expect(() => rangeForCandidates([liquid], edible100)).toThrow("量纲不匹配");
    expect(() => rangeForCandidates([fixture], { ...edible100, unit: "ml" })).toThrow("量纲不匹配");
    expect(() => rangeForCandidates([liquid], { ...edible100, unit: "piece" })).toThrow("量纲不匹配");
  });

  it("rejects missing conversion rules even for zero amounts", () => {
    const noRules = { ...fixture, edibleRatio: undefined, portions: [] };
    for (const amount of [0, 100]) {
      expect(() => rangeForCandidates([noRules], { ...edible100, amount, basis: "gross" }))
        .toThrow("缺少可食部换算");
      expect(() => rangeForCandidates([noRules], { amount, unit: "piece", basis: "edible" }))
        .toThrow("缺少可食部换算");
    }
  });

  it("preserves incomplete nutrients and per-nutrient provenance through meal sum and scale", () => {
    const first = rangeForCandidates([fixture], edible100);
    const second = rangeForCandidates([{ ...fixture, id: "fixture:a" }], edible100);
    second.protein = { min: 3, max: 5, complete: false, sourceIds: ["fixture:z"] };
    const result = scaleNutritionRange(sumNutritionRanges([first, second]), 0.5);
    expect(result.energy).toEqual({ min: 200, max: 200, complete: true, sourceIds: ["fixture:a", "fixture:wing"] });
    expect(result.protein).toEqual({ min: 11.5, max: 12.5, complete: false, sourceIds: ["fixture:wing", "fixture:z"] });
    expect(second.protein.min).toBe(3);
    expect(scaleNutritionRange(second, 0).protein).toMatchObject({ min: 0, max: 0, complete: false });
  });

  it("defines empty meals as zero but rejects empty candidate sets", () => {
    expect(sumNutritionRanges([]).energy).toEqual({ min: 0, max: 0, complete: true, sourceIds: [] });
    expect(() => rangeForCandidates([], edible100)).toThrow("缺少候选食材");
  });

  it.each([-1, NaN, Infinity, -Infinity])("rejects invalid amount and scale %s", value => {
    expect(() => rangeForCandidates([fixture], { ...edible100, amount: value })).toThrow();
    expect(() => scaleNutritionRange(rangeForCandidates([fixture], edible100), value)).toThrow();
  });

  it.each([{ min: 2, max: 1 }, { min: -1, max: 1 }, { min: 0, max: Infinity }, { min: NaN, max: 1 }])
    ("rejects invalid conversion and nutrient intervals %j", invalid => {
      expect(() => rangeForCandidates([{ ...fixture, edibleRatio: invalid }], { ...edible100, basis: "gross" })).toThrow();
      expect(() => rangeForCandidates([{ ...fixture, portions: [{ unit: "piece", edibleGrams: invalid }] }], { ...edible100, unit: "piece" })).toThrow();
      const range = rangeForCandidates([fixture], edible100);
      range.energy = { ...range.energy, ...invalid };
      expect(() => sumNutritionRanges([range])).toThrow();
      expect(() => scaleNutritionRange(range, 0.5)).toThrow();
    });

  it("rejects out-of-bounds edible ratios and invalid nutrient values", () => {
    expect(() => rangeForCandidates([{ ...fixture, edibleRatio: { min: 0, max: 1.1 } }], { ...edible100, basis: "gross" })).toThrow();
    for (const energy of [-1, NaN, Infinity]) {
      expect(() => rangeForCandidates([{ ...fixture, nutrients: { ...fixture.nutrients, energy } }], edible100)).toThrow();
    }
  });

  it("rejects arithmetic overflow instead of returning non-finite output", () => {
    const huge = { ...fixture, nutrients: { ...fixture.nutrients, energy: Number.MAX_VALUE } };
    expect(() => rangeForCandidates([huge], { ...edible100, amount: 200 })).toThrow();
    const range = rangeForCandidates([fixture], edible100);
    range.energy = { ...range.energy, min: Number.MAX_VALUE, max: Number.MAX_VALUE };
    expect(() => sumNutritionRanges([range, range])).toThrow();
    expect(() => scaleNutritionRange(range, 2)).toThrow();
  });
});
