import { newFoodItem } from "../../features/nutrition/domain/food";
import { parseFoodText } from "../../features/nutrition/domain/foodParser";
import { itemDraft } from "../../features/nutrition/components/foodEditorDraft";

export function createDishSpecimen() {
  const item = newFoodItem("鸡胸肉炒杏鲍菇", "design-dish");
  item.quantity = { amount: 200, unit: "g" };
  item.recipe = {
    ingredients: parseFoodText("鸡胸肉120g，杏鲍菇80g，花生油8g").items,
    portion: { kind: "fraction", amount: 1, total: 1 },
  };
  return itemDraft(item);
}
