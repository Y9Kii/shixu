import { localFoodCatalogSnapshot } from "../data/localFoodCatalog.generated";
import type { FoodAttributes, FoodFacet, LocalFoodEntry } from "./localFoodKnowledge";

export interface FoodQuery {
  raw: string;
  normalizedName: string;
  attributes: Partial<FoodAttributes>;
  explicitFacets: readonly FoodFacet[];
}

function normalizeFoodName(rawName: string): string {
  return rawName.normalize("NFKC").replace(/[\s\p{P}\p{S}]/gu, "");
}

function has(text: string, ...terms: string[]): boolean {
  return terms.some((term) => text.includes(term));
}

// An admitted name is one identity token. Its interior characters are not
// independent animal/cut words (牛奶, 墨魚, 里肌小排). Shared names retain only
// facets agreed by every corresponding record; missing facets stay unknown.
const identityEntries = new Map<string, LocalFoodEntry[]>();
for (const entry of localFoodCatalogSnapshot.entries) {
  for (const name of [entry.name, ...entry.aliases]) {
    const token = normalizeFoodName(name);
    const entries = identityEntries.get(token) ?? [];
    if (!entries.includes(entry)) entries.push(entry);
    identityEntries.set(token, entries);
  }
}
const identityTokens = [...identityEntries.keys()].filter(token => token.length > 1)
  .sort((a, b) => b.length - a.length || (a < b ? -1 : a > b ? 1 : 0));

function applyIdentity(name: string, attributes: Partial<FoodAttributes>): string {
  const token = identityTokens.find(token => name.includes(token));
  if (!token) return name;
  const entries = identityEntries.get(token)!;
  for (const facet of ["species", "cut"] as const) {
    const values = entries.map(entry => {
      const value = entry.attributes[facet];
      return facet === "cut" && value?.startsWith("tenderloin") ? "tenderloin" : value;
    });
    if (values[0] && values.every(value => value === values[0])) attributes[facet] = values[0];
  }
  if (entries.every(entry => entry.attributes.category === "egg")) attributes.category = "egg";
  // Leave external qualifiers available to the existing conflict rules.
  return name.replace(token, "");
}

function applySpecies(name: string, attributes: Partial<FoodAttributes>, facets: FoodFacet[]): void {
  if (has(name, "猪", "豚")) attributes.species = "pork";
  else if (has(name, "鸡", "雞")) attributes.species = "chicken";
  else if (has(name.replaceAll("牛蒡", ""), "牛")) attributes.species = "beef";
  else if (has(name, "羊")) attributes.species = "lamb";
  else if (has(name, "鸭", "鴨")) attributes.species = "duck";
  else if (has(name.replace(/章[魚鱼]|[鮑鲍][魚鱼]/g, ""), "鱼", "魚")) attributes.species = "fish";
  else if (has(name, "翅中", "中翅", "鸡胸", "雞胸", "鸡腿", "雞腿", "鸡翅", "雞翅")) attributes.species = "chicken";
  if (attributes.species) facets.push("species");
}

function applyCut(name: string, attributes: Partial<FoodAttributes>, facets: FoodFacet[]): void {
  const cuts: [string[], string][] = [
    [["里脊", "里肌"], "tenderloin"], [["胸肉", "鸡胸", "雞胸"], "breast"],
    [["翅中", "中翅"], "midWing"], [["鸡腿", "雞腿", "腿肉"], "leg"],
    [["鸡翅", "雞翅"], "wing"], [["腿"], "leg"],
  ];
  const found = cuts.find(([terms]) => has(name, ...terms));
  if (found) attributes.cut = found[1];
  if (attributes.cut) facets.push("cut");
}

function applyState(name: string, rawName: string, attributes: Partial<FoodAttributes>, facets: FoodFacet[]): void {
  // These are food identity words, not a leading 生 modifier. 成熟 describes
  // maturity (including the official crab alias), not heat preparation.
  const stateText = name.replace(/花生|生菜|生姜|生薑|生抽|生瓜|成熟/gu, "");
  if (has(stateText, "未熟", "生的", "生肉", "生原料", "生重") ||
      /^(?:(?:去皮|无皮|無皮|带皮|帶皮|有皮|去骨|无骨|無骨|带骨|帶骨))*生/u.test(stateText) ||
      /[（(]生[）)]/u.test(rawName)) {
    attributes.state = "raw"; facets.push("state");
  } else if (has(stateText, "熟", "煮熟", "蒸熟", "烤熟")) {
    attributes.state = "cooked"; facets.push("state");
  } else if (attributes.species) attributes.state = "raw";
}

function applySkin(name: string, attributes: Partial<FoodAttributes>, facets: FoodFacet[]): void {
  if (has(name, "去皮", "无皮", "無皮")) {
    attributes.skin = "skinless"; facets.push("skin");
  } else if (has(name, "带皮", "帶皮", "有皮")) {
    attributes.skin = "withSkin"; facets.push("skin");
  }
}

function applyEdibleBasis(name: string, attributes: Partial<FoodAttributes>, facets: FoodFacet[]): void {
  if (has(name, "带骨", "帶骨", "骨头", "骨頭")) {
    attributes.edibleBasis = "boneIn"; facets.push("edibleBasis");
  } else if (has(name, "去骨", "无骨", "無骨")) {
    attributes.edibleBasis = "edible"; facets.push("edibleBasis");
  } else if (attributes.species) attributes.edibleBasis = "edible";
}

export function parseFoodQuery(rawName: string): FoodQuery {
  const normalizedName = normalizeFoodName(rawName);
  const attributes: Partial<FoodAttributes> = {};
  const explicitFacets: FoodFacet[] = [];
  let modifiers = applyIdentity(normalizedName, attributes);
  const identityName = normalizeFoodName(rawName.normalize("NFKC").replace(/\([^)]*\)/g, ""));
  if (/^(?:水煮|生|熟)?(?:土|烏骨|乌骨)?(?:鸡|雞|鸭|鴨|鹅|鵝|鵪鶉|鹌鹑|鸽|鴿)?(?:全)?蛋(?:白|黄|黃)?$/.test(identityName)) {
    attributes.category = "egg";
    // A complete egg identity does not name a meat ingredient. A separate
    // external ingredient such as 鸡蛋牛肉 still reaches species parsing.
    modifiers = "";
  }
  if (attributes.category === "egg") explicitFacets.push("category");
  // These identity words must remain atomic even when no samples are installed.
  applySpecies(modifiers.replace(/牛奶|牛乳|牛油果|羊角豆|[鸡雞]豆|墨[鱼魚]|八爪[鱼魚]|[鸡雞]蛋/g,""), attributes, explicitFacets);
  applyCut(modifiers, attributes, explicitFacets);
  applyState(normalizedName, rawName, attributes, explicitFacets);
  applySkin(normalizedName, attributes, explicitFacets);
  applyEdibleBasis(normalizedName, attributes, explicitFacets);
  return { raw: rawName, normalizedName, attributes, explicitFacets };
}
