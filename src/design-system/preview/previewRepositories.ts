import { createLocalRepository } from "../../features/nutrition/data/localRepository";
import { createLocalPersonalFoodRepository } from "../../features/nutrition/data/localPersonalFoodRepository";
import { newMealInput } from "../../features/nutrition/domain/defaults";
import { newFoodItem } from "../../features/nutrition/domain/food";
import { parseFoodText } from "../../features/nutrition/domain/foodParser";

export type PreviewScene = "regular" | "partial" | "empty" | "long" | "unknown" | "mixed" | "four" | "decimal" | "wide";

export async function createPreviewRepositories(scene: PreviewScene) {
  const values = new Map<string, string>();
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
  };
  const repository = createLocalRepository(storage);
  const personalRepository = createLocalPersonalFoodRepository(storage);
  if (scene === "unknown" || scene === "mixed" || scene === "four" || scene === "decimal" || scene === "wide") {
    await repository.setTarget(1900);
    const input = { ...newMealInput("2026-12-01"), name: scene === "unknown" ? "一份还没有参考的家常菜" : "合成数值边界样本" };
    const values = scene === "wide" ? { energy: 1234567.89, protein: 64.2, fat: 38.1, carbs: 203.5, fiber: 12.8 } : scene === "mixed" ? { energy: 403.1, protein: 12 } : scene === "four"
      ? { energy: 1428.7, protein: 64.2, fat: 38.1, carbs: 203.5, fiber: 12.8 }
      : scene === "decimal" ? { energy: 1428.1234567, protein: 29.9, fat: 10.4, carbs: 6.7, fiber: 3 } : {};
    for (const [key, value] of Object.entries(values)) {
      const field = key as keyof typeof input.nutrients;
      input.nutrients[field] = { ...input.nutrients[field]!, value, source: "manual" };
    }
    await repository.create(input, "preview-edge");
    if (scene === "mixed") {
      const other = { ...newMealInput("2026-12-01"), name: "另一份覆盖不同的合成餐食", mealType: "dinner" as const };
      for (const [key, value] of Object.entries({ fat: 8, carbs: 12, fiber: 3 })) {
        const field = key as keyof typeof other.nutrients;
        other.nutrients[field] = { ...other.nutrients[field]!, value, source: "manual" };
      }
      await repository.create(other, "preview-edge-other");
    }
    return { repository, personalRepository, storage };
  }
  if (scene !== "empty") {
    await repository.setTarget(1900);
    await repository.create({
      ...newMealInput("2026-12-01"), name: "一碗燕麦", mealType: "breakfast",
      items: parseFoodText("燕麦40g").items,
    }, "preview-breakfast");
    const ingredients = parseFoodText("鸡胸肉120g，杏鲍菇80g，花生油8g").items;
    if (scene !== "partial") ingredients[0].reference = {
      catalogId: "tfda:I0402402", preparationConfirmed: true, portionConfirmed: true,
      gramsPerUnit: null, matchMethod: "manual",
    };
    const dish = newFoodItem("鸡胸肉炒杏鲍菇");
    dish.quantity = { amount: 200, unit: "g" };
    dish.recipe = { ingredients, portion: { kind: "fraction", amount: 1, total: 1 } };
    await repository.create({
      ...newMealInput("2026-12-01"), name: "鸡胸肉炒杏鲍菇", items: [dish],
    }, "preview-lunch");
    if (scene === "long") {
      for (let i = 0; i < 12; i++) await repository.create({
        ...newMealInput("2026-12-01"),
        name: `慢炖时蔬与谷物组合——长中文与待补记录的阅读测试 ${i + 1}`,
        mealType: i % 2 ? "snack" : "dinner",
        items: parseFoodText("未匹配的自制时蔬120g，燕麦40g").items,
      }, `preview-long-${i}`);
    }
  }
  return { repository, personalRepository, storage };
}
