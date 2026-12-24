import { inferPreparation } from "./preparation";
import { newFoodItem, type FoodItem, type FoodUnit, type FoodQuantity, type FoodReference } from "./food";
import type { Nutrients, NutrientKey, Unit } from "./types";
import { newFact } from "./defaults";
import { catalogEntryById, localFoodCatalogSnapshot } from "./foodCatalog";
import { matchLocalFood } from "./foodMatcher";

import { needsEdibleWeight } from "./foodWeight";
/** Identity and dimensions must both be proven before a new reference is attached. */
export function automaticFoodReference(name: string, quantity: FoodQuantity): FoodReference | null {
  // Only these complete single-food phrases normalize an explicit boiled method.
  // Mixed dish names never enter this path.
  const identity = /^(?:水煮|煮)(?:鸡蛋|全蛋|蛋)$/.test(name) ? '水煮全蛋'
    : /^(?:水煮|煮)(?:红薯|地瓜|甘薯)$/.test(name) ? '水煮去皮红薯' : name;
  const match = matchLocalFood(identity);
  const entry = match.automaticId ? catalogEntryById(match.automaticId) : undefined;
  if (!entry || (quantity.unit === "g" && needsEdibleWeight(name,entry.id))) return null;
  let gramsPerUnit: number | null = null;
  if (quantity.unit !== entry.basis.unit) {
    if (quantity.unit !== 'piece' || entry.basis.unit !== 'g' || !entry.portions.length) return null;
    const weights = entry.portions.map(portion => portion.edibleGrams);
    const weight = weights[0].min;
    if (weight <= 0 || !weights.every(range => range.min === weight && range.max === weight)) return null;
    gramsPerUnit = weight;
  }
  return { catalogId: entry.id, preparationConfirmed: true, portionConfirmed: true, gramsPerUnit,
    catalogSnapshot: localFoodCatalogSnapshot.version,
    matchMethod: match.candidates.find(candidate => candidate.entry.id === entry.id)?.method === 'canonical' ? 'canonical' : 'alias' };
}
export interface ParsedFoodText {
  items: FoodItem[];
  mealOverrides: Partial<Nutrients>;
  unrecognized: string[];
  notes: string[];
}
const amountPattern =
  "(?:\\d+(?:\\.\\d+)?|\\.\\d+|[零〇一二两三四五六七八九十百千万点半]+)";
