import type { AiDishIngredient, AiDishSuggestion } from './aiDishContract.ts';
type Unit = AiDishIngredient['unit'];
type Quantity = { amount: number; unit: Unit; approximate: boolean };
// Conservative name reconciliation. No density or recipe inference.
const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const number = '(\\d+(?:\\.\\d+)?)';
const units = '(克|毫升|ml|g|个)(?![a-zA-Z])';
const unitName = (value: string): Unit | undefined => ({ 克: 'g', g: 'g', 毫升: 'ml', ml: 'ml', 个: 'piece' } as Record<string, Unit>)[value.toLowerCase()];

function userSource(text: string, omitRepeatedTitle = false) {
  const title = text.match(/^菜名[：:]([^；;\n]+)/)?.[1]?.trim();
  const lines = text.split('\n').flatMap(line => {
    const match = line.match(/^(原文|已有说明（请保留原始输入）|做法澄清[：:]其他)[：:](.*)$/);
    if (!match || (omitRepeatedTitle && match[1] === '原文' && match[2].trim() === title)) return [];
    return [match[2]];
  });
  // UI callers use explicit source lines; plain service descriptions remain user text.
  return lines.length ? lines.join('\n') : /^菜名[：:]/.test(text) ? '' : text;
}

export function reconcileInputFacts(suggestion: AiDishSuggestion, text: string): AiDishSuggestion {
  const source = userSource(text);
  const clauses = source.split(/[，、,；;。\n]/).filter(clause => !/如果|假设|例如|比如|不放|不要|没吃|未吃|少于|多于|大概|约|左右|上下|大约|标签|标注|包装|每\s*\d|营养|蛋白质|脂肪|碳水|[\/／~～—–\-至到]/.test(clause));
  return { ...suggestion, ingredients: suggestion.ingredients.map(item => {
    const name = escape(item.name.split(/[（(]/)[0].trim());
    const values = new Map<string, Pick<Quantity,"amount"|"unit">>();
    const before = new RegExp(`(?<![\\d.\\-])${number}\\s*${units}\\s*${name}(?=$|[\\s，、,。；;：:])`, 'giu');
    const after = new RegExp(`(?<![\\p{L}\\p{N}])${name}\\s*${number}\\s*${units}`, 'giu');
    for (const clause of name ? clauses : []) for (const regex of [before, after]) for (const match of clause.matchAll(regex)) {
      const amount = Number(match[1]), unit = unitName(match[2]);
      if (Number.isFinite(amount) && amount <= 100000 && unit) values.set(`${amount}/${unit}`, { amount, unit });
    }
    const reason = values.size === 1 ? '按本次原文明确的同名原料数量核对，未采用模型猜测量'
      : values.size > 1 ? '原文同名数量冲突，保留未知，请核对后填写' : '原文无明确同名数量，保留未知，请填写';
    const fact: Pick<AiDishIngredient,"amount"|"unit"|"quantityBasis"> = values.size === 1 ? { ...values.values().next().value!, quantityBasis: 'provided' } : { amount: null, unit: item.unit, quantityBasis: 'unknown' };
    return { ...item, ...fact, reason: `${item.reason.slice(0, 500 - reason.length - 1)}；${reason}` };
  }) };
}

const approximation = '(?:大约|大概|约|大致|差不多)';
const weighingState = '(?:生重|熟重|生称|熟称|煮前称重|煮后称重|烹调前称重|烹调后称重)';
// Equivalent names for the same edible ingredient, never substitutes for a species or cut.
const equivalentSpellings = [['西兰花', '西蓝花', '西蘭花', '青花菜'], ['虾仁', '蝦仁'], ['番茄', '西红柿']];
const baseName = (name: string) => name.split(/[（(]/)[0].trim();
const namesFor = (name: string) => equivalentSpellings.find(group => group.includes(name)) ?? [name];

export function dishIngredientFacts(name: string, text: string, useEquivalentNames = true) {
  const base = baseName(name);
  const literal = base && `(?:${(useEquivalentNames ? namesFor(base) : [base]).map(escape).join('|')})`;
  const amounts = new Map<string, Quantity>(), states = new Set<"raw"|"cooked">();
  if (literal) {
    const subject = `(?<![\\p{L}\\p{N}])${literal}`;
    const boundary = '(?![\\p{L}\\p{N}.])';
    const state = `(${weighingState})`;
    const approx = `(${approximation})`;
    const tail = '(左右|上下)';
    const before = new RegExp(`(?<![\\p{L}\\p{N}.])${approx}?\\s*${number}\\s*${units}\\s*${tail}?\\s*${literal}${boundary}`, 'giu');
    const stateAfterName = `(?:${weighingState}|[（(]\\s*${weighingState}\\s*[）)])`;
    const after = new RegExp(`${subject}\\s*(?:${stateAfterName})?\\s*[：:]?\\s*${approx}?\\s*${number}\\s*${units}\\s*${tail}?${boundary}`, 'giu');
    const explicitState = new RegExp(`${subject}\\s*(?:[（(]\\s*)?${state}`, 'giu');
    const add = (amountText: string, unitText: string, isApproximate: string | undefined) => {
      const amount = Number(amountText), unit = unitName(unitText);
      if (!Number.isFinite(amount) || amount > 100000 || !unit) return;
      const key = `${amount}/${unit}`;
      amounts.set(key, { amount, unit, approximate: Boolean(isApproximate) && (amounts.get(key)?.approximate ?? true) });
    };
    for (const clause of userSource(text).split(/[，、,；;。\n]/)) {
      if (/如果|假设|例如|比如|不放|不加|不要|没吃|未吃|标签|标注|包装|每\s*\d|营养|蛋白质|脂肪|碳水|整(?:道菜|锅|份)|总重|合计|共计|忽略|输出格式/.test(clause)) continue;
      for (const [, value] of clause.matchAll(explicitState)) states.add(/熟|后/.test(value) ? 'cooked' : 'raw');
      if (/少于|多于|至少|最多|以上|以下|超过|不足|[\/／~～—–\-至到]/.test(clause)) continue;
      for (const [, prefix, amount, unit, suffix] of clause.matchAll(before)) add(amount, unit, prefix || suffix);
      for (const [, prefix, amount, unit, suffix] of clause.matchAll(after)) add(amount, unit, prefix || suffix);
    }
  }
  const weighing: "raw"|"cooked"|"default-raw"|"conflict" = states.size > 1 ? 'conflict' : states.values().next().value ?? 'default-raw';
  return { quantity: amounts.size === 1 && weighing !== 'conflict' ? amounts.values().next().value! : null, conflict: amounts.size > 1 || weighing === 'conflict', weighing };
}

export function reconcileDishRecordingFacts(suggestion: AiDishSuggestion, text: string): AiDishSuggestion {
  // Only redundant model suffixes on these exact meat names are eligible.
  const redundantSuffix = /^(猪肉|牛肉|羊肉|鸡肉|鸭肉)(?:熟肉|生肉)$/;
  const identity = (name: string) => namesFor(baseName(name).replace(redundantSuffix, '$1'))[0];
  const normalizedNames = suggestion.ingredients.map(item => identity(item.name));
  return { ...suggestion, ingredients: suggestion.ingredients.map(item => {
    const uniqueMatch = normalizedNames.filter(candidate => candidate === identity(item.name)).length === 1;
    const exact = dishIngredientFacts(item.name, text, uniqueMatch);
    const normalized = item.name.trim().replace(redundantSuffix, '$1');
    let { quantity, conflict } = exact;
    let name = item.name;
    if (normalized !== item.name.trim() && !quantity && !conflict && uniqueMatch) {
      const matched = dishIngredientFacts(normalized, text);
      if (matched.quantity) {
        name = normalized;
        quantity = matched.quantity;
      }
      conflict = matched.conflict;
    }
    if (!quantity && !conflict) {
      const specific = restoreSpecificIngredient(item, suggestion.ingredients, text);
      if (specific) ({ name, quantity } = specific);
    }
    const fact: Pick<AiDishIngredient,"amount"|"unit"|"quantityBasis"> = quantity ? { amount: quantity.amount, unit: quantity.unit, quantityBasis: 'provided' }
      : { amount: null, unit: item.unit, quantityBasis: 'unknown' };
    const reason = conflict ? '原文同名数量冲突或生熟不一致，保留未知，请核对后填写'
      : quantity?.approximate ? '原文为近似量，按所写数值计算'
      : quantity ? '按本次原文明确的同名原料数量核对，未采用模型猜测量' : '原文无明确同名数量，保留未知，请填写';
    const suffix = `；${reason}`;
    return { ...item, name, ...fact, reason: item.reason.endsWith(suffix) ? item.reason : item.reason.slice(0, 500 - suffix.length) + suffix };
  }) };
}

// Only identities with a verified local reference qualify. A second mention
// on either side prevents assigning one stated amount to the wrong portion.
const specificIngredients = [
  { short: /^(?:三文鱼|鲑鱼)$/, family: /三文鱼|鲑鱼|鮭魚/g, name: '去皮大西洋三文鱼中段' },
];
function restoreSpecificIngredient(item: AiDishIngredient, ingredients: AiDishIngredient[], text: string) {
  const entry = specificIngredients.find(candidate => candidate.short.test(item.name.trim()));
  if (!entry) return null;
  const mentions = (value: string) => [...value.matchAll(entry.family)].length;
  if (mentions(userSource(text, true)) !== 1 || ingredients.some(other => other !== item && mentions(other.name))) return null;
  const { quantity } = dishIngredientFacts(entry.name, text);
  return quantity ? { name: entry.name, quantity } : null;
}
