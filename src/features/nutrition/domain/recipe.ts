import type { FoodItem } from "./food";
export interface Recipe {
  ingredients: FoodItem[];
  portion: {
    kind: "fraction" | "cookedWeight";
    amount: number;
    total: number | null;
  };
}
export function newRecipe(): Recipe {
  return {
    ingredients: [],
    portion: { kind: "fraction", amount: 1, total: 1 },
  };
}
export function recipeRatio(recipe: Recipe): number {
  const { amount, total, kind } = recipe.portion;
  if (total === null || !Number.isFinite(total) || total <= 0)
    throw new Error(
      kind === "cookedWeight"
        ? "请填写整锅熟成品总重；不能用原料合重代替。"
        : "总份数必须大于零。",
    );
  if (!Number.isFinite(amount) || amount < 0 || amount > total)
    throw new Error("本人食用量必须在零与整锅量之间。");
  return amount / total;
}
