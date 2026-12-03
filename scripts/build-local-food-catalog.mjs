import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { hasApprovedStructuralFiberZero } from "../src/features/nutrition/domain/structuralFiberApproval.ts";

const coreKeys = ["energy", "protein", "fat", "carbs", "fiber"];
const validRange = (range) => range && Number.isFinite(range.min) && Number.isFinite(range.max) && range.min >= 0 && range.min <= range.max;
const nonempty = (value) => typeof value === "string" && value.trim().length > 0;
const canonicalize = (value) => Array.isArray(value) ? value.map(canonicalize)
  : value && typeof value === "object" ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonicalize(value[key])])) : value;

function normalizeAndValidate(source) {
  const reject = () => { throw new Error("本地食材目录不正确"); };
  if (!nonempty(source?.version) || !Array.isArray(source.entries)) reject();
  const ids = new Set();
  const names = new Map();
  for (const entry of source.entries) {
    if (!nonempty(entry?.id) || !nonempty(entry.name)) reject();
    if (ids.has(entry.id)) throw new Error(`目录ID重复: ${entry.id}`);
    ids.add(entry.id);
    const owners = names.get(entry.name) ?? new Set();
    owners.add(entry.id);
    names.set(entry.name, owners);
  }
  for (const entry of source.entries) {
    if (!Array.isArray(entry.aliases) || entry.aliases.some((alias) => !nonempty(alias) || [...(names.get(alias) ?? [])].some((id) => id !== entry.id))) reject();
    if (coreKeys.some((key) => !Number.isFinite(entry.nutrients?.[key]) || entry.nutrients[key] < 0)) reject();
    if (entry.basis?.amount !== 100 || !["g", "ml"].includes(entry.basis.unit)) reject();
    const attributes = entry.attributes;
    if (!attributes || !nonempty(attributes.category) || !["raw", "cooked", "unknown"].includes(attributes.state) ||
        !["withSkin", "skinless", "notApplicable", "unknown"].includes(attributes.skin) ||
        !["edible", "boneIn", "shellOn"].includes(attributes.edibleBasis) ||
        (attributes.preparation !== undefined && !["boiledSteamed", "roastedPanFried", "deepFried"].includes(attributes.preparation))) reject();
    if (entry.derivedNutrients !== undefined && !hasApprovedStructuralFiberZero(entry)) reject();
    if (!Array.isArray(entry.portions) || entry.portions.some((portion) => portion.unit !== "piece" || !validRange(portion.edibleGrams))) reject();
    if (entry.edibleRatio !== undefined && (!validRange(entry.edibleRatio) || (attributes.edibleBasis !== "edible" && entry.edibleRatio.max > 1))) reject();
    if (!entry.source || ["name", "version", "url"].some((key) => !nonempty(entry.source[key]))) reject();
  }
  const entries = source.entries.map((entry) => ({ ...entry, aliases: [...new Set(entry.aliases)].sort((a, b) => a.localeCompare(b, "zh-CN") || (a < b ? -1 : a > b ? 1 : 0)) }))
    .sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  return canonicalize({ version: source.version, entries });
}

export function buildCatalogModule(source) {
  const normalized = normalizeAndValidate(source);
  const digest = createHash("sha256").update(JSON.stringify(normalized)).digest("hex");
  return `export const localFoodCatalogSnapshot = ${JSON.stringify({ ...normalized, sourceDigest: `sha256:${digest}` }, null, 2)} as const;\n`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const source = JSON.parse(readFileSync(new URL("../data/nutrition/local-food-catalog.v1.json", import.meta.url), "utf8"));
  const output = fileURLToPath(new URL("../src/features/nutrition/data/localFoodCatalog.generated.ts", import.meta.url));
  const content = buildCatalogModule(source);
  if (!existsSync(output) || readFileSync(output, "utf8") !== content) {
    mkdirSync(dirname(output), { recursive: true });
    writeFileSync(output, content, "utf8");
  }
}
