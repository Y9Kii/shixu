// Provider-specific compatibility only; the browser/application contract stays strict.
import { parseAiDishSuggestion } from '../shared/aiDishContract.ts';
import { reconcileInputFacts } from '../shared/dishInputFacts.ts';
import { assertDishIdentity, DishIdentityError } from './dishIdentity.mjs';
import { beefIngredient, porkIngredient } from './dishIngredientNames.mjs';
import { affirmativePreparationText, dishPreparationFacts, dishPreparationPolicy, uncertainFishSuggestion } from '../shared/dishPreparation.ts';

function append(text, suffix, max) { return `${text.slice(0, max - suffix.length - 1)}；${suffix}`; }

function normalizeIngredient(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
  const result = { ...value };
  if (result.amount === null && [null, 'provided', 'estimated'].includes(result.quantityBasis)) {
    result.quantityBasis = 'unknown';
    if (typeof result.reason === 'string' && result.reason.length <= 500) result.reason = append(result.reason, '模型未给实际数量，按未知处理', 500);
  }
  return result;
}

function normalizeQuestion(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
  const keys = Object.keys(value);
  if (!Object.hasOwn(value, 'question') || keys.some(key => !['question', 'answer'].includes(key)) ||
      typeof value.question !== 'string' || (Object.hasOwn(value, 'answer') && typeof value.answer !== 'string')) return value;
  return value.question;
}

// A finite vocabulary of literal ingredient clues, not a dictionary of dish recipes.
const clues = [
  [/番茄|西红柿/, '番茄', /番茄|西红柿/],
  [/鸡蛋|炒蛋|煎蛋|蒸蛋/, '鸡蛋', /鸡蛋|全蛋|蛋液|蛋白(?!粉)|蛋黄/],
  [/(?:辣椒|青椒|红椒|甜椒|尖椒)(?!油|酱|粉|汁)/, null, /(?:辣椒|青椒|红椒|甜椒|尖椒)(?!油|酱|粉|汁)/],
  [/西兰花/, '西兰花', /西兰花/],
  [/蒜蓉|大蒜/, '大蒜', /蒜/],
  [/土豆|马铃薯/, '土豆', /土豆|马铃薯/],
  [/茄子/, '茄子', /茄子/],
  [/豆腐/, '豆腐', /豆腐/],
  [/虾/, '虾', /虾/],
  [/牛肉/, '牛肉', beefIngredient],
  [/猪肉/, '猪肉', porkIngredient],
  [/羊肉/, '羊肉', /羊肉/],
  [/鸡肉|鸡丁|鸡块/, '鸡肉', /鸡肉|鸡胸|鸡腿|鸡丁|鸡块/],
];

function dishTitle(text) { return (text.match(/^菜名[：:]([^；;\n]+)/)?.[1] ?? text.split('\n')[0]).trim(); }

/** Only a marketing/self-created name with no composition: ask, don't invent a bowl. */
export function localDishClarification(text) {
  const title = dishTitle(text);
  const uncertain = uncertainFishSuggestion(text);
  if (uncertain) return uncertain;
  if (dishPreparationPolicy(text).needsClarification) return { version: 1, dishName: title, summary: '请先确认水煮鱼做法，暂不猜配方', ingredients: [], questions: ['这道水煮鱼是清水煮、川式麻辣、其他做法，还是暂不确定？'] };
  if (title.length > 100 || !/特制|自创|元气|朋友的|私房|招牌/.test(title) || clues.some(([pattern]) => pattern.test(title)) || /肉/.test(title)) return null;
  const raw = text.match(/(?:^|\n)原文[：:]([^\n]*)/)?.[1]?.trim() ?? title;
  const withoutQuantity = raw.replace(/(?:\d+(?:\.\d+)?|[一二两三四五六七八九十半]+)\s*(?:g|克|份|碗|个)/gi, '').trim();
  if (withoutQuantity !== title || /(?:^|\n)已有说明/.test(text)) return null;
  return { version: 1, dishName: title, summary: '菜名不足以确认组成，请补充主料；暂不猜配方', ingredients: [], questions: ['这道菜有哪些主要食材？可在特殊菜名/做法中补充后再试。'] };
}

