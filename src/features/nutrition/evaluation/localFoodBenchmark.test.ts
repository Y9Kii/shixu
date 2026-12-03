/// <reference types="node" />
import { describe, expect, it, vi } from "vitest";
import * as matcher from "../domain/foodMatcher";
import { cpus, platform, release } from "node:os";
import entityJsonl from "../../../../data/nutrition/evaluation/entity-matching.v1.jsonl?raw";
import rangeJsonl from "../../../../data/nutrition/evaluation/nutrition-range.v1.jsonl?raw";
import { localFoodCatalogSnapshot } from "../data/localFoodCatalog.generated";
import { matchLocalFood } from "../domain/foodMatcher";
import type { LocalFoodEvaluationCase, NutritionRangeEvaluationCase } from "./localFoodBenchmark";
import { evaluateLocalFoodMatcher, evaluateNutritionRanges, evaluateOutcomes, wilsonInterval } from "./localFoodBenchmark";

describe("local food benchmark metrics", () => {
  it("fails the evaluation when a domain regression keeps asking after two answers", () => {
    const realMatch = matchLocalFood;
    const spy = vi.spyOn(matcher, "matchLocalFood").mockImplementation((query, options) => {
      const result = realMatch(query, options);
      if (Object.keys(options?.selections ?? {}).length === 2) {
        return { ...result, clarification: { facet: "category", prompt: "regressed third question",
          options: [{ value: "meat", label: "肉类", entryIds: [] }] } };
      }
      return result;
    });
    try {
      const result = evaluateNutritionRanges([{ id: "domain-third-question", query: "肉",
        quantity: { amount: 100, unit: "g", basis: "edible" }, truthId: "srlegacy:05100",
        answers: [{ facet: "species", value: "chicken" }, { facet: "cut", value: "wing" }] }]);
      expect(result.resolvedWithinTwoClarifications).toBe(0);
      expect(result.failures).toEqual([{ id: "domain-third-question", query: "肉", reason: "领域澄清超过两次" }]);
    } finally {
      spy.mockRestore();
    }
  });

  it("computes precision, recall@3 and Wilson bounds from fixed outcomes", () => {
    const result = evaluateOutcomes([
      { rank: 1, auto: true, autoCorrect: true, shouldAuto: true },
      { rank: 2, auto: false, autoCorrect: false, shouldAuto: false },
      { rank: null, auto: false, autoCorrect: false, shouldAuto: false },
    ]);
    expect(result.sampleSize).toBe(3);
    expect(result.autoPrecision).toBe(1);
    expect(result.wrongAutoMatchRate).toBe(0);
    expect(result.recallAt3).toBeCloseTo(2 / 3);
    expect(result.mrr).toBe(0.5);
    expect(result.abstentionCorrectness).toBe(1);
    expect(result.autoPrecision95).not.toBeNull();
    expect(result.autoPrecision95!.min).toBeCloseTo(0.2065, 4);
    expect(result.autoPrecision95!.max).toBe(1);
  });

  it("counts unsafe automatic choices as errors even when their ID is acceptable", () => {
    const result = evaluateOutcomes([
      { rank: 1, auto: true, autoCorrect: true, shouldAuto: false },
      { rank: 4, auto: false, autoCorrect: false, shouldAuto: true },
    ]);
    expect(result.autoPrecision).toBe(0);
    expect(result.wrongAutoMatchRate).toBe(0.5);
    expect(result.recallAt3).toBe(0.5);
    expect(result.mrr).toBe(0.625);
    expect(result.abstentionCorrectness).toBe(0);
  });

  it("reports unmeasured denominators as null", () => {
    expect(wilsonInterval(0, 0)).toBeNull();
    expect(evaluateOutcomes([])).toMatchObject({ sampleSize: 0, autoPrecision: null,
      wrongAutoMatchRate: null, recallAt3: null, mrr: null, abstentionCorrectness: null, autoPrecision95: null });
    expect(evaluateOutcomes([{ rank: 1, auto: false, autoCorrect: false, shouldAuto: true }]).autoPrecision).toBeNull();
    expect(wilsonInterval(99, 100)).toMatchObject({ min: expect.closeTo(0.9455, 4), max: expect.closeTo(0.9982, 4) });
  });

  it("separates unknown-input abstention from retrieval recall and exposes failed cases", () => {
    const result = evaluateLocalFoodMatcher([
      { id: "apple", partition: "heldout", query: "苹果", acceptableIds: ["usda:171688"], shouldAutoMatch: true },
      { id: "unknown", partition: "heldout", query: "未收录食物xyz", acceptableIds: [], shouldAutoMatch: false },
      { id: "miss", partition: "heldout", query: "未收录食物abc", acceptableIds: ["usda:171688"], shouldAutoMatch: false },
    ]);
    expect(result).toMatchObject({ sampleSize: 3, autoDecisions: 1, retrievalSampleSize: 2,
      autoPrecision: 1, recallAt3: 0.5, mrr: 0.5, abstentionCorrectness: 1,
      resolvedWithinTwoClarifications: null, nutritionRangeCoverage: null,
      medianEnergyRelativeWidth: null, medianClarificationShrink: null });
    expect(result.failures.map(failure => failure.id)).toEqual(["miss"]);
  });

  it("measures genuine candidate ranges and follows at most two offered clarification answers", () => {
    const result = evaluateNutritionRanges([
      { id: "pork", query: "猪里脊", quantity: { amount: 100, unit: "g", basis: "edible" },
        truthId: "usda:168249", answers: [{ facet: "cut", value: "tenderloinLeanOnly" }] },
      { id: "egg", query: "水煮全蛋", quantity: { amount: 1, unit: "piece", basis: "edible" },
        truthId: "usda:173424", answers: [] },
    ]);
    expect(result).toMatchObject({ rangeSampleSize: 2, resolvedWithinTwoClarifications: 1,
      nutritionRangeCoverage: 1, medianEnergyRelativeWidth: 0, medianClarificationShrink: 1 });
    expect(result.failures).toEqual([]);
  });

  it("keeps unit conflicts and unavailable truth as unresolved instead of a zero-width success", () => {
    const result = evaluateNutritionRanges([
      { id: "dimension", query: "苹果", quantity: { amount: 100, unit: "ml", basis: "edible" }, truthId: "usda:171688", answers: [] },
      { id: "invalid-answer", query: "猪里脊", quantity: { amount: 100, unit: "g", basis: "edible" }, truthId: "usda:168249",
        answers: [{ facet: "species", value: "apple" }] },
    ]);
    expect(result).toMatchObject({ resolvedWithinTwoClarifications: 0, nutritionRangeCoverage: 0,
      medianEnergyRelativeWidth: null, medianClarificationShrink: null });
    expect(result.failures.map(failure => failure.id)).toEqual(["dimension", "invalid-answer"]);
    expect(() => evaluateNutritionRanges([{ id: "bad-truth", query: "苹果", quantity: { amount: 1, unit: "g", basis: "edible" }, truthId: "missing", answers: [] }])).toThrow("目录");
  });

  it("allows two real answers to resolve an initially empty retrieval without using a third answer", () => {
    const result = evaluateNutritionRanges([{ id: "empty-to-meat", query: "未收录食物xyz",
      quantity: { amount: 100, unit: "g", basis: "edible" }, truthId: "usda:168249",
      answers: [{ facet: "category", value: "meat" }, { facet: "cut", value: "tenderloinLeanOnly" },
        { facet: "state", value: "cooked" }] }]);
    expect(result.failures).toEqual([]);
    expect(result).toMatchObject({ resolvedWithinTwoClarifications: 1,
      measuredShrinkCount: 0 });
  });

  it("measures first clarification shrink from absolute energy width, independently of midpoint shifts", () => {
    const result = evaluateNutritionRanges([{ id: "partial-shrink", query: "肉",
      quantity: { amount: 100, unit: "g", basis: "edible" }, truthId: "srlegacy:05100",
      answers: [{ facet: "species", value: "chicken" }] }]);
    // Before: 191–358 kcal; after: 191–248 kcal. Midpoints also differ.
    expect(result.medianClarificationShrink).toBeCloseTo(110 / 167);
    expect(result.medianEnergyRelativeWidth).toBeCloseTo(57 / 219.5);
  });
});

