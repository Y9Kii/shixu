import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import { MealRecordingShell } from "./MealRecordingShell";

test("shows the child heading and content with no tab roles", () => {
  render(
    <MealRecordingShell title="修改餐食记录" isEditing busy={false}>
      <p>兼容编辑内容</p>
    </MealRecordingShell>,
  );

  expect(screen.getByRole("heading", { name: "修改餐食记录" })).toBeVisible();
  expect(screen.getByText("兼容编辑内容")).toBeVisible();
  expect(screen.queryByRole("tablist", { hidden: true })).not.toBeInTheDocument();
  expect(screen.queryByRole("tab", { hidden: true })).not.toBeInTheDocument();
  expect(screen.queryByRole("tabpanel", { hidden: true })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "返回记录方式" })).not.toBeInTheDocument();
});

test("allows returning to recording modes once the flow is no longer busy", async () => {
  const user = userEvent.setup();
  const onBackToModes = vi.fn();
  const props = { title: "整道菜", isEditing: false, onBackToModes };
  const { rerender } = render(<MealRecordingShell {...props} busy><p>内容</p></MealRecordingShell>);

  expect(screen.getByRole("button", { name: "返回记录方式" })).toBeDisabled();
  rerender(<MealRecordingShell {...props} busy={false}><p>内容</p></MealRecordingShell>);
  await user.click(screen.getByRole("button", { name: "返回记录方式" }));
  expect(onBackToModes).toHaveBeenCalledOnce();
});
