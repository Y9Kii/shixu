import { StrictMode, type ComponentProps } from "react";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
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
const positionHint = "位置仅供查阅，条文及适用条件请核对相应版本原文。";

async function start(ask: Ask) {
  const user = userEvent.setup();
  const { unmount } = render(<StrictMode><Xiaoxu ask={ask} /></StrictMode>);
  await user.click(button("小序"));
  return { user, unmount };
}

test("只有明确启用才显示选项，切换和重开都不会自动发送问题或上一轮内容", async () => {
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json({ cloud: true }))
    .mockResolvedValueOnce(Response.json({ cloud: true }))
    .mockResolvedValueOnce(Response.json({ cloud: "true" }));
  vi.stubGlobal("fetch", fetch);
  try {
    const ask = vi.fn<Ask>().mockResolvedValueOnce(answer).mockResolvedValue({
      kind: "answer", mode: "model", text: "示例。[1]", sources: answer.sources,
    });
    const { user } = await start(ask);
    const check = () => screen.getByRole("checkbox", { name: /DeepSeek/ });
    expect(check()).not.toBeChecked();
    await user.click(button(question));
    await user.click(check());
    expect(ask).toHaveBeenCalledTimes(1);
    const notice = /每题最多调用 DeepSeek 3 次，可能分别计费。会发送当前输入全文，包括你填写的用餐细节。按需发送最多十二条获准资料及出处、定位索引、本题推算和草稿。不联网搜索。已保存的餐食、档案、设置和对话历史不上传。请勿填写身份信息、病史或密钥。/;
    expect(field()).toHaveAccessibleDescription(notice);
    expect(check()).toHaveAccessibleDescription(notice);
    await user.type(field(), "已知小计是什么？{Enter}");
    expect(ask).toHaveBeenLastCalledWith("已知小计是什么？", expect.any(AbortSignal), { mode: "cloud" });
    expect(screen.getByText(/DeepSeek 生成/)).toBeVisible();
    await user.click(button("关闭"));
    await user.click(button("小序"));
    expect(check()).not.toBeChecked();
    await user.type(field(), "再问一次{Enter}");
    expect(ask).toHaveBeenLastCalledWith("再问一次", expect.any(AbortSignal), undefined);
    await user.click(button("关闭"));
    await user.click(button("小序"));
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(fetch).toHaveBeenCalledTimes(3);
  } finally { vi.unstubAllGlobals(); }
});

test("本机说明与统计分别标注，操作指引不作为下一次统计的上下文", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ cloud: true })));
  try {
    const ask = vi.fn<Ask>().mockResolvedValueOnce({
      kind: "answer", text: "点「再记一次」。", sources: [{ title: "食序使用说明", location: "饮食记录" }],
    }).mockResolvedValueOnce(answer);
    const { user } = await start(ask);
    await user.click(screen.getByRole("checkbox", { name: /DeepSeek/ }));
    await user.type(field(), "昨天的午餐怎么复制？{Enter}");
    const log = within(screen.getByRole("log"));
    expect(log.getByText("本机说明")).toBeVisible();
    expect(log.queryByText(/本机统计|DeepSeek 生成/)).toBeNull();
    await user.type(field(), "今天热量多少？{Enter}");
    expect(ask).toHaveBeenLastCalledWith("今天热量多少？", expect.any(AbortSignal), { mode: "cloud" });
    expect(log.getByText("本机统计")).toBeVisible();
  } finally { vi.unstubAllGlobals(); }
});

test("云端模式中无据、仅定位与本机统计不标模型生成，引用编号对应资料片段", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ cloud: true })));
  try {
    const ask = vi.fn<Ask>().mockResolvedValueOnce({
      kind: "unknown", text: "未找到足够的资料。", sources: [],
    }).mockResolvedValueOnce({
      kind: "locate", text: "请查原文。", sources: [{ title: "合成手册", location: "第三章" }],
    }).mockResolvedValueOnce(answer).mockResolvedValueOnce({
      kind: "answer", mode: "model", text: "对比两版说明。[1][2]",
      sources: [
        { title: "合成手册 1 版", location: "第一章", excerpt: "示例甲。" },
        { title: "合成手册 2 版", location: "第二章", excerpt: "示例乙。" },
      ],
    });
    const { user } = await start(ask);
    await user.click(screen.getByRole("checkbox", { name: /DeepSeek/ }));
    await user.type(field(), "请查资料。{Enter}");
    const log = within(screen.getByRole("log"));
    expect(log.getByText("未找到足够的资料。")).toBeVisible();
    expect(log.queryByText(/查看/)).toBeNull();
    await user.type(field(), "在哪里查？{Enter}");
    expect(log.getByText("资料位置")).toBeVisible();
    expect(log.getByRole("list", { name: "资料位置" })).toBeVisible();
    expect(log.getByRole("list", { name: "资料位置" })).toHaveAccessibleDescription(positionHint);
    expect(log.getByText(positionHint)).toBeVisible();
    expect(log.getByText("第三章")).toBeVisible();
    await user.type(field(), "今天热量多少？{Enter}");
    expect(log.getByText("本机统计")).toBeVisible();
    expect(log.queryByText(/DeepSeek 生成/)).toBeNull();
    await user.type(field(), "比较两个版本。{Enter}");
    expect(log.getByText(/DeepSeek 生成/)).toBeVisible();
    expect(log.getByText("对比两版说明。[1][2]")).toBeVisible();
    await user.click(log.getByText("查看引用资料（2）"));
    const rows = within(log.getByRole("list", { name: "引用资料" })).getAllByRole("listitem");
    expect(rows[0]).toHaveTextContent("[1] 合成手册 1 版第一章示例甲。");
    expect(rows[1]).toHaveTextContent("[2] 合成手册 2 版第二章示例乙。");
    expect(log.queryByText(/原文摘录/)).toBeNull();
    await user.click(button("关闭"));
    await user.click(button("小序"));
    expect(screen.getByRole("checkbox")).not.toBeChecked();
    expect(screen.getByText(/DeepSeek 生成/)).toBeVisible();
  } finally { vi.unstubAllGlobals(); }
});