type SyntheticEntityCase = LocalFoodEvaluationCase & { synthetic: boolean; tags: string[] };
type SyntheticRangeCase = NutritionRangeEvaluationCase & { synthetic: boolean };
const entityCases: SyntheticEntityCase[] = entityJsonl.trim().split("\n").map(line => JSON.parse(line));
const rangeCases: SyntheticRangeCase[] = rangeJsonl.trim().split("\n").map(line => JSON.parse(line));

describe("frozen synthetic local catalog baseline", () => {
  it("keeps all catalog identities, independent partition queries and difficult input categories", () => {
    expect(entityCases.length).toBeGreaterThanOrEqual(800);
    expect(new Set(entityCases.map(testCase => testCase.id)).size).toBe(entityCases.length);
    expect(entityCases.every(testCase => testCase.synthetic)).toBe(true);
    const partitionsByQuery = new Map<string, string>();
    const ids = new Set<string>(localFoodCatalogSnapshot.entries.map(entry => entry.id));
    for (const testCase of entityCases) {
      const key = testCase.query.normalize("NFKC").replace(/[\s\p{P}\p{S}]/gu, "");
      expect(partitionsByQuery.get(key) ?? testCase.partition).toBe(testCase.partition);
      partitionsByQuery.set(key, testCase.partition);
      expect(testCase.acceptableIds.every(id => ids.has(id))).toBe(true);
    }
    for (const entry of localFoodCatalogSnapshot.entries) {
      expect(entityCases.some(testCase => testCase.query === entry.name && testCase.acceptableIds.includes(entry.id))).toBe(true);
    }
    const tags = new Set(entityCases.flatMap(testCase => testCase.tags));
    for (const tag of ["standardName", "alias", "typo", "variety", "species", "cut", "state", "skin", "fat", "boneShell", "unitConflict", "multipleCandidates", "unknown", "reject"]) expect(tags.has(tag)).toBe(true);
    expect(rangeCases.length).toBeGreaterThanOrEqual(100);
    expect(rangeCases.every(testCase => testCase.synthetic && testCase.answers.length <= 2 && ids.has(testCase.truthId))).toBe(true);
  });

  it("reports every partition and enforces conservative heldout point-estimate gates", () => {
    const partitions = ["development", "calibration", "heldout"] as const;
    for (const partition of partitions) {
      const result = evaluateLocalFoodMatcher(entityCases.filter(testCase => testCase.partition === partition), partition === "heldout" ? rangeCases : []);
      console.log(JSON.stringify({ partition, catalogVersion: localFoodCatalogSnapshot.version,
        sourceDigest: localFoodCatalogSnapshot.sourceDigest, ...result }));
      if (partition !== "heldout") continue;
      expect(result.sampleSize).toBeGreaterThanOrEqual(400);
      expect(result.autoDecisions).toBeGreaterThanOrEqual(300);
      expect(result.autoPrecision).not.toBeNull();
      expect(result.autoPrecision!).toBeGreaterThanOrEqual(0.99);
      expect(result.wrongAutoMatchRate!).toBeLessThan(0.01);
      expect(result.recallAt3!).toBeGreaterThanOrEqual(0.95);
      expect(result.resolvedWithinTwoClarifications).toBe(1);
      expect(result.medianEnergyRelativeWidth!).toBeLessThanOrEqual(0.30);
    }
  }, 120_000);

  it("records warm full-query latency and only gates 1000 queries against ten seconds", () => {
    const gateStart = performance.now();
    for (let i = 0; i < 1000; i++) matchLocalFood(entityCases[i % entityCases.length].query);
    const thousandQueriesMs = performance.now() - gateStart;
    const latencies = entityCases.map(testCase => {
      const start = performance.now();
      matchLocalFood(testCase.query);
      return performance.now() - start;
    }).sort((a, b) => a - b);
    console.log(JSON.stringify({ performance: { platform: platform(), release: release(), cpu: cpus()[0]?.model,
      logicalCpus: cpus().length, node: process.version, environment: "Vitest jsdom; warm module and prior query passes; cold process unmeasured",
      queries: latencies.length, p50Ms: latencies[Math.floor(latencies.length * 0.5)],
      p95Ms: latencies[Math.floor(latencies.length * 0.95)], thousandQueriesMs } }));
    expect(thousandQueriesMs).toBeLessThan(10_000);
  }, 120_000);
});