// Deliberately bounded exclusions. A named flavoured oil is not all cooking oil.
const excludedIngredients = [
  ['油|食用油|植物油|无油', /^(?:油|食用油|用油|炒菜用油|烹调用油|烹饪用油|植物油|烹调油|调和油|色拉油|大豆油|橄榄油|花生油|菜籽油|玉米油|葵花籽油|亚麻籽油|棕榈油|椰子油|芝麻油|香油|麻油|花椒油|藤椒油|辣椒油|猪油|牛油|鸡油|鸭油|黄油)(?:$|[（(\s])/],
  ['花椒|花椒粒', /花椒|藤椒/],
  ['辣椒|干辣椒|青椒|红椒', /辣椒|干椒|青椒|红椒/],
  ['花椒油', /花椒油/], ['辣椒油', /辣椒油/],
];
function preparationExclusions(text) {
  const { title, facts, method, clarification } = dishPreparationFacts(text);
  const source = [facts, method, clarification.startsWith('其他') ? clarification.slice(3) : ''].join('\n');
  const excluded = new Set();
  excludedIngredients.forEach(([names], index) => {
    if (new RegExp(`^(?:无|不放|不加)(?:${names})(?=$|的|清水|水煮|清蒸|[煮蒸炒煎烤炖炸])`).test(title)) excluded.add(index);
  });
  const exclusionText = source.replace(/[、和与及](?=\s*(?:不放|不加|没放|没加|不用|不要|去掉|没有|无))/g, '，');
  for (const match of exclusionText.matchAll(/(?:不放|不加|没放|没加|不用|不要|去掉|没有|无)\s*([^，,；;。\n]+)/g)) {
    for (const token of match[1].split(/[、和与及]/).map(value => value.trim())) {
      excludedIngredients.forEach(([names], index) => { if (new RegExp(`^(?:${names})(?:了|的)?$`).test(token)) excluded.add(index); });
    }
  }
  const quantityText = source.split(/[，,、；;。\n]/).filter(clause => !/标签|标注|包装|每\s*\d|营养|假设|例如|比如|如果/.test(clause)).join('\n');
  excludedIngredients.forEach(([names], index) => {
    const zeroAfter = new RegExp(`(?<![\\p{L}\\p{N}])(?:${names})\\s*0(?:\\.0+)?\\s*(?:g|克|ml|毫升)(?![a-zA-Z\\d.])`, 'iu');
    const zeroBefore = new RegExp(`(?<![\\d.\\-−])0(?:\\.0+)?\\s*(?:g|克|ml|毫升)\\s*(?:${names})(?=$|[\\s，,、；;。])`, 'iu');
    if (zeroAfter.test(quantityText) || zeroBefore.test(quantityText)) excluded.add(index);
  });
  return [...excluded].map(index => excludedIngredients[index][1]);
}
function assertPreparation(suggestion, text) {
  const excluded = preparationExclusions(text);
  if (suggestion.ingredients.some(item => item.amount !== 0 && excluded.some(pattern => pattern.test(item.name)))) throw new DishIdentityError();
  const policy = dishPreparationPolicy(text);
  if (['clear', 'spicy'].includes(policy.style) && suggestion.ingredients.some(item => /鱼|鲈|鳕|鲑|鳜/.test(item.name) && /清蒸|蒸制|蒸熟/.test(affirmativePreparationText(item.preparation)))) throw new DishIdentityError();
}

function coverNamedIngredients(suggestion, text) {
  if (!suggestion.ingredients.length) return suggestion; // An unknown dish may ask instead.
  const title = dishTitle(text);
  const required = clues.flatMap(([pattern, canonical, aliases]) => {
    const match = title.match(pattern);
    return match ? [{ name: canonical ?? match[0], aliases }] : [];
  });
  if (/肉(?!桂|松)/.test(title) && !required.some(i => /[牛猪羊鸡]肉/.test(i.name))) required.push({ name: '肉', aliases: /肉(?!桂|松)|里脊/ });
  const added = [];
  const { facts, clarification } = dishPreparationFacts(text);
  const currentSource = [facts, clarification.startsWith('其他') ? clarification.slice(3) : ''].join('\n');
  const excluded = preparationExclusions(text);
  for (const { name, aliases } of required) {
    const negative = new RegExp(`(?:不放|不要|去掉|不加|无)\\s*(?:${aliases.source})`);
    const supplied = suggestion.ingredients.some(i => aliases.test(i.name));
    if (supplied || negative.test(currentSource) || excluded.some(pattern => pattern.test(name))) continue;
    added.push({ name, amount: null, unit: 'g', preparation: '生熟待核对', quantityBasis: 'unknown', reason: '菜名明确提及，模型有漏项；按菜名线索补入候选，用量和营养未知，需核对' });
  }
  if (!added.length) return suggestion;
  return { ...suggestion, ingredients: [...suggestion.ingredients, ...added], summary: append(suggestion.summary, `已按菜名补入${added.map(i => i.name).join('、')}，请核对`, 1000) };
}

export function parseProviderDish(content, text, reconcileFacts = reconcileInputFacts) {
  // Only exact JSON fences; never extract arbitrary braces from surrounding prose.
  const raw = content.trim().replace(/^```(?:json)?\s*\n([\s\S]*?)\n```$/i, '$1');
  const value = JSON.parse(raw);
  if (!value || !Array.isArray(value.ingredients)) return parseAiDishSuggestion(value);
  const questions = Array.isArray(value.questions) ? value.questions.map(normalizeQuestion) : value.questions;
  const ingredients = value.ingredients.map(original => {
    const item = normalizeIngredient(original);
    if (!item || typeof item !== 'object' || Array.isArray(item)) return item;
    const { estimatedPer100g, nutritionReason, ...core } = item;
    // Validate ingredient identity/quantity fields, then discard provider nutrition.
    // Nutrition comes from labels, user facts or local references downstream.
    parseAiDishSuggestion({ version: 1, dishName: '核对', summary: '核对', ingredients: [core], questions: [] });
    return core;
  });
  // Root extras, unknown units, bad quantities and truncation remain hard failures.
  const parsed = parseAiDishSuggestion({ ...value, ingredients, questions });
  assertDishIdentity(parsed, text);
  assertPreparation(parsed, text);
  return parseAiDishSuggestion(reconcileFacts(coverNamedIngredients(parsed, text), text));
}
