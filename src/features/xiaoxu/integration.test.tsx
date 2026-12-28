import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { FitnessApp } from "../../app/FitnessApp";
import { createPreviewRepositories } from "../../design-system/preview/previewRepositories";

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
    await user.type(within(dialog).getByRole("textbox"), "今天热量多少？{Enter}");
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
