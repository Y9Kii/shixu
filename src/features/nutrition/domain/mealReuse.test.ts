import { expect, test } from "vitest";
import { inputWithFacts } from "../../../test/fixtures";
import { newFoodItem } from "./food";
import { copyMealForDate } from "./mealReuse";
import { newFact } from "./defaults";

test("repeating a meal changes the date and every food/recipe/history descendant ID without sharing annotations", () => {
  const input = inputWithFacts({ energy: 210 });
  const milk = newFoodItem("虚构牛奶", "milk");
  milk.quantity = { amount: 180, unit: "ml" };
  milk.label = { basis: { kind: "per100ml" }, nutrients: { energy: { ...input.nutrients.energy, note: "包装标注", source: "label" } } };
  const dish = newFoodItem("虚构炖菜", "dish");
  dish.recipe = { ingredients: [milk], portion: { kind: "fraction", amount: 1, total: 3 } };
  dish.history = [{ note: "旧份额", recipe: structuredClone(dish.recipe) }];
  input.items = [dish];
  const before = structuredClone(input);
  const copy = copyMealForDate(input, "2026-10-26");
  expect(copy.date).toBe("2026-10-26");
  expect(copy.items![0].id).not.toBe("dish");
  expect(copy.items![0].recipe!.ingredients[0].id).not.toBe("milk");
  expect(copy.items![0].history[0].recipe!.ingredients[0].id).not.toBe("milk");
  expect(copy.items![0].recipe!.portion).toEqual({ kind: "fraction", amount: 1, total: 3 });
  expect(copy.items![0].recipe!.ingredients[0].quantity).toEqual({ amount: 180, unit: "ml" });
  expect(copy.items![0].recipe!.ingredients[0].label).toEqual(milk.label);
  copy.items![0].recipe!.ingredients[0].label!.nutrients.energy!.note = "副本修改";
  copy.nutrients.energy.history.push({ value: 20, unit: "kcal", source: "manual" });
  expect(input).toEqual(before);
});

test("legacy whole-meal inputs remain independent and invalid target dates are rejected", () => {
  const input = inputWithFacts({ protein: 0 });
  expect(copyMealForDate(input, "2026-10-26").items).toBeUndefined();
  expect(() => copyMealForDate(input, "2026-02-30")).toThrow();
});

test("reusing a package with pending nutrition keeps its package label and basis", () => {
  const input = inputWithFacts({});
  const packaged = newFoodItem("燕麦棒");
  packaged.label = { entryMode: "package", basis: { kind: "unspecified" }, nutrients: {} };
  input.items = [packaged];

  const copy = copyMealForDate(input, "2026-10-26");

  expect(copy.items![0].label).toEqual({
    entryMode: "package",
    basis: { kind: "unspecified" },
    nutrients: {},
  });
});

test("reusing a meal removes legacy AI nutrition from live recipe ingredients but keeps verified evidence", () => {
  const input = inputWithFacts({});
  const oldAiIngredient = newFoodItem("旧模型食材", "old-ai");
  oldAiIngredient.quantity = { amount: 100, unit: "g" };
  oldAiIngredient.label = {
    basis: { kind: "per100g" },
    nutrients: {
      energy: {
        ...newFact("energy"),
        value: 260,
        source: "estimate",
        note: "AI候选（旧模型）；每100g营养推断；仅供核对",
      },
    },
  };
  oldAiIngredient.manual.fiber = {
    ...newFact("fiber"),
    value: 3,
    source: "manual",
    note: "本人补充",
  };
  const packaged = newFoodItem("包装酸奶", "package-label");
  packaged.quantity = { amount: 100, unit: "g" };
  packaged.label = {
    basis: { kind: "per100g" },
    nutrients: {
      energy: {
        ...newFact("energy"),
        value: 80,
        source: "label",
        note: "包装标注",
      },
    },
  };
  const dish = newFoodItem("旧 AI 菜品", "old-dish");
  dish.recipe = {
    ingredients: [oldAiIngredient, packaged],
    portion: { kind: "fraction", amount: 1, total: 1 },
  };
  input.items = [dish];

  const copy = copyMealForDate(input, "2026-10-27");
  const [copiedAi, copiedPackage] = copy.items![0].recipe!.ingredients;

  expect(copiedAi.label).toBeNull();
  expect(copiedAi.manual.fiber?.value).toBe(3);
  expect(copiedPackage.label?.nutrients.energy?.value).toBe(80);
  expect(input.items[0].recipe!.ingredients[0].label?.nutrients.energy?.value).toBe(260);
});

test.each(["manual", "label"] as const)("reusing keeps a %s fact that was verified after an old AI note", source => {
  const input = inputWithFacts({});
  const verified = newFoodItem("已核对食品");
  verified.quantity = { amount: 100, unit: "g" };
  verified.label = {
    basis: { kind: "per100g" },
    nutrients: {
      energy: {
        ...newFact("energy"),
        value: 120,
        source,
        note: "AI候选（旧模型）；本人已经核对",
      },
    },
  };
  input.items = [verified];

  const copy = copyMealForDate(input, "2026-10-27");

  expect(copy.items![0].label?.nutrients.energy).toMatchObject({ value: 120, source });
});
