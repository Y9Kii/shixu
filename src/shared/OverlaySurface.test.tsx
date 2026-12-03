import { cloneElement, StrictMode, useState } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import { ConfirmDialog } from "../app/ConfirmDialog";
import { OverlaySurface } from "./OverlaySurface";

function OverlayHarness({ onClose, initiallyOpen = false }: { onClose?: () => void; initiallyOpen?: boolean }) {
  const [open, setOpen] = useState(initiallyOpen);
  return <div className="app-frame" data-theme="dark">
    <button onClick={() => setOpen(true)}>打开</button>
    <OverlaySurface open={open} title="测试小窗" variant="sheet" closeLabel="完成" onClose={() => {
      onClose?.();
      setOpen(false);
    }}>
      <input aria-label="名称" />
      <button>最后一个</button>
    </OverlaySurface>
  </div>;
}

test("traps focus, locks background scroll, closes with Escape and restores the trigger", async () => {
  const user = userEvent.setup();
  const { rerender } = render(<OverlayHarness />);
  const trigger = screen.getByRole("button", { name: "打开" });
  await user.click(trigger);
  const dialog = screen.getByRole("dialog", { name: "测试小窗" });
  expect(dialog).toHaveAttribute("aria-modal", "true");
  expect(dialog.closest(".app-frame")).toHaveAttribute("data-theme", "dark");
  expect(document.body).toHaveClass("overlay-open");
  const done = within(dialog).getByRole("button", { name: "完成" });
  expect(done).toHaveFocus();
  await user.tab({ shift: true });
  expect(within(dialog).getByRole("button", { name: "最后一个" })).toHaveFocus();
  await user.tab();
  expect(done).toHaveFocus();
  await user.tab();
  const field = within(dialog).getByRole("textbox", { name: "名称" });
  expect(field).toHaveFocus();
  const onClose = vi.fn();
  rerender(<OverlayHarness onClose={onClose} />);
  expect(field).toHaveFocus();
  await user.keyboard("{Escape}");
  expect(onClose).toHaveBeenCalledOnce();
  expect(screen.queryByRole("dialog", { name: "测试小窗" })).not.toBeInTheDocument();
  expect(document.body).not.toHaveClass("overlay-open");
  expect(trigger).toHaveFocus();
});

test("an initially open overlay keeps focus and backdrop dismissal when it reparents to the app frame", async () => {
  const user = userEvent.setup();
  const { rerender } = render(<OverlayHarness initiallyOpen />);
  rerender(<OverlayHarness initiallyOpen />);
  const dialog = screen.getByRole("dialog", { name: "测试小窗" });
  const frame = dialog.closest(".app-frame");
  expect(frame).toHaveAttribute("data-theme", "dark");
  expect.soft(within(dialog).getByRole("button", { name: "完成" })).toHaveFocus();
  await user.tab({ shift: true });
  expect.soft(within(dialog).getByRole("button", { name: "最后一个" })).toHaveFocus();
  await user.click(frame!.querySelector(".overlay-backdrop")!);
  expect(screen.queryByRole("dialog", { name: "测试小窗" })).not.toBeInTheDocument();
  expect(document.body).not.toHaveClass("overlay-open");
});

test("reparenting a lower overlay preserves the top overlay's focus and Escape ownership", async () => {
  const user = userEvent.setup();
  const closeOuter = vi.fn();
  const closeInner = vi.fn();
  const outer = <OverlaySurface open title="外层" variant="sheet" closeLabel="完成" onClose={closeOuter}>
    <button>编辑</button>
  </OverlaySurface>;
  function frame(outerOverlay: typeof outer, innerOpen: boolean) {
    return <div className="app-frame">
      {outerOverlay}
      <OverlaySurface open={innerOpen} title="内层" variant="dialog" closeLabel="取消" onClose={closeInner}>
        <button>确认</button>
      </OverlaySurface>
    </div>;
  }
  const { rerender } = render(frame(outer, false));
  expect(screen.getByRole("dialog", { name: "外层" }).closest(".app-frame")).toBeNull();
  rerender(frame(outer, true));
  expect(screen.getByRole("dialog", { name: "外层" }).closest(".app-frame")).toBeNull();
  const cancel = screen.getByRole("button", { name: "取消" });
  expect(cancel).toHaveFocus();
  rerender(frame(cloneElement(outer), true));
  const lowerDialog = screen.getByRole("dialog", { name: "外层" });
  expect(lowerDialog.closest(".app-frame")).toHaveClass("app-frame");
  expect.soft(cancel).toHaveFocus();
  const topLayer = cancel.closest(".overlay-layer")!;
  const lowerLayer = lowerDialog.closest(".overlay-layer")!;
  expect.soft(Number(getComputedStyle(topLayer).zIndex)).toBeGreaterThan(Number(getComputedStyle(lowerLayer).zIndex));
  await user.keyboard("{Escape}");
  expect(closeInner).toHaveBeenCalledOnce();
  expect(closeOuter).not.toHaveBeenCalled();
});

