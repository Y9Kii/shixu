import { chooseElementOption } from "../../test/chooseOption";
import { beforeEach, expect, test } from "vitest";
import { render, screen, within, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { chooseRecordingMode } from "../../test/chooseRecordingMode";
import { FitnessApp } from "../../app/FitnessApp";
import { createLocalRepository } from "./data/localRepository";
import { inputWithFacts, memoryStorage } from "../../test/fixtures";
import { newMealInput } from "./domain/defaults";
import { parseFoodText } from "./domain/foodParser";
import { numberText } from "./components/DailySummary";

const today = "2026-10-27", key = "shixu.development.v1";
beforeEach(() => { window.history.replaceState(null, "", "#today"); });
function expectMatchEnergy(text: string) {
  expect(within(screen.getByRole("region", { name: "本餐营养" })).getByText(text)).toBeVisible();
}
test.each(["份", "包"])("explicit 50g per %s calculates while unit switches use separate mappings", async (unit) => {
  const repository = createLocalRepository(memoryStorage()), user = userEvent.setup();
  render(<FitnessApp repository={repository} today={today} />);
  await user.click(await screen.findByRole("button", { name: "记一餐" }));
  await chooseRecordingMode(user, "食物与份量");
  await user.type(screen.getByLabelText("食物与数量"), `1${unit}水煮鸡蛋`);
  await user.click(screen.getByRole("button", { name: "整理食物" }));
  await user.click(screen.getByRole("button", { name: "修改" }));
  expectMatchEnergy("当前份量单位还不能换算营养");
  fireEvent.change(screen.getByLabelText("每单位可食部克重"), {target:{value:"50"}});
  expect(screen.getByTestId("meal-preview")).toHaveTextContent("77.5");
  fireEvent.change(screen.getByLabelText("食用数量"), { target: { value: "2" } });
  expect(screen.getByTestId("meal-preview")).toHaveTextContent("155");
  chooseElementOption(screen.getByLabelText("食用单位"), "piece");
  expectMatchEnergy("155 kcal");
  chooseElementOption(screen.getByLabelText("食用单位"), "ml");
  expect(screen.queryByLabelText("每单位可食部克重")).not.toBeInTheDocument();
  expectMatchEnergy("当前单位不能直接换算营养");
});
test.each(["份", "包"])("existing label size per %s is the visible authoritative count conversion", async (unit) => {
  const repository = createLocalRepository(memoryStorage()), user = userEvent.setup();
  const item = parseFoodText(`1${unit}水煮鸡蛋`).items[0];
  delete item.preparation; // Actual legacy snapshot without the optional interaction field.
  // Explicit historical reference: the current parser must not infer a serving/package mass.
  item.reference = { catalogId: 'usda:173424', preparationConfirmed: true, portionConfirmed: true, gramsPerUnit: 50 };
  item.label = { basis: { kind: "per100g" }, nutrients: {}, [unit === "份" ? "servingSize" : "packageSize"]: { amount: 100, unit: "g" } };
  const saved = await repository.create({ ...newMealInput(today), name: "标签鸡蛋", items: [item] }, "label");
  render(<FitnessApp repository={repository} today={today} />);
  await user.click(await screen.findByRole("button", { name: "标签鸡蛋的更多操作" }));
  await user.click(screen.getByRole("button", { name: "编辑记录" }));
  await user.click(screen.getByRole("button", { name: "修改" }));
  expect(screen.getByTestId("meal-preview")).toHaveTextContent("155");
  expect(screen.queryByLabelText("确认实际份量")).not.toBeInTheDocument();
  expect(screen.getByText(/按标注容量.*100.*g/)).toBeInTheDocument();
  expect(screen.queryByLabelText("每单位可食部克重")).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "完成" }));
  await user.click(screen.getByRole("button", { name: "确认记录" }));
  await screen.findByTestId("energy-total");
  await user.click(screen.getByRole("button", { name: "查看标签鸡蛋" }));
  expect(screen.getByText(new RegExp(`标注容量 100g/${unit}`))).toBeInTheDocument();
  const updated = (await repository.load()).records[0];
  expect(updated.input.items).toEqual(saved.input.items);
  expect(updated.consumed).toEqual(saved.consumed);
});
test.each(["serving", "package"] as const)("legacy %s confirmation requires explicit review before enabling new mapping", async (unit) => {
  const repository = createLocalRepository(memoryStorage()), user = userEvent.setup();
  const item = parseFoodText("1个水煮鸡蛋").items[0];
  item.quantity.unit = unit;
  delete item.preparation; // Actual legacy snapshot without the optional interaction field.
  item.reference!.preparationConfirmed = item.reference!.portionConfirmed = true;
  const saved = await repository.create({ ...newMealInput(today), name: "旧份量", items: [item] }, "legacy");
  render(<FitnessApp repository={repository} today={today} />);
  await user.click(await screen.findByRole("button", { name: "旧份量的更多操作" }));
  await user.click(screen.getByRole("button", { name: "编辑记录" }));
  await user.click(screen.getByRole("button", { name: "修改" }));
  expect(screen.getByLabelText("每单位可食部克重")).toHaveValue("");
  expectMatchEnergy("当前份量单位还不能换算营养");
  chooseElementOption(screen.getByLabelText("做法"), "煮");
  fireEvent.change(screen.getByLabelText("每单位可食部克重"), {target:{value:"50"}});
  expect(screen.getByTestId("meal-preview")).toHaveTextContent("77.5");
  await user.click(screen.getByRole("button", { name: "完成" }));
  await user.click(screen.getByRole("button", { name: "确认记录" }));
  await screen.findByTestId("energy-total");
  const updated = (await repository.load()).records[0];
  expect(updated.id).toBe(saved.id);
  expect(updated.revision).toBe(2);
  expect(updated.input.items![0].reference?.gramsPerUnitUnit).toBe(unit);
  expect(updated.input.items![0].history).toHaveLength(1);
});
test("finite extreme energy stays editable and a rejected aggregate save keeps its raw input", async () => {
  const repository = createLocalRepository(memoryStorage()), user = userEvent.setup();
  await repository.create({ ...inputWithFacts({ energy: 1e308 }), date: today }, "first");
  render(<FitnessApp repository={repository} today={today} />);
  await user.click(await screen.findByRole("button", { name: "记一餐" }));
  await chooseRecordingMode(user, "食物与份量");
  await user.click(screen.getByRole("button", { name: "整理食物" }));
  await user.click(screen.getByRole("button", { name: "整餐标注" }));
  fireEvent.change(screen.getByLabelText("热量，千卡"), { target: { value: "1e308" } });
  expect(screen.getByLabelText("热量，千卡")).toHaveValue("1e308");
  expect(screen.getByTestId("meal-preview").textContent!.length).toBeLessThan(40);
  expect(screen.getByRole("button", { name: "取消记餐" })).toBeEnabled();
  await user.click(screen.getByRole("button", { name: "确认记录" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("当日合计");
  expect(screen.getByLabelText("热量，千卡")).toHaveValue("1e308");
  expect((await repository.load()).records).toHaveLength(1);
  fireEvent.change(screen.getByLabelText("热量，千卡"), { target: { value: "1" } });
  await user.click(screen.getByRole("button", { name: "确认记录" }));
  await screen.findByTestId("energy-total");
  expect((await repository.load()).records).toHaveLength(2);
});
test("extreme numeric displays remain compact", () => {
  expect(numberText(1e308).length).toBeLessThan(20);
});
test("a tiny target never renders Infinity percent", async () => {
  const repository = createLocalRepository(memoryStorage());
  await repository.create({ ...inputWithFacts({ energy: 1e308 }), date: today }, "huge");
  await repository.setTarget(1e-300);
  render(<FitnessApp repository={repository} today={today} />);
  await screen.findByTestId("energy-total");
  expect(screen.queryByRole("img")).not.toBeInTheDocument();
  expect(screen.getByText("目标比例过大，暂不可用")).toBeInTheDocument();
});
test.each(["today", "meals"])("old overflow in %s keeps edit/delete recovery and restores ordinary totals", async (route) => {
  window.history.replaceState(null, "", `#${route}`);
  const storage = memoryStorage(), repository = createLocalRepository(storage), user = userEvent.setup();
  const input = { ...inputWithFacts({ energy: 1e308 }), date: today };
  const records = ["A", "B", "C"].map((id) => ({ id, input: { ...structuredClone(input), name: id }, consumed: structuredClone(input.nutrients), revision: 1, createdAt: "2026-10-27T01:00:00.000Z", updatedAt: "2026-10-27T01:00:00.000Z" }));
  storage.setItem(key, JSON.stringify({ version: 1, records, settings: { dailyEnergyTarget: null }, appliedRequests: {} }));
  render(<FitnessApp repository={repository} today={today} />);
  expect(await screen.findByRole("alert")).toHaveTextContent("当日合计");
  await user.click(screen.getByRole("button", { name: "A的更多操作" }));
  await user.click(screen.getByRole("button", { name: "删除记录" }));
  await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "删除这条记录" }));
  await screen.findByRole("button", { name: "查看B" });
  expect(screen.getByRole("alert")).toHaveTextContent("当日合计");
  await user.click(screen.getByRole("button", { name: "B的更多操作" }));
  await user.click(screen.getByRole("button", { name: "编辑记录" }));
  fireEvent.change(screen.getByLabelText("热量，千卡"), { target: { value: "0" } });
  await user.click(screen.getByRole("button", { name: "确认记录" }));
  await screen.findByRole("button", { name: "查看B" });
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect((await repository.load()).records.find((r) => r.id === "B")?.revision).toBe(2);
});
test("backfilled breakfast appears before earlier-created dinner", async () => {
  const repository = createLocalRepository(memoryStorage());
  await repository.create({ ...inputWithFacts({ energy: 10 }), date: today, name: "晚餐先录", mealType: "dinner" }, "dinner");
  await repository.create({ ...inputWithFacts({ energy: 20 }), date: today, name: "早餐后补", mealType: "breakfast" }, "breakfast");
  render(<FitnessApp repository={repository} today={today} />);
  await screen.findByRole("button", { name: "查看早餐后补" });
  expect(screen.getAllByRole("article").map((article) => within(article).getByRole("button", { name: /^查看/ }).getAttribute("aria-label"))).toEqual(["查看早餐后补", "查看晚餐先录"]);
});
