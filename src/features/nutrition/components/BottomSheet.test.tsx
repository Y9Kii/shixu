import { useState } from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { BottomSheet } from "./BottomSheet";

function Harness({ mounted = true }: { mounted?: boolean }) {
  const [open, setOpen] = useState(false);
  return <>
    <button onClick={() => setOpen(true)}>打开修改</button>
    {mounted && <BottomSheet open={open} title="修改食物" onClose={() => setOpen(false)}>
      <input aria-label="名称" />
      <button>最后一个</button>
      <div style={{ display: "none" }}><input aria-label="收起的字段" /></div>
      <div hidden><button>隐藏操作</button></div>
    </BottomSheet>}
  </>;
}

test("focuses Done, cycles visible controls both ways, and restores the trigger after Escape", async () => {
  const user = userEvent.setup();
  const { container } = render(<Harness />);
  const trigger = screen.getByRole("button", { name: "打开修改" });
  await user.click(trigger);
  const dialog = screen.getByRole("dialog", { name: "修改食物" });
  expect(container).not.toContainElement(dialog);
  expect(dialog).toHaveAttribute("aria-modal", "true");
  const done = within(dialog).getByRole("button", { name: "完成" });
  expect(done).toHaveFocus();
  await user.tab({ shift: true });
  expect(within(dialog).getByRole("button", { name: "最后一个" })).toHaveFocus();
  await user.tab();
  expect(done).toHaveFocus();
  await user.tab();
  expect(within(dialog).getByRole("textbox")).toHaveFocus();
  await user.keyboard("{Escape}");
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(trigger).toHaveFocus();
});

test("restores focus when unmounted while open", async () => {
  const user = userEvent.setup();
  const view = render(<Harness />);
  const trigger = screen.getByRole("button", { name: "打开修改" });
  await user.click(trigger);
  view.rerender(<Harness mounted={false} />);
  expect(trigger).toHaveFocus();
});

test("keeps Escape available after clicking the sheet title and restores focus", async () => {
  const user = userEvent.setup();
  render(<Harness />);
  const trigger = screen.getByRole("button", { name: "打开修改" });
  await user.click(trigger);
  await user.click(screen.getByRole("heading", { name: "修改食物" }));
  await user.keyboard("{Escape}");
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(trigger).toHaveFocus();
  await user.click(trigger);
  screen.getByRole("button", { name: "完成" }).blur();
  expect(document.body).toHaveFocus();
  await user.keyboard("{Escape}");
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(trigger).toHaveFocus();
});

test.each([false, true])("keeps Tab inside after clicking static content (shift=%s)", async shift => {
  const user = userEvent.setup();
  render(<Harness />);
  const trigger = screen.getByRole("button", { name: "打开修改" });
  await user.click(trigger);
  const dialog = screen.getByRole("dialog");
  await user.click(within(dialog).getByRole("heading"));
  expect(dialog).toContainElement(document.activeElement as HTMLElement);
  await user.tab({ shift });
  expect(dialog).toContainElement(document.activeElement as HTMLElement);
  expect(trigger).not.toHaveFocus();
  // A field can also disappear or lose focus without a click.
  (document.activeElement as HTMLElement).blur();
  await user.tab({ shift });
  expect(dialog).toContainElement(document.activeElement as HTMLElement);
  expect(trigger).not.toHaveFocus();
});

test("closes on Done or the backdrop and stays open for clicks inside", async () => {
  const user = userEvent.setup();
  render(<Harness />);
  const trigger = screen.getByRole("button", { name: "打开修改" });
  await user.click(trigger);
  await user.click(screen.getByRole("textbox"));
  await user.click(screen.getByRole("button", { name: "完成" }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  await user.click(trigger);
  await user.click(screen.getByRole("dialog").parentElement!.querySelector(".overlay-backdrop")!);
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(trigger).toHaveFocus();
});
