import { localFoodCatalogSnapshot as bundledSnapshot } from "../data/localFoodCatalog.generated";
import type { FoodFacet, LocalFoodCatalogSnapshot, LocalFoodEntry } from "./localFoodKnowledge";
import { parseFoodQuery, type FoodQuery } from "./foodQuery";

import { searchAliases } from "./foodNames";
import { identifyFood, foodForReference } from "./foodIdentity";
const snapshot: LocalFoodCatalogSnapshot = bundledSnapshot;
import {usingPersonalNutrition} from "./nutritionMode";
export type MatchMethod = "canonical" | "alias" | "keyword";
export interface RankedFoodCandidate {
  entry: LocalFoodEntry;
  /** Sorting evidence only; this is not a probability. */
  retrievalScore: number;
  method: MatchMethod;
}
export interface ClarificationPrompt {
  facet: FoodFacet;
  prompt: string;
  options: readonly { value: string; label: string; entryIds: readonly string[] }[];
}
export interface FoodMatchResult {
  confidence: "high" | "medium" | "low";
  automaticId: string | null;
  candidates: readonly RankedFoodCandidate[];
  clarification: ClarificationPrompt | null;
}
export interface FoodMatchOptions {
  selections?: Partial<Record<FoodFacet, string>>;
  limit?: number;
}

function normalize(text: string): string {
  return text.normalize("NFKC").replace(/[\s\p{P}\p{S}]/gu, "");
}

function dice(left: string, right: string): number {
  const bigrams = (text: string) => new Set(Array.from(text).slice(1).map((char, i) => Array.from(text)[i] + char));
  const a = bigrams(left), b = bigrams(right);
  if (!a.size || !b.size) return 0;
  return 2 * [...a].filter(pair => b.has(pair)).length / (a.size + b.size);
}

function rankEntry(query: FoodQuery, entry: LocalFoodEntry): RankedFoodCandidate | null {
  const name = query.normalizedName;
  if (!name) return null;
  const canonical = normalize(entry.name);
  const aliases = [...entry.aliases, ...(searchAliases[entry.id] ?? [])].map(normalize);
  if (name === canonical) return { entry, method: "canonical", retrievalScore: 1 };
  if (aliases.includes(name)) return { entry, method: "alias", retrievalScore: 0.98 };
  const score = Math.max(...[canonical, ...aliases].map(term => {
    if (term.startsWith(name) || name.startsWith(term)) return 0.9;
    if (term.includes(name) || name.includes(term)) return 0.85;
    return dice(name, term) * 0.8;
  }));
  return score >= 0.3 ? { entry, method: "keyword", retrievalScore: score } : null;
}

function hasAttributeConflict(query: FoodQuery, entry: LocalFoodEntry): boolean {
  for (const facet of query.explicitFacets) {
    const wanted = query.attributes[facet];
    const actual = entry.attributes[facet];
    // The parser's generic tenderloin includes both catalog fat variants.
    if (facet === "cut" && wanted === "tenderloin" && actual?.startsWith("tenderloin")) continue;
    // Catalog "unknown" is not a wildcard: explicit raw/cooked still requires equality.
    if (wanted !== undefined && wanted !== actual) return true;
  }
  // These distinctions refine the shared cut/edibleBasis fields without inventing facets.
  if (/去除可分离脂肪|纯瘦肉/.test(query.normalizedName) && entry.attributes.cut !== "tenderloinLeanOnly") return true;
  if (/含可分离脂肪/.test(query.normalizedName) && entry.attributes.cut !== "tenderloinLeanAndFat") return true;
  if (/带壳|帶殼|带殼|帶壳/.test(query.normalizedName) && entry.attributes.edibleBasis !== "shellOn") return true;
  return false;
}

function compareCandidates(a: RankedFoodCandidate, b: RankedFoodCandidate): number {
  return b.retrievalScore - a.retrievalScore || (a.entry.id < b.entry.id ? -1 : a.entry.id > b.entry.id ? 1 : 0);
}

function candidateLimit(limit: number): number {
  return Number.isFinite(limit) ? Math.max(0, Math.floor(limit)) : 3;
}

export function retrieveFoodCandidates(query: FoodQuery, limit = 3): RankedFoodCandidate[] {
  if(usingPersonalNutrition())return [];
  const identity = identifyFood(query.normalizedName).identity;
  return snapshot.entries.map(entry => rankEntry(query, entry))
    .filter(candidate => !identity || !candidate || identity.weighing !== "gross" ||
      foodForReference(candidate.entry.id) === identity || candidate.method !== "keyword")
    .filter((candidate): candidate is RankedFoodCandidate => candidate !== null)
    .filter(candidate => !hasAttributeConflict(query, candidate.entry))
    .sort(compareCandidates).slice(0, candidateLimit(limit));
}