test("does not dismiss a dangerous dialog from its backdrop", () => {
  const onClose = vi.fn();
  render(<OverlaySurface open title="删除记录" variant="dialog" dismissOnBackdrop={false} onClose={onClose}>
    <button>删除</button>
  </OverlaySurface>);
  fireEvent.pointerDown(document.querySelector(".overlay-backdrop")!);
  expect(onClose).not.toHaveBeenCalled();
});

function NestedOverlays({
  mounted = true,
  innerTrigger = "enabled",
}: {
  mounted?: boolean;
  innerTrigger?: "enabled" | "removed" | "disabled";
}) {
  const [outerOpen, setOuterOpen] = useState(false);
  const [innerOpen, setInnerOpen] = useState(false);
  return <>
    <button onClick={() => setOuterOpen(true)}>打开外层</button>
    {mounted && <OverlaySurface open={outerOpen} title="外层" variant="sheet" closeLabel="完成" onClose={() => setOuterOpen(false)}>
      {innerTrigger !== "removed" && (
        <button disabled={innerTrigger === "disabled"} onClick={() => setInnerOpen(true)}>打开内层</button>
      )}
      <OverlaySurface open={innerOpen} title="内层" variant="dialog" closeLabel="取消" onClose={() => setInnerOpen(false)}>
        <button>确认</button>
      </OverlaySurface>
    </OverlaySurface>}
  </>;
}

test("the top overlay receives focus and Escape, and the remaining overlay keeps the scroll lock", async () => {
  const user = userEvent.setup();
  render(<StrictMode><NestedOverlays /></StrictMode>);
  const outerTrigger = screen.getByRole("button", { name: "打开外层" });
  await user.click(outerTrigger);
  const innerTrigger = screen.getByRole("button", { name: "打开内层" });
  await user.click(innerTrigger);
  expect(screen.getByRole("button", { name: "取消" })).toHaveFocus();
  await user.tab({ shift: true });
  expect(screen.getByRole("button", { name: "确认" })).toHaveFocus();
  await user.keyboard("{Escape}");
  expect(screen.queryByRole("dialog", { name: "内层" })).not.toBeInTheDocument();
  expect(screen.getByRole("dialog", { name: "外层" })).toBeInTheDocument();
  expect(innerTrigger).toHaveFocus();
  expect(document.body).toHaveClass("overlay-open");
  await user.keyboard("{Escape}");
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(document.body).not.toHaveClass("overlay-open");
  expect(outerTrigger).toHaveFocus();
});

test.each(["removed", "disabled"] as const)("returns focus to the outer overlay when the inner trigger is %s", async innerTrigger => {
  const user = userEvent.setup();
  const { rerender } = render(<NestedOverlays />);
  await user.click(screen.getByRole("button", { name: "打开外层" }));
  await user.click(screen.getByRole("button", { name: "打开内层" }));
  rerender(<NestedOverlays innerTrigger={innerTrigger} />);
  await user.keyboard("{Escape}");
  expect(screen.queryByRole("dialog", { name: "内层" })).not.toBeInTheDocument();
  const outerDialog = screen.getByRole("dialog", { name: "外层" });
  expect(within(outerDialog).getByRole("button", { name: "完成" })).toHaveFocus();
  expect(document.body).toHaveClass("overlay-open");
});

test("unmounting both overlays releases the lock and restores the outside trigger", async () => {
  const user = userEvent.setup();
  const { rerender } = render(<NestedOverlays />);
  const trigger = screen.getByRole("button", { name: "打开外层" });
  await user.click(trigger);
  await user.click(screen.getByRole("button", { name: "打开内层" }));
  rerender(<NestedOverlays mounted={false} />);
  expect(document.body).not.toHaveClass("overlay-open");
  expect(trigger).toHaveFocus();
});

test("confirmation focuses Cancel and blocks Escape while busy", async () => {
  const user = userEvent.setup();
  const onCancel = vi.fn();
  const { rerender } = render(<ConfirmDialog title="删除记录" description="删除所选记录。" confirm="删除" onConfirm={vi.fn()} onCancel={onCancel} />);
  expect(screen.getByRole("button", { name: "取消" })).toHaveFocus();
  rerender(<ConfirmDialog title="删除记录" description="删除所选记录。" confirm="删除" busy onConfirm={vi.fn()} onCancel={onCancel} />);
  await user.keyboard("{Escape}");
  expect(onCancel).not.toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "正在处理…" })).toBeDisabled();
  rerender(<ConfirmDialog title="删除记录" description="删除所选记录。" confirm="删除" onConfirm={vi.fn()} onCancel={onCancel} />);
  await user.keyboard("{Escape}");
  expect(onCancel).toHaveBeenCalledOnce();
});
