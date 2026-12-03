import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { it, expect } from "vitest";
import { MealList } from "./components/MealList";
import { newMealInput } from "./domain/defaults";
import { newFoodItem } from "./domain/food";
import { normalizeIntake } from "./domain/normalizeIntake";
import type { MealRecord } from "./domain/types";
it("shows saved recipe portion and collapsed ingredient provenance without meal raw text", async () => {
  const user = userEvent.setup();
  const ingredient = newFoodItem("番茄");
  ingredient.quantity.amount = 200;
  ingredient.reference = {
    catalogId: "usda:170457",
    preparationConfirmed: true,
    portionConfirmed: true,
    gramsPerUnit: null,
  };
  const item = newFoodItem("番茄菜");
  item.recipe = {
    ingredients: [ingredient, newFoodItem("未知盐")],
    portion: { kind: "cookedWeight", amount: 200, total: 400 },
  };
  const input = { ...newMealInput("2026-10-28"), name: "午餐", items: [item] };
  const record: MealRecord = {
    id: "meal",
    input,
    consumed: normalizeIntake(input),
    revision: 1,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  const view = render(
    <MealList records={[record]} onEdit={() => {}} onDelete={() => {}} />,
  );
  await user.click(screen.getByRole("button", { name: "查看午餐" }));
  const detail = within(screen.getByRole("dialog", { name: "午餐" }));
  expect(detail.getByText("200/400g熟成品 · 50%")).toBeInTheDocument();
  const provenance = detail.getByText("配料与营养依据");
  expect(provenance.closest("details")).not.toHaveAttribute("open");
  await user.click(provenance);
  expect(detail.getByRole("link", { name: /USDA/ })).toHaveAttribute(
    "href",
    "https://fdc.nal.usda.gov/food-details/170457/nutrients",
  );
  expect(detail.getByText(/生，可食部原料/)).toBeInTheDocument();
  expect(detail.getByText(/未知盐：/)).toHaveTextContent("营养未知");
  item.recipe.portion = { kind: "fraction", amount: 1, total: 2 };
  view.rerender(
    <MealList
      records={[{ ...record, input: { ...input, items: [item] } }]}
      onEdit={() => {}}
      onDelete={() => {}}
    />,
  );
  expect(detail.getByText("1/2份 · 50%")).toBeInTheDocument();
});
