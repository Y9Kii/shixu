import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { cpSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { execFileSync } from "node:child_process";
import { buildCatalogModule } from "./build-local-food-catalog.mjs";

const fixture = () => ({
  version: "test-v1",
  entries: [{
    id: "usda:1", name: "苹果", aliases: ["苹果"],
    attributes: { category: "fruit", state: "raw", skin: "withSkin", edibleBasis: "edible" },
    basis: { amount: 100, unit: "g" },
    nutrients: { energy: 52, protein: 0.26, fat: 0.17, carbs: 13.81, fiber: 2.4 },
    portions: [], source: { name: "USDA", version: "test", url: "https://fdc.nal.usda.gov/" },
  }],
});
const parse = (module) => JSON.parse(module.slice(module.indexOf(" = ") + 3, module.lastIndexOf(" as const;")));

test("preserves unknown state without pretending it is raw or cooked", () => {
  const source = fixture();
  source.entries[0].attributes.state = "unknown";
  assert.equal(parse(buildCatalogModule(source)).entries[0].attributes.state, "unknown");
});

const fiberDerivation = () => ({ fiber: { method: "structuralZero", rule: "single-animal-ingredient-fiber-v1", sourceValue: null } });
test("preserves the approved structural fiber zero provenance", () => {
  const source = JSON.parse(readFileSync(new URL("../data/nutrition/local-food-catalog.v1.json", import.meta.url), "utf8"));
  const approved = parse(buildCatalogModule(source)).entries.filter(e => e.derivedNutrients);
  assert.equal(approved.length, 86);
  for (const entry of approved) {
    assert.deepEqual(entry.derivedNutrients, fiberDerivation());
    assert.equal(entry.nutrients.fiber, 0);
  }
  assert.equal(parse(buildCatalogModule(fixture())).entries[0].derivedNutrients, undefined);
});

for (const [name, mutate] of [
  ["unapproved ID", (e) => { e.id = "tfda:unapproved"; e.source.recordId = "unapproved"; }],
  ["unapproved digest", (e) => { e.source.snapshotDigest = "sha256:unapproved"; }],
  ["missing evidence", (e) => { e.source = { name: "official", version: "test", url: "https://example.com" }; }],
  ["missing description", (e) => { delete e.source.description; }],
  ["missing record ID", (e) => { delete e.source.recordId; }],
  ["unofficial source", (e) => { e.source.url = "https://example.com"; }],
  ["wrong source version", (e) => { e.source.version = "new snapshot"; }],
  ["breaded seasoned name", (e) => { e.name = "裹粉调味鸡肉"; }],
  ["added starch description", (e) => { e.source.description += ",添加淀粉"; }],
  ["breaded description", (e) => { e.source.description += ",裹粉"; }],
  ["seasoned description", (e) => { e.source.description += ",调味"; }],
  ["compound description", (e) => { e.source.description += ",雞肉與蔬菜複合"; }],
  ["seasoned alias", (e) => { e.aliases = [...e.aliases, "调味鸡肉"]; }],
  ["bone-in", (e) => { e.attributes.edibleBasis = "boneIn"; }],
  ["shell-on", (e) => { e.attributes.edibleBasis = "shellOn"; }],
  ["deep fried", (e) => { e.attributes.preparation = "deepFried"; }],
  ["other preparation", (e) => { e.attributes.preparation = "boiledSteamed"; }],
  ["cooked", (e) => { e.attributes.state = "cooked"; }],
  ["unknown state", (e) => { e.attributes.state = "unknown"; }],
  ["changed official nutrient", (e) => { e.nutrients.carbs += 1; }],
  ["changed basis", (e) => { e.basis.unit = "ml"; }],
]) test(`rejects unapproved structural zero: ${name}`, () => {
  const source = JSON.parse(readFileSync(new URL("../data/nutrition/local-food-catalog.v1.json", import.meta.url), "utf8"));
  const entry = source.entries.find(e => e.derivedNutrients);
  mutate(entry);
  assert.throws(() => buildCatalogModule({ ...source, entries: [entry] }), /本地食材目录不正确/);
});

for (const [name, mutate] of [
  ["nonzero fiber", (e) => { e.nutrients.fiber = 1; }],
  ["plant category", (e) => { e.attributes.category = "fruit"; }],
  ["dairy category", (e) => { e.attributes.category = "dairy"; }],
  ["other nutrient", (e) => { e.derivedNutrients.protein = e.derivedNutrients.fiber; }],
  ["wrong method", (e) => { e.derivedNutrients.fiber.method = "imputed"; }],
  ["wrong rule", (e) => { e.derivedNutrients.fiber.rule = "all-empty-values"; }],
  ["nonnull source value", (e) => { e.derivedNutrients.fiber.sourceValue = 0; }],
  ["missing source value", (e) => { delete e.derivedNutrients.fiber.sourceValue; }],
  ["empty derivation", (e) => { e.derivedNutrients = {}; }],
  ["null derivation", (e) => { e.derivedNutrients = null; }],
]) test(`rejects structural fiber zero with ${name}`, () => {
  const catalog = JSON.parse(readFileSync(new URL("../data/nutrition/local-food-catalog.v1.json", import.meta.url), "utf8"));
  const source = { ...catalog, entries: [catalog.entries.find(e => e.derivedNutrients)] };
  source.entries[0].attributes.category = "meat";
  source.entries[0].nutrients.fiber = 0;
  source.entries[0].derivedNutrients = fiberDerivation();
  mutate(source.entries[0]);
  assert.throws(() => buildCatalogModule(source), /本地食材目录不正确/);
});

test("catalog build is deterministic and rejects duplicate ids", () => {
  const source = fixture();
  assert.equal(buildCatalogModule(source), buildCatalogModule(structuredClone(source)));
  source.entries.push(structuredClone(source.entries[0]));
  assert.throws(() => buildCatalogModule(source), /目录ID重复/);
});

test("normalizes ordering without changing input and hashes the normalized source", () => {
  const source = fixture();
  source.entries[0].aliases = ["生苹果", "苹果", "生苹果"];
  source.entries.unshift({ ...structuredClone(source.entries[0]), id: "usda:2", name: "梨", aliases: ["梨"] });
  const original = structuredClone(source);
  const output = parse(buildCatalogModule(source));
  assert.deepEqual(source, original);
  assert.deepEqual(output.entries.map((entry) => entry.id), ["usda:1", "usda:2"]);
  assert.deepEqual(output.entries[0].aliases, ["苹果", "生苹果"]);
  const { sourceDigest, ...normalized } = output;
  assert.equal(sourceDigest, `sha256:${createHash("sha256").update(JSON.stringify(normalized)).digest("hex")}`);
  const reversedKeys = (value) => Array.isArray(value) ? value.map(reversedKeys) : value && typeof value === "object"
    ? Object.fromEntries(Object.entries(value).reverse().map(([key, item]) => [key, reversedKeys(item)])) : value;
  assert.equal(buildCatalogModule(source), buildCatalogModule(reversedKeys(source)));
});

for (const [name, breakContract] of [
  ["empty version", (s) => { s.version = " "; }],
  ["missing nutrient", (s) => { delete s.entries[0].nutrients.fiber; }],
  ["negative nutrient", (s) => { s.entries[0].nutrients.fat = -1; }],
  ["infinite nutrient", (s) => { s.entries[0].nutrients.energy = Infinity; }],
  ["wrong basis amount", (s) => { s.entries[0].basis.amount = 50; }],
  ["wrong basis unit", (s) => { s.entries[0].basis.unit = "cup"; }],
  ["inverted portion", (s) => { s.entries[0].portions = [{ unit: "piece", edibleGrams: { min: 2, max: 1 } }]; }],
  ["negative ratio", (s) => { s.entries[0].edibleRatio = { min: -1, max: 1 }; }],
  ["bone ratio above one", (s) => { s.entries[0].attributes.edibleBasis = "boneIn"; s.entries[0].edibleRatio = { min: 0, max: 1.1 }; }],
  ["alias colliding with standard name", (s) => { s.entries.push({ ...structuredClone(s.entries[0]), id: "other", name: "苹果", aliases: [] }); }],
]) test(`rejects ${name}`, () => {
  const source = fixture();
  breakContract(source);
  assert.throws(() => buildCatalogModule(source));
});

test("CLI produces the checked-in catalog and leaves an unchanged file untouched", () => {
  const output = new URL("../src/features/nutrition/data/localFoodCatalog.generated.ts", import.meta.url);
  const source = JSON.parse(readFileSync(new URL("../data/nutrition/local-food-catalog.v1.json", import.meta.url), "utf8"));
  execFileSync(process.execPath, [fileURLToPath(new URL("./build-local-food-catalog.mjs", import.meta.url))]);
  assert.equal(readFileSync(output, "utf8"), buildCatalogModule(source));
  const before = statSync(output).mtimeMs;
  execFileSync(process.execPath, [fileURLToPath(new URL("./build-local-food-catalog.mjs", import.meta.url))]);
  assert.equal(statSync(output).mtimeMs, before);
});

test("generated entries without legacy metadata compile and work through the compatibility adapter", () => {
  const directory = mkdtempSync(join(tmpdir(), "catalog-adapter-"));
  try {
    cpSync(new URL("../src/", import.meta.url), join(directory, "src"), { recursive: true });
    const data = join(directory, "src/features/nutrition/data");
    const source = JSON.parse(readFileSync(new URL("../data/nutrition/local-food-catalog.v1.json", import.meta.url), "utf8"));
    source.entries.push({ ...fixture().entries[0], name: "新条目苹果" });
    source.entries.push({ ...structuredClone(fixture().entries[0]), id: "test:ml", name: "毫升参考样例", aliases: [], basis: { amount: 100, unit: "ml" } });
    writeFileSync(join(data, "localFoodCatalog.generated.ts"), buildCatalogModule(source));
    writeFileSync(join(directory, "package.json"), JSON.stringify({ type: "module" }));
    writeFileSync(join(directory, "tsconfig.json"), JSON.stringify({
      compilerOptions: { strict: true, target: "es2023", module: "esnext", moduleResolution: "bundler", skipLibCheck: true, rootDir: "src", outDir: "out" },
      include: ["src/features/nutrition/domain/foodCatalog.ts"],
    }));
    const compilation = execFileSync(process.execPath, [fileURLToPath(new URL("../node_modules/typescript/bin/tsc", import.meta.url)), "-p", join(directory, "tsconfig.json")], { encoding: "utf8" });
    assert.equal(compilation, "");
    const moduleUrl = pathToFileURL(join(directory, "out/features/nutrition/domain/foodCatalog.js")).href;
    execFileSync(process.execPath, ["--input-type=module", "--eval", `
      import assert from 'node:assert/strict';
      import { registerHooks } from 'node:module';
      registerHooks({ resolve(specifier, context, nextResolve) {
        return nextResolve(specifier.startsWith('.') ? specifier + '.js' : specifier, context);
      }});
      const { foodCatalog, catalogEntryById } = await import(${JSON.stringify(moduleUrl)});
      const entry = foodCatalog.find(item => item.id === 'usda:1');
      assert.equal(entry.preparation, '新条目苹果');
      assert.equal(entry.defaultGramsPerUnit, null);
      assert.equal(entry.portionNote, '按实际可食部克重计算。');
      assert.deepEqual(entry.per100g, { energy: 52, protein: 0.26, fat: 0.17, carbs: 13.81, fiber: 2.4 });
      assert.equal(entry.per100g, catalogEntryById('usda:1').nutrients);
      assert.equal(foodCatalog.some(item => item.id === 'test:ml'), false);
      assert.equal(catalogEntryById('test:ml').basis.unit, 'ml');
      const old = foodCatalog.find(item => item.id === 'usda:173424');
      assert.equal(old.preparation, '全蛋，水煮至熟，可食部');
      assert.equal(old.defaultGramsPerUnit, 50);
      assert.equal(old.portionNote, '大号可食部约50g/个；须核对蛋的大小和实际可食重量。');
    `], { encoding: "utf8" });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