const facetLabels: Record<FoodFacet, string> = {
  category: "食物大类", species: "品种", cut: "部位或脂肪情况", state: "生熟状态",
  skin: "是否带皮", edibleBasis: "重量是否含骨或壳", preparation: "烹调方式",
};
const valueLabels: Record<string, string> = {
  meat: "肉类", vegetable: "蔬菜", fruit: "水果", egg: "蛋类", tuber: "薯类", oil: "油脂", seafood: "水产", condiment: "调味品",
  staple: "主食与谷薯", legumeNut: "豆类与坚果", dairy: "乳品", beverage: "饮料", oilCondiment: "油与调味品",
  chicken: "鸡肉", pork: "猪肉", beef: "牛肉", lamb: "羊肉",
  greenSweetPepper: "青甜椒", greenHotChili: "青辣椒", apple: "苹果", tomato: "番茄", ginger: "姜", blueCrab: "蓝蟹", shoyu: "普通酱油", soybean: "大豆", olive: "橄榄",
  tenderloinLeanOnly: "里脊（去除可分离脂肪）", tenderloinLeanAndFat: "里脊（含可分离脂肪）", wing: "翅", breast: "胸", thigh: "大腿", leg: "腿部", midWing: "翅中",
  raw: "生", cooked: "熟", withSkin: "带皮", skinless: "去皮", notApplicable: "不适用", unknown: "未说明",
  edible: "可食部", boneIn: "带骨", shellOn: "带壳", boiledSteamed: "水煮或蒸", roastedPanFried: "烤或煎", deepFried: "油炸",
};

function promptFor(facet: FoodFacet, entries: readonly LocalFoodEntry[], values?: readonly string[]): ClarificationPrompt {
  const choices = values ?? [...new Set(entries.map(entry => entry.attributes[facet]).filter((value): value is string => value !== undefined))].sort();
  return {
    facet, prompt: `请选择${facetLabels[facet]}`,
    options: [...choices.map(value => ({ value, label: valueLabels[value] ?? value,
      entryIds: entries.filter(entry => entry.attributes[facet] === value).map(entry => entry.id) })),
    { value: "unsure", label: "不确定", entryIds: [] }],
  };
}

export function matchLocalFood(rawName: string, options: FoodMatchOptions = {}): FoodMatchResult {
  if(usingPersonalNutrition())return {confidence:"low",automaticId:null,candidates:[],clarification:null};
  const query = parseFoodQuery(rawName);
  // Every answer consumes a turn, including "unsure". Extra answers cannot reopen the flow.
  const answers = Object.entries(options.selections ?? {}).filter(([facet, value]) =>
    Object.hasOwn(facetLabels, facet) && value !== undefined).slice(0, 2) as [FoodFacet, string][];
  const selections = answers.filter(([, value]) => value !== "unsure");
  const answered = (facet: FoodFacet) => answers.some(([selected]) => selected === facet);
  let candidates = retrieveFoodCandidates(query, snapshot.entries.length);
  const genericMeat = query.normalizedName === "肉";
  if (genericMeat) {
    candidates = snapshot.entries.filter(entry => entry.attributes.category === "meat")
      .map(entry => ({ entry, method: "keyword" as const, retrievalScore: 0 }));
  }
  if (!candidates.length && selections.some(([facet]) => facet === "category")) {
    candidates = snapshot.entries.filter(entry => !hasAttributeConflict(query, entry))
      .map(entry => ({ entry, method: "keyword" as const, retrievalScore: 0 }));
  }
  candidates = candidates.filter(candidate => selections.every(([facet, value]) => candidate.entry.attributes[facet] === value)).sort(compareCandidates);
  const exact = candidates.filter(candidate => candidate.method !== "keyword");
  const best = exact[0];
  // Uniqueness is checked before presentation limits; selections never establish identity.
  const sameName = best && snapshot.entries.filter(entry => normalize(entry.name) === normalize(best.entry.name) && !hasAttributeConflict(query, entry));
  const automaticId = !answers.length && exact.length === 1 && sameName?.length === 1 ? best.entry.id : null;
  let clarification: ClarificationPrompt | null = null;
  const entries = (exact.length ? exact : candidates).map(candidate => candidate.entry);
  if (!automaticId && answers.length < 2) {
    if (genericMeat && !answered("species")) {
      clarification = promptFor("species", entries, ["chicken", "pork", "beef", "lamb"]);
    } else if (!entries.length) {
      if (!answered("category") && !query.explicitFacets.includes("category")) clarification = promptFor("category", snapshot.entries);
    } else {
      const facet = (["category", "species", "cut", "state", "skin", "edibleBasis", "preparation"] as const)
        .find(facet => !query.explicitFacets.includes(facet) && !answered(facet) &&
          new Set(entries.map(entry => entry.attributes[facet]).filter(value => value !== undefined)).size > 1);
      // A generic tenderloin query explicitly identifies a family, not its fat variant.
      const refinedCut = !answered("cut") && entries.some(entry => entry.attributes.cut === "tenderloinLeanOnly") && entries.some(entry => entry.attributes.cut === "tenderloinLeanAndFat");
      const nextFacet = refinedCut ? "cut" : facet;
      if (nextFacet) clarification = promptFor(nextFacet, entries);
    }
  }
  return { confidence: automaticId ? "high" : candidates.length ? "medium" : "low", automaticId,
    candidates: candidates.slice(0, candidateLimit(options.limit ?? 3)), clarification };
}
