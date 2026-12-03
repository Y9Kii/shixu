import { chooseElementOption, expectSelectedOption, openFoodDetails } from "../../test/chooseOption";
import { beforeEach, expect, test } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { chooseRecordingMode } from "../../test/chooseRecordingMode";
import { FitnessApp } from "../../app/FitnessApp";
import { createLocalRepository } from "./data/localRepository";
import { memoryStorage } from "../../test/fixtures";
const today = "2026-10-28";
beforeEach(() => window.history.replaceState(null, "", "#today"));
async function start(text: string) {
  const repository = createLocalRepository(memoryStorage()),
    user = userEvent.setup();
  const view = render(<FitnessApp repository={repository} today={today} />);
  await user.click(await screen.findByRole("button", { name: "记一餐" }));
  await chooseRecordingMode(user, "食物与份量");
  fireEvent.change(screen.getByLabelText("食物与数量"), {
    target: { value: text },
  });
  await user.click(screen.getByRole("button", { name: "整理食物" }));
  openFoodDetails();
  return { repository, user, ...view };
}
function expectMatchEnergy(text: string) {
  expect(within(screen.getByRole("region", { name: "本餐营养" })).getByText(text)).toBeVisible();
}
test("explicit boiled egg previews 155 kcal and survives save and reload without checkbox reviews", async () => {
  const { user, repository, unmount } = await start("100g水煮鸡蛋");
  expectMatchEnergy("155 kcal");
  expect(screen.queryByLabelText("确认参考做法")).not.toBeInTheDocument();
  expect(screen.queryByLabelText("确认实际份量")).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "确认记录" }));
  expect(await screen.findByTestId("energy-total")).toHaveTextContent("155");
  unmount();
  render(<FitnessApp repository={repository} today={today} />);
  expect(await screen.findByTestId("energy-total")).toHaveTextContent("155");
});
test("piece assumption is transparent and editable", async () => {
  await start("1个煮鸡蛋");
  expectMatchEnergy("77.5 kcal");
  expect(screen.getByText(/按1个可食部约50g估算/)).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("每单位可食部克重"), {
    target: { value: "60" },
  });
  expectMatchEnergy("93 kcal");
});
test("unspecified preparation shows a range, unsupported preparation stays unknown, and unrelated foods have no egg reference", async () => {
  await start("100g鸡蛋");
  expectMatchEnergy("143–155 kcal");
  chooseElementOption(screen.getByLabelText("做法"), "蒸");
  expect(screen.getByTestId("meal-preview")).toHaveTextContent("热量待补充");
  chooseElementOption(screen.getByLabelText("做法"), "煮");
  expectMatchEnergy("155 kcal");
  fireEvent.change(screen.getByLabelText("食物名称"), {
    target: { value: "螃蟹" },
  });
  expectMatchEnergy("暂时没有可核对的本地食材参考");
  fireEvent.click(screen.getByRole("combobox", { name: "营养参考来源" }));
  expect(screen.getByRole("listbox")).toBeInTheDocument();
  expect(screen.queryByRole("option", { name: /水煮全蛋/ })).not.toBeInTheDocument();
  expect(screen.getByRole("option", { name: /熟蓝蟹肉/ })).toBeInTheDocument();
  fireEvent.keyDown(document.activeElement!, { key: "Escape" });
  expectMatchEnergy("暂时没有可核对的本地食材参考");
});
test("unit switches never reuse piece weight for serving, package or mL; clearing amount stays unknown", async () => {
  await start("1个煮鸡蛋");
  for (const [unit, reason] of [
    ["serving", "当前份量单位还不能换算营养"],
    ["package", "当前份量单位还不能换算营养"],
    ["ml", "当前单位不能直接换算营养"],
  ]) {
    chooseElementOption(screen.getByLabelText("食用单位"), unit);
    expectMatchEnergy(reason);
  }
  chooseElementOption(screen.getByLabelText("食用单位"), "piece");
  expectMatchEnergy("77.5 kcal");
  fireEvent.change(screen.getByLabelText("食用数量"), {
    target: { value: "" },
  });
  expectMatchEnergy("补充实际食用量后可计算");
});
test("arbitrary preparation and note save without invented nutrition", async () => {
  const { user, repository } = await start("100g螃蟹");
  chooseElementOption(screen.getByLabelText("做法"), "其他");
  fireEvent.change(screen.getByLabelText("特殊菜名/做法"), {
    target: { value: "避风塘，加蒜末" },
  });
  await user.click(screen.getByRole("button", { name: "确认记录" }));
  await screen.findByTestId("energy-total");
  const record = (await repository.load()).records[0];
  expect(record.input.items![0].preparation).toEqual({
    method: "其他",
    methodDishName: '螃蟹',
    note: "避风塘，加蒜末",
    userDescription: { dishName: '螃蟹', text: '避风塘，加蒜末' },
  });
  expect(record.consumed.energy.value).toBeNull();
});
test("new serving capacity annotation supplies reference weight immediately and label energy wins", async () => {
  const { user } = await start("1份水煮鸡蛋");
  await user.click(screen.getByRole("button", { name: "补充营养标注" }));
  chooseElementOption(screen.getByLabelText("标注基准"), "perServing");
  fireEvent.change(screen.getByLabelText("每份或包容量"), {
    target: { value: "100" },
  });
  fireEvent.change(screen.getByLabelText("蛋白质数值"), {
    target: { value: "20" },
  });
  expect(screen.getByTestId("meal-preview")).toHaveTextContent("155");
  fireEvent.change(screen.getByLabelText("热量，千卡"), {
    target: { value: "170" },
  });
  expect(screen.getByTestId("meal-preview")).toHaveTextContent("170");
});
test("first baked sweet potato has no borrowed boiled weight and actual weight survives reload", async () => {
  const { user, repository, unmount } = await start("1个烤红薯");
  expect(screen.getByLabelText("每单位可食部克重")).toHaveValue("");
  expectMatchEnergy("还缺少可食部或每个重量依据");
  expect(screen.queryByText(/按1个可食部约151g估算/)).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("每单位可食部克重"), {
    target: { value: "100" },
  });
  expectMatchEnergy("90 kcal");
  await user.click(screen.getByRole("button", { name: "确认记录" }));
  expect(await screen.findByTestId("energy-total")).toHaveTextContent("90");
  unmount();
  render(<FitnessApp repository={repository} today={today} />);
  expect(await screen.findByTestId("energy-total")).toHaveTextContent("90");
  await user.click(screen.getByRole("button", { name: "午餐的更多操作" }));
  await user.click(screen.getByRole("button", { name: "编辑记录" }));
  await user.click(screen.getByRole("button", { name: "修改" }));
  expect(screen.getByLabelText("每单位可食部克重")).toHaveValue("100");
  expectMatchEnergy("90 kcal");
});
test("switching boiled sweet potato to baked clears weight and switching back uses its own default", async () => {
  await start("1个煮红薯");
  expect(screen.getByLabelText("每单位可食部克重")).toHaveValue("151");
  expectMatchEnergy("114.8 kcal");
  chooseElementOption(screen.getByLabelText("做法"), "烤");
  expect(screen.getByLabelText("每单位可食部克重")).toHaveValue("");
  expectMatchEnergy("还缺少可食部或每个重量依据");
  chooseElementOption(screen.getByLabelText("做法"), "煮");
  expect(screen.getByLabelText("每单位可食部克重")).toHaveValue("151");
});
for (const text of ["100g鸡蛋", "100g水煮鸡蛋"]) {
  test(`source choice controls preview and persisted reload: ${text}`, async () => {
    const { user, repository, unmount } = await start(text);
    chooseElementOption(screen.getByLabelText("营养参考来源"), "usda:173424");
    expectMatchEnergy("155 kcal");
    chooseElementOption(screen.getByLabelText("营养参考来源"), "");
    expect(screen.getByTestId("meal-preview")).toHaveTextContent("待补充");
    await user.click(screen.getByRole("button", { name: "确认记录" }));
    await screen.findByTestId("energy-total");
    expect((await repository.load()).records[0].input.items![0].reference).toBeNull();
    unmount();
    render(<FitnessApp repository={repository} today={today} />);
    await user.click(await screen.findByRole("button", { name: "午餐的更多操作" }));
    await user.click(screen.getByRole("button", { name: "编辑记录" }));
    await user.click(screen.getByRole("button", { name: "修改" }));
    expectSelectedOption(screen.getByLabelText("营养参考来源"), "");
    expect(screen.getByTestId("meal-preview")).toHaveTextContent("待补充");
    chooseElementOption(screen.getByLabelText("营养参考来源"), "usda:173424");
    expectMatchEnergy("155 kcal");
  });
}
test("explicit legacy catalog source persists with unspecified preparation", async () => {
  const { user, repository, unmount } = await start("100g鸡蛋");
  chooseElementOption(screen.getByLabelText("营养参考来源"), "usda:173424");
  await user.click(screen.getByRole("button", { name: "确认记录" }));
  expect(await screen.findByTestId("energy-total")).toHaveTextContent("155");
  unmount();
  render(<FitnessApp repository={repository} today={today} />);
  expect(await screen.findByTestId("energy-total")).toHaveTextContent("155");
  await user.click(screen.getByRole("button", { name: "午餐的更多操作" }));
  await user.click(screen.getByRole("button", { name: "编辑记录" }));
  await user.click(screen.getByRole("button", { name: "修改" }));
  expectSelectedOption(screen.getByLabelText("做法"), "未说明");
  expectSelectedOption(screen.getByLabelText("营养参考来源"), "usda:173424");
  expectMatchEnergy("155 kcal");
});
test("explicit none survives unit round trips and save reload", async () => {
  const { user, repository, unmount } = await start("100g水煮鸡蛋");
  chooseElementOption(screen.getByLabelText("营养参考来源"), "");
  for (const unit of ["piece", "ml", "serving", "g"]) {
    chooseElementOption(screen.getByLabelText("食用单位"), unit);
    expectSelectedOption(screen.getByLabelText("营养参考来源"), "");
    expect(screen.getByTestId("meal-preview")).toHaveTextContent("待补充");
  }
  await user.click(screen.getByRole("button", { name: "确认记录" }));
  await screen.findByTestId("energy-total");
  unmount();
  render(<FitnessApp repository={repository} today={today} />);
  await user.click(await screen.findByRole("button", { name: "午餐的更多操作" }));
  await user.click(screen.getByRole("button", { name: "编辑记录" }));
  await user.click(screen.getByRole("button", { name: "修改" }));
  expectSelectedOption(screen.getByLabelText("营养参考来源"), "");
  expect(screen.getByTestId("meal-preview")).toHaveTextContent("待补充");
});
