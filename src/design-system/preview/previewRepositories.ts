import { createLocalRepository } from "../../features/nutrition/data/localRepository";
import { createLocalPersonalFoodRepository } from "../../features/nutrition/data/localPersonalFoodRepository";
import { newMealInput,newFact } from "../../features/nutrition/domain/defaults";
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
    // Explicit, in-memory design preview only. Never write these labels to a live repository.
    const demo=(text:string,partial=false)=>parseFoodText(text).items.map((item,index)=>{
      if(!partial || index!==0){
        item.label={basis:{kind:"per100g"},nutrients:{}};
        for(const [key,value] of Object.entries({energy:80,protein:2,fat:0,carbs:2,fiber:0})){
          const k=key as "energy"|"protein"|"fat"|"carbs"|"fiber";
          item.label.nutrients[k]={...newFact(k),value,source:"estimate",note:"虚构演示"};
        }
      }
      return item;
    });
    await repository.create({
      ...newMealInput("2026-12-01"), name: "一碗虚构星粒", mealType: "breakfast",
      items: demo("虚构星粒40g"),
    }, "preview-breakfast");
    const ingredients = demo("虚构云片120g，虚构星粒80g，虚构露滴8g",scene==="partial");
    const dish = newFoodItem("虚构云片拌星粒");
    dish.quantity = { amount: 200, unit: "g" };
    dish.recipe = { ingredients, portion: { kind: "fraction", amount: 1, total: 1 } };
    await repository.create({
      ...newMealInput("2026-12-01"), name: "虚构云片拌星粒", items: [dish],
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
