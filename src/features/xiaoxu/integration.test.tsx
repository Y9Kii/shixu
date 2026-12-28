import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { FitnessApp } from "../../app/FitnessApp";
import { createPreviewRepositories } from "../../design-system/preview/previewRepositories";

it("本机资料入口先在浏览器查个人统计，通用问题只把本次原问和模式交给食序服务", async () => {
  window.history.replaceState(null, "", "#today");
  const repos = await createPreviewRepositories("partial");
  const user = userEvent.setup();
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json({ cloud: false, library: true }))
    .mockResolvedValueOnce(Response.json({
      kind: "library", text: "以下是检索到的资料片段。", sources: [
        { title: "合成说明", location: "第一节", excerpt: "小计包括已有数值。" },
      ],
    }));
  vi.stubGlobal("fetch", fetch);
  try {
    render(<FitnessApp {...repos} today="2026-12-01" homeDesign="converged" coreDesign="editorial" />);
    await user.click(await screen.findByRole("button", { name: "小序" }));
    const dialog = within(await screen.findByRole("dialog", { name: "问问小序" }));
    await dialog.findByText("仅查本机资料，不调用生成模型。");
    const input = dialog.getByRole("textbox");
    await user.click(dialog.getByRole("button", { name: "近7天的热量怎么样？" }));
    expect(dialog.getByRole("log")).toHaveTextContent("102.4 千卡");
    expect(fetch).toHaveBeenCalledTimes(1);
    await user.type(input, "什么是已知小计？{Enter}");
    expect(await dialog.findByText("小计包括已有数值。")).toBeVisible();
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(fetch).toHaveBeenLastCalledWith("/api/xiaoxu", expect.objectContaining({
      method: "POST", body: JSON.stringify({ question: "什么是已知小计？", mode: "library" }),
    }));
    expect(dialog.queryByText(/DeepSeek/)).toBeNull();
  } finally { vi.unstubAllGlobals(); }
});

it("从饮食进入小序查真实统计口径，退出再记餐，草稿页不叠助手", async () => {
  window.history.replaceState(null, "", "#today");
  const repos = await createPreviewRepositories("partial");
  const original = await repos.repository.load();
  const user = userEvent.setup();
  const fetch = vi.fn(async () => Response.json({ cloud: false }));
  vi.stubGlobal("fetch",fetch);
  try {
    render(<FitnessApp {...repos} today="2026-12-01" homeDesign="converged" coreDesign="editorial" />);
    const button = await screen.findByRole("button", {name: "小序"});
    await user.click(button);
    const dialog = await screen.findByRole("dialog",{name:"问问小序"});
    await user.click(within(dialog).getByRole("button", { name: "近7天的热量怎么样？" }));
    const answer = await within(dialog).findByRole("log");
    expect(answer).toHaveTextContent("102.4 千卡");
    expect(answer).toHaveTextContent("已知小计");
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith("/api/xiaoxu/capabilities", expect.objectContaining({ method: "GET" }));
    expect(within(dialog).queryByRole("checkbox")).toBeNull();
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", {name: "查看全部记录"}));
    await user.click(screen.getByRole("button",{name:"小序"}));
    expect(screen.getByRole("log")).toBeEmptyDOMElement();
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button",{name: "记一餐"}));
    expect(screen.queryByRole("button",{name: "小序"})).toBeNull();
    expect(await repos.repository.load()).toEqual(original);
  } finally { vi.unstubAllGlobals(); }
});
