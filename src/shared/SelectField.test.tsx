import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { SelectField } from "./SelectField";
import { BottomSheet } from "./BottomSheet";
const options = [
  { value: "a", label: "第一项" },
  { value: "b", label: "不可选择", disabled: true },
  { value: "c", label: "很长的第三项名称，需要完整显示以便核对" },
];
function Harness() {
  const [value, setValue] = useState("a");
  return (
    <div className="app-frame" data-theme="dark">
      <SelectField
        label="选择食材"
        value={value}
        options={options}
        onChange={setValue}
      />
      <SelectField
        label="另一选择"
        value="a"
        options={options}
        onChange={() => {}}
      />
      <button>外部</button>
    </div>
  );
}
it("opens with keyboard, skips disabled options, selects and restores focus", () => {
  render(<Harness />);
  const trigger = screen.getByRole("combobox", { name: "选择食材" });
  trigger.focus();
  fireEvent.keyDown(trigger, { key: "ArrowDown" });
  expect(screen.getByRole("listbox")).toBeInTheDocument();
  fireEvent.keyDown(document.activeElement!, { key: "ArrowDown" });
  fireEvent.keyDown(document.activeElement!, { key: "Enter" });
  expect(trigger).toHaveTextContent(options[2].label);
  expect(trigger).toHaveFocus();
  expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
});
it("dismisses with Escape, outside and Tab; keeps only one panel open", () => {
  render(<Harness />);
  const first = screen.getByRole("combobox", { name: "选择食材" });
  fireEvent.click(first);
  expect(screen.getByRole("listbox").closest(".app-frame")).toHaveAttribute(
    "data-theme",
    "dark",
  );
  fireEvent.keyDown(document.activeElement!, { key: "Escape" });
  expect(first).toHaveFocus();
  fireEvent.click(first);
  fireEvent.pointerDown(screen.getByText("外部"));
  expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  fireEvent.click(first);
  fireEvent.click(screen.getByRole("combobox", { name: "另一选择" }));
  expect(screen.getAllByRole("listbox")).toHaveLength(1);
  fireEvent.keyDown(document.activeElement!, { key: "Tab" });
  expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
});
it("does not select disabled options and closes when trigger becomes disabled", () => {
  const view = render(
    <SelectField
      label="选择"
      value="a"
      options={options}
      onChange={() => {
        throw Error("disabled selected");
      }}
    />,
  );
  fireEvent.click(screen.getByRole("combobox"));
  fireEvent.click(screen.getByRole("option", { name: "不可选择" }));
  expect(screen.getByRole("listbox")).toBeInTheDocument();
  view.rerender(
    <SelectField
      label="选择"
      value="a"
      options={options}
      disabled
      onChange={() => {}}
    />,
  );
  expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
});
import { StrictMode } from "react";
import { vi } from "vitest";
it("honors Home and End and starts on an enabled option when the selected one is disabled", () => {
  render(
    <SelectField
      label="边界"
      value="b"
      options={options}
      onChange={() => {}}
    />,
  );
  const trigger = screen.getByRole("combobox");
  fireEvent.keyDown(trigger, { key: "End" });
  expect(screen.getByRole("option", { name: options[2].label })).toHaveFocus();
  fireEvent.keyDown(document.activeElement!, { key: "Home" });
  expect(screen.getByRole("option", { name: "第一项" })).toHaveFocus();
  fireEvent.keyDown(document.activeElement!, { key: "Escape" });
  fireEvent.click(trigger);
  expect(screen.getByRole("option", { name: "第一项" })).toHaveFocus();
});
it("traps mobile focus including programmatically focused options and cleans up StrictMode unmount", () => {
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  try {
    const view = render(
      <StrictMode>
        <Harness />
      </StrictMode>,
    );
    const trigger = screen.getByRole("combobox", { name: "选择食材" });
    fireEvent.click(trigger);
    expect(screen.getByRole("dialog")).toHaveAttribute("aria-modal", "true");
    expect(document.body).toHaveClass("overlay-open");
    screen.getByRole("button", { name: "外部" }).focus();
    expect(screen.getByRole("option", { name: "第一项" })).toHaveFocus();
    fireEvent.keyDown(document.activeElement!, { key: "Tab" });
    expect(
      screen.getByRole("option", { name: options[2].label }),
    ).toHaveFocus();
    fireEvent.keyDown(document.activeElement!, { key: "Tab" });
    expect(screen.getByRole("button", { name: "完成选择" })).toHaveFocus();
    fireEvent.pointerDown(view.container.querySelector(".overlay-backdrop")!);
    expect(trigger).toHaveFocus();
    expect(document.body).not.toHaveClass("overlay-open");
    fireEvent.click(trigger);
    view.unmount();
    expect(document.body).not.toHaveClass("overlay-open");
    render(<Harness />);
    fireEvent.click(screen.getByRole("combobox", { name: "选择食材" }));
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
  } finally {
    vi.unstubAllGlobals();
  }
});
it("keeps a newly opened menu when a queued document scroll arrives", () => {
  render(<Harness />);
  fireEvent.click(screen.getByRole("combobox", { name: "选择食材" }));
  fireEvent.scroll(document);
  expect(screen.getByRole("listbox")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("option", { name: options[2].label }));
  expect(screen.getByRole("combobox", { name: "选择食材" })).toHaveTextContent(
    options[2].label,
  );
});

