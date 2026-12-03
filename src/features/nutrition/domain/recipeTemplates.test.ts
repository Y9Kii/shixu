import { expect, it } from "vitest";
import * as templates from "./recipeTemplates";

it.each(["番茄炒蛋", "西红柿炒蛋", "番茄炒鸡蛋", "西红柿炒鸡蛋"])("suggests raw ingredients with unknown quantities for %s", name => {
  const template = templates.recipeTemplate(name)!;
  expect(template.name).toBe(name);
  expect(template.ingredients.map(i => i.name)).toEqual(["番茄(生)", "鸡蛋(生)", "用油待补"]);
  expect(template.ingredients.map(i => i.quantity.amount)).toEqual([null, null, null]);
  expect(template.ingredients.map(i => i.reference?.catalogId ?? null)).toEqual(["usda:170457", "usda:171287", null]);
  expect(template.ingredients[0].preparation?.referenceSelection).toBe("explicit");
  expect(template.ingredients[1].preparation?.method).toBe("生食");
  expect(template.ingredients[2].manual).toEqual({});
});
it("creates independent ingredients and returns null for unknown dishes", () => {
  const a = templates.recipeTemplate("番茄炒蛋")!, b = templates.recipeTemplate("番茄炒蛋")!;
  expect(new Set([...a.ingredients, ...b.ingredients].map(i => i.id)).size).toBe(6);
  a.ingredients[0].quantity.amount = 200;
  expect(b.ingredients[0].quantity.amount).toBeNull();
  expect(templates.recipeTemplate("蛋炒饭")).toBeNull();
});
it("does not reuse raw nutrients for explicit cooked weights, or discard oil on conflicting input", () => {
  const { ingredients } = templates.recipeTemplate("番茄炒蛋", "番茄熟重100g，鸡蛋100g，不放油，花生油5g")!;
  expect(ingredients[0].quantity.amount).toBe(100);
  expect(ingredients[0].reference).toBeNull();
  expect(ingredients[2].name).toBe("用油待补");
});
