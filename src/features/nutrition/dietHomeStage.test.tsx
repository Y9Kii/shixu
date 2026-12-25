import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FitnessApp } from "../../app/FitnessApp";
import { inputWithFacts, memoryStorage } from "../../test/fixtures";
import { createLocalRepository } from "./data/localRepository";
import { newFoodItem } from "./domain/food";
import { privatePreview } from "./domain/privateNutrition";
import { CookbookNutrition, dishReviewState } from "./components/DishCookbook";
import { itemDraft } from "./components/foodEditorDraft";
import { NutritionAmounts } from "./components/NutritionAmounts";

test("diet home opens nested history and keeps the diet nav selected", async () => {
  window.history.replaceState(null, "", "#today");
  const user = userEvent.setup();
  const repository = createLocalRepository(memoryStorage());
  await repository.create({ ...inputWithFacts({ energy: 104 }), date: "2026-11-20", name: "苹果" }, "diet-home-apple");
  render(<FitnessApp repository={repository} today="2026-11-20" />);

  const navigation = within(screen.getByRole("navigation", { name: "手机应用导航" }));
  const links = navigation.getAllByRole("link");
  expect(links).toHaveLength(3);
  expect(links[0]).toHaveAccessibleName("饮食");
  expect(links[1]).toHaveAccessibleName("训练");
  expect(links[2]).toHaveAccessibleName("我的");
  await user.click(await screen.findByRole("button", { name: "查看全部记录" }));
  expect(screen.getByRole("heading", { name: "饮食记录" })).toBeInTheDocument();
  expect(navigation.getByRole("link", { name: "饮食" })).toHaveAttribute("aria-current", "page");
  await user.click(screen.getByRole("button", { name: "返回饮食" }));
  expect(screen.getByRole("button", { name: "记一餐" })).toBeInTheDocument();
});

function traceItem() {
  const name = "虚构星粒";
  const attributes = { state: "raw" as const, method: "raw", skin: "notApplicable" };
  const quantity = { amount: 100, unit: "g" as const };
  const preview = privatePreview({
    mode: "synthetic", credit: "测试", info: { name, food: "cn:test", basis: "edible", parent: null },
    ref: { ...attributes, id: "cn:test-ref", notices: [], sample: {
      source: "虚构", code: "test", version: "1", conditions: "测试", basis: "per100g", energyUnit: "kcal",
      values: { energy: 8, protein: 2, fat: 0, carbs: null, fiber: "trace", sodium: null },
    } },
    request: { term: name, selection: { ...attributes, quantity, ref: "cn:test-ref" } },
  });
  if (preview.status !== "ready") throw Error("虚构样品未通过核对");
  return { ...newFoodItem(name), quantity, label: preview.label };
}

test.each(["同餐", "跨餐", "无食材明细的旧餐", "仅微量"])("首页分开标明微量和缺项：%s", async scenario => {
  window.history.replaceState(null, "", "#today");
  const repository = createLocalRepository(memoryStorage());
  const meal = inputWithFacts({});
  const unknown = newFoodItem("虚构未知");
  unknown.quantity.amount = scenario === "仅微量" ? 0 : 5;
  // Two trace items in one meal must not mask a separate missing meal.
  const items = [traceItem(), traceItem(), ...(scenario === "同餐" || scenario === "仅微量" ? [unknown] : [])];
  await repository.create({ ...meal, items }, "one");
  if (scenario === "跨餐") await repository.create({ ...meal, items: [unknown] }, "two");
  if (scenario === "无食材明细的旧餐") await repository.create(meal, "two");
  render(<FitnessApp repository={repository} today={meal.date} homeDesign="converged" />);
  const macros = within(await screen.findByRole("region", { name: "今日营养" }));
  const value = (label: string) => macros.getByText(label).nextElementSibling;
  expect(value("膳食纤维")).toHaveTextContent(scenario === "仅微量" ? /^微量$/ : /^微量另有缺项$/);
  expect(value("碳水")).toHaveTextContent(/^—$/);
  expect(value("脂肪")).toHaveTextContent(scenario === "仅微量" ? /^0 克含估算$/ : /^0 克已知小计 · 含估算$/);
});

test("历史统计区分仅微量、另有缺项和未记餐的日子", async () => {
  window.history.replaceState(null, "", "#today");
  const repository = createLocalRepository(memoryStorage());
  const user = userEvent.setup();
  const meal = inputWithFacts({});
  await repository.create({ ...meal, items: [traceItem()] }, "trace");
  await repository.create({ ...meal, date: "2026-10-15" }, "unknown");
  render(<FitnessApp repository={repository} today={meal.date} homeDesign="converged" />);
  await user.click(await screen.findByRole("button", { name: "查看全部记录" }));
  await user.click(screen.getByText("营养统计"));
  const fiber = (days: number) => within(screen.getByRole("region", { name: `近 ${days} 天营养统计` }))
    .getByRole("row",{name:/膳食纤维.*微量/});
  expect(fiber(7)).not.toHaveTextContent("另有缺项");
  await user.click(screen.getByRole("button",{name:"近 30 天"}));
  expect(fiber(30)).toHaveTextContent("另有缺项");
});

test("普通记餐与菜品核对均保留微量旁的缺项说明", () => {
  const dish = newFoodItem("虚构组合");
  dish.recipe = { portion: { kind: "fraction", amount: 1, total: 2 }, ingredients: [traceItem(), newFoodItem("虚构未知")] };
  const review = dishReviewState(itemDraft(dish), 0);
  render(<>
    <CookbookNutrition review={review} />
    <NutritionAmounts title="记餐预览" portions={{ items: [dish] }} nutrients={review.nutrients} />
  </>);
  expect(screen.getAllByText("另有缺项")).toHaveLength(2);
});
