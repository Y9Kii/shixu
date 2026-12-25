import { render, screen, within, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it } from "vitest";
import { FitnessApp } from "./FitnessApp";
import { createPreviewRepositories } from "../design-system/preview/previewRepositories";
import { newMealInput, newFact } from "../features/nutrition/domain/defaults";
import { newFoodItem } from "../features/nutrition/domain/food";

async function setup(scene: "regular" | "partial" | "empty" | "unknown" = "regular") {
  window.history.replaceState(null, "", "#today");
  const repos = await createPreviewRepositories(scene);
  render(<FitnessApp {...repos} today="2026-12-01" homeDesign="converged" coreDesign="editorial" />);
  await screen.findByRole("heading", { name: /饮食手记/ });
  return { user:userEvent.setup(), ...repos };
}
it.each(["regular","partial","unknown"] as const)("keeps the real dated history and honest coverage for %s",async scene=>{
  const {user}=await setup(scene);
  await user.click(screen.getByRole("button",{name:"查看全部记录"}));
  expect(screen.getByRole("heading",{name:"饮食记录"})).toBeVisible();
  expect(document.activeElement).toBe(document.getElementById("main-content"));
  const summary=screen.getByRole("region",{name:"当日记录概览"});
  expect(summary).toHaveTextContent(scene==="regular"?"198.4":scene==="partial"?"102.4":"热量 —");
  if(scene==="partial")expect(summary).toHaveTextContent("热量 · 已知小计");
  expect(summary).not.toHaveTextContent("kcal");
  expect(screen.getByRole("button",{name:/查看日期，2026年12月1日/})).toBeVisible();
});
it("exposes partial results, personal share and no unverified sources in the migrated detail",async()=>{
  const {user}=await setup("partial");
  await user.click(screen.getByRole("button",{name:"查看虚构云片拌星粒"}));
  const dialog=screen.getByRole("dialog",{name:"虚构云片拌星粒"});
  expect(within(dialog).getByRole("region",{name:"这餐营养结果"})).toHaveTextContent("热量 · 已知小计");
  expect(within(dialog).getByRole("region",{name:"这餐营养结果"})).toHaveTextContent("含估算");
  expect(dialog).toHaveTextContent("70.4");
  await user.click(within(dialog).getByText("配料与营养依据"));
  expect(dialog).toHaveTextContent("本人份额：1/1份 · 100%");
  expect(within(dialog).queryAllByRole("link")).toHaveLength(0);
  expect(dialog).toHaveTextContent("虚构云片");
  expect(dialog).toHaveTextContent("120克");
});
it("retains original precision and the professional microgram symbol in nutrition evidence",async()=>{
  window.history.replaceState(null,"","#today");
  const repos=await createPreviewRepositories("empty");
  const item=newFoodItem("维生素标注示例");
  item.quantity={amount:100,unit:"g"};
  item.manual["vitamin:d"]={...newFact("vitamin:d"),value:25.1234567,unit:"ug",source:"manual"};
  await repos.repository.create({...newMealInput("2026-12-01"),name:"原始标注核对",items:[item]},"evidence-unit");
  render(<FitnessApp {...repos} today="2026-12-01" homeDesign="converged" coreDesign="editorial" />);
  const user=userEvent.setup();
  await user.click(await screen.findByRole("button",{name:"查看原始标注核对"}));
  await user.click(screen.getByText("查看原文与营养依据"));
  expect(screen.getByRole("dialog",{name:"原始标注核对"})).toHaveTextContent("25.1234567 μg");
});
it.each(["整道菜","包装食品"])("keeps the existing %s presentation outside the ordinary food migration",async mode=>{
  const {user}=await setup("empty");
  await user.click(screen.getByRole("button",{name:"记下第一餐"}));
  await user.click(screen.getByRole("button",{name:new RegExp('^'+mode)}));
  if(mode==="整道菜")await user.click(screen.getByRole("button",{name:/按菜名估算/}));
  expect(document.querySelector('.food-editor-journal')).toBeNull();
  expect(screen.getByRole("heading",{name:mode==="整道菜"?/今天吃了/:/包装食品/})).toBeVisible();
});
it("does not invent a reference link for an explicit demo label",async()=>{
  const {user,repository}=await setup();
  const record=(await repository.load()).records.find(r=>r.input.name==="一碗虚构星粒")!;
  expect(record.input.items![0].reference).toBeNull();
  await user.click(screen.getByRole("button",{name:"查看一碗虚构星粒"}));
  const dialog=screen.getByRole("dialog",{name:"一碗虚构星粒"});
  await user.click(within(dialog).getByText("查看原文与营养依据"));
  expect(within(dialog).queryByRole("link")).toBeNull();
  expect(dialog).toHaveTextContent("40 克");
});
it("edits ordinary food quantity through the actual sheet and keeps missing values unknown",async()=>{
  const {user,repository}=await setup("empty");
  await user.click(screen.getByRole("button",{name:"记下第一餐"}));
  await user.click(screen.getByRole("button",{name:/食物与份量/}));
  await user.type(screen.getByRole("textbox",{name:"食物与数量"}),"燕麦40g");
  await user.click(screen.getByRole("button",{name:"整理食物"}));
  expect(screen.getByRole("region",{name:"本餐营养"})).toHaveTextContent("—");
  await user.click(screen.getByRole("button",{name:"修改"}));
  const sheet=screen.getByRole("dialog",{name:"修改食物"});
  const amount=within(sheet).getByRole("textbox",{name:"食用数量"});
  await user.clear(amount);await user.type(amount,"60");
  expect(within(sheet).getByRole("combobox",{name:"食用单位"})).toHaveTextContent("克");
  await user.click(within(sheet).getByRole("button",{name:"详情"}));
  expect(sheet).not.toHaveTextContent(/\d+ 千卡/);
  expect(sheet).not.toHaveTextContent("kcal");
  await user.click(within(sheet).getByRole("button",{name:"完成修改"}));
  await user.click(screen.getByRole("button",{name:"保存记录"}));
  await waitFor(()=>expect(screen.getByRole("region",{name:"今日摄入"})).toHaveTextContent("—"));
  const records=(await repository.load()).records;
  expect(records).toHaveLength(1);expect(records[0].consumed.energy.value).toBeNull();expect(records[0].input.items![0].quantity.amount).toBe(60);
  await user.click(screen.getByRole("button",{name:"查看燕麦"}));
  expect(screen.getByRole("dialog",{name:"燕麦"})).toBeVisible();
});
