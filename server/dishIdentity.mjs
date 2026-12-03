import { beefIngredient, porkIngredient } from './dishIngredientNames.mjs';

export class DishIdentityError extends Error {
  constructor() { super('菜品结果与本次请求不符'); this.code = 'dish_mismatch'; }
}
const normalized = value => value.normalize('NFKC').replace(/\s/g, '').toLowerCase();

/** Bounded consistency only, not verification of a full recipe or its nutrition. */
export function assertDishIdentity(suggestion, text) {
  const requested = text.match(/^菜名[：:]([^；;\n]+)/)?.[1]?.trim();
  if (!requested) return;
  if (normalized(requested) !== normalized(suggestion.dishName)) throw new DishIdentityError();
  if (!suggestion.ingredients.length) return;
  const primaryTitle = requested.replace(/鱼香|鱼露|牛油|牛奶|猪油|鸡精|鸡汁/g, '');
  const userText = text.split('\n').flatMap(line => {
    const match = line.match(/^(?:原文|已有说明（请保留原始输入）)[：:](.*)$/);
    return match ? [match[1]] : [];
  }).join('\n');
  const families = [
    [/牛肉|牛腩|牛里脊|黄牛/, beefIngredient, /牛肉|黄牛肉/],
    [/猪肉|猪里脊|五花肉/, porkIngredient, /猪肉/],
    [/鸡肉|鸡丁|鸡块|鸡胸|鸡腿/, /鸡肉|鸡丁|鸡块|鸡胸|鸡腿/, /鸡肉/],
    [/鱼/, /鱼|三文|鲑|鲈|鳜|鳕/, /鲈鱼|鳜鱼|草鱼|鲤鱼|鲫鱼|鳕鱼|鱼肉|鱼/],
    [/羊肉/, /羊肉/, /羊肉/],
  ];
  for (const [title, ingredient, excludedName] of families) {
    const excluded = new RegExp(`(?:不放|不要|不加|去掉|无)\\s*(?:${excludedName.source})(?=$|[\\s，、,；;。])`).test(userText);
    if (title.test(primaryTitle) && !excluded && !suggestion.ingredients.some(item => ingredient.test(item.name))) throw new DishIdentityError();
  }
}
