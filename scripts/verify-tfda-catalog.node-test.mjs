import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";

test("records every deliberately excluded valid official alias with its evidence and reason", () => {
  const exclusionsUrl = new URL("../data/nutrition/tfda-alias-exclusions.v1.json", import.meta.url);
  assert.ok(existsSync(exclusionsUrl), "alias exclusions must be versioned");
  const exclusions = JSON.parse(readFileSync(exclusionsUrl, "utf8"));
  const evidence = JSON.parse(readFileSync(new URL("../data/nutrition/tfda-source-evidence.v1.json", import.meta.url), "utf8"));
  const source = JSON.parse(readFileSync(new URL("../data/nutrition/local-food-catalog.v1.json", import.meta.url), "utf8"));
  const required = [];
  for (const record of evidence.records) {
    const entry = source.entries.find(entry => entry.id === `tfda:${record.整合編號}`);
    for (const alias of (record.俗名 ?? "").split(/[,，]/u).map(value => value.trim()).filter(Boolean)) {
      if (alias === entry.name || entry.aliases.includes(alias)) continue;
      // Unbalanced comma fragments are not standalone official names.
      if ((alias.match(/[（(]/gu)?.length ?? 0) !== (alias.match(/[）)]/gu)?.length ?? 0)) continue;
      required.push(`${entry.id}:${alias}`);
    }
  }
  assert.deepEqual(exclusions.entries.map(item => `${item.id}:${item.alias}`).sort(), required.sort());
  for (const item of exclusions.entries) {
    const entry = source.entries.find(entry => entry.id === item.id);
    const record = evidence.records.find(record => record.整合編號 === item.id.slice(5));
    assert.ok(entry && record);
    assert.ok(!entry.aliases.includes(item.alias));
    assert.equal(item.officialAliases, record.俗名);
    assert.equal(item.sourceUrl, entry.source.url);
    assert.equal(item.snapshotSha256, evidence.snapshotSha256);
    assert.ok(item.reason.length > 10);
  }
});

test("preserves all sixteen existing entries, including their stable IDs and values", () => {
  const source = JSON.parse(readFileSync(new URL("../data/nutrition/local-food-catalog.v1.json", import.meta.url), "utf8"));
  const supplementalIds = new Set(["usda:174210", "usda:171474", "usda:171410", "usda:171016", "usda:172336", "usda:169230", "usda:169756"]);
  const existing = source.entries.filter(entry => !entry.id.startsWith("tfda:") && !supplementalIds.has(entry.id));
  assert.equal(existing.length, 16);
  assert.equal(createHash("sha256").update(JSON.stringify(existing)).digest("hex"), "ca3c9f7bb7b336700f06a59e53f65320bce57807e891caafb473b7a3c1e61740");
});

test("the supplemental raw foods and named oils preserve the verified USDA values per 100g", () => {
  const source = JSON.parse(readFileSync(new URL("../data/nutrition/local-food-catalog.v1.json", import.meta.url), "utf8"));
  const oil = { energy: 884, protein: 0, fat: 100, carbs: 0, fiber: 0 };
  const verified = [
    ["171474", "withSkin", { energy: 172, protein: 20.85, fat: 9.25, carbs: 0, fiber: 0 }],
    ["171410", "notApplicable", oil],
    ["171016", "notApplicable", oil],
    ["172336", "notApplicable", oil],
    ["169230", "skinless", { energy: 149, protein: 6.36, fat: 0.5, carbs: 33.06, fiber: 2.1 }],
    ["169756", "notApplicable", { energy: 365, protein: 7.13, fat: 0.66, carbs: 79.95, fiber: 1.3 }],
  ];
  for (const [id, skin, nutrients] of verified) {
    const entry = source.entries.find(value => value.id === `usda:${id}`);
    assert.equal(entry.source.recordId, id);
    assert.equal(entry.source.snapshotDigest, "sha256:b80817294b8850530aaedf2e515c02593b1824f763a0ff356e5c2081643e6fd0");
    assert.equal(entry.attributes.state, "raw");
    assert.equal(entry.attributes.edibleBasis, "edible");
    assert.equal(entry.attributes.skin, skin);
    assert.deepEqual(entry.basis, { amount: 100, unit: "g" });
    assert.deepEqual(entry.nutrients, nutrients);
  }
});

