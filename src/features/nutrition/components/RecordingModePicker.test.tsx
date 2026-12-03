import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import { RecordingModePicker } from "./RecordingModePicker";

test("shows three full-width choices with concrete descriptions", async () => {
  const user = userEvent.setup();
  const onSelect = vi.fn();
  render(<RecordingModePicker busy={false} onSelect={onSelect} onCancel={vi.fn()} />);
  expect(screen.getByRole("heading", { name: "这餐怎么记？" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /食物与份量.*知道食物和数量/ })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /整道菜.*按菜名估算/ })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /包装食品.*包装营养表/ })).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: /整道菜/ }));
  expect(onSelect).toHaveBeenCalledWith("dish");
});

test("offers a single exit to the diet home", async () => {
  const user = userEvent.setup();
  const onCancel = vi.fn();
  const onSelect = vi.fn();
  render(<RecordingModePicker busy={false} onSelect={onSelect} onCancel={onCancel} />);

  expect(screen.getAllByRole("button")).toHaveLength(4);
  await user.click(screen.getByRole("button", { name: "返回饮食" }));
  expect(onCancel).toHaveBeenCalledOnce();
  expect(onSelect).not.toHaveBeenCalled();
});

test("disables choices and exit while busy", () => {
  render(<RecordingModePicker busy onSelect={vi.fn()} onCancel={vi.fn()} />);

  for (const button of screen.getAllByRole("button")) {
    expect(button).toBeDisabled();
  }
});
