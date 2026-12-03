import { chooseElementOption, expectSelectedOption, openFoodDetails } from "../../test/chooseOption";
import { render, screen, fireEvent, within, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { chooseRecordingMode } from "../../test/chooseRecordingMode";
import { expect, it } from "vitest";
import { FoodMealEditor } from "./components/FoodMealEditor";
import { createLocalRepository } from "./data/localRepository";
import { memoryStorage } from "../../test/fixtures";
import { sumDay } from "./domain/sumDay";
import { newMealInput, newFact } from "./domain/defaults";
import { newFoodItem } from "./domain/food";

function packageItem() {
  const item = newFoodItem("包装酸奶");
  item.label = { entryMode: "package", basis: { kind: "unspecified" }, nutrients: {} };
  return item;
}
function editor(onSave: Parameters<typeof FoodMealEditor>[0]["onSave"] = async () => {}, mixed = false) {
  const seed = mixed ? { ...newMealInput("2026-10-28"), items: [newFoodItem("米饭"), packageItem()] } : undefined;
  return render(<FoodMealEditor seed={seed} date="2026-10-28" onDirty={() => {}} onSave={onSave} onCancel={() => {}} />);
}
async function startDish(method: "按菜名估算" | "按食物详细计算") {
  await chooseRecordingMode(userEvent.setup(), "整道菜");
  fireEvent.click(screen.getByRole("button", { name: new RegExp(method) }));
}
async function quickTomatoEgg() {
  await startDish("按菜名估算");
  fireEvent.change(screen.getByLabelText("食物名称"), { target: { value: "番茄炒蛋" } });
}
function organize(text: string) {
  fireEvent.change(screen.getByLabelText("食物与数量"), { target: { value: text } });
  fireEvent.click(screen.getByRole("button", { name: "整理食物" }));
}
it("offers optional dish conversion without duplicating the original food, and shows raw basis and unknown oil", async () => {
  editor();
  await quickTomatoEgg();
  expect(screen.getByLabelText("食物名称")).toHaveValue("番茄炒蛋");
  fireEvent.click(screen.getByRole("button", { name: /^(拆成食材|拆分食材)$/ }));
  expect(screen.getByLabelText("菜名")).toHaveValue("番茄炒蛋");
  expect(screen.getAllByLabelText("食物名称").map(i => (i as HTMLInputElement).value)).toEqual(["番茄(生)", "鸡蛋(生)", "用油待补"]);
  expect(screen.getAllByLabelText("食用数量").every(i => (i as HTMLInputElement).value === "")).toBe(true);
  expect(screen.queryByRole("combobox", { name: "营养参考来源" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByText('计算说明'));
  expect(screen.getByText(/油量未知可留空/)).toBeVisible();
  fireEvent.click(screen.getAllByRole("button", { name: /^编辑/ })[0]);
  expect(screen.getAllByText(/生的可食部/).length).toBeGreaterThan(0);
  expectSelectedOption(screen.getByRole("combobox", { name: "营养参考来源" }), "usda:170457");
  expect(screen.getAllByLabelText("食物名称")).toHaveLength(3);
});
it("carries stated amounts and no-oil intent through the template and save", async () => {
  const repo = createLocalRepository(memoryStorage());
  editor(async input => { await repo.create(input, "explicit-template"); });
  await quickTomatoEgg();
  fireEvent.click(screen.getByText("补充做法与用量"));
  fireEvent.change(screen.getByLabelText("特殊菜名/做法"), { target: { value: "西红柿约200g，鸡蛋100g，不放油" } });
  fireEvent.click(screen.getByRole("button", { name: /^(拆成食材|拆分食材)$/ }));
  expect(screen.getAllByLabelText("食用数量").map(i => (i as HTMLInputElement).value)).toEqual(["200", "100"]);
  fireEvent.click(screen.getByRole("button", { name: /^(确认记录|存为待补记录)$/ }));
  await waitFor(async () => expect((await repo.load()).records[0]?.consumed.energy.value).toBe(179));
});
it("keeps every compact details disclosure connected to a hidden DOM target", async () => {
  editor();
  await quickTomatoEgg();
  fireEvent.click(screen.getByRole("button", { name: /^(拆成食材|拆分食材)$/ }));

  for (const button of screen.getAllByRole("button", { name: /^编辑/ })) {
    expect(button).toHaveAttribute("aria-expanded", "false");
    const target = document.getElementById(button.getAttribute("aria-controls")!);
    expect(target).not.toBeNull();
    expect(target).toHaveAttribute("hidden");
  }
});
it("opens only the compact ingredient row that owns a hidden select", async () => {
  editor();
  await quickTomatoEgg();
  fireEvent.click(screen.getByRole("button", { name: /^(拆成食材|拆分食材)$/ }));

  const buttons = screen.getAllByRole("button", { name: /^编辑/ });
  const secondDetails = document.getElementById(buttons[1].getAttribute("aria-controls")!)!;
  const referenceSelect = within(secondDetails).getByRole("combobox", {
    name: "营养参考来源",
    hidden: true,
  });
  chooseElementOption(referenceSelect, "usda:171287");

  expect(buttons.map(button => button.getAttribute("aria-expanded"))).toEqual([
    "false",
    "true",
    "false",
  ]);
});
it("suggests templates from a typed dish name and confirms replacement of existing ingredients", async () => {
  editor();
  await startDish("按食物详细计算");
  fireEvent.change(screen.getByLabelText("食物名称"), { target: { value: "自留配料" } });
  fireEvent.change(screen.getByLabelText("菜名"), { target: { value: "西红柿炒鸡蛋" } });
  expect(screen.getByLabelText("食物名称")).toHaveValue("自留配料");
  fireEvent.click(screen.getByRole("button", { name: "套用食材模板" }));
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "取消" }));
  expect(screen.getByLabelText("食物名称")).toHaveValue("自留配料");
  fireEvent.click(screen.getByRole("button", { name: "套用食材模板" }));
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "替换配料" }));
  expect(screen.getAllByLabelText("食物名称")).toHaveLength(3);
  fireEvent.change(screen.getByLabelText("菜名"), { target: { value: "未知菜" } });
  expect(screen.getByRole('button', { name: '添加原料 / 油 / 配料' })).toBeVisible();
  expect(screen.getAllByLabelText("食物名称")).toHaveLength(3);
});
it.each([
  { correction: "1.5", savedAmount: 1.5 },
  { correction: "", savedAmount: null },
])("reveals and focuses an invalid converted parent quantity, then saves correction '$correction' with ingredient edits", async ({ correction, savedAmount }) => {
  const user = userEvent.setup();
  const repository = createLocalRepository(memoryStorage());
  const view = editor(async input => { await repository.create(input, "corrected-parent"); }, true);
  organize("番茄炒蛋");
  fireEvent.click(screen.getByRole("button", { name: "替换并重新整理" }));
  fireEvent.change(screen.getByLabelText(/^(食用数量|这份成品重量)$/), { target: { value: "abc" } });
  fireEvent.click(screen.getByRole("button", { name: "拆成食材" }));
  fireEvent.change(screen.getAllByLabelText("食用数量")[0], { target: { value: "123" } });
  fireEvent.click(screen.getByRole("button", { name: "确认记录" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("数量：请输入完整的非负数字");
  const parentQuantity = screen.getByLabelText("菜品实际数量");
  expect(parentQuantity).toBeVisible();
  expect(parentQuantity).toHaveValue("abc");
  await waitFor(() => expect(parentQuantity).toHaveFocus());
  expect((await repository.load()).records).toHaveLength(0);
  await user.clear(parentQuantity);
  expect(parentQuantity).toBeVisible();
  expect(parentQuantity).toHaveFocus();
  if (correction) await user.type(parentQuantity, correction);
  expect(parentQuantity).toHaveValue(correction);
  expect(parentQuantity).toBeVisible();
  expect(parentQuantity).toHaveFocus();
  fireEvent.click(screen.getByRole("button", { name: "确认记录" }));
  await waitFor(async () => expect((await repository.load()).records).toHaveLength(1));
  const record = (await repository.load()).records[0];
  expect(record.input.items).toHaveLength(1);
  expect(record.input.rawText).toBe("番茄炒蛋");
  expect(record.input.items![0]).toMatchObject({ rawText: "番茄炒蛋", quantity: { amount: savedAmount } });
  expect(record.input.items![0].recipe!.ingredients.map(item => item.quantity.amount)).toEqual([123, null, null]);
  view.unmount();
  render(<FoodMealEditor record={record} date="2026-10-28" onDirty={() => {}} onSave={async () => {}} onCancel={() => {}} />);
  expect(screen.getAllByLabelText("食用数量").map(input => (input as HTMLInputElement).value)).toEqual(["123", "", ""]);
});
it("bulk ingredients replace only after confirmation; saves/reloads literal totals and half share once", async () => {
  const repository = createLocalRepository(memoryStorage());
  const view = editor(async input => { await repository.create(input, "quick"); });
  await startDish("按食物详细计算");
  fireEvent.change(screen.getByLabelText("食物名称"), { target: { value: "原配料" } });
  fireEvent.change(screen.getByLabelText("快速输入配料"), { target: { value: "番茄200g、鸡蛋100g、橄榄油10g" } });
  fireEvent.click(screen.getByRole("button", { name: "整理配料" }));
  expect(screen.getByLabelText("食物名称")).toHaveValue("原配料");
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "替换配料" }));
  // Explicitly choose the raw egg reference; shorthand must retain ordinary egg inference.
  const eggDetailsButton = screen.getAllByRole("button", { name: "详情" })[1];
  fireEvent.click(eggDetailsButton);
  const eggDetails = document.getElementById(eggDetailsButton.getAttribute("aria-controls")!)!;
  chooseElementOption(within(eggDetails).getByRole("combobox", { name: "营养参考来源" }), "usda:171287");
  expect(screen.getByTestId("meal-preview")).toHaveTextContent("267.4 kcal");
  fireEvent.click(screen.getByRole("button", { name: "确认记录" }));
  await waitFor(async () => expect((await repository.load()).records).toHaveLength(1));
  const record = (await repository.load()).records[0];
  expect(record.input.items).toHaveLength(1);
  expect(record.input.items![0].recipe!.ingredients).toHaveLength(3);
  expect(sumDay([record], "2026-10-28").energy?.knownTotal).toBe(267.4);
  view.unmount();
  render(<FoodMealEditor record={record} date="2026-10-28" onDirty={() => {}} onSave={async input => { await repository.update(record.id, input, record.revision); }} onCancel={() => {}} />);
  chooseElementOption(screen.getByLabelText("本人份额"), "half");
  expect(screen.getByTestId("meal-preview")).toHaveTextContent("133.7 kcal");
  fireEvent.click(screen.getByRole("button", { name: "确认记录" }));
  await waitFor(async () => expect((await repository.load()).records[0].revision).toBe(2));
  expect(sumDay((await repository.load()).records, "2026-10-28").energy?.knownTotal).toBe(133.7);
});
it.each(["template", "bulk"])("replaces an untouched empty placeholder without confirmation via %s", async mode => {
  editor();
  await startDish("按食物详细计算");
  if (mode === "template") {
    fireEvent.change(screen.getByLabelText("菜名"), { target: { value: "番茄炒蛋" } });
    fireEvent.click(screen.getByRole("button", { name: "套用食材模板" }));
    expect(screen.getAllByLabelText("食物名称")).toHaveLength(3);
  } else {
    fireEvent.change(screen.getByLabelText("快速输入配料"), { target: { value: "番茄200g、鸡蛋2个" } });
    fireEvent.click(screen.getByRole("button", { name: "整理配料" }));
    expect(screen.getAllByLabelText("食物名称")).toHaveLength(2);
  }
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});
it("saves a no-oil instruction as dish context instead of an ingredient", async () => {
  const repository = createLocalRepository(memoryStorage());
  editor(async input => { await repository.create(input, "bulk-no-oil"); });
  await startDish("按食物详细计算");
  fireEvent.change(screen.getByLabelText("菜名"), { target: { value: "可乐鸡翅" } });
  fireEvent.change(screen.getByLabelText("快速输入配料"), { target: { value: "翅中2个，可乐100mL，没放油" } });
  fireEvent.click(screen.getByRole("button", { name: "整理配料" }));
  expect(screen.getAllByLabelText("食物名称").map(input => (input as HTMLInputElement).value)).toEqual(["翅中", "可乐"]);
  fireEvent.click(screen.getByRole("button", { name: "确认记录" }));
  await waitFor(async () => expect((await repository.load()).records).toHaveLength(1));
  const item = (await repository.load()).records[0].input.items![0];
  expect(item.preparation?.userDescription?.text).toBe("没放油");
  expect(item.recipe?.ingredients.map(i => [i.name, i.quantity.amount, i.quantity.unit])).toEqual([
    ["翅中", 2, "piece"], ["可乐", 100, "ml"],
  ]);
});
it("shows editable inferred count and unresolved unit hints while keeping food names intact", async () => {
  editor();
  await chooseRecordingMode(userEvent.setup(), "食物与份量");
  organize("1鸡蛋、米饭100、油10、维生素B1");
  expect(screen.getByText(/省略单位，按个识别/)).toBeVisible();
  expect(screen.getAllByText(/数量候选.*请补充单位/)).toHaveLength(2);
  expect(screen.getAllByLabelText("食物名称").map(i => (i as HTMLInputElement).value)).toEqual(["鸡蛋", "米饭100", "油10", "维生素B1"]);
});
it("keeps parent preparation optional and restores a hidden invalid annotation for correction", async () => {
  editor();
  await startDish("按食物详细计算");
  expect(screen.getByText("菜品做法与说明", { selector: "summary" }).closest("details")).not.toHaveAttribute("open");
  fireEvent.click(screen.getByRole("button", { name: "详情" }));
  fireEvent.click(screen.getByRole("button", { name: "补充营养标注" }));
  fireEvent.change(screen.getByLabelText("热量，千卡"), { target: { value: "abc" } });
  fireEvent.click(screen.getByRole("button", { name: "详情" }));
  fireEvent.click(screen.getByRole("button", { name: "确认记录" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("完整的非负数字");
  expect(screen.getByLabelText("热量，千卡")).toBeVisible();
});
it("preserves explicit dish facts during conversion instead of adding ingredient totals again", async () => {
  const repository = createLocalRepository(memoryStorage());
  const dish = { ...newFoodItem("番茄炒蛋"), manual: { energy: { ...newFact("energy"), value: 500, source: "manual" as const } } };
  await repository.create({ ...newMealInput("2026-10-28"), name: "午餐", items: [dish, packageItem()] }, "manual-dish");
  const record = (await repository.load()).records[0];
  render(<FoodMealEditor record={record} date="2026-10-28" onDirty={() => {}} onSave={async input => { await repository.update(record.id, input, record.revision); }} onCancel={() => {}} />);
  fireEvent.click(screen.getByRole("button", { name: "移除包装食品 2" }));
  fireEvent.click(screen.getByRole("button", { name: "拆成食材" }));
  expect(screen.getByTestId("meal-preview")).toHaveTextContent("500 kcal");
  fireEvent.click(screen.getByText("本菜营养标注", { selector: "summary" }));
  fireEvent.change(screen.getByLabelText("热量，千卡"), { target: { value: "400" } });
  expect(screen.getByTestId("meal-preview")).toHaveTextContent("400 kcal");
  fireEvent.click(screen.getByRole("button", { name: "确认记录" }));
  await waitFor(async () => expect((await repository.load()).records[0].revision).toBe(2));
  const saved = (await repository.load()).records[0];
  expect(saved.input.items![0].manual.energy?.value).toBe(400);
  expect(saved.input.items![0].recipe!.ingredients.map(item => item.quantity.amount)).toEqual([null, null, null]);
  expect(saved.input.items).toHaveLength(1);
  expect(sumDay([saved], "2026-10-28").energy?.knownTotal).toBe(400);
});
it("keeps an existing dimensional dish label and its actual ml quantity editable after conversion", async () => {
  const repository = createLocalRepository(memoryStorage());
  const dish = { ...newFoodItem("番茄炒蛋"), quantity: { amount: 200, unit: "ml" as const },
    label: { basis: { kind: "per100ml" as const }, nutrients: { energy: { ...newFact("energy"), value: 5, source: "label" as const } } } };
  await repository.create({ ...newMealInput("2026-10-28"), name: "午餐", items: [dish, packageItem()] }, "label-dish");
  const record = (await repository.load()).records[0];
  render(<FoodMealEditor record={record} date="2026-10-28" onDirty={() => {}} onSave={async input => { await repository.update(record.id, input, record.revision); }} onCancel={() => {}} />);
  fireEvent.click(screen.getByRole("button", { name: "移除包装食品 2" }));
  fireEvent.click(screen.getByRole("button", { name: "拆成食材" }));
  expect(screen.getByTestId("meal-preview")).toHaveTextContent("10 kcal");
  fireEvent.click(screen.getByText("本菜营养标注", { selector: "summary" }));
  expectSelectedOption(screen.getByLabelText("标注实际单位"), "ml");
  fireEvent.change(screen.getByLabelText("标注实际数量"), { target: { value: "100" } });
  expect(screen.getByTestId("meal-preview")).toHaveTextContent("5 kcal");
  fireEvent.click(screen.getByRole("button", { name: "确认记录" }));
  await waitFor(async () => expect((await repository.load()).records[0].revision).toBe(2));
  expect((await repository.load()).records[0].input.items![0].quantity).toEqual({ amount: 100, unit: "ml" });
});
it.each(["consumed", "per100ml"] as const)("keeps draft-only %s dish annotations editable through conversion, clearing and saved reload", async basis => {
  const repository = createLocalRepository(memoryStorage());
  const view = editor(async input => { await repository.create(input, "draft-only"); }, true);
  fireEvent.click(screen.getByRole("button", { name: "移除包装食品 2" }));
  fireEvent.change(screen.getByLabelText("食物名称"), { target: { value: "番茄炒蛋" } });
  openFoodDetails();
  if (basis === "per100ml") {
    fireEvent.change(screen.getByLabelText(/^(食用数量|这份成品重量)$/), { target: { value: "200" } });
    chooseElementOption(screen.getByLabelText("食用单位"), "ml");
  }
  fireEvent.click(screen.getByRole("button", { name: "补充营养标注" }));
  chooseElementOption(screen.getByLabelText("标注基准"), basis);
  fireEvent.change(screen.getByLabelText("热量，千卡"), { target: { value: "500" } });
  fireEvent.click(screen.getByRole("button", { name: "拆成食材" }));
  expect(screen.getByTestId("meal-preview")).toHaveTextContent(basis === "consumed" ? "500 kcal" : "1,000 kcal");
  fireEvent.click(screen.getByText("本菜营养标注", { selector: "summary" }));
  fireEvent.change(screen.getByLabelText("热量，千卡"), { target: { value: "400" } });
  expect(screen.getByTestId("meal-preview")).toHaveTextContent(basis === "consumed" ? "400 kcal" : "800 kcal");
  fireEvent.click(screen.getByRole("button", { name: "确认记录" }));
  await waitFor(async () => expect((await repository.load()).records).toHaveLength(1));
  const record = (await repository.load()).records[0];
  const savedDish = record.input.items![0];
  expect(savedDish.label?.nutrients.energy?.value).toBe(400);
  expect(savedDish.label?.basis.kind).toBe(basis);
  expect(savedDish.recipe!.ingredients.map(item => item.quantity.amount)).toEqual([null, null, null]);
  view.unmount();
  render(<FoodMealEditor record={record} date="2026-10-28" onDirty={() => {}} onSave={async input => { await repository.update(record.id, input, record.revision); }} onCancel={() => {}} />);
  fireEvent.click(screen.getByText("本菜营养标注", { selector: "summary" }));
  fireEvent.change(screen.getByLabelText("热量，千卡"), { target: { value: "" } });
  expect(screen.getByLabelText("热量，千卡")).toBeVisible();
  expect(screen.getByTestId("meal-preview")).toHaveTextContent("热量待补充");
  fireEvent.click(screen.getByRole("button", { name: "确认记录" }));
  await waitFor(async () => expect((await repository.load()).records[0].revision).toBe(2));
  const cleared = (await repository.load()).records[0].input.items![0];
  expect(cleared.label?.nutrients.energy?.value).toBeNull();
  expect(cleared.recipe!.ingredients).toEqual(savedDish.recipe!.ingredients);
});

it.each(["dark", "light"])("keeps ingredient replacement inside the %s owning theme and outside the form", async theme => {
  const saves: unknown[] = [];
  render(<div className="app-frame" data-theme={theme}><FoodMealEditor date="2026-10-28" onDirty={() => {}} onSave={async input => { saves.push(input); }} onCancel={() => {}} /></div>);
  await startDish("按食物详细计算");
  fireEvent.change(screen.getByLabelText("食物名称"), { target: { value: "保留配料" } });
  fireEvent.change(screen.getByLabelText("菜名"), { target: { value: "番茄炒蛋" } });
  fireEvent.click(screen.getByRole("button", { name: "套用食材模板" }));
  const dialog = screen.getByRole("dialog");
  expect(dialog.closest(".app-frame")).toHaveAttribute("data-theme", theme);
  expect(dialog.closest("form")).toBeNull();
  fireEvent.click(within(dialog).getByRole("button", { name: "替换配料" }));
  expect(saves).toHaveLength(0);
  expect(screen.getAllByLabelText("食物名称")).toHaveLength(3);
});
it("resolves only the explicitly converted dish warning while preserving other original fragments", () => {
  editor(undefined, true);
  organize("番茄炒蛋、神秘菜！");
  fireEvent.click(screen.getByRole("button", { name: "替换并重新整理" }));
  expect(screen.getByText('原文补充').closest('details')).toHaveTextContent("番茄炒蛋");
  fireEvent.click(screen.getByRole("button", { name: "拆成食材" }));
  const hint = screen.getByText('原文补充').closest('details');
  expect(hint).toHaveTextContent("神秘菜！");
  expect(hint).not.toHaveTextContent("番茄炒蛋");
  expect(screen.getByLabelText("食物与数量")).toHaveValue("番茄炒蛋、神秘菜！");
});