test("the supplemental shrimp entry preserves the verified USDA raw edible-basis values", () => {
  const source = JSON.parse(readFileSync(new URL("../data/nutrition/local-food-catalog.v1.json", import.meta.url), "utf8"));
  const entry = source.entries.find(value => value.id === 'usda:174210');
  assert.equal(entry.source.recordId, '174210');
  assert.match(entry.source.description, /mixed species, raw/);
  assert.match(entry.source.description, /assumed zero/);
  assert.equal(entry.attributes.state, 'raw');
  assert.equal(entry.attributes.edibleBasis, 'edible');
  assert.deepEqual(entry.basis, { amount: 100, unit: 'g' });
  assert.deepEqual(entry.nutrients, { energy: 71, protein: 13.61, fat: 1.01, carbs: 0.91, fiber: 0 });
});

test("every TFDA value and Chinese identity is traceable to the pinned official excerpt", () => {
  const evidenceUrl = new URL("../data/nutrition/tfda-source-evidence.v1.json", import.meta.url);
  assert.ok(existsSync(evidenceUrl), "official source evidence must accompany the catalog");
  const evidence = JSON.parse(readFileSync(evidenceUrl, "utf8"));
  const source = JSON.parse(readFileSync(new URL("../data/nutrition/local-food-catalog.v1.json", import.meta.url), "utf8"));
  const entries = source.entries.filter(entry => entry.id.startsWith("tfda:"));
  assert.ok(entries.length >= 284);
  assert.equal(evidence.snapshotSha256, "f85d7aaaca361fb0d3188e7d38918ac72030634145f9246a3472bbb2c58b1366");
  assert.deepEqual(entries.map(entry => entry.id.slice(5)).sort(), evidence.records.map(record => record.整合編號).sort());
  const sourceById = new Map(evidence.records.map(record => [record.整合編號, record]));
  const fields = { energy: ["熱量", "kcal"], protein: ["粗蛋白", "g"], fat: ["粗脂肪", "g"], carbs: ["總碳水化合物", "g"], fiber: ["膳食纖維", "g"] };
  for (const entry of entries) {
    const record = sourceById.get(entry.id.slice(5));
    assert.equal(entry.name, record.樣品名稱.trim());
    assert.equal(entry.source.recordId, record.整合編號);
    assert.equal(entry.source.description, record.內容物描述);
    assert.equal(entry.source.snapshotDigest, `sha256:${evidence.snapshotSha256}`);
    assert.equal(entry.source.url, "https://data.fda.gov.tw/data/opendata/export/20/json");
    assert.deepEqual(entry.basis, { amount: 100, unit: "g" });
    assert.ok(!entry.name.includes("平均"), `${entry.id}: averages cannot inflate the catalog`);
    const aliases = new Set((record.俗名 ?? "").split(/[,，]/u).map(value => value.trim()).filter(Boolean));
    assert.ok(entry.aliases.every(alias => aliases.has(alias)), `${entry.id}: invented Chinese alias`);
    for (const [key, [officialName, unit]] of Object.entries(fields)) {
      const row = record.analysis.find(row => row.分析項 === officialName);
      assert.ok(row, `${entry.id}: missing ${officialName}`);
      assert.equal(row.含量單位, unit);
      if (row.每100克含量 === null) {
        assert.equal(key, "fiber", `${entry.id}: only fiber can be derived`);
        assert.ok(["meat", "seafood", "egg"].includes(entry.attributes.category));
        assert.ok(["肉類", "魚貝類", "蛋類"].includes(record.食品分類));
        assert.match(record.內容物描述, /樣品狀態:生(?:[,;（(]|$)/u);
        assert.doesNotMatch(record.樣品名稱 + record.內容物描述, /調味|添加|澱粉|植物|裹粉|裹|醃|鹽|鹹|糖|魚漿|魚丸|肉丸|香腸|火腿|培根|滷|油炸|等/u);
        assert.deepEqual(entry.derivedNutrients, { fiber: { method: "structuralZero", rule: "single-animal-ingredient-fiber-v1", sourceValue: null } });
        assert.equal(entry.nutrients.fiber, 0);
      } else {
        assert.notEqual(String(row.每100克含量).trim(), "");
        assert.equal(entry.nutrients[key], Number(row.每100克含量), `${entry.id}: ${key} differs from source`);
        if (key === "fiber") assert.equal(entry.derivedNutrients, undefined, `${entry.id}: measured fiber must not be labelled derived`);
      }
    }
    const state = /樣品狀態:生(?:[,;（(]|$)/u.test(record.內容物描述) ? "raw"
      : /樣品狀態:熟(?:[,;（(]|$)/u.test(record.內容物描述) ? "cooked" : "unknown";
    assert.equal(entry.attributes.state, state, `${entry.id}: state is not documented`);
  }
});
