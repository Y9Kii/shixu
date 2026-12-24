import type { AiDishSuggestion } from './aiDishContract.ts';
export type DishPreparationStyle = 'clear' | 'spicy' | 'unknown' | 'other' | null;
// Finite preparation rules shared by the browser and service; generated notes are not facts.
import { reconcileInputFacts } from './dishInputFacts.ts';

export const isNoAddedOil = (text: string) => /^(?:不放|不加|没放|没加|没有|无|不用)(?:食用|植物)?油$/.test(text.trim());

export function dishPreparationFacts(text: string) {
  const title = (text.match(/^菜名[：:]([^；;\n]+)/)?.[1] ?? text.split('\n')[0]).trim();
  const lines = text.split('\n');
  const facts = lines.flatMap(line => {
    const match = line.match(/^(?:原文|已有说明（请保留原始输入）)[：:](.*)$/);
    return match ? [match[1]] : [];
  });
  if (!/^菜名[：:]/.test(text) && facts.length === 0) facts.push(text);
  const method = lines.find(line => /^本人选择的做法[：:]/.test(line))?.replace(/^本人选择的做法[：:]\s*/, '').trim() ?? '';
  const clarification = lines.find(line => /^做法澄清[：:]/.test(line))?.replace(/^做法澄清[：:]\s*/, '').trim() ?? '';
  return { title, facts: facts.join('\n'), method, clarification };
}

export function recordingClarification(text: string): AiDishSuggestion | null {
  const { title, facts } = dishPreparationFacts(text);
  const name = (title.split(/[，,；;。]/)[0] ?? '').trim();
  const bare = /^(?:\d+(?:\.\d+)?\s*(?:g|克|碗|份)\s*)?豆腐脑(?:\s*\d+(?:\.\d+)?\s*(?:g|克|碗|份))?$/i;
  const unnamedMain = /^(?:\d+(?:\.\d+)?\s*(?:g|克|碗|份)\s*)?(?:咖[喱哩](?:盖饭|饭)?|盖饭|炒饭|炖菜|炒面|拌面|沙拉|火锅)(?:\s*\d+(?:\.\d+)?\s*(?:g|克|碗|份))?$/i;
  const unknownMain = /^(?:(?:不清楚|不确定|不知道)\s*(?:主要食材|主料)(?:是什么|是啥)?|(?:主要食材|主料)(?:不明|未知|不清楚|不确定|没写|未注明)|(?:没放|不放|不加)(?:油|辣椒))$/;
  const amountOnly = /^(?:大约|大概|约)?\s*\d+(?:\.\d+)?\s*(?:g|克|碗|份)\s*(?:左右|上下)?$/i;
  const sources = facts.split(/[，、,；;。\n]/).map(value => value.trim()).filter(Boolean);
  let question;
  if (bare.test(name) && sources.every(source => bare.test(source) || amountOnly.test(source))) {
    question = '这份豆腐脑是甜口还是咸口？请把口味补到菜名或说明里。';
  } else if (unnamedMain.test(name) && sources.every(source => unnamedMain.test(source) || amountOnly.test(source) || unknownMain.test(source))) {
    question = '这道菜的主料是什么？知道的话，请把主料补到菜名或说明里。';
  } else {
    const included = new Set<string>(), excluded = new Set<string>();
    for (const clause of sources) {
      const instruction = clause.match(/^(?:但(?:是)?\s*)?(不放|不加|不要放|要多放|要少放|多放|少放|要放|要加|放|加)\s*([\p{Script=Han}]{1,12})$/u);
      if (!instruction) continue;
      const [, action, ingredient] = instruction;
      (/^不/.test(action) ? excluded : included).add(ingredient);
    }
    const conflict = [...excluded].find(ingredient => included.has(ingredient));
    if (conflict) question = `本次是否加${conflict}？请在菜品说明里保留最终选择。`;
  }
  return question ? { version: 1, dishName: name, summary: '请先确认菜品信息', ingredients: [], questions: [question] } : null;
}

const fish = /水煮(?:鲈鱼|草鱼|黑鱼|龙利鱼|巴沙鱼|鳕鱼|鳜鱼|鲤鱼|鲫鱼|鱼)(?:片)?/;
export function affirmativePreparationText(text: string) {
  return text.replace(/(?:不是|并非|不按|不做|不要|非|不)\s*(?:川式|川味|麻辣|清水煮|清蒸|蒸制|蒸熟)/g, '');
}
function styles(text: string) {
  text = affirmativePreparationText(text);
  const result: DishPreparationStyle[] = [];
  if (/清水|白水煮/.test(text)) result.push('clear');
  if (/川式|川味|麻辣/.test(text)) result.push('spicy');
  if (/清蒸|蒸制|红烧|煎|烤|炖|炒|焖|炸|生食/.test(text) || /^蒸$/.test(text)) result.push('other');
  return result;
}

export function dishPreparationPolicy(text: string) {
  const { title, facts, method, clarification } = dishPreparationFacts(text);
  if (!fish.test(title)) return { needsClarification: false, style: null };
  const personal = [...new Set([...styles(facts.replaceAll(title, '')), ...styles(method)])];
  let selected: DishPreparationStyle = clarification === '清水煮' ? 'clear' : clarification === '川式麻辣' ? 'spicy'
    : clarification === '做法暂不确定' ? 'unknown' : /^其他[：:]\s*\S/.test(clarification) ? 'other' : null;
  // An explicit clarification is the latest user answer; otherwise contradictory
  // older descriptions would ask the same question forever. Exclusions stay separate.
  if (!selected && personal.length === 1) selected = personal[0];
  else if (!selected && personal.length === 0 && !clarification) {
    const named = [...new Set([...styles(facts), ...styles(title)])];
    if (named.length === 1) selected = named[0];
  }
  return { needsClarification: selected === null, style: selected };
}

export function uncertainFishSuggestion(text: string) {
  if (dishPreparationPolicy(text).style !== 'unknown') return null;
  const { title } = dishPreparationFacts(text);
  const name = title.match(fish)?.[0].replace(/^水煮/, '').replace(/片$/, '') ?? '鱼';
  return reconcileInputFacts({
    version: 1, dishName: title, summary: '做法不确定，仅保留鱼主料，其余和用量未知',
    ingredients: [{ name, amount: null, unit: 'g', preparation: '做法与生熟未知', quantityBasis: 'unknown', reason: '菜名提及鱼；做法和数量待核对' }],
    questions: [],
  }, text);
}
