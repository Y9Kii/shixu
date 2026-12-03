import { describe, expect, it, vi } from "vitest";
import { newFact } from "./defaults";
import { newFoodItem, type FoodItem, type FoodReference, type FoodUnit } from "./food";
import { localFoodCatalogSnapshot } from "./foodCatalog";
import { isLocalFoodMatchEvidence, type LocalFoodMatchAnswer } from "./localFoodMatchEvidence";
import { buildLocalFoodMatchPresentation } from "./localFoodMatchPresentation";
import type { LocalFoodEntry } from "./localFoodKnowledge";
import { newRecipe } from "./recipe";

vi.mock("../data/localFoodCatalog.generated", async importOriginal => {
  const { localFoodCatalogSnapshot: catalog } = await importOriginal<{
    localFoodCatalogSnapshot: typeof localFoodCatalogSnapshot;
  }>();
  // The bundled catalog has no volume or gross-weight rows. Add immutable rows
  // to exercise their adapter paths through the real matcher and range calculator.
  const wing: LocalFoodEntry = Object.freeze({
    id: "fixture:wing",
    name: "fixturewing",
    aliases: Object.freeze(["fixturemixed"]),
    attributes: Object.freeze({ category: "fixture", state: "raw", skin: "withSkin", edibleBasis: "boneIn" } as const),
    basis: Object.freeze({ amount: 100, unit: "g" } as const),
    nutrients: Object.freeze({ energy: 200, protein: 20, fat: 10, carbs: 0, fiber: 0 }),
    portions: Object.freeze([Object.freeze({ unit: "piece", edibleGrams: Object.freeze({ min: 15, max: 25 }) } as const)]),
    edibleRatio: Object.freeze({ min: 0.5, max: 0.75 }),
    source: Object.freeze({ name: "Fixture", version: "1", url: "https://example.com" }),
  });
  const edible = Object.freeze({ ...wing.attributes, edibleBasis: "edible" } as const);
  const volume: LocalFoodEntry = Object.freeze({
    ...wing,
    id: "fixture:liquid",
    name: "fixtureliquid",
    attributes: edible,
    aliases: [],
    basis: Object.freeze({ amount: 100, unit: "ml" } as const),
    portions: [],
    edibleRatio: undefined,
  });
  const boneless: LocalFoodEntry = Object.freeze({
    ...wing,
    id: "fixture:boneless",
    name: "fixtureboneless",
    aliases: Object.freeze([...wing.aliases, "fixtureprotein"]),
    attributes: edible,
    edibleRatio: undefined,
  });
  const higherProtein: LocalFoodEntry = Object.freeze({
    ...boneless,
    id: "fixture:higher-protein",
    name: "fixturehigherprotein",
    aliases: Object.freeze(["fixtureprotein"]),
    nutrients: Object.freeze({ ...boneless.nutrients, protein: 25 }),
  });
  const corrupt: LocalFoodEntry = Object.freeze({
    ...boneless,
    id: "fixture:corrupt",
    name: "fixturecorrupt",
    aliases: [],
    nutrients: Object.freeze({ ...boneless.nutrients, energy: -1 }),
  });
  return {
    localFoodCatalogSnapshot: Object.freeze({
      ...catalog,
      entries: Object.freeze([...catalog.entries, wing, volume, boneless, higherProtein, corrupt]),
    }),
  };
});

function food(name: string, amount: number | null, unit: FoodUnit = "g"): FoodItem {
  const item = newFoodItem(name, "food-fixture");
  item.quantity = { amount, unit };
  return item;
}

const leanAnswer = { facet: "cut", value: "tenderloinLeanOnly" } as const;