test("缺证时展示具体核实建议，资料位置直接可读且独立于引用编号", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ cloud: true })));
  try {
    const ask = vi.fn<Ask>().mockResolvedValueOnce({
      kind: "guidance", text: "你使用的是哪一版？请先看封面日期。", sources: [],
      positions: [{ title: "合成目录", location: "附录甲" }],
    }).mockResolvedValueOnce({
      kind: "answer", mode: "model", text: "按年度列出附录。[1]",
      guidance: "还需核实年份。\n<em>请看封面。</em>",
      sources: [{ title: "合成索引", location: "第一章", excerpt: "按年度编排。" }],
      positions: [{ title: "合成手册", location: "附录乙" }],
    });
    const { user } = await start(ask);
    await user.click(screen.getByRole("checkbox", { name: /DeepSeek/ }));
    await user.type(field(), "哪一页？{Enter}");
    const log = within(screen.getByRole("log"));
    expect(log.getByText("DeepSeek 回复，请核对。")).toBeVisible();
    expect(log.getByText("你使用的是哪一版？请先看封面日期。")).toBeVisible();
    expect(log.queryByText(/DeepSeek 生成|查看引用资料/)).toBeNull();
    expect(log.queryByRole("note")).toBeNull();
    expect(log.getByText("附录甲")).toBeVisible();
    await user.type(field(), "附录怎样排序？{Enter}");
    const positions = log.getAllByRole("list", { name: "资料位置" });
    expect(positions.map(list => list.textContent)).toEqual(["合成目录附录甲", "合成手册附录乙"]);
    for (const list of positions) expect(list).toHaveAccessibleDescription(positionHint);
    expect(log.getByText("附录乙")).toBeVisible();
    expect(log.getByText("按年度编排。")).not.toBeVisible();
    const note = log.getByRole("note", { name: "补充建议" });
    expect(note).toBeVisible();
    expect(note).toHaveTextContent("DeepSeek 补充建议，需另行核实。");
    expect(note.textContent).toContain("还需核实年份。\n<em>请看封面。</em>");
    expect(note).not.toHaveTextContent(/按年度列出附录|附录乙/);
    await user.click(log.getByText("查看引用资料（1）"));
    expect(log.getByRole("list", { name: "引用资料" })).toHaveTextContent("[1] 合成索引第一章按年度编排。");
    expect(log.getByRole("list", { name: "引用资料" })).not.toHaveTextContent("核实年份");
    expect(note).toBeVisible();
    expect(log.getByText("附录乙")).toBeVisible();
  } finally { vi.unstubAllGlobals(); }
});

test("本机资料模式展示片段与出处，不出现云端选项，资料可折叠", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ library: true, cloud: false })));
  try {
    const ask = vi.fn<Ask>().mockResolvedValue({
      kind: "library", text: "以下为本机资料片段。", sources: [
        { title: "示例读物", location: "第一章", excerpt: "本机合成片段。\n<em>纯文本</em>" },
      ],
      positions: [{ title: "示例手册", location: "附表三" }],
    });
    const { user } = await start(ask);
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(field()).toHaveAccessibleDescription(/^仅查本机资料，不调用生成模型。\s*$/);
    await user.type(field(), "如何核对？{Enter}");
    expect(ask).toHaveBeenLastCalledWith("如何核对？", expect.any(AbortSignal), { mode: "library" });
    const log = within(screen.getByRole("log"));
    expect(log.getByText("本机检索，未调用生成模型。")).toBeVisible();
    expect(log.getByText("示例读物")).toBeVisible();
    expect(log.getByText("第一章")).toBeVisible();
    expect(log.getByText(/本机合成片段/).textContent).toContain("<em>纯文本</em>");
    await user.click(log.getByText("查看本机资料片段（1）"));
    expect(log.getByText(/本机合成片段/)).not.toBeVisible();
    expect(log.getByText("附表三")).toBeVisible();
    expect(log.getByRole("list", { name: "资料位置" })).toHaveAccessibleDescription(positionHint);
    expect(screen.queryByText(/DeepSeek/)).toBeNull();
  } finally { vi.unstubAllGlobals(); }
});

