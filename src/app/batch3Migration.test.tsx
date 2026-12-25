import { render, screen, within, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { newMealInput, newFact } from "../features/nutrition/domain/defaults";
import { FitnessApp } from "./FitnessApp";
import { createPreviewRepositories } from "../design-system/preview/previewRepositories";
async function setup(scene:"regular"|"empty"="regular"){
 window.history.replaceState(null,"","#today");const repos=await createPreviewRepositories(scene);
 render(<FitnessApp {...repos} today="2026-12-01" homeDesign="converged" coreDesign="editorial"/>);
 await screen.findByRole("heading",{name:/饮食手记/});return{...repos,user:userEvent.setup()};
}
it("uses one dated journal control while retaining calendar selection and focus",async()=>{
 const{user}=await setup();await user.click(screen.getByRole("button",{name:"查看全部记录"}));
 const trigger=screen.getByRole("button",{name:"查看日期，2026年12月1日"});
 expect(trigger).toHaveTextContent("01");expect(trigger).toHaveTextContent("选择日期");
 await user.click(trigger);await user.click(screen.getByRole("button",{name:"昨天"}));
 expect(screen.getByRole("button",{name:"查看日期，2026年11月30日"})).toHaveFocus();
 expect(screen.getByRole("region",{name:"当日记录概览"})).toHaveTextContent("尚未记录餐食");
});
it("closes read-only nutrition details without claiming to save",async()=>{
 const{user}=await setup();await user.click(screen.getByRole("button",{name:"查看一碗虚构星粒"}));
 await user.click(within(screen.getByRole("dialog")).getByRole("button",{name:"关闭"}));
 expect(screen.queryByRole("dialog")).not.toBeInTheDocument();expect(screen.getByRole("button",{name:"查看一碗虚构星粒"})).toHaveFocus();
});
it("distinguishes original package label from consumed energy and persists exact quantities",async()=>{
 const{user,repository}=await setup("empty");await user.click(screen.getByRole("button",{name:"记下第一餐"}));
 await user.click(screen.getByRole("button",{name:/^包装食品/}));
 await user.type(screen.getByLabelText("包装食品名称"),"原味酸奶");
 await user.click(screen.getByRole("combobox",{name:"包装标注基准"}));await user.click(screen.getByRole("option",{name:"每 100 g"}));
 await user.type(screen.getByLabelText("包装能量"),"59.1234567");
 await user.type(screen.getByLabelText("本次食用数量"),"250");
 expect(screen.getByRole("group",{name:"包装食品 1"})).toHaveTextContent("本次摄入");
 expect(screen.getByRole("group",{name:"包装食品 1"})).toHaveTextContent("147.8 千卡");
 await user.click(screen.getByRole("button",{name:"保存记录"}));
 await waitFor(()=>expect(screen.getByRole("region",{name:"今日摄入"})).toHaveTextContent("147.8"));
 const records=(await repository.load()).records;expect(records).toHaveLength(1);
 expect(records[0].input.items![0].label!.nutrients.energy!.value).toBe(59.1234567);
 expect(records[0].input.items![0].quantity.amount).toBe(250);
});

it("updates a legacy recipe share without replacing its record or ingredient amounts and references",async()=>{
 const{user,repository}=await setup();const original=(await repository.load()).records.find(r=>r.input.name==="虚构云片拌星粒")!;
 await user.click(screen.getByRole("button",{name:"虚构云片拌星粒的更多操作"}));await user.click(screen.getByRole("button",{name:"编辑记录"}));
 await user.click(screen.getByRole("combobox",{name:"本人份额"}));await user.click(screen.getByRole("option",{name:"一半"}));
 await user.click(screen.getByRole("button",{name:"保存修改"}));
 await waitFor(()=>expect(screen.getByRole("region",{name:"今日摄入"})).toHaveTextContent("115.2"));
 const updated=(await repository.load()).records.find(r=>r.id===original.id)!;
 expect(updated.revision).toBe(original.revision+1);const facts=(items:typeof original.input.items)=>items![0].recipe!.ingredients.map(({id,name,quantity,reference})=>({id,name,quantity,reference}));expect(facts(updated.input.items)).toEqual(facts(original.input.items));
 expect(updated.consumed.energy.value).toBeCloseTo(83.2,5);
});
it("preserves professional micrograms, original precision, zero and unknown in legacy meal editing",async()=>{
 window.history.replaceState(null,"","#today");const repos=await createPreviewRepositories("empty");
 const input={...newMealInput("2026-12-01"),name:"原始维生素",nutrients:{...newMealInput("2026-12-01").nutrients,"vitamin:d":{...newFact("vitamin:d"),value:25.1234567,source:"manual" as const}}};
 const original=await repos.repository.create(input,"old-vitamin");
 render(<FitnessApp {...repos} today="2026-12-01" homeDesign="converged" coreDesign="editorial"/>);const user=userEvent.setup();
 await user.click(await screen.findByRole("button",{name:"原始维生素的更多操作"}));await user.click(screen.getByRole("button",{name:"编辑记录"}));
 expect(screen.getByRole("textbox",{name:"维生素 D数值"})).toHaveValue("25.1234567");
 expect(screen.getByRole("combobox",{name:"维生素 D单位"})).toHaveTextContent("μg");
 await user.type(screen.getByRole("textbox",{name:"热量，千卡"}),"0");await user.click(screen.getByRole("button",{name:"保存修改"}));
 await screen.findByRole("heading",{name:/饮食手记/});const updated=(await repos.repository.load()).records[0];
 expect(updated.id).toBe(original.id);expect(updated.input.nutrients["vitamin:d"]!.value).toBe(25.1234567);
 expect(updated.input.nutrients.energy!.value).toBe(0);expect(updated.input.nutrients.protein!.value).toBeNull();
});

it("closes the migrated personal food picker without adopting or saving anything",async()=>{
 const{user,repository}=await setup("empty");await user.click(screen.getByRole("button",{name:"记下第一餐"}));await user.click(screen.getByRole("button",{name:/^食物与份量/}));
 const trigger=screen.getByRole("button",{name:"从常吃选择"});await user.click(trigger);
 const dialog=await screen.findByRole("dialog",{name:"从常吃选择"});await user.click(within(dialog).getByRole("button",{name:"关闭"}));
 expect(trigger).toHaveFocus();expect((await repository.load()).records).toHaveLength(0);
});

it("separates organizing from saving while still allowing unknown nutrition after review",async()=>{
 const{user,repository}=await setup("empty");await user.click(screen.getByRole("button",{name:"记下第一餐"}));await user.click(screen.getByRole("button",{name:/^食物与份量/}));
 expect(screen.getByRole("button",{name:"保存记录"})).toBeDisabled();
 expect(screen.getByText("先整理食物，再核对并保存；营养不清楚也可以先存为待补记录。")).toBeVisible();
 await user.type(screen.getByRole("textbox",{name:"食物与数量"}),"妈妈做的那一口");
 expect(screen.getByRole("button",{name:"保存记录"})).toBeDisabled();
 await user.click(screen.getByRole("button",{name:"整理食物"}));expect(screen.getByRole("button",{name:"保存记录"})).toBeEnabled();
 await user.click(screen.getByRole("button",{name:"保存记录"}));
 await screen.findByRole("heading",{name:/饮食手记/});const records=(await repository.load()).records;
 expect(records).toHaveLength(1);expect(records[0].input.rawText).toBe("妈妈做的那一口");expect(records[0].consumed.energy.value).toBeNull();
});

it("reports one save-failure prefix while retaining the organized draft for retry",async()=>{
 const {user,storage}=await setup("empty");
 await user.click(screen.getByRole("button",{name:"记下第一餐"}));await user.click(screen.getByRole("button",{name:/^食物与份量/}));
 await user.type(screen.getByRole("textbox",{name:"食物与数量"}),"苹果100g");await user.click(screen.getByRole("button",{name:"整理食物"}));
 const fail=vi.spyOn(storage,"setItem").mockImplementationOnce(()=>{throw new DOMException("test-only full storage","QuotaExceededError");});
 await user.click(screen.getByRole("button",{name:"保存记录"}));
 const alert=await screen.findByRole("alert");expect(alert.textContent?.match(/保存失败：/g)).toHaveLength(1);
 expect(screen.getByRole("heading",{name:"苹果 · 100 克"})).toBeVisible();
 fail.mockRestore();await user.click(screen.getByRole("button",{name:"保存记录"}));await screen.findByRole("heading",{name:/饮食手记/});
});
