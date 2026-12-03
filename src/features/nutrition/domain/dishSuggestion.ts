import { newFoodItem, reviseFoodItem, type FoodItem } from './food';
import type { AiDishResponse, AiDishIngredient } from '../../../services/ai/dishClient';
import { newRecipe } from './recipe';
import { inferPreparation } from './preparation';
import { automaticFoodReference } from './foodParser';
import { catalogEntryById } from './foodCatalog';
import { dishRequestContext, buildDishRequestText } from './dishRequestContext';
import { dishIngredientFacts, reconcileDishRecordingFacts } from '../../../../shared/dishInputFacts.mjs';

type Weighing = ReturnType<typeof dishIngredientFacts>['weighing'];
export const weighingLabels: Record<Weighing, string> = {
  'default-raw': '默认按生重', raw: '本人注明生重', cooked: '本人注明熟重', conflict: '生熟基准待核对',
};

function weighingReference(ingredient: AiDishIngredient, weighing: Weighing) {
  if (weighing === 'conflict') return undefined;
  const name = ingredient.name.replace(/[（）()\s]|生原料|生重|生|原料/g, '');
  if (/^(甜椒|青椒)$/.test(name)) return undefined;
  const quantity = { amount: ingredient.amount, unit: ingredient.unit };
  const cooked = weighing === 'cooked';
  if (!cooked && /熟|炒|煎|炸|烤|炖|蒸|煮/.test(name)) return undefined;
  const rawWholeEgg = !cooked && /^(鸡蛋|全蛋|蛋)$/.test(name) ? catalogEntryById('usda:171287')?.name : undefined;
  // Try the complete name first: words such as 生抽 use 生 as part of their identity.
  for (const query of new Set([ingredient.name.trim(), name, cooked ? `${name}熟` : `${name}生原料`, rawWholeEgg])) {
    if (!query) continue;
    const reference = automaticFoodReference(query, quantity);
    if (reference && catalogEntryById(reference.catalogId)?.attributes.state === (cooked ? 'cooked' : 'raw')) return reference;
  }
  return undefined;
}
export function applyDishSuggestion(parent: FoodItem, response: AiDishResponse): FoodItem {
  if (!response.suggestion.ingredients.length) throw new Error('请先补充食材，不能采用空配方。');
  const origin = `AI候选（${response.model}）；待本人核对`;
  const text = buildDishRequestText(parent);
  const suggestion = reconcileDishRecordingFacts(response.suggestion, text);
  const ingredients = suggestion.ingredients.map(ingredient => {
    const item = newFoodItem(ingredient.name);
    item.quantity = { amount: ingredient.amount, unit: ingredient.unit };
    const { weighing, quantity: inputQuantity } = dishIngredientFacts(ingredient.name, text);
    const quantity = inputQuantity?.approximate ? '原文近似量' : ingredient.quantityBasis === 'provided' ? '原文数量' : '份量未知';
    item.preparation = { method: '未说明', referenceSelection: 'none', note: `${quantity}（初始候选 ${ingredient.amount ?? '未知'}${ingredient.unit}）；${origin}；${weighingLabels[weighing]}；${ingredient.reason}` };
    const reference = weighingReference(ingredient, weighing);
    if (reference) {
      item.preparation.referenceSelection = 'explicit';
      item.reference = reference;
    }
    return item;
  });
  const scope = parent.recipe ? '候选按整份配方原料；保留原有本人份额，请核对整锅基准' : '候选按本次食用份的原料情景；保留原始实际数量；不是整锅熟重';
  const userDescription = dishRequestContext(parent).description;
  return reviseFoodItem(parent, {
    recipe: { ...newRecipe(), ...(parent.recipe ? { portion: parent.recipe.portion } : {}), ingredients },
    preparation: { ...parent.preparation, method: parent.preparation?.method ?? inferPreparation(parent.name), referenceSelection: 'none', ...(userDescription ? { userDescription: { dishName: parent.name, text: userDescription } } : {}), note: [parent.preparation?.note, origin, scope, response.suggestion.summary, ...response.suggestion.questions].filter(Boolean).join('；') },
  }, `${origin}；采用食材候选，原文、实际数量与已有营养优先保留。`);
}
