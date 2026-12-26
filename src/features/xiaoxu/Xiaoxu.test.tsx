import { StrictMode, type ComponentProps } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import type { Reply } from "./types";
import { Xiaoxu } from "./Xiaoxu";

type Ask = ComponentProps<typeof Xiaoxu>["ask"];
const question = "今天吃了多少蛋白质？";
const answer: Reply = {
  kind: "answer",
  text: "已知小计 20 克，另有缺项。",
  sources: [{ title: "饮食记录", location: "当天的早餐", excerpt: "示例记录" }],
};
const button = (name: string) => screen.getByRole("button", { name });
const field = () => screen.getByRole("textbox");

async function start(ask: Ask) {
  const user = userEvent.setup();
  const { unmount } = render(<StrictMode><Xiaoxu ask={ask} /></StrictMode>);
  await user.click(button("小序"));
  return { user, unmount };
}

test("suggestions, expandable evidence and a typed follow-up use the last successful question", async () => {
  const ask = vi.fn<Ask>().mockResolvedValueOnce(answer)
    .mockResolvedValue({ kind: "unknown", text: "没有可用的记录。", sources: [] });
  const { user } = await start(ask);
  expect(screen.getByRole("dialog", { name: "问问小序" })).toBeInTheDocument();
  expect(button("关闭")).toHaveFocus();
  expect(button("发送")).toBeDisabled();
  expect(ask).not.toHaveBeenCalled();
  await user.click(button(question));
  expect(ask).toHaveBeenCalledWith(question, expect.any(AbortSignal), undefined);
  expect(screen.getByText(answer.text)).toBeVisible();
  expect(screen.getByText("示例记录")).not.toBeVisible();
  await user.click(screen.getByText(/查看来源/));
  expect(screen.getByText("饮食记录")).toBeVisible();
  expect(screen.getByText("当天的早餐")).toBeVisible();
  expect(screen.getByText("示例记录")).toBeVisible();
  await user.type(field(), "  那昨天呢？ {Enter}");
  expect(ask).toHaveBeenLastCalledWith("那昨天呢？", expect.any(AbortSignal), question);
  expect(screen.getByText("没有可用的记录。")).toBeVisible();
  expect(screen.getAllByText(/查看来源/)).toHaveLength(1);
  expect(field()).toHaveValue("");
  await user.keyboard("{Escape}");
  expect(button("小序")).toHaveFocus();
  await user.click(button("小序"));
  expect(screen.getByText(answer.text)).toBeVisible();
});

test("blank input and Chinese IME confirmation do not send, Shift+Enter keeps a line break", async () => {
  const ask = vi.fn<Ask>().mockResolvedValue(answer);
  const { user } = await start(ask);
  await user.type(field(), "   {Enter}");
  await user.type(field(), "今天");
  fireEvent.keyDown(field(), { key: "Enter", isComposing: true });
  fireEvent.keyDown(field(), { key: "Enter", keyCode: 229 });
  fireEvent.keyDown(field(), { key: "Escape", isComposing: true });
  await user.keyboard("{Shift>}{Enter}{/Shift}吃了什么？");
  expect(field()).toHaveValue("   今天\n吃了什么？");
  expect(ask).not.toHaveBeenCalled();
  await user.click(button("发送"));
  expect(ask).toHaveBeenCalledWith("今天\n吃了什么？", expect.any(AbortSignal), undefined);
});

test("a failure keeps the original text for retry without exposing an internal error", async () => {
  const ask = vi.fn<Ask>().mockRejectedValueOnce(new Error("internal detail")).mockResolvedValue(answer);
  const { user } = await start(ask);
  await user.click(button(question));
  expect(screen.getByRole("alert")).toHaveTextContent("问题已保留");
  expect(screen.queryByText("internal detail")).not.toBeInTheDocument();
  expect(field()).toHaveValue(question);
  await user.click(button("重试"));
  expect(ask).toHaveBeenCalledTimes(2);
  expect(ask).toHaveBeenLastCalledWith(question, expect.any(AbortSignal), undefined);
  expect(screen.getByText(answer.text)).toBeVisible();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

test("cancel isolates late replies even when a new lookup is still pending", async () => {
  let finishOld!: (reply: Reply) => void;
  let finishNew!: (reply: Reply) => void;
  const ask = vi.fn<Ask>()
    .mockImplementationOnce(() => new Promise(resolve => { finishOld = resolve; }))
    .mockImplementationOnce(() => new Promise(resolve => { finishNew = resolve; }));
  const { user } = await start(ask);
  await user.click(button(question));
  expect(button("包装上每份怎么换算？")).toBeDisabled();
  fireEvent.keyDown(field(), { key: "Enter" });
  expect(ask).toHaveBeenCalledTimes(1);
  await user.click(button("取消"));
  expect(ask.mock.calls[0][1].aborted).toBe(true);
  expect(field()).toHaveValue(question);
  expect(button("重试")).toBeEnabled();
  await user.clear(field());
  await user.type(field(), "那昨天呢？{Enter}");
  await act(async () => finishOld({ ...answer, text: "迟到的结果" }));
  expect(screen.queryByText("迟到的结果")).not.toBeInTheDocument();
  expect(button("取消")).toBeEnabled();
  expect(ask).toHaveBeenLastCalledWith("那昨天呢？", expect.any(AbortSignal), undefined);
  await act(async () => finishNew(answer));
  expect(screen.getByText(answer.text)).toBeVisible();
});

test("closing and unmounting both abort active lookups, remounting starts fresh", async () => {
  const ask = vi.fn<Ask>().mockResolvedValueOnce(answer).mockImplementation(() => new Promise(() => {}));
  const { user, unmount } = await start(ask);
  await user.click(button(question));
  await user.type(field(), "再查一次{Enter}");
  await user.keyboard("{Escape}");
  expect(ask.mock.calls[1][1].aborted).toBe(true);
  expect(button("小序")).toHaveFocus();
  await user.click(button("小序"));
  await user.click(button("重试"));
  expect(ask.mock.calls[2][1].aborted).toBe(false);
  unmount();
  expect(ask.mock.calls[2][1].aborted).toBe(true);
  await start(ask);
  expect(field()).toHaveValue("");
  expect(screen.queryByText(answer.text)).not.toBeInTheDocument();
});

test("overlong pastes stay editable without silently sending a truncated question", async () => {
  const ask = vi.fn<Ask>().mockResolvedValue(answer);
  const { user } = await start(ask);
  const value = "问".repeat(301);
  await user.click(field());
  await user.paste(value);
  await user.keyboard("{Enter}");
  expect(field()).toHaveValue(value);
  expect(button("发送")).toBeDisabled();
  expect(screen.getByRole("alert")).toHaveTextContent("300");
  expect(ask).not.toHaveBeenCalled();
  await user.keyboard("{Backspace}{Enter}");
  expect(ask).toHaveBeenCalledWith("问".repeat(300), expect.any(AbortSignal), undefined);
});
