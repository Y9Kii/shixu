import { describe, expect, it } from "vitest";
import { localFoodCatalogSnapshot } from "../data/localFoodCatalog.generated";
import { findCatalogEntry, validateLocalFoodCatalog, type LocalFoodCatalogSnapshot } from "./localFoodKnowledge";

const valid: LocalFoodCatalogSnapshot = {
  version: "test-v1",
  sourceDigest: "sha256:test",
  entries: [{
    id: "usda:test-apple",
    name: "苹果（带皮，生，可食部）",
    aliases: ["苹果"],
    attributes: { category: "fruit", state: "raw", skin: "withSkin", edibleBasis: "edible" },
    basis: { amount: 100, unit: "g" },
    nutrients: { energy: 52, protein: 0.26, fat: 0.17, carbs: 13.81, fiber: 2.4 },
    portions: [],
    source: { name: "USDA FoodData Central", version: "test", url: "https://fdc.nal.usda.gov/" },
  }],
};

describe("local food catalog contract", () => {
  it("contains the bounded v0.2 foundation catalog", () => {
    const entries = localFoodCatalogSnapshot.entries;
    expect(entries.length).toBeGreaterThanOrEqual(300);
    expect(entries.length).toBeLessThanOrEqual(500);
    const counts = entries.reduce<Record<string, number>>((totals, entry) => {
      totals[entry.attributes.category] = (totals[entry.attributes.category] ?? 0) + 1;
      return totals;
    }, {});
    expect(counts.staple ?? 0).toBeGreaterThanOrEqual(40);
    expect(counts.vegetable ?? 0).toBeGreaterThanOrEqual(60);
    expect(counts.fruit ?? 0).toBeGreaterThanOrEqual(40);
    expect((counts.meat ?? 0) + (counts.seafood ?? 0) + (counts.egg ?? 0)).toBeGreaterThanOrEqual(70);
    expect(counts.legumeNut ?? 0).toBeGreaterThanOrEqual(30);
    expect((counts.dairy ?? 0) + (counts.beverage ?? 0)).toBeGreaterThanOrEqual(25);
    expect(counts.oilCondiment ?? 0).toBeGreaterThanOrEqual(20);
  });

  it("accepts a complete, versioned entry", () => {
    expect(() => validateLocalFoodCatalog(valid)).not.toThrow();
  });

  it("accepts an honestly unknown catalog state", () => {
    const snapshot = structuredClone(valid);
    Object.assign(snapshot.entries[0].attributes, { state: "unknown" });
    expect(() => validateLocalFoodCatalog(snapshot)).not.toThrow();
  });

  it("accepts all 86 approved structural zeros and ordinary official measured zeros", () => {
    expect(localFoodCatalogSnapshot.entries.filter(e => "derivedNutrients" in e)).toHaveLength(86);
    expect(() => validateLocalFoodCatalog(localFoodCatalogSnapshot)).not.toThrow();
    const measured = structuredClone(valid);
    measured.entries[0].nutrients.fiber = 0;
    expect(() => validateLocalFoodCatalog(measured)).not.toThrow();
  });

  it.each([
    ["unapproved ID", (e: LocalFoodCatalogSnapshot["entries"][number]) => { e.id = "tfda:unapproved"; e.source.recordId = "unapproved"; }],
    ["unapproved digest", (e: LocalFoodCatalogSnapshot["entries"][number]) => { e.source.snapshotDigest = "sha256:unapproved"; }],
    ["missing evidence", (e: LocalFoodCatalogSnapshot["entries"][number]) => { e.source = { name: "official", version: "test", url: "https://example.com" }; }],
    ["missing description", (e: LocalFoodCatalogSnapshot["entries"][number]) => { delete e.source.description; }],
    ["missing record ID", (e: LocalFoodCatalogSnapshot["entries"][number]) => { delete e.source.recordId; }],
    ["unofficial source", (e: LocalFoodCatalogSnapshot["entries"][number]) => { e.source.url = "https://example.com"; }],
    ["wrong source version", (e: LocalFoodCatalogSnapshot["entries"][number]) => { e.source.version = "new snapshot"; }],
    ["breaded seasoned name", (e: LocalFoodCatalogSnapshot["entries"][number]) => { e.name = "裹粉调味鸡肉"; }],
    ["added starch description", (e: LocalFoodCatalogSnapshot["entries"][number]) => { e.source.description += ",添加淀粉"; }],
    ["breaded description", (e: LocalFoodCatalogSnapshot["entries"][number]) => { e.source.description += ",裹粉"; }],
    ["seasoned description", (e: LocalFoodCatalogSnapshot["entries"][number]) => { e.source.description += ",调味"; }],
    ["compound description", (e: LocalFoodCatalogSnapshot["entries"][number]) => { e.source.description += ",雞肉與蔬菜複合"; }],
    ["seasoned alias", (e: LocalFoodCatalogSnapshot["entries"][number]) => { e.aliases = [...e.aliases, "调味鸡肉"]; }],
    ["bone-in", (e: LocalFoodCatalogSnapshot["entries"][number]) => { e.attributes.edibleBasis = "boneIn"; }],
    ["shell-on", (e: LocalFoodCatalogSnapshot["entries"][number]) => { e.attributes.edibleBasis = "shellOn"; }],
    ["deep fried", (e: LocalFoodCatalogSnapshot["entries"][number]) => { e.attributes.preparation = "deepFried"; }],
    ["other preparation", (e: LocalFoodCatalogSnapshot["entries"][number]) => { e.attributes.preparation = "boiledSteamed"; }],
    ["cooked", (e: LocalFoodCatalogSnapshot["entries"][number]) => { e.attributes.state = "cooked"; }],
    ["unknown state", (e: LocalFoodCatalogSnapshot["entries"][number]) => { e.attributes.state = "unknown"; }],
    ["changed official nutrient", (e: LocalFoodCatalogSnapshot["entries"][number]) => { e.nutrients.carbs += 1; }],
    ["changed basis", (e: LocalFoodCatalogSnapshot["entries"][number]) => { e.basis.unit = "ml"; }],
  ])("rejects unapproved structural zero: %s", (_name, mutate) => {
    const entry: LocalFoodCatalogSnapshot["entries"][number] = structuredClone(localFoodCatalogSnapshot.entries.find(e => "derivedNutrients" in e)!);
    mutate(entry);
    expect(() => validateLocalFoodCatalog({ ...valid, entries: [entry] })).toThrow("本地食材目录不正确");
  });

  it.each([
    ["nonzero value", { fiber: { method: "structuralZero", rule: "single-animal-ingredient-fiber-v1", sourceValue: null } }, "meat", 1],
    ["nonanimal category", { fiber: { method: "structuralZero", rule: "single-animal-ingredient-fiber-v1", sourceValue: null } }, "fruit", 0],
    ["dairy category", { fiber: { method: "structuralZero", rule: "single-animal-ingredient-fiber-v1", sourceValue: null } }, "dairy", 0],
    ["another nutrient", { protein: { method: "structuralZero", rule: "single-animal-ingredient-fiber-v1", sourceValue: null } }, "meat", 0],
    ["unknown method", { fiber: { method: "imputed", rule: "single-animal-ingredient-fiber-v1", sourceValue: null } }, "meat", 0],
    ["unknown rule", { fiber: { method: "structuralZero", rule: "all-empty-values", sourceValue: null } }, "meat", 0],
    ["measured source value", { fiber: { method: "structuralZero", rule: "single-animal-ingredient-fiber-v1", sourceValue: 0 } }, "meat", 0],
    ["missing source value", { fiber: { method: "structuralZero", rule: "single-animal-ingredient-fiber-v1" } }, "meat", 0],
    ["empty derivation", {}, "meat", 0],
    ["null derivation", null, "meat", 0],
  ])("rejects structural zero metadata with %s", (_name, derivedNutrients, category, fiber) => {
    const snapshot: LocalFoodCatalogSnapshot = { ...valid, entries: [
      structuredClone(localFoodCatalogSnapshot.entries.find(e => "derivedNutrients" in e)!),
    ] };
    Object.assign(snapshot.entries[0].attributes, { category });
    Object.assign(snapshot.entries[0].nutrients, { fiber });
    Object.assign(snapshot.entries[0], { derivedNutrients });
    expect(() => validateLocalFoodCatalog(snapshot)).toThrow("本地食材目录不正确");
  });

  it("rejects a missing core nutrient and an inverted range", () => {
    const broken = structuredClone(valid);
    delete (broken.entries[0].nutrients as Partial<LocalFoodCatalogSnapshot["entries"][number]["nutrients"]>).fiber;
    broken.entries[0].edibleRatio = { min: 0.8, max: 0.5 };
    expect(() => validateLocalFoodCatalog(broken)).toThrow("本地食材目录不正确");
  });

  it.each([
    ["empty version", (s: LocalFoodCatalogSnapshot) => { s.version = " "; }],
    ["duplicate ID", (s: LocalFoodCatalogSnapshot) => { s.entries = [...s.entries, structuredClone(s.entries[0])]; }],
    ["alias colliding with another standard name", (s: LocalFoodCatalogSnapshot) => { s.entries = [...s.entries, { ...structuredClone(s.entries[0]), id: "other", name: "苹果" }]; }],
    ["missing nutrient", (s: LocalFoodCatalogSnapshot) => { delete (s.entries[0].nutrients as Partial<LocalFoodCatalogSnapshot["entries"][number]["nutrients"]>).fiber; }],
    ["negative nutrient", (s: LocalFoodCatalogSnapshot) => { s.entries[0].nutrients.fat = -1; }],
    ["infinite nutrient", (s: LocalFoodCatalogSnapshot) => { s.entries[0].nutrients.energy = Infinity; }],
    ["NaN nutrient", (s: LocalFoodCatalogSnapshot) => { s.entries[0].nutrients.carbs = NaN; }],
    ["wrong basis", (s: LocalFoodCatalogSnapshot) => { Object.assign(s.entries[0].basis, { amount: 50 }); }],
    ["invalid state", (s: LocalFoodCatalogSnapshot) => { Object.assign(s.entries[0].attributes, { state: "ready" }); }],
    ["inverted ratio", (s: LocalFoodCatalogSnapshot) => { s.entries[0].edibleRatio = { min: 0.8, max: 0.5 }; }],
    ["negative portion", (s: LocalFoodCatalogSnapshot) => { s.entries[0].portions = [{ unit: "piece", edibleGrams: { min: -1, max: 10 } }]; }],
    ["nonfinite range", (s: LocalFoodCatalogSnapshot) => { s.entries[0].edibleRatio = { min: 0, max: Infinity }; }],
    ["bone ratio above one", (s: LocalFoodCatalogSnapshot) => { s.entries[0].attributes.edibleBasis = "boneIn"; s.entries[0].edibleRatio = { min: 0, max: 1.1 }; }],
    ["shell ratio above one", (s: LocalFoodCatalogSnapshot) => { s.entries[0].attributes.edibleBasis = "shellOn"; s.entries[0].edibleRatio = { min: 0, max: 1.1 }; }],
  ])("rejects %s", (_name, breakContract) => {
    const broken = structuredClone(valid);
    breakContract(broken);
    expect(() => validateLocalFoodCatalog(broken)).toThrow("本地食材目录不正确");
  });

  it("accepts inclusive ranges, ml basis, and its own standard name as an alias", () => {
    const snapshot = structuredClone(valid);
    const entry = snapshot.entries[0];
    entry.aliases = [entry.name];
    entry.basis.unit = "ml";
    entry.attributes.edibleBasis = "shellOn";
    entry.edibleRatio = { min: 0, max: 1 };
    entry.portions = [{ unit: "piece", edibleGrams: { min: 10, max: 10 } }];
    expect(() => validateLocalFoodCatalog(snapshot)).not.toThrow();
  });

  it("finds an entry by stable ID and returns undefined for an absent ID", () => {
    expect(findCatalogEntry(valid, "usda:test-apple")).toBe(valid.entries[0]);
    expect(findCatalogEntry(valid, "missing")).toBeUndefined();
  });
});