it("closes a nested mobile choice before its sheet and retains the sheet scroll lock", () => {
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  function NestedChoice() {
    const [open, setOpen] = useState(false);
    return <>
      <button onClick={event => { event.currentTarget.focus(); setOpen(true); }}>打开面板</button>
      <BottomSheet open={open} title="面板" onClose={() => setOpen(false)}>
        <SelectField label="选择食材" value="a" options={options} onChange={() => {}} />
      </BottomSheet>
    </>;
  }
  try {
    render(<NestedChoice />);
    const opener = screen.getByRole("button", { name: "打开面板" });
    fireEvent.click(opener);
    const trigger = screen.getByRole("combobox", { name: "选择食材" });
    fireEvent.click(trigger);
    expect(screen.getByRole("option", { name: "第一项" })).toHaveFocus();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
    expect(document.body).toHaveClass("overlay-open");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(opener).toHaveFocus();
    expect(document.body).not.toHaveClass("overlay-open");
  } finally {
    vi.unstubAllGlobals();
  }
});

it("connects the combobox controls relationship to the actual listbox", () => {
  render(<Harness />);
  const trigger = screen.getByRole("combobox", { name: "选择食材" });
  fireEvent.click(trigger);
  expect(screen.getByRole("listbox")).toHaveAttribute(
    "id",
    trigger.getAttribute("aria-controls"),
  );
});

it("updates open sheet semantics, desktop anchoring and Tab mode across viewport changes", () => {
  let width = 390;
  let anchorLeft = 20;
  vi.stubGlobal("innerWidth", width);
  vi.stubGlobal("matchMedia", () => ({ matches: width <= 600 }));
  try {
    render(<Harness />);
    const trigger = screen.getByRole("combobox", { name: "选择食材" });
    vi.spyOn(trigger, "getBoundingClientRect").mockImplementation(
      () =>
        ({ left: anchorLeft, width: 120, top: 100, bottom: 144 }) as DOMRect,
    );
    fireEvent.click(trigger);
    const panel = screen.getByRole("dialog");
    expect(panel).toHaveAttribute("aria-modal", "true");
    expect(document.body).toHaveClass("overlay-open");
    const lastOption = screen.getByRole("option", { name: options[2].label });
    fireEvent.keyDown(document.activeElement!, { key: "ArrowDown" });
    expect(lastOption).toHaveFocus();
    width = 1280;
    anchorLeft = 256;
    vi.stubGlobal("innerWidth", width);
    fireEvent.resize(window);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(panel).not.toHaveAttribute("aria-modal");
    expect(document.body).not.toHaveClass("overlay-open");
    expect(panel.style.getPropertyValue("--choice-left")).toBe("256px");
    expect(lastOption).toHaveFocus();
    width = 390;
    anchorLeft = 20;
    vi.stubGlobal("innerWidth", width);
    fireEvent.resize(window);
    expect(panel).toHaveAttribute("role", "dialog");
    expect(panel).toHaveAttribute("aria-modal", "true");
    expect(document.body).toHaveClass("overlay-open");
    expect(lastOption).toHaveFocus();
    fireEvent.keyDown(document.activeElement!, { key: "Tab" });
    expect(screen.getByRole("button", { name: "完成选择" })).toHaveFocus();
    fireEvent.keyDown(document.activeElement!, { key: "Tab", shiftKey: true });
    expect(lastOption).toHaveFocus();
    fireEvent.resize(window); // Mobile keyboard/height resize must not dismiss the sheet.
    fireEvent.scroll(document);
    expect(screen.getByRole("listbox")).toBeInTheDocument();
    width = 1280;
    anchorLeft = 400;
    vi.stubGlobal("innerWidth", width);
    fireEvent.resize(window);
    expect(panel.style.getPropertyValue("--choice-left")).toBe("400px");
    expect(lastOption).toHaveFocus();
    fireEvent.keyDown(document.activeElement!, { key: "Tab" });
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
    fireEvent.click(trigger);
    expect(screen.getByRole("option", { name: "第一项" })).toHaveFocus();
  } finally {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  }
});
