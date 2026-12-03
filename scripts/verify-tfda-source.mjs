import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

// Optional maintainer audit against the original official download. The normal
// offline tests use the checked-in, verbatim excerpt and need no network access.
const input = process.argv[2];
assert.ok(input, "Usage: node scripts/verify-tfda-source.mjs path/to/20_5.json");
const raw = readFileSync(input);
const evidence = JSON.parse(readFileSync(new URL("../data/nutrition/tfda-source-evidence.v1.json", import.meta.url), "utf8"));
assert.equal(createHash("sha256").update(raw).digest("hex"), evidence.snapshotSha256, "official snapshot hash differs");
const selected = new Map(evidence.records.map(record => [record.整合編號, record]));
const seen = new Set();
let analyses = 0;
for (const row of JSON.parse(raw.toString("utf8").replace(/^\uFEFF/, ""))) {
  const record = selected.get(row.整合編號);
  if (!record) continue;
  for (const key of ["整合編號", "食品分類", "樣品名稱", "俗名", "樣品英文名稱", "內容物描述"]) {
    assert.equal(record[key], row[key], `${row.整合編號}: changed source field ${key}`);
  }
  const analysis = record.analysis.find(analysis => analysis.分析項 === row.分析項);
  if (!analysis) continue;
  const key = `${row.整合編號}:${row.分析項}`;
  assert.ok(!seen.has(key), `duplicate source analysis ${key}`);
  seen.add(key);
  assert.deepEqual(analysis, { 分析項: row.分析項, 含量單位: row.含量單位, 每100克含量: row.每100克含量 });
  analyses += 1;
}
assert.equal(analyses, evidence.records.length * 5);
console.log(`Verified ${evidence.records.length} official records and ${analyses} original core analyses; SHA-256 ${evidence.snapshotSha256}`);
