import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import { DateField } from "./DateField";

test("offers quick dates and expands the full calendar in the same sheet", async () => {
  const user = userEvent.setup();
  const onChange = vi.fn();
  render(<DateField label="用餐日期" value="2026-11-20" today="2026-11-20" onChange={onChange} />);
  const trigger = screen.getByRole("button", { name: "用餐日期，2026年11月20日" });
  await user.click(trigger);
  expect(screen.getByRole("button", { name: "今天" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "前天" })).toBeInTheDocument();
  expect(screen.queryByRole("grid")).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "昨天" }));
  expect(onChange).toHaveBeenCalledExactlyOnceWith("2026-11-19");
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(trigger).toHaveFocus();

  await user.click(screen.getByRole("button", { name: /用餐日期/ }));
  const sheet = screen.getByRole("dialog");
  await user.click(screen.getByRole("button", { name: "选择其他日期" }));
  expect(within(sheet).getByRole("grid", { name: "2026年11月" })).toBeInTheDocument();
});

test("navigates the month starting at the selected date and applies a day only when chosen", async () => {
  const user = userEvent.setup();
  const onChange = vi.fn();
  render(<DateField label="查看日期" value="2024-03-01" today="2026-11-20" onChange={onChange} />);
  const trigger = screen.getByRole("button", { name: /查看日期，/ });
  await user.click(trigger);
  await user.click(screen.getByRole("button", { name: "选择其他日期" }));
  expect(screen.getByRole("grid", { name: "2024年3月" })).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "上个月" }));
  expect(screen.getByRole("grid", { name: "2024年2月" })).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "下个月" }));
  expect(screen.getByRole("grid", { name: "2024年3月" })).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "返回今天" }));
  const grid = screen.getByRole("grid", { name: "2026年11月" });
  expect(onChange).not.toHaveBeenCalled();

  const day = within(grid).getByRole("button", { name: "2026-11-12" });
  expect(day).toHaveAccessibleDescription("2026年11月12日");
  await user.click(day);
  expect(onChange).toHaveBeenCalledExactlyOnceWith("2026-11-12");
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(trigger).toHaveFocus();
});

test("moves across calendar dates by keyboard and cancels with Escape", async () => {
  const user = userEvent.setup();
  const onChange = vi.fn();
  render(<DateField label="用餐日期" value="2026-11-20" today="2026-11-20" onChange={onChange} />);
  const trigger = screen.getByRole("button", { name: /用餐日期，/ });
  await user.tab();
  expect(trigger).toHaveFocus();
  await user.keyboard("{Enter}");
  await user.click(screen.getByRole("button", { name: "选择其他日期" }));
  const selected = screen.getByRole("button", { name: "2026-11-20" });
  selected.focus();
  await user.keyboard("{ArrowUp}{ArrowRight}");
  expect(screen.getByRole("button", { name: "2026-11-14" })).toHaveFocus();
  await user.keyboard("{Escape}");
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(trigger).toHaveFocus();
  expect(onChange).not.toHaveBeenCalled();
});

test.each([
  ["2026-10-26", "ArrowLeft", "2026年10月", "2026-10-25"],
  ["2026-12-06", "ArrowDown", "2026年12月", "2026-12-13"],
])("keeps moving keyboard focus from %s with %s beyond the grid", async (edge, key, month, target) => {
  const user = userEvent.setup();
  const onChange = vi.fn();
  render(<DateField label="查看日期" value="2026-11-20" today="2026-11-20" onChange={onChange} />);
  const trigger = screen.getByRole("button", { name: /查看日期，/ });
  await user.click(trigger);
  await user.click(screen.getByRole("button", { name: "选择其他日期" }));
  const grid = screen.getByRole("grid", { name: "2026年11月" });
  const edgeDay = within(grid).getByRole("button", { name: edge });
  act(() => edgeDay.focus());
  await user.keyboard(`{${key}}`);

  const nextGrid = screen.getByRole("grid", { name: month });
  const targetDay = within(nextGrid).getByRole("button", { name: target });
  expect(targetDay).toHaveFocus();
  expect(targetDay).toHaveAttribute("tabindex", "0");
  expect(onChange).not.toHaveBeenCalled();

  await user.keyboard("{Enter}");
  expect(onChange).toHaveBeenCalledExactlyOnceWith(target);
  expect(trigger).toHaveFocus();
});

test("honors the provided id and invalid state, and closes when disabled", async () => {
  const user = userEvent.setup();
  const props = {
    id: "meal-date",
    label: "用餐日期",
    value: "",
    today: "2026-11-20",
    invalid: true,
    onChange: vi.fn(),
  };
  const view = render(<DateField {...props} />);
  const trigger = screen.getByRole("button", { name: "用餐日期，请选择日期" });
  expect(trigger).toHaveAttribute("id", "meal-date");
  expect(trigger).toHaveAttribute("aria-invalid", "true");
  await user.click(trigger);
  await user.click(screen.getByRole("button", { name: "选择其他日期" }));
  expect(screen.getByRole("grid", { name: "2026年11月" })).toBeInTheDocument();

  view.rerender(<DateField {...props} disabled />);
  expect(trigger).toBeDisabled();
  expect(trigger).toHaveAttribute("aria-expanded", "false");
  await user.click(trigger);
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(props.onChange).not.toHaveBeenCalled();

  view.rerender(<DateField {...props} />);
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});
