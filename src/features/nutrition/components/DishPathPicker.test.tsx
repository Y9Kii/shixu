import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import { DishPathPicker } from "./DishPathPicker";

test("explains the two dish paths before rendering either form", async () => {
  const user = userEvent.setup();
  const onSelect = vi.fn();
  render(<DishPathPicker onSelect={onSelect} />);
  await user.click(screen.getByRole("button", { name: /按菜名估算.*大致份量/ }));
  expect(onSelect).toHaveBeenCalledWith("estimate");
  expect(screen.getByRole("button", { name: /按食物详细计算.*称过/ })).toBeInTheDocument();
});

test("selects ingredient entry", async () => {
  const user = userEvent.setup();
  const onSelect = vi.fn();
  render(<DishPathPicker onSelect={onSelect} />);
  await user.click(screen.getByRole("button", { name: /按食物详细计算.*称过/ }));
  expect(onSelect).toHaveBeenCalledWith("ingredients");
});
