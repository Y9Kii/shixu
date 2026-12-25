import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import { createLocalPersonalFoodRepository } from "../data/localPersonalFoodRepository";
import { inputWithFacts, memoryStorage } from "../../../test/fixtures";
import { FoodMealEditor } from "./FoodMealEditor";
import { RecordingModePicker } from "./RecordingModePicker";

test("shows three recording paths without redundant instructions", async () => {
  const user = userEvent.setup();
  const onSelect = vi.fn();
  render(<RecordingModePicker busy={false} onSelect={onSelect} onCancel={vi.fn()} />);
  expect(screen.getByRole("heading", { name: "这餐怎么记？" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /食物与份量.*鸡蛋、米饭/ })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /整道菜.*番茄炒蛋/ })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /包装食品.*包装营养表/ })).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: /整道菜/ }));
  expect(onSelect).toHaveBeenCalledWith("dish");
});

test("offers a single exit to the diet home", async () => {
  const user = userEvent.setup();
  const onCancel = vi.fn();
  const onSelect = vi.fn();
  render(<RecordingModePicker busy={false} onSelect={onSelect} onCancel={onCancel} />);

  expect(screen.getAllByRole("button")).toHaveLength(4);
  await user.click(screen.getByRole("button", { name: "返回饮食" }));
  expect(onCancel).toHaveBeenCalledOnce();
  expect(onSelect).not.toHaveBeenCalled();
});

test("disables choices and exit while busy", () => {
  render(<RecordingModePicker busy onSelect={vi.fn()} onCancel={vi.fn()} />);

  for (const button of screen.getAllByRole("button")) {
    expect(button).toBeDisabled();
  }
});

test("opens a saved breakfast directly for review and saves only the current copy", async () => {
  const repository = createLocalPersonalFoodRepository(memoryStorage());
  const template = await repository.create("燕麦早餐", {...inputWithFacts({energy:360,protein:15,fat:8,carbs:57,fiber:4}), mealType:"breakfast"});
  const user = userEvent.setup();
  const save = vi.fn(async () => {});
  render(<FoodMealEditor editorial date="2026-12-25" personalRepository={repository}
    onSave={save} onCancel={vi.fn()} onDirty={vi.fn()} />);
  await user.click(await screen.findByRole("button",{name:"从常吃选择"}));
  await user.click(await screen.findByRole("button",{name:"使用常吃燕麦早餐"}));
  expect(screen.getByTestId("meal-preview")).toHaveTextContent("360");
  for (const label of ["蛋白质","脂肪","碳水"]) expect(screen.getByText(label)).toBeVisible();
  expect(screen.getByText("纤维")).not.toBeVisible();
  await user.click(screen.getByText("营养明细"));
  expect(screen.getByText("纤维")).toBeVisible();
  expect(screen.queryByLabelText(/热量，千卡|热量数值/)).toBeNull();
  expect(save).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button",{name:"保存记录"}));
  expect(save).toHaveBeenCalledWith(expect.objectContaining({date:"2026-12-25",mealType:"breakfast"}),expect.any(String));
  expect(await repository.list()).toEqual([template]);
});

test("editing a whole breakfast updates only this meal", async () => {
  const repository = createLocalPersonalFoodRepository(memoryStorage());
  const template = await repository.create("燕麦早餐", inputWithFacts({energy:360}));
  const user = userEvent.setup();
  const save = vi.fn(async () => {});
  render(<FoodMealEditor editorial date="2026-12-25" personalRepository={repository}
    onSave={save} onCancel={vi.fn()} onDirty={vi.fn()} />);
  await user.click(await screen.findByRole("button",{name:"从常吃选择"}));
  await user.click(await screen.findByRole("button",{name:"使用常吃燕麦早餐"}));
  await user.click(screen.getByRole("button",{name:"修改"}));
  const energy=screen.getByLabelText(/热量，千卡|热量数值/);
  await user.clear(energy);
  await user.type(energy,"361");
  await user.click(screen.getByRole("button",{name:"保存记录"}));
  expect(save).toHaveBeenCalledWith(expect.objectContaining({
    nutrients:expect.objectContaining({energy:expect.objectContaining({value:361})}),
  }),expect.any(String));
  expect(await repository.list()).toEqual([template]);
});

test("choosing a favorite after going back does not discard an unfinished draft", async () => {
  const repository = createLocalPersonalFoodRepository(memoryStorage());
  await repository.create("燕麦早餐", inputWithFacts({energy:360}));
  const user = userEvent.setup();
  render(<FoodMealEditor editorial date="2026-12-25" personalRepository={repository}
    onSave={vi.fn()} onCancel={vi.fn()} onDirty={vi.fn()} />);
  const click = async (name:string|RegExp) => user.click(await screen.findByRole("button",{name}));
  await click(/食物与份量.*鸡蛋、米饭/);
  await user.type(screen.getByLabelText("食物与数量"), "水果");
  await click("返回记录方式");
  await click("从常吃选择");
  await click("使用常吃燕麦早餐");
  await click("保留当前草稿");
  await click(/食物与份量.*鸡蛋、米饭/);
  expect(screen.getByLabelText("食物与数量")).toHaveValue("水果");
});