describe("local food match presentation", () => {
  it("returns a point range and automatic reference for 200g apple", () => {
    const result = buildLocalFoodMatchPresentation(food("苹果", 200), []);

    expect(result).toMatchObject({
      status: "ready",
      exact: true,
      confidence: "high",
      candidateNames: ["苹果（带皮，生，可食部）"],
      clarification: null,
      evidence: null,
      reference: { catalogId: "usda:171688", matchMethod: "alias", catalogSnapshot: localFoodCatalogSnapshot.version },
    });
    if (result.status !== "ready") throw new Error("expected ready");
    expect(result.range.energy).toMatchObject({ min: 104, max: 104 });
    expect(JSON.stringify(result)).not.toContain("retrievalScore");
  });

  it("narrows the pork tenderloin range after a cut answer and retains its evidence", () => {
    const initial = buildLocalFoodMatchPresentation(food("猪里脊", 100), []);
    expect(initial).toMatchObject({ status: "ready", exact: false, reference: null });
    if (initial.status !== "ready") throw new Error("expected ready");
    expect(initial.range.energy).toMatchObject({ min: 109, max: 120 });
    expect(initial.clarification?.facet).toBe("cut");
    expect(initial.evidence).toMatchObject({ candidateIds: ["usda:168249", "usda:168312"], answers: [] });

    const narrowed = buildLocalFoodMatchPresentation(food("猪里脊", 100), [leanAnswer]);
    expect(narrowed).toMatchObject({
      status: "ready",
      exact: true,
      reference: { catalogId: "usda:168249", matchMethod: "manual", preparationConfirmed: true, portionConfirmed: true },
    });
    if (narrowed.status !== "ready") throw new Error("expected ready");
    expect(narrowed.range.energy).toMatchObject({ min: 109, max: 109 });
    expect(narrowed.evidence?.answers).toEqual([leanAnswer]);
    expect(isLocalFoodMatchEvidence(narrowed.evidence)).toBe(true);
  });

  it.each([
    ["苹果", null, "g", "missingQuantity"],
    ["苹果", -1, "g", "missingQuantity"],
    ["苹果", NaN, "g", "missingQuantity"],
    ["苹果", Infinity, "g", "missingQuantity"],
    ["苹果", 100, "serving", "unsupportedUnit"],
    ["苹果", 100, "package", "unsupportedUnit"],
    ["苹果", 100, "ml", "incompatibleDimension"],
    ["苹果", 0, "piece", "missingConversion"],
    ["未收录食物xyz", 100, "g", "noCandidates"],
    ["番茄炒蛋", 100, "g", "notSingleIngredient"],
  ] as const)("returns a finite reason for %s, %s %s", (name, amount, unit, reason) => {
    expect(buildLocalFoodMatchPresentation(food(name, amount, unit), [])).toMatchObject({
      status: "unavailable",
      reason,
    });
  });

  it("honors an explicit zero quantity when the dimension is known", () => {
    const result = buildLocalFoodMatchPresentation(food("苹果", 0), []);
    expect(result).toMatchObject({ status: "ready", exact: true, range: { energy: { min: 0, max: 0 } } });
  });

  it("supersedes local matching for packaging before quantity validation", () => {
    const packaged = food("苹果", null);
    packaged.label = { entryMode: "package", basis: { kind: "per100g" }, nutrients: {} };
    expect(buildLocalFoodMatchPresentation(packaged, [])).toEqual({
      status: "superseded",
      reason: "explicitNutrition",
      answers: [],
    });
  });

  it("supersedes local matching for an explicit label or a manual value of zero", () => {
    const labelled = food("苹果", 100);
    labelled.label = {
      basis: { kind: "per100g" },
      nutrients: { energy: { ...newFact("energy"), value: 60, source: "label" } },
    };
    const manual = food("苹果", 100);
    manual.manual.energy = { ...newFact("energy"), value: 0, source: "manual" };

    expect(buildLocalFoodMatchPresentation(labelled, []).status).toBe("superseded");
    expect(buildLocalFoodMatchPresentation(manual, []).status).toBe("superseded");
  });

  it("keeps matching when explicit fields are unknown or a non-package label is an estimate", () => {
    const item = food("苹果", 100);
    item.manual.energy = { ...newFact("energy"), source: "manual" };
    item.label = {
      basis: { kind: "per100g" },
      nutrients: { energy: { ...newFact("energy"), value: 60, source: "estimate" } },
    };
    expect(buildLocalFoodMatchPresentation(item, []).status).toBe("ready");
  });

  it("keeps the first answer per facet and stops after two distinct answers including unsure", () => {
    const firstTwo: readonly LocalFoodMatchAnswer[] = [
      { facet: "species", value: "unsure" },
      { facet: "cut", value: "unsure" },
    ];
    const answers = Object.freeze([
      Object.freeze(firstTwo[0]),
      Object.freeze({ facet: "species", value: "pork" } as const),
      Object.freeze(firstTwo[1]),
      Object.freeze({ facet: "state", value: "cooked" } as const),
    ]);
    const result = buildLocalFoodMatchPresentation(food("肉", 100), answers);

    expect(result).toEqual(buildLocalFoodMatchPresentation(food("肉", 100), firstTwo));
    expect(result).toMatchObject({ status: "ready", answers: firstTwo, clarification: null, reference: null });
    if (result.status !== "ready") throw new Error("expected ready");
    expect(result.candidateNames).toHaveLength(3);
    expect(result.evidence?.answers).toEqual(firstTwo);
    expect(answers).toHaveLength(4);
  });

  it("keeps a user-confirmed piece conversion even when the current name would match another entry", () => {
    const reference: FoodReference = Object.freeze({
      catalogId: "usda:173424",
      preparationConfirmed: true,
      portionConfirmed: true,
      gramsPerUnit: 40,
      matchMethod: "manual",
    });
    const item = Object.freeze({ ...food("苹果", 2, "piece"), reference });

    const result = buildLocalFoodMatchPresentation(item, []);
    expect(result).toMatchObject({
      status: "ready",
      exact: true,
      range: { energy: { min: 124, max: 124 } },
      clarification: null,
      evidence: null,
    });
    if (result.status !== "ready") throw new Error("expected ready");
    expect(result.reference).toBe(reference);
  });

  it("refreshes the range and quantity of saved evidence while retaining its answers", () => {
    const initial = buildLocalFoodMatchPresentation(food("猪里脊", 100), [leanAnswer]);
    if (initial.status !== "ready" || !initial.evidence || !initial.reference)
      throw new Error("expected a narrowed match");
    const savedEvidence = Object.freeze({ ...initial.evidence, catalogSnapshot: "previous-snapshot" });
    const item = Object.freeze({
      ...food("猪里脊", 200),
      reference: initial.reference,
      localFoodMatch: savedEvidence,
    });

    const refreshed = buildLocalFoodMatchPresentation(item, []);
    expect(refreshed).toMatchObject({
      status: "ready",
      clarification: null,
      answers: [leanAnswer],
      reference: initial.reference,
      evidence: {
        catalogSnapshot: localFoodCatalogSnapshot.version,
        answers: [leanAnswer],
        candidateIds: ["usda:168249"],
        quantity: { amount: 200, unit: "g", basis: "edible" },
        range: { energy: { min: 218, max: 218 } },
      },
    });
    expect(item.localFoodMatch.quantity.amount).toBe(100);
    expect(item.localFoodMatch.range.energy.min).toBe(109);
  });

  it("falls back to name matching when the saved catalog ID is unavailable", () => {
    const item = food("苹果", 100);
    item.reference = { catalogId: "old:missing", preparationConfirmed: true, portionConfirmed: true, gramsPerUnit: null };
    expect(buildLocalFoodMatchPresentation(item, [])).toMatchObject({
      status: "ready",
      reference: { catalogId: "usda:171688" },
    });
  });

  it("rejects a recipe even if its title is an exact catalog name", () => {
    expect(buildLocalFoodMatchPresentation({ ...food("苹果", 100), recipe: newRecipe() }, [])).toMatchObject({
      status: "unavailable",
      reason: "notSingleIngredient",
    });
  });

  it("promotes a narrowed piece match with a deterministic catalog portion", () => {
    const result = buildLocalFoodMatchPresentation(food("鸡蛋", 2, "piece"), [{ facet: "state", value: "cooked" }]);
    expect(result).toMatchObject({
      status: "ready",
      exact: true,
      range: { energy: { min: 155, max: 155 } },
      reference: { catalogId: "usda:173424", matchMethod: "manual", gramsPerUnit: 50, portionConfirmed: true },
      evidence: { quantity: { amount: 2, unit: "piece", basis: "edible" } },
    });
  });

  it("uses gross ratios for a bone-in entry and preserves interval width at high confidence", () => {
    const result = buildLocalFoodMatchPresentation(food("fixturewing", 100), []);
    expect(result).toMatchObject({
      status: "ready",
      confidence: "high",
      exact: false,
      range: { energy: { min: 100, max: 150 } },
      reference: { catalogId: "fixture:wing", matchMethod: "canonical", portionConfirmed: false },
      evidence: null,
    });
  });

  it("keeps the range inexact when energy is fixed but protein varies", () => {
    const result = buildLocalFoodMatchPresentation(food("fixtureprotein", 100), []);
    expect(result).toMatchObject({
      status: "ready",
      exact: false,
      range: {
        energy: { min: 200, max: 200 },
        protein: { min: 20, max: 25 },
      },
    });
  });

  it("does not apply the gross ratio again to a catalog piece portion", () => {
    const result = buildLocalFoodMatchPresentation(food("fixturemixed", 8, "piece"), [{ facet: "edibleBasis", value: "boneIn" }]);
    expect(result).toMatchObject({
      status: "ready",
      exact: false,
      range: { energy: { min: 240, max: 400 } },
      reference: null,
      evidence: { candidateIds: ["fixture:wing"] },
    });
  });

  it("rejects grams with mixed edible and gross candidate meanings", () => {
    expect(buildLocalFoodMatchPresentation(food("fixturemixed", 100), [])).toMatchObject({
      status: "unavailable",
      reason: "missingConversion",
    });
  });

  it("supports a liquid when the catalog and intake are both measured in milliliters", () => {
    expect(buildLocalFoodMatchPresentation(food("fixtureliquid", 50, "ml"), [])).toMatchObject({
      status: "ready",
      exact: true,
      range: { energy: { min: 100, max: 100 } },
    });
  });

  it("rethrows an unexpected range failure caused by an invalid nutrient record", () => {
    expect(() => buildLocalFoodMatchPresentation(food("fixturecorrupt", 100), [])).toThrow("数值必须为有限非负数");
  });
});
