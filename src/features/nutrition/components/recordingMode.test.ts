import { expect, test } from "vitest";
import { newMealInput } from "../domain/defaults";
import { newFoodItem } from "../domain/food";
import { newRecipe } from "../domain/recipe";
import { recordingModeForInput } from "./recordingMode";

test("defaults a new meal and plain foods to food mode", () => {
  expect(recordingModeForInput()).toBe("food");
  expect(recordingModeForInput({ ...newMealInput("2026-11-19"), items: [] })).toBe("food");
  const first = newFoodItem("苹果");
  const second = newFoodItem("鸡蛋");
  expect(recordingModeForInput({ ...newMealInput("2026-11-19"), items: [first] })).toBe("food");
  expect(recordingModeForInput({ ...newMealInput("2026-11-19"), items: [first, second] })).toBe("food");
});

test("keeps a manually labeled food in food mode", () => {
  const item = newFoodItem("苹果");
  item.label = { basis: { kind: "per100g" }, nutrients: {} };
  expect(recordingModeForInput({ ...newMealInput("2026-11-19"), items: [item] })).toBe("food");
});

test("recognizes one recipe and one package without storing a mode", () => {
  const dish = newFoodItem("番茄炒蛋");
  dish.recipe = newRecipe();
  const packaged = newFoodItem("酸奶");
  packaged.label = { entryMode: "package", basis: { kind: "per100g" }, nutrients: {} };
  expect(recordingModeForInput({ ...newMealInput("2026-11-19"), items: [dish] })).toBe("dish");
  expect(recordingModeForInput({ ...newMealInput("2026-11-19"), items: [packaged] })).toBe("package");
});

test("recognizes a meal of multiple packages as package mode", () => {
  const yogurt = newFoodItem("酸奶");
  yogurt.label = { entryMode: "package", basis: { kind: "per100g" }, nutrients: {} };
  const oatBar = newFoodItem("燕麦棒");
  oatBar.label = { entryMode: "package", basis: { kind: "unspecified" }, nutrients: {} };
  expect(recordingModeForInput({ ...newMealInput("2026-11-19"), items: [yogurt, oatBar] })).toBe("package");
});

test("keeps mixed historical shapes in the compatibility mode", () => {
  const rice = newFoodItem("米饭");
  const packaged = newFoodItem("酸奶");
  packaged.label = { entryMode: "package", basis: { kind: "unspecified" }, nutrients: {} };
  expect(recordingModeForInput({ ...newMealInput("2026-11-19"), items: [rice, packaged] })).toBe("legacy");
});

test("keeps a single historical item with both a recipe and a package label in compatibility mode", () => {
  const item = newFoodItem("番茄炒蛋");
  item.recipe = newRecipe();
  item.label = { entryMode: "package", basis: { kind: "per100g" }, nutrients: {} };
  expect(recordingModeForInput({ ...newMealInput("2026-11-19"), items: [item] })).toBe("legacy");
});
