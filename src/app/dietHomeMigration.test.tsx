import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it } from "vitest";
import { FitnessApp } from "./FitnessApp";
import { createPreviewRepositories } from "../design-system/preview/previewRepositories";
import { createLocalRepository } from "../features/nutrition/data/localRepository";
import { chooseElementOption } from "../test/chooseOption";

it.each(["regular", "partial", "unknown", "empty"] as const)("renders the converged home for %s without treating unknown as zero", async scene => {
  window.history.replaceState(null, "", "#today");
  const repositories = await createPreviewRepositories(scene);
  render(<FitnessApp {...repositories} today="2026-12-01" homeDesign="converged" />);
  await screen.findByRole("heading", { name: /饮食手记/ });
  if (scene === "empty") {
    expect(screen.getByRole("button", { name: "记下第一餐" })).toBeVisible();
    expect(screen.queryByRole("region", { name: "今日营养" })).not.toBeInTheDocument();
    expect(document.querySelector(".sx-home-grain")).toBeNull();
  } else if (scene === "unknown") {
    expect(screen.getByRole("heading", { name: /餐食已记下/ })).toBeVisible();
    expect(screen.queryByText("0千卡")).not.toBeInTheDocument();
  } else {
    const intake = screen.getByRole("region", { name: "今日摄入" });
    expect(intake).toHaveTextContent(scene === "regular" ? "403.1" : "262.7");
    expect(screen.getByRole("region", { name: "餐食手记" })).not.toHaveTextContent("kcal");
    if (scene === "partial") expect(intake).toHaveTextContent("已知热量相当于目标");
  }
});

it("keeps all pending ingredients through a fresh repository and updates that same record after completion", async () => {
  window.history.replaceState(null, "", "#today");
  const repositories = await createPreviewRepositories("partial");
  const saved = (await repositories.repository.load()).records.find(r => r.input.name === "鸡胸肉炒杏鲍菇")!;
  const fresh = createLocalRepository(repositories.storage);
  render(<FitnessApp repository={fresh} personalRepository={repositories.personalRepository} today="2026-12-01" homeDesign="converged" />);
  const user = userEvent.setup();
  await screen.findByRole("heading", { name: /饮食手记/ });
  await user.click(screen.getByRole("button", { name: "鸡胸肉炒杏鲍菇的更多操作" }));
  await user.click(screen.getByRole("button", { name: "编辑记录" }));
  const chicken = within(screen.getByDisplayValue("鸡胸肉").closest("fieldset")!);
  expect(chicken.getByLabelText("食用数量")).toHaveValue("120");
  chooseElementOption(chicken.getByRole("combobox", { name: "营养参考来源" }), "tfda:I0402402");
  await user.click(screen.getByRole("button", { name: "确认记录" }));
  await waitFor(() => expect(screen.getByRole("region", { name: "今日摄入" })).toHaveTextContent("403.1"));
  const after = (await createLocalRepository(repositories.storage).load()).records;
  expect(after).toHaveLength(2);
  const updated = after.find(r => r.id === saved.id)!;
  expect(updated.revision).toBe(saved.revision + 1);
  expect(updated.input.items![0].recipe!.ingredients.map(i => [i.name, i.quantity.amount])).toEqual([["鸡胸肉",120],["杏鲍菇",80],["花生油",8]]);
  expect(updated.consumed.energy.value).toBeCloseTo(240.72,2);
});

it("retains date selection, history, details and reference navigation in the product home", async () => {
  window.history.replaceState(null, "", "#today");
  const repositories = await createPreviewRepositories("regular");
  render(<FitnessApp {...repositories} today="2026-12-01" homeDesign="converged" />);
  const user=userEvent.setup();
  await user.click(await screen.findByRole("button", { name: "查看鸡胸肉炒杏鲍菇" }));
  expect(screen.getByRole("dialog", { name: "鸡胸肉炒杏鲍菇" })).toBeVisible();
  await user.click(screen.getByRole("button", { name: "完成" }));
  await user.click(screen.getByRole("button", { name: "查看全部记录" }));
  expect(screen.getByRole("heading", { name: "饮食记录" })).toBeVisible();
  await user.click(screen.getByRole("button", { name: "返回饮食" }));
  await user.click(screen.getByRole("button", { name: /^查看日期/ }));
  await user.click(screen.getByRole("button", { name: "选择其他日期" }));
  await user.click(screen.getByRole("button", { name: "2026-11-30" }));
  expect(screen.getByRole("heading", { name: /那一天的.*饮食手记/ })).toBeVisible();
  expect(screen.getByRole("button", { name: "记下第一餐" })).toBeVisible();
  await user.click(screen.getByRole("button", { name: /^查看日期/ }));
  await user.click(screen.getByRole("button", { name: "选择其他日期" }));
  await user.click(screen.getByRole("button", { name: "2026-12-01" }));
  expect(screen.getByRole("region", { name: "今日摄入" })).toHaveTextContent("403.1");
  await user.click(screen.getByRole("button", { name: "设置营养参考" }));
  expect(screen.getByRole("heading", { name: "我的设置" })).toBeVisible();
});

it("retains the previous product home as an explicit rollback", async () => {
  window.history.replaceState(null, "", "#today");
  const repositories = await createPreviewRepositories("regular");
  render(<FitnessApp {...repositories} today="2026-12-01" homeDesign="legacy" />);
  expect(await screen.findByRole("heading", { name: "食物日志" })).toBeVisible();
  expect(screen.queryByRole("heading", { name: /饮食手记/ })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "记一餐" })).toBeVisible();
});
