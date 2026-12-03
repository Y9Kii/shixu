import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import { newMealInput } from "../domain/defaults";
import { newFoodItem } from "../domain/food";
import { normalizeIntake } from "../domain/normalizeIntake";
import type { MealRecord } from "../domain/types";
import { MealList } from "./MealList";

const item = newFoodItem("苹果");
item.quantity.amount = 100;
const input = { ...newMealInput("2026-11-20"), name: "苹果", items: [item] };
const record: MealRecord = {
  id: "meal",
  input,
  consumed: normalizeIntake(input),
  revision: 1,
  createdAt: "2026-11-20T08:00:00.000Z",
  updatedAt: "2026-11-20T08:00:00.000Z",
};

test("keeps the empty-list heading and recording guidance when the artwork fails", () => {
  const { container } = render(<MealList records={[]} onEdit={vi.fn()} onDelete={vi.fn()} />);
  const images = container.querySelectorAll("img");
  expect(images).toHaveLength(2);

  for (const image of images) fireEvent.error(image);

  expect(container.querySelector("img")).not.toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "还没有记录" })).toBeVisible();
  expect(screen.getByText(/点击「记一餐」/)).toBeVisible();
});

test("opens details from the row and keeps destructive actions in a separate sheet", async () => {
  const user = userEvent.setup();
  const onDelete = vi.fn();
  const onEdit = vi.fn();
  render(<MealList records={[record]} onEdit={onEdit} onDelete={onDelete} />);

  const summary = screen.getByRole("button", { name: "查看苹果" });
  expect(summary).toHaveAccessibleDescription(/午餐 · 热量待补充/);
  expect(screen.queryByText("100 g")).not.toBeInTheDocument();
  await user.click(summary);
  const detail = screen.getByRole("dialog", { name: "苹果" });
  expect(detail).toHaveTextContent("100 g");
  expect(detail).toHaveTextContent("营养待补充");
  expect(within(detail).queryByRole("button", { name: "删除记录" })).not.toBeInTheDocument();
  expect(onEdit).not.toHaveBeenCalled();
  await user.keyboard("{Escape}");
  expect(summary).toHaveFocus();

  await user.click(screen.getByRole("button", { name: "苹果的更多操作" }));
  expect(screen.getByRole("button", { name: "删除记录" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "再记一次" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "存为常吃" })).not.toBeInTheDocument();
  expect(onDelete).not.toHaveBeenCalled();
});

test("preserves raw text and closes details before reviewing saved food", async () => {
  const user = userEvent.setup();
  const saved = { ...record, input: { ...input, rawText: "100g苹果", inputNotes: ["需核对重量"] } };
  const onEdit = vi.fn(() => {
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
  render(<MealList records={[saved]} onEdit={onEdit} onDelete={vi.fn()} />);

  await user.click(screen.getByRole("button", { name: "查看苹果" }));
  const detail = within(screen.getByRole("dialog", { name: "苹果" }));
  expect(detail.getByText("已保留说明：需核对重量")).toBeVisible();
  await user.click(detail.getByText("查看原文与营养依据"));
  expect(detail.getByText("原文：100g苹果")).toBeVisible();
  await user.click(detail.getByRole("button", { name: "核对食物、份量和标注" }));
  expect(onEdit).toHaveBeenCalledWith(saved);
});