test.each([{ library: true, cloud: true }, { library: "true", cloud: false }])(
  "冲突或错误的能力声明不能切换到模型或资料模式 %#", async capabilities => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json(capabilities)));
    try {
      const ask = vi.fn<Ask>().mockResolvedValue(answer);
      const { user } = await start(ask);
      expect(screen.queryByRole("checkbox")).toBeNull();
      await user.type(field(), "如何核对？{Enter}");
      expect(ask).toHaveBeenLastCalledWith("如何核对？", expect.any(AbortSignal), undefined);
    } finally { vi.unstubAllGlobals(); }
  },
);

test.each([
  ["locate", "资料位置", "请查原文。"],
  ["clarify", "请补充信息", "想核对哪个版本？"],
  ["safety", "安全提醒", "无法保证食用安全。"],
] as const)("混合答复 %s 的文字和本机统计分开展示", async (kind, label, text) => {
  const sources = kind === "locate" ? [{ title: "合成手册", location: "第二章" }] : [];
  const { user } = await start(vi.fn<Ask>().mockResolvedValue({ kind, text, sources, local: answer }));
  await user.click(button(question));
  const log = within(screen.getByRole("log"));
  expect(log.getByText("本机统计")).toBeVisible();
  expect(log.getByText(answer.text)).toBeVisible();
  expect(log.getByText(label)).toBeVisible();
  expect(log.getByText(text)).toBeVisible();
  expect(log.queryByText(/模型生成|DeepSeek 生成/)).toBeNull();
  if (kind === "locate") {
    expect(log.getAllByText("查看来源（1）")).toHaveLength(1);
    expect(log.getByText("第二章")).toBeVisible();
    expect(log.getByText("示例记录")).not.toBeVisible();
  }
});

test("统计按钮有明确参数，后续输入不带上轮原问", async () => {
  const ask = vi.fn<Ask>().mockResolvedValueOnce(answer)
    .mockResolvedValue({ kind: "unknown", text: "没有可用的记录。", sources: [] });
  const { user } = await start(ask);
  expect(screen.getByRole("dialog", { name: "问问小序" })).toBeInTheDocument();
  expect(button("关闭")).toHaveFocus();
  expect(button("发送")).toBeDisabled();
  expect(ask).not.toHaveBeenCalled();
  await user.click(button(question));
  expect(ask).toHaveBeenCalledWith(question, expect.any(AbortSignal), { local: { action: "total", ranges: ["today"], meals: [], nutrients: ["protein"] } });
  expect(screen.getByText(answer.text)).toBeVisible();
  expect(screen.getByText("示例记录")).not.toBeVisible();
  await user.click(screen.getByText(/查看来源/));
  expect(screen.getByText("饮食记录")).toBeVisible();
  expect(screen.getByText("当天的早餐")).toBeVisible();
  expect(screen.getByText("示例记录")).toBeVisible();
  await user.type(field(), "  那昨天呢？ {Enter}");
  expect(ask).toHaveBeenLastCalledWith("那昨天呢？", expect.any(AbortSignal), undefined);
  expect(screen.getByText("没有可用的记录。")).toBeVisible();
  expect(screen.getAllByText(/查看来源/)).toHaveLength(1);
  expect(field()).toHaveValue("");
  await user.keyboard("{Escape}");
  expect(button("小序")).toHaveFocus();
  await user.click(button("小序"));
  expect(screen.getByText(answer.text)).toBeVisible();
});

test("本机统计和模型生成分开显示，原文编号只对应模型引用", async () => {
  const generated: Reply = {
    kind: "answer", mode: "synthesis", local: answer,
    text: "缺项不能当成零。[2]\n小计仍会汇总已知值。[1][2]",
    sources: [
      { title: "说明甲", location: "第一节", excerpt: "小计只汇总已知值。" },
      { title: "说明乙", location: "第二节", excerpt: "没有标注不等于零。\n<em>留空</em>" },
    ],
  };
  const { user } = await start(vi.fn<Ask>().mockResolvedValue(generated));
  await user.type(field(), "今天蛋白质多少，为什么只算小计？{Enter}");
  expect(screen.getByText("本机统计")).toBeVisible();
  expect(screen.getByText(answer.text)).toBeVisible();
  expect(screen.getByText(/本机模型生成/)).toBeVisible();
  expect(screen.getByText(/缺项不能当成零/).textContent).toContain(generated.text);
  expect(screen.getByText("说明甲")).not.toBeVisible();
  await user.click(screen.getByText("查看来源原文（2）"));
  expect(screen.getByText("示例记录")).not.toBeVisible();
  const originals = screen.getByRole("list", { name: "引用原文" });
  expect(originals).toBeVisible();
  const rows = within(originals).getAllByRole("listitem");
  expect(rows).toHaveLength(2);
  expect(rows[0]).toHaveTextContent("[1] 说明甲");
  expect(rows[1]).toHaveTextContent("[2] 说明乙");
  expect(rows[1].textContent).toContain(generated.sources[1].excerpt);
  await user.click(screen.getByText("查看来源（1）"));
  expect(screen.getByText("示例记录")).toBeVisible();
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
