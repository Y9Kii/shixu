import type { FoodItem } from './food';
import { parseFoodText } from './foodParser';

const normalized = (value: string) => value.replace(/\s/g, '').trim();

function rawMatchesDish(rawText: string, name: string) {
  const exact = (value: string) => parseFoodText(value).items
    .find(candidate => candidate.kind === 'food' && normalized(candidate.name) === name);
  if (exact(rawText)) return true;
  const withoutConnector = rawText.replace(/^[和与及+]\s*/, '');
  if (withoutConnector === rawText) return false;
  const candidate = exact(withoutConnector);
  return !!candidate && (candidate.quantity.amount !== null || candidate.portionText !== undefined);
}

/** Historical evidence is retained in the item, but only current-dish input is sent. */
export function dishRequestContext(item: FoodItem) {
  const name = normalized(item.name);
  const rawApplies = !!name && rawMatchesDish(item.rawText, name);
  const prep = item.preparation;
  const legacyNote=(prep?.note??'').split(/\r?\n/).filter(line=>!line.trimStart().startsWith('通用营养参考：')).join('\n').trim();
  const description = prep?.userDescription
    ? normalized(prep.userDescription.dishName) === name ? prep.userDescription.text : ''
    : rawApplies && !legacyNote.includes('AI候选') ? legacyNote : '';
  return { rawText: rawApplies ? item.rawText : item.name, description, historicalRawOmitted: !rawApplies };
}

export const clarificationLabels = { clear: '清水煮', spicy: '川式麻辣', unknown: '做法暂不确定', other: '其他' } as const;

export function currentClarification(item: FoodItem) {
  const answer = item.preparation?.clarification;
  return answer && normalized(answer.dishName) === normalized(item.name) ? answer : undefined;
}

/** A single request builder keeps current user evidence separate from AI notes. */
export function buildDishRequestText(item: FoodItem) {
  const context = dishRequestContext(item), prep = item.preparation;
  const method = prep?.methodDishName && normalized(prep.methodDishName) === normalized(item.name) ? prep.method : '';
  const answer = currentClarification(item);
  const units = { g: 'g', ml: 'mL', piece: '个', serving: '份', package: '包' };
  return [
    `菜名：${item.name}；实际食用数量：${item.quantity.amount ?? '未知'}${units[item.quantity.unit]}`,
    `原文：${context.rawText}`,
    method && method !== '未说明' ? `本人选择的做法：${method}` : '',
    context.description ? `已有说明（请保留原始输入）：${context.description.replace(/[\r\n]+/g, '；')}` : '',
    answer ? `做法澄清：${clarificationLabels[answer.style]}${answer.text ? `：${answer.text.replace(/[\r\n]+/g, '；')}` : ''}` : '',
    item.recipe ? `这是整份配方，请识别整锅食材，仅保留本人明确的同名食材数量，未提供则未知；保留本人份额：${JSON.stringify(item.recipe.portion)}` : '请识别上述本次食用份的食材，仅保留本人明确的同名食材数量，未提供则未知；熟菜重量不等于生原料合重。无法确定时保留未知并提问。',
  ].filter(Boolean).join('\n');
}