const unitPattern = "(?:毫升|克|个|枚|份|包|ml|g)";
// One-character substitutions preserve original fragment offsets and provenance.
function normalizeNumbers(text: string): string {
  return text.replace(/[０-９．]/g, c => c === "．" ? "." : String(c.charCodeAt(0) - 0xff10));
}
const countableName = "(?:鸡蛋|蛋|红薯|地瓜|甘薯)";
// Unitless inference accepts descending integer places and digit-only decimals.
// Half is a complete expression, never part of another numeric compound.
const chineseDigit = "[一二两三四五六七八九]";
const chineseTens = `(?:${chineseDigit}?十${chineseDigit}?|${chineseDigit})`;
const chineseHundreds = `(?:${chineseDigit}百(?:[零〇]?${chineseTens})?|${chineseTens})`;
const chineseThousands = `(?:${chineseDigit}千(?:[零〇]?${chineseHundreds})?|${chineseHundreds})`;
const shorthandInteger = `(?:${chineseThousands}万(?:[零〇]?${chineseThousands})?|${chineseThousands}|[零〇])`;
const shorthandAmount = new RegExp(`^(?:\\d+(?:\\.\\d+)?|\\.\\d+|${shorthandInteger}|(?:${shorthandInteger})?点[零〇一二两三四五六七八九]+|半|一半)$`);
function countableShorthand(text: string) {
  const normalized = normalizeNumbers(text).trim();
  const before = new RegExp(`^(${amountPattern})\\s*(${countableName})$`).exec(normalized);
  const after = new RegExp(`^(${countableName})\\s*(${amountPattern})$`).exec(normalized);
  const amount = before?.[1] ?? after?.[2];
  if (!amount || !shorthandAmount.test(amount)) return null;
  return { name: before ? before[2] : after![1], amount: amount === "一半" ? 0.5 : number(amount) };
}
/** Hints are derived from retained text; historical saved items need no migration. */
export function foodQuantityHint(item: FoodItem): string | null {
  if (item.kind !== "food") return null;
  const original = normalizeNumbers(item.rawText).replace(/^[和及与加+]\s*/, "").replace(/\s*[（(].*[）)]\s*$/, "").trim();
  if (countableShorthand(original)) return "省略单位，按个识别；可修改数量和单位。";
  const unresolved = new RegExp(`^([\\p{Script=Han}]+)\\s*(${amountPattern})$`, "u").exec(original);
  return unresolved ? `数量候选 ${unresolved[2]}，请补充单位；原文和名称已保留。` : null;
}
const nutrientNames: Record<string, NutrientKey> = {
  蛋白质: "protein",
  脂肪: "fat",
  碳水化合物: "carbs",
  碳水: "carbs",
  膳食纤维: "fiber",
  纤维: "fiber",
  热量: "energy",
  能量: "energy",
};
const nutrientNamePattern = Object.keys(nutrientNames).join("|");
const nutrientUnitPattern = "(?:kcal|kJ|mg|ug|μg|g|克|千卡|千焦)";
const foodUnits: Record<string, FoodUnit> = {
  克: "g",
  g: "g",
  毫升: "ml",
  ml: "ml",
  个: "piece",
  枚: "piece",
  份: "serving",
  包: "package",
};
function number(text: string): number {
  if (text === "半") return 0.5;
  if (/^[\d.]+$/.test(text)) return Number(text);
  const digit: Record<string, number> = {
    零: 0,
    〇: 0,
    一: 1,
    二: 2,
    两: 2,
    三: 3,
    四: 4,
    五: 5,
    六: 6,
    七: 7,
    八: 8,
    九: 9,
  };
  if (text.includes("点")) {
    const [integer, decimal] = text.split("点");
    return (
      number(integer) +
      Number("0." + [...decimal].map((c) => digit[c]).join(""))
    );
  }
  let total = 0,
    section = 0,
    current = 0;
  for (const c of text) {
    if (c in digit) current = digit[c];
    else if (c === "万") {
      total += (section + current) * 10000;
      section = 0;
      current = 0;
    } else {
      section += (current || 1) * ({ 十: 10, 百: 100, 千: 1000 }[c] ?? 1);
      current = 0;
    }
  }
  return total + section + current;
}
function split(text: string): string[] {
  const result: string[] = [];
  let depth = 0,
    start = 0;
  for (let index = 0; index < text.length; index++) {
    const c = text[index];
    if ("（(".includes(c)) depth++;
    if ("）)".includes(c)) depth = Math.max(0, depth - 1);
    if (depth === 0 && /[、,，;；\n]/.test(c)) {
      result.push(text.slice(start, index));
      start = index + 1;
    }
  }
  result.push(text.slice(start));
  return result.map((s) => s.trim()).filter(Boolean);
}
function nutrient(text: string): Partial<Nutrients> | null {
  const before = new RegExp(
    `^(${nutrientNamePattern})\\s*(${amountPattern})\\s*(${nutrientUnitPattern})?$`,
    "i",
  ).exec(text);
  const after = new RegExp(
    `^(${amountPattern})\\s*(${nutrientUnitPattern})\\s*(${nutrientNamePattern})$`,
    "i",
  ).exec(text);
  if (!before && !after) return null;
  const name = before ? before[1] : after![3],
    key = nutrientNames[name];
  const value = number(before ? before[2] : after![1]);
  const rawUnit = before ? before[3] : after![2];
  const unit = (
    rawUnit
      ? ({ 克: "g", 千卡: "kcal", 千焦: "kJ", μg: "ug" }[rawUnit] ??
        (rawUnit.toLowerCase() === "kj" ? "kJ" : rawUnit.toLowerCase()))
      : key === "energy"
        ? "kcal"
        : "g"
  ) as Unit;
  if (
    !Number.isFinite(value) ||
    value < 0 ||
    (key === "energy"
      ? !["kcal", "kJ"].includes(unit)
      : !["g", "mg", "ug"].includes(unit))
  )
    return null;
  return {
    [key]: {
      ...newFact(key),
      value,
      unit,
      source: "manual" as const,
      note: "来自食物原文；待核对标注和归属。",
    },
  };
}
function topLevelAt(text: string, index: number): boolean {
  let depth = 0;
  for (const character of text.slice(0, index)) {
    if ("（(".includes(character)) depth++;
    else if ("）)".includes(character)) depth = Math.max(0, depth - 1);
  }
  return depth === 0;
}
interface FoodPhrase {
  text: string;
  rawText: string;
}
// Bounded, literal common meal names establish a bare conjunction boundary.
// Unknown names containing 和/与 remain intact, rather than substring guesses.
const everydayFoods = new Set(['番茄炒蛋', '西红柿炒蛋', '米饭', '鸡蛋', '红薯', '地瓜', '甘薯', '酸奶', '青椒炒肉']);
function naturalParts(phrase: FoodPhrase): FoodPhrase[] {
  const separators = [...phrase.text.matchAll(/[和与及]/g)]
    .map(match => match.index)
    .filter(index => topLevelAt(phrase.text, index));
  if (!separators.length) return [phrase];
  const starts = [0, ...separators.map(index => index + 1)];
  const ends = [...separators, phrase.text.length];
  const parts = starts.map((start, index) => phrase.text.slice(start, ends[index]).trim());
  if (parts.some(part => {
    const proof = withoutNarration(part);
    return !everydayFoods.has(proof) && !completeQuantityFood(proof);
  })) return [phrase];
  return parts.map((text, index) => ({
    text,
    rawText: phrase.rawText.slice(index === 0 ? 0 : separators[index - 1], ends[index]),
  }));
}
function withoutNarration(text: string): string {
  return text.replace(/^还有\s*/, '').replace(/^(?:(?:今天)?(?:早上|中午|晚上|早餐|午餐|晚餐|早饭|午饭|晚饭)\s*)?(?:我\s*)?(?:自己\s*)?(?:做了|吃了|点了)\s*/, '').trim();
}
function potentiallyMultipleFoods(text: string): boolean {
  return [...text.matchAll(/[和与及+]/g)].some(match =>
    match.index > 0 && match.index < text.length - 1 && topLevelAt(text, match.index));
}
const everydayPortion = `(?:${amountPattern})(?:碗|盘)|一半|半份|整份`;
function portionPhrase(text: string): { name: string; portion?: string } {
  if (countableShorthand(text)) return { name: text };
  if (new RegExp(`^(?:${everydayPortion})$`).test(text)) return { name: '', portion: text };
  const prefix = new RegExp(`^((?:${amountPattern})(?:碗|盘)|半份|整份)(.+)$`).exec(text);
  if (prefix) return { name: prefix[2].trim(), portion: prefix[1] };
  const suffix = new RegExp(`^(.+?)(?:吃了)?(${everydayPortion})$`).exec(text);
  const name = suffix?.[1].replace(/吃了$/, '').trim();
  return suffix && name && (everydayFoods.has(name) || suffix[1].endsWith('吃了'))
    ? { name, portion: suffix[2] } : { name: text };
}
function foodPhrase(text: string): FoodPhrase {
  return { text: text.trim(), rawText: text.trim() };
}
function establishedLeadingConnector(text: string): number {
  const connector = /^[和及与加+](\s*)/.exec(text);
  if (!connector) return 0;
  const right = text.slice(connector[0].length);
  const startsWithQuantity = new RegExp(
    `^${amountPattern}\\s*${unitPattern}`,
    "i",
  ).test(right);
  const exactKnownSuffix = new RegExp(
    `^(?:鸡蛋|红薯|地瓜|甘薯)\\s*${amountPattern}\\s*${unitPattern}$`,
    "i",
  ).test(right);
  // Exact food tokens establish a boundary; substring catalog suggestions do not.
  return connector[1].length > 0 || startsWithQuantity || exactKnownSuffix || countableShorthand(right)
    ? connector[0].length
    : 0;
}
function nutrientNeighbor(
  text: string,
  boundaries: { afterPrevious: boolean; beforeNext: boolean },
): FoodPhrase[] {
  const original = text.trim();
  if (/^[和及与加+]$/.test(original)) return [];
  // An inter-nutrient segment has BOTH boundaries. Prove its food core with
  // neither connector attached, then retain both original edges as provenance.
  const trailing = boundaries.beforeNext
    ? /\s*[和及与加+]$/.exec(original)
    : null;
  const proof = trailing ? original.slice(0, trailing.index) : original;
  const contentStart = boundaries.afterPrevious
    ? establishedLeadingConnector(proof)
    : 0;
  const contentEnd =
    trailing && completeQuantityFood(proof.slice(contentStart))
      ? trailing.index
      : original.length;
  const display = original.slice(contentStart, contentEnd);
  const parts = quantityParts(display);
  if (parts.length) {
    parts[0].rawText = original.slice(0, contentStart) + parts[0].rawText;
    parts.at(-1)!.rawText += original.slice(contentEnd);
  }
  return parts;
}
function hasFoodName(text: string): boolean {
  return (
    text.trim().length > 0 &&
    !/^[\d\s.零〇一二两三四五六七八九十百千万点半]+$/.test(text)
  );
}
function quantityOnly(text: string): boolean {
  return new RegExp(`^${amountPattern}\\s*${unitPattern}$`, "i").test(text);
}
function completeQuantityFood(text: string): boolean {
  const plain = text.replace(/\s*[（(].*[）)]\s*$/, "").trim();
  if (countableShorthand(plain)) return true;
  if (quantityOnly(plain)) return false;
  const prefix = new RegExp(
    `^${amountPattern}\\s*${unitPattern}\\s*(.+)$`,
    "i",
  ).exec(plain);
  const suffix = new RegExp(
    `^(.+?)\\s*${amountPattern}\\s*${unitPattern}$`,
    "i",
  ).exec(plain);
  return !!(
    (prefix && hasFoodName(prefix[1])) ||
    (suffix && hasFoodName(suffix[1]))
  );
}
function quantityParts(text: string): FoodPhrase[] {
  text = text.trim();
  if (!text || quantityOnly(text)) return text ? [foodPhrase(text)] : [];
  // Split complete phrases, never whitespace inside a number/unit or food name.
  for (const separator of text.matchAll(/\s+|[和及与加+]/g)) {
    if (!topLevelAt(text, separator.index)) continue;
    const left = text.slice(0, separator.index).trim();
    const originalRight = text.slice(separator.index).trimStart();
    const connectorLength = establishedLeadingConnector(originalRight);
    const right = originalRight.slice(connectorLength);
    const bareConnector = /^[和及与加+]$/.test(separator[0]);
    if (
      completeQuantityFood(left) &&
      completeQuantityFood(right) &&
      (!bareConnector || connectorLength > 0)
    ) {
      const rightParts = quantityParts(right);
      rightParts[0].rawText =
        originalRight.slice(0, connectorLength) + rightParts[0].rawText;
      return [...quantityParts(left), ...rightParts];
    }
  }
  const quantities = [
    ...text.matchAll(new RegExp(`${amountPattern}\\s*${unitPattern}`, "gi")),
  ].filter((match) => topLevelAt(text, match.index));
  if (quantities.length < 2) return [foodPhrase(text)];
  const boundaries =
    quantities[0].index === 0
      ? quantities.slice(1).map((match) => match.index)
      : quantities.slice(0, -1).map((match) => match.index + match[0].length);
  const starts = [0, ...boundaries];
  return starts
    .map((start, index) => foodPhrase(text.slice(start, starts[index + 1])))
    .filter((part) => part.text.length > 0);
}
function phraseParts(text: string): FoodPhrase[] {
  // Reserve the entire nutrient phrase before looking for food quantities.
  const pattern = new RegExp(
    `(?:整餐\\s*[:：]?\\s*)?(?:(?:${nutrientNamePattern})\\s*${amountPattern}\\s*${nutrientUnitPattern}?|${amountPattern}\\s*${nutrientUnitPattern}\\s*(?:${nutrientNamePattern}))`,
    "gi",
  );
  const result: FoodPhrase[] = [];
  let start = 0;
  for (const match of text.matchAll(pattern)) {
    const end = match.index + match[0].length;
    if (
      !topLevelAt(text, match.index) ||
      (match.index > 0 && !/[\s和及与加+]/.test(text[match.index - 1])) ||
      (end < text.length && !/[\s和及与加+]/.test(text[end])) ||
      !nutrient(match[0].replace(/^整餐\s*[:：]?\s*/, ""))
    )
      continue;
    result.push(
      ...nutrientNeighbor(text.slice(start, match.index), {
        afterPrevious: start > 0,
        beforeNext: true,
      }),
      foodPhrase(match[0]),
    );
    start = end;
  }
  result.push(
    ...(start === 0
      ? quantityParts(text)
      : nutrientNeighbor(text.slice(start), {
          afterPrevious: true,
          beforeNext: false,
        })),
  );
  return result;
}
export function parseFoodText(rawText: string): ParsedFoodText {
  const result: ParsedFoodText = {
    items: [],
    mealOverrides: {},
    unrecognized: [],
    notes: [],
  };
  const phrases = split(rawText).flatMap(original => {
    const normalized = normalizeNumbers(original);
    let offset = 0;
    return phraseParts(normalized).map(phrase => {
      const start = normalized.indexOf(phrase.rawText, offset);
      offset = start + phrase.rawText.length;
      return { ...phrase, rawText: original.slice(start, offset) };
    }).flatMap(naturalParts);
  });
  for (const [index, phrase] of phrases.entries()) {
    let raw = phrase.text;
    if (raw.startsWith("整餐")) {
      const facts = nutrient(raw.replace(/^整餐\s*[:：]?\s*/, ""));
      if (facts) {
        Object.assign(result.mealOverrides, facts);
        continue;
      }
    }
    const bare = nutrient(raw);
    if (bare) {
      const key = Object.keys(bare)[0] as NutrientKey;
      result.items.push({
        ...newFoodItem(newFact(key).label, `parsed-${index + 1}`),
        rawText: phrase.rawText,
        kind: "nutrient",
        attribution: "pending",
        manual: bare,
      });
      continue;
    }
    const natural = portionPhrase(withoutNarration(raw));
    if (!natural.name) {
      // Only one preceding food can establish this otherwise unnamed portion.
      // Once multiple foods exist, the portion remains a meal-level note.
      const foods = result.items.filter(item => item.kind === 'food');
      if (natural.portion && foods.length === 1 && !foods[0].portionText && !potentiallyMultipleFoods(foods[0].name)) {
        foods[0].portionText = natural.portion;
        foods[0].rawText += `，${phrase.rawText}`;
      } else result.notes.push(phrase.rawText);
      continue;
    }
    raw = natural.name;
    const annotation = /^(.*?)\s*[（(](.*)[）)]\s*$/.exec(raw);
    let foodText = annotation?.[1].trim() || raw;
    const prefix = new RegExp(
      `^(${amountPattern})\\s*(${unitPattern})\\s*(.+)$`,
      "i",
    ).exec(foodText);
    const suffixMatch = new RegExp(
      `^(.+?)\\s*(${amountPattern})\\s*(${unitPattern})$`,
      "i",
    ).exec(foodText);
    const suffix =
      !quantityOnly(foodText) && suffixMatch && hasFoodName(suffixMatch[1])
        ? suffixMatch
        : null;
    const shorthand = !prefix && !suffix ? countableShorthand(foodText) : null;
    const amount = prefix
      ? number(prefix[1])
      : suffix
        ? number(suffix[2])
        : shorthand?.amount ?? null;
    const rawUnit = prefix ? prefix[2] : suffix ? suffix[3] : shorthand ? "个" : null;
    if (prefix) foodText = prefix[3].trim();
    else if (suffix) foodText = suffix[1].trim();
    else if (shorthand) foodText = shorthand.name;
    const item = newFoodItem(foodText, `parsed-${index + 1}`);
    if (natural.portion) item.portionText = natural.portion;
    item.rawText = phrase.rawText;
    item.preparation = { method: inferPreparation(foodText), note: "" };
    if (amount !== null && Number.isFinite(amount) && rawUnit)
      item.quantity = { amount, unit: foodUnits[rawUnit.toLowerCase()] };
    else if (amount !== null) result.unrecognized.push(phrase.rawText);
    let annotationKnown = false;
    const unresolvedAnnotations: string[] = [];
    if (annotation) {
      for (const part of split(annotation[2])) {
        const facts = nutrient(part);
        if (facts) {
          Object.assign(item.manual, facts);
          annotationKnown = true;
        } else {
          result.unrecognized.push(part);
          unresolvedAnnotations.push(part);
        }
      }
    }
    if (unresolvedAnnotations.length) {
      // Retain unresolved qualifiers as part of the food identity. In particular,
      // a draft rebuild must not infer a plain boiled food from shell/dish text.
      item.name = `${foodText}（${unresolvedAnnotations.join('，')}）`;
      item.preparation = { ...item.preparation, referenceSelection: 'none' };
    } else if (amount !== null) item.reference = automaticFoodReference(foodText, item.quantity);
    if (!prefix && !suffix && !item.reference && !annotationKnown && !natural.portion)
      result.unrecognized.push(phrase.rawText);
    result.items.push(item);
  }
  return result;
}
