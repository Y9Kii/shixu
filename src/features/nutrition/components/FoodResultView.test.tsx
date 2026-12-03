import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import userEvent from "@testing-library/user-event";
import { chooseDate } from "../../../test/chooseDate";
import { FoodClarificationSheet } from "./FoodClarificationSheet";
import { newFoodItem } from "../domain/food";
import { buildLocalFoodMatchPresentation } from "../domain/localFoodMatchPresentation";
import { itemDraft } from "./foodEditorDraft";
import { FoodResultView } from "./FoodResultView";

it("shows an ordinary food with editable meal metadata and one collapsed evidence section", async () => {
  const user = userEvent.setup();
  const onMealDateChange = vi.fn();
  const item = newFoodItem("苹果");
  item.quantity = { amount: 200, unit: "g" };
  const presentation = buildLocalFoodMatchPresentation(item, []);
  if (presentation.status === "superseded") throw new Error("Expected a local food match");
  render(<FoodResultView row={itemDraft(item)} item={item} presentation={presentation}
    preview={undefined} breakdown={null} mealDate="2026-11-19" today="2026-11-21" mealType="lunch"
    onMealDateChange={onMealDateChange} onMealTypeChange={() => {}} onEditFood={() => {}} onEditWholeMeal={() => {}} onRequestClarification={() => {}} />);
  expect(screen.queryByLabelText("用餐日期", { selector: 'input[type=date]' })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "用餐日期，2026年11月19日" })).toBeInTheDocument();
  await chooseDate(user, "用餐日期", "2026-11-20");
  expect(onMealDateChange).toHaveBeenCalledExactlyOnceWith("2026-11-20");
  expect(screen.getByRole("combobox", { name: "餐次" })).toHaveTextContent("午餐");
  expect(screen.getByRole("heading", { name: "苹果 · 200 克" })).toBeVisible();
  expect(screen.getByText("104 kcal")).toBeVisible();
  expect(screen.getByText("蛋白质")).toBeVisible();
  expect(screen.getByText("膳食纤维")).toBeVisible();
  for (const label of ["供能构成", "食物依据"]) {
    expect(screen.getByText(label).closest("details")).not.toHaveAttribute("open");
  }
  for (const name of presentation.candidateNames) expect(screen.getByText(name)).not.toBeVisible();
  fireEvent.click(screen.getByText("食物依据"));
  for (const name of presentation.candidateNames) expect(screen.getByText(name)).toBeVisible();
  expect(screen.queryByText(/AI|包装|更多记录方式|score|confidence|usda:|catalog|置信|分数|目录版本/i)).not.toBeInTheDocument();
  if (presentation.status === "ready" && presentation.evidence) {
    expect(screen.queryByText(presentation.evidence.catalogSnapshot, { exact: false })).not.toBeInTheDocument();
  }
});

function renderTenderloinSheet() {
  const item = newFoodItem("猪里脊");
  item.quantity = { amount: 100, unit: "g" };
  const presentation = buildLocalFoodMatchPresentation(item, []);
  if (presentation.status === "superseded" || !presentation.clarification) throw new Error("Expected a cut question");
  const onAnswer = vi.fn(), onDefer = vi.fn(), onClose = vi.fn();
  render(<FoodClarificationSheet open clarification={presentation.clarification}
    onAnswer={onAnswer} onDefer={onDefer} onClose={onClose} />);
  const sheet = within(screen.getByRole("dialog", { name: "帮助算得更准" }));
  return { sheet, onAnswer, onDefer, onClose };
}

it.each([
  ["里脊（去除可分离脂肪）", "tenderloinLeanOnly"],
  ["不确定", "unsure"],
])("submits the displayed cut answer %s", async (label, value) => {
  const user = userEvent.setup();
  const { sheet, onAnswer, onDefer } = renderTenderloinSheet();
  const choices = within(sheet.getByRole("group", { name: /部位/ }));
  expect(choices.getByRole("button", { name: "里脊（含可分离脂肪）" })).toBeVisible();
  expect(choices.queryByRole("button", { name: "稍后再说" })).not.toBeInTheDocument();
  await user.click(choices.getByRole("button", { name: label }));
  expect(onAnswer).toHaveBeenCalledExactlyOnceWith({ facet: "cut", value });
  expect(onDefer).not.toHaveBeenCalled();
});

it("defers the question without submitting an answer", async () => {
  const user = userEvent.setup();
  const { sheet, onAnswer, onDefer, onClose } = renderTenderloinSheet();
  await user.click(sheet.getByRole("button", { name: "稍后再说" }));
  expect(onDefer).toHaveBeenCalledTimes(1);
  expect(onAnswer).not.toHaveBeenCalled();
  expect(onClose).not.toHaveBeenCalled();
});
