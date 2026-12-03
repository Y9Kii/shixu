import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import userEvent from "@testing-library/user-event";
import { chooseRecordingMode } from "../../test/chooseRecordingMode";
import { chooseDate } from "../../test/chooseDate";
import { chooseOption } from "../../test/chooseOption";
import { memoryStorage } from "../../test/fixtures";
import { FoodMealEditor } from "./components/FoodMealEditor";
import { createLocalRepository } from "./data/localRepository";
import { newMealInput } from "./domain/defaults";
import type { MealInput, MealRecord } from "./domain/types";

const date = "2026-11-18";

afterEach(() => vi.unstubAllGlobals());

async function setup(seed?: MealInput, mode: Parameters<typeof chooseRecordingMode>[1] = "食物与份量") {
  const storage = memoryStorage();
  const repository = createLocalRepository(storage);
  let currentRecord: MealRecord | undefined;
  const save = vi.fn(async (input: MealInput, requestId: string) => {
    if (currentRecord) await repository.update(currentRecord.id, input, currentRecord.revision);
    else await repository.create(input, requestId);
  });
  function editor(record?: MealRecord) {
    return <FoodMealEditor date={date} record={record} seed={seed} onDirty={() => {}} onSave={save} onCancel={() => {}} />;
  }
  let view = render(editor());
  if (!seed) await chooseRecordingMode(userEvent.setup(), mode);
  return {
    save,
    repository,
    async reopenSaved() {
      const { records } = await createLocalRepository(storage).load();
      expect(records).toHaveLength(1);
      view.unmount();
      currentRecord = records[0];
      view = render(editor(currentRecord));
      return records[0];
    },
  };
}

function fill(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

function click(name: string) {
  fireEvent.click(screen.getByRole("button", { name }));
}

function organize(text: string) {
  fill("食物与数量", text);
  click("整理食物");
}

function startQuickDish(name: string, grams: string) {
  fireEvent.click(screen.getByRole("button", { name: /按菜名估算/ }));
  fill("食物名称", name);
  fill("这份成品重量", grams);
}

function matchCard() {
  return screen.getByRole("region", { name: "本餐营养" });
}

function legacyPreview() {
  return screen.getByRole("region", { name: "本次摄入预览" });
}

const leanTenderloin = "里脊（去除可分离脂肪）";

const clarificationTrigger = "补充信息，让结果更准确";

function chooseLeanTenderloin() {
  click(clarificationTrigger);
  const dialog = screen.getByRole("dialog", { name: "帮助算得更准" });
  fireEvent.click(within(dialog).getByRole("button", { name: leanTenderloin }));
  expect(dialog).not.toBeInTheDocument();
}

function editWholeMeal() {
  const summary = screen.getByText("食物依据");
  if (!summary.closest("details")!.open) fireEvent.click(summary);
  click("编辑整餐标注");
}

it("keeps ordinary edits inside the sheet and recalculates the draft after Escape", async () => {
  const user = userEvent.setup();
  await setup();
  expect(screen.getByRole("heading", { name: "食物与份量" })).toBeVisible();
  organize("苹果200g");
  expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
  expect(screen.queryByText("整道菜")).not.toBeInTheDocument();
  expect(screen.queryByText("包装食品")).not.toBeInTheDocument();
  expect(screen.getByText("编辑整餐标注")).not.toBeVisible();
  const trigger = screen.getByRole("button", { name: "修改" });
  await user.click(trigger);
  const sheet = within(screen.getByRole("dialog", { name: "修改食物" }));
  expect(sheet.getByLabelText("食物名称")).toHaveValue("苹果");
  expect(sheet.getByLabelText("食用数量")).toHaveValue("200");
  expect(sheet.getByLabelText("食用单位")).toBeVisible();
  expect(sheet.queryByRole("button", { name: "按包装补充" })).not.toBeInTheDocument();
  click("详情");
  expect(sheet.getByLabelText("做法")).toBeVisible();
  fill("食用数量", "100");
  await user.keyboard("{Escape}");
  expect(trigger).toHaveFocus();
  expect(within(matchCard()).getByText("52 kcal")).toBeVisible();
  await user.click(trigger);
  expect(screen.getByLabelText("食用数量")).toHaveValue("100");
  await user.click(screen.getByLabelText("食用单位"));
  expect(within(screen.getByRole("dialog", { name: "修改食物" })).getByRole("listbox")).toBeVisible();
  await user.keyboard("{Escape}");
  expect(screen.getByLabelText("食用单位")).toHaveFocus();
  chooseOption("食用单位", "ml");
  click("完成");
  expect(within(matchCard()).getByText("当前单位不能直接换算营养")).toBeVisible();
  expect(matchCard()).not.toHaveTextContent(/\b0 kcal/);
});

it.each([false, true])("dismisses only the unit menu after clicking its heading (mobile=%s)", async mobile => {
  vi.stubGlobal("matchMedia", () => ({ matches: mobile }));
  const user = userEvent.setup();
  await setup();
  organize("苹果200g");
  await user.click(screen.getByRole("button", { name: "修改" }));
  const sheet = screen.getByRole("dialog", { name: "修改食物" });
  const unit = within(sheet).getByRole("combobox", { name: "食用单位" });
  await user.click(unit);
  expect(within(sheet).getByRole("listbox", { name: "食用单位" })).toBeVisible();
  await user.click(within(sheet).getByText("食用单位", { selector: "strong" }));
  await user.keyboard("{Escape}");
  expect(sheet).toBeVisible();
  expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  expect(unit).toHaveFocus();
});

it("removes the only draft row and returns to entry without changing the saved record", async () => {
  const { reopenSaved, repository } = await setup();
  organize("苹果200g");
  click("确认记录");
  const original = await reopenSaved();
  click("修改");
  click("移除食物 1");
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(screen.getByLabelText("食物与数量")).toBeVisible();
  expect(screen.queryByLabelText("食物名称")).not.toBeInTheDocument();
  expect((await repository.load()).records).toEqual([original]);
});

it("saves the focused apple result with the updated date and meal type", async () => {
  const { reopenSaved } = await setup();
  const user = userEvent.setup();
  organize("苹果200g");

  const card = matchCard();
  expect(within(card).getByText("104 kcal")).toBeVisible();
  expect(card).not.toHaveTextContent(/score|confidence|usda:|版本/i);
  expect(screen.queryByRole("region", { name: "本次摄入预览" })).not.toBeInTheDocument();
  expect(screen.queryByLabelText("食物与数量")).not.toBeInTheDocument();
  expect(screen.queryByText("核对食物")).not.toBeInTheDocument();
  expect(screen.queryByLabelText("食物名称")).not.toBeInTheDocument();
  await chooseDate(user, "用餐日期", "2026-11-20");
  chooseOption("餐次", "dinner");
  click("确认记录");
  const record = await reopenSaved();
  expect(record.input).toMatchObject({ date: "2026-11-20", mealType: "dinner", rawText: "苹果200g",
    items: [{ name: "苹果", quantity: { amount: 200, unit: "g" } }] });
  expect(record.consumed.energy.value).toBe(104);
});

it("preserves a bowl of rice as a written portion without assigning grams or calories", async () => {
  const { reopenSaved } = await setup();
  organize("一碗米饭");
  expect(screen.getByRole("heading", { name: "米饭 · 一碗" })).toBeVisible();
  expect(within(matchCard()).getByText("补充实际食用量后可计算")).toBeVisible();
  expect(within(matchCard()).queryByText(/\d+\s*kcal/)).not.toBeInTheDocument();
  click("确认记录");

  const record = await reopenSaved();
  expect(record.input.items![0]).toMatchObject({ portionText: "一碗", quantity: { amount: null } });
  expect(record.consumed.energy.value).toBeNull();
  expect(screen.getByRole("heading", { name: "米饭 · 一碗" })).toBeVisible();
});

it("keeps an invalid result date reachable and saves the corrected date", async () => {
  const { save, reopenSaved } = await setup(newMealInput(""));
  const user = userEvent.setup();
  organize("苹果200g");
  click("确认记录");
  expect(await screen.findByRole("alert")).toHaveTextContent("用餐日期");
  const dateField = screen.getByRole("button", { name: "用餐日期，请选择日期" });
  expect(dateField).toHaveAttribute("aria-invalid", "true");
  await waitFor(() => expect(dateField).toHaveFocus());
  expect(save).not.toHaveBeenCalled();
  await chooseDate(user, "用餐日期", "2026-11-21");
  expect(dateField).toHaveFocus();
  click("确认记录");
  expect((await reopenSaved()).input.date).toBe("2026-11-21");
});

it("keeps the apple point estimate after explicitly choosing a compatible preparation", async () => {
  const { reopenSaved } = await setup();
  organize("苹果200g");
  click("修改");
  click("详情");
  chooseOption("做法", "生食");
  click("完成");
  expect(within(matchCard()).getByText("104 kcal")).toBeVisible();
  expect(screen.queryByRole("region", { name: "本次摄入预览" })).not.toBeInTheDocument();
  click("确认记录");

  const record = await reopenSaved();
  expect(record.input.items![0].preparation?.method).toBe("生食");
  expect(record.consumed.energy.value).toBe(104);
  expect(within(matchCard()).getByText("104 kcal")).toBeVisible();
});

it("keeps the old unknown-energy preview after explicitly choosing an incompatible preparation", async () => {
  await setup();
  organize("鸡蛋100g");
  expect(within(matchCard()).getByText("143–155 kcal")).toBeVisible();
  click("修改");
  click("详情");
  chooseOption("做法", "炸");
  click("完成");

  expect(screen.queryByRole("region", { name: "本餐营养" })).not.toBeInTheDocument();
  expect(screen.queryByText("143–155 kcal")).not.toBeInTheDocument();
  expect(within(legacyPreview()).getByText("热量待补充")).toBeVisible();
});

it("offers the food's reference fields under the new label", async () => {
  await setup();
  organize("鸡翅100g");
  click("修改");
  click("核对食物依据");
  expect(screen.getByLabelText("营养参考来源")).toBeVisible();
});

it("focuses the updated nutrition after the final cut answer", async () => {
  const user = userEvent.setup();
  await setup();
  organize("猪里脊100g");
  const result = matchCard();
  expect(within(result).getByText("109–120 kcal")).toBeVisible();
  expect(screen.queryByRole("button", { name: leanTenderloin })).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: clarificationTrigger }));
  await user.click(screen.getByRole("button", { name: leanTenderloin }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(result).toHaveFocus();
  expect(result).toHaveAttribute("tabindex", "-1");
  expect(within(matchCard()).getByText("109 kcal")).toBeVisible();
  expect(within(matchCard()).queryByText("109–120 kcal")).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "修改参考基准" })).not.toBeInTheDocument();
});

it.each(["稍后再说", "Escape"])("restores the trigger after dismissing with %s", async action => {
  const user = userEvent.setup();
  await setup();
  organize("猪里脊100g");
  const trigger = screen.getByRole("button", { name: clarificationTrigger });
  await user.click(trigger);
  if (action === "Escape") await user.keyboard("{Escape}");
  else await user.click(screen.getByRole("button", { name: action }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(trigger).toHaveFocus();
  expect(within(matchCard()).getByText("109–120 kcal")).toBeVisible();
});

it("returns to the trigger when a second meat question is available", async () => {
  const user = userEvent.setup();
  await setup();
  organize("肉100g");
  const trigger = screen.getByRole("button", { name: clarificationTrigger });
  await user.click(trigger);
  await user.click(screen.getByRole("button", { name: "鸡肉" }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(trigger).toHaveFocus();
  await user.click(trigger);
  expect(screen.getByRole("group", { name: /部位/ })).toBeVisible();
});

it.each([
  ["苹果100ml", "当前单位不能直接换算营养"],
  ["未收录食物xyz100g", "暂时没有可核对的本地食材参考"],
])("keeps %s unknown without filling energy with zero", async (input, reason) => {
  await setup();
  organize(input);
  expect(within(matchCard()).getByText(reason)).toBeVisible();
  expect(screen.queryByRole("button", { name: clarificationTrigger })).not.toBeInTheDocument();
  expect(screen.queryByText("0 kcal")).not.toBeInTheDocument();
});

it("saves the confirmed cut as evidence and a reference and restores it on reopening", async () => {
  const { save, reopenSaved } = await setup();
  organize("猪里脊100g");
  chooseLeanTenderloin();
  click("确认记录");
  await waitFor(() => expect(save).toHaveBeenCalledTimes(1));

  const input = save.mock.calls[0][0];
  const original = structuredClone(input);
  const item = input.items![0];
  expect(item.localFoodMatch?.answers).toEqual([{ facet: "cut", value: "tenderloinLeanOnly" }]);
  expect(item.localFoodMatch?.range.energy).toMatchObject({ min: 109, max: 109 });
  expect(item.reference).toMatchObject({ catalogId: "usda:168249", matchMethod: "manual" });
  expect(item.manual).toEqual({});

  const record = await reopenSaved();
  expect(record.input).toEqual(original);
  expect(within(matchCard()).getByText("109 kcal")).toBeVisible();
  click("修改");
  fill("食用数量", "200");
  click("完成");
  expect(within(matchCard()).getByText("218 kcal")).toBeVisible();
  expect(record.input).toEqual(original);
  expect(input).toEqual(original);
});

it("defers a question and saves the unresolved range without choosing a reference", async () => {
  const { reopenSaved } = await setup();
  organize("猪里脊100g");
  click(clarificationTrigger);
  click("稍后再说");
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(within(matchCard()).getByText("109–120 kcal")).toBeVisible();
  click("确认记录");

  const record = await reopenSaved();
  const item = record.input.items![0];
  expect(item.localFoodMatch?.answers).toEqual([]);
  expect(item.localFoodMatch?.range.energy).toMatchObject({ min: 109, max: 120 });
  expect(item.reference).toBeNull();
  expect(item.manual).toEqual({});
  expect(within(matchCard()).getByText("109–120 kcal")).toBeVisible();
});

it("invalidates a confirmed cut after renaming and preserves the typed name and raw text", async () => {
  const { reopenSaved } = await setup();
  organize("猪里脊100g");
  chooseLeanTenderloin();
  click("修改");
  fill("食物名称", "未知食物");
  expect(screen.queryByText("109 kcal")).not.toBeInTheDocument();
  expect(screen.getByLabelText("食物名称")).toHaveValue("未知食物");
  click("完成");
  click("确认记录");
  const record = await reopenSaved();
  expect(record.input.rawText).toBe("猪里脊100g");
  expect(record.input.items![0]).toMatchObject({ name: "未知食物", reference: null });
  expect(record.input.items![0].localFoodMatch).toBeUndefined();
  expect(within(matchCard()).getByText("暂时没有可核对的本地食材参考")).toBeVisible();
});

it("uses the packaging editor and explicit label ahead of a local match", async () => {
  const { reopenSaved } = await setup(undefined, "包装食品");
  fill("包装食品名称", "苹果");
  fill("本次食用数量", "200");
  expect(screen.queryByRole("region", { name: "本餐营养" })).not.toBeInTheDocument();
  chooseOption("包装标注基准", "per100g");
  fill("包装能量", "80");
  expect(within(legacyPreview()).getByText("160 kcal")).toBeVisible();
  click("确认记录");

  const record = await reopenSaved();
  expect(record.input.items![0].label?.entryMode).toBe("package");
  expect(record.input.items![0].localFoodMatch).toBeUndefined();
  expect(within(legacyPreview()).getByText("160 kcal")).toBeVisible();
  expect(screen.queryByRole("region", { name: "本餐营养" })).not.toBeInTheDocument();
});

it("uses explicitly entered energy ahead of a confirmed local match", async () => {
  const { reopenSaved } = await setup();
  organize("猪里脊100g");
  chooseLeanTenderloin();
  click("修改");
  click("详情");
  click("补充营养标注");
  fill("热量，千卡", "142");
  click("完成");
  expect(within(legacyPreview()).getByText("142 kcal")).toBeVisible();
  expect(screen.queryByRole("region", { name: "本餐营养" })).not.toBeInTheDocument();
  click("确认记录");

  const record = await reopenSaved();
  expect(record.consumed.energy.value).toBe(142);
  expect(record.input.items![0].localFoodMatch).toBeUndefined();
  expect(within(legacyPreview()).getByText("142 kcal")).toBeVisible();
});

it("keeps the user's whole-meal energy ahead of a single food's reference", async () => {
  const { reopenSaved } = await setup();
  organize("苹果200g");
  editWholeMeal();
  click("整餐标注");
  fill("热量，千卡", "170");
  expect(within(legacyPreview()).getByText("170 kcal")).toBeVisible();
  expect(screen.queryByRole("region", { name: "本餐营养" })).not.toBeInTheDocument();
  click("确认记录");

  const record = await reopenSaved();
  expect(record.consumed.energy.value).toBe(170);
  expect(within(legacyPreview()).getByText("170 kcal")).toBeVisible();
  fireEvent.click(screen.getByText("食物依据"));
  const evidence = within(screen.getByText("食物依据").closest("details")!);
  expect(evidence.getByText(/已采用.*整餐标注/)).toBeVisible();
  expect(evidence.getByText("苹果（带皮，生，可食部）")).toBeVisible();
  expect(evidence.queryByText(/usda:|tfda:|catalog/i)).not.toBeInTheDocument();
});

it("keeps both tenderloin candidates visible alongside the whole-meal energy", async () => {
  const { reopenSaved } = await setup();
  organize("猪里脊100g");
  editWholeMeal();
  click("整餐标注");
  fill("热量，千卡", "170");
  click("确认记录");
  const record = await reopenSaved();

  expect(record.input.items![0].reference).toBeNull();
  expect(within(legacyPreview()).getByText("170 kcal")).toBeVisible();
  fireEvent.click(screen.getByText("食物依据"));
  const evidence = within(screen.getByText("食物依据").closest("details")!);
  expect(evidence.getByText(/已采用.*整餐标注/)).toBeVisible();
  expect(evidence.getByText("猪里脊（去除可分离脂肪，生原料）")).toBeVisible();
  expect(evidence.getByText("猪里脊（含可分离脂肪，生原料）")).toBeVisible();
  expect(evidence.queryByText(/usda:|tfda:|catalog|暂无可核对/)).not.toBeInTheDocument();
});

it("marks per-100g meal evidence as pending until a consumed weight is provided", async () => {
  const { reopenSaved } = await setup();
  organize("苹果200g");
  editWholeMeal();
  click("整餐标注");
  chooseOption("数值对应", "per100g");
  fill("热量，千卡", "170");
  click("确认记录");
  const pending = await reopenSaved();
  expect(pending.consumed.energy.value).toBeNull();
  expect(within(legacyPreview()).getByText("热量待补充")).toBeVisible();
  fireEvent.click(screen.getByText("食物依据"));
  expect(screen.getByText(/已填写整餐标注.*补充实际食用量/)).toBeVisible();
  expect(screen.queryByText(/已采用.*整餐标注/)).not.toBeInTheDocument();

  editWholeMeal();
  fill("实际食用量", "50");
  click("确认记录");
  const updated = await reopenSaved();
  expect(updated.id).toBe(pending.id);
  expect(updated.consumed.energy.value).toBe(85);
  expect(within(legacyPreview()).getByText("85 kcal")).toBeVisible();
  fireEvent.click(screen.getByText("食物依据"));
  expect(screen.getByText(/已采用.*整餐标注/)).toBeVisible();
  expect(screen.queryByText(/已填写整餐标注.*补充实际食用量/)).not.toBeInTheDocument();
});

it.each(["苹果200g、苹果100g", "蛋白质20g"])("keeps the existing meal preview for %s", async text => {
  await setup();
  organize(text);
  expect(legacyPreview()).toBeVisible();
  expect(screen.queryByRole("region", { name: "本餐营养" })).not.toBeInTheDocument();
});

it("still converts a known dish to a recipe and shows its missing amounts", async () => {
  await setup(undefined, "整道菜");
  startQuickDish("番茄炒蛋", "100");
  expect(screen.queryByRole("button", { name: "AI 辅助拆菜" })).not.toBeInTheDocument();
  click("拆分食材");
  expect(screen.getByLabelText("菜名")).toHaveValue("番茄炒蛋");
  expect(screen.getByRole("region", { name: "本菜营养 · 本人份额" })).toBeVisible();
  expect(screen.getByTestId("meal-preview")).toHaveTextContent("待补全食材后计算");
  expect(screen.queryByRole("region", { name: "本餐营养" })).not.toBeInTheDocument();
});

it("keeps AI dish entry in its explicit action and allows returning to the draft", async () => {
  const fetchStatus = vi.fn(async () => new Response(JSON.stringify({ configured: false }), {
    headers: { "content-type": "application/json" },
  }));
  vi.stubGlobal("fetch", fetchStatus);
  await setup(undefined, "整道菜");
  startQuickDish("辣椒炒肉", "250");
  expect(fetchStatus).not.toHaveBeenCalled();
  click("拆分食材");
  const dialog = await screen.findByRole("dialog", { name: "核对整道菜" });
  expect(await within(dialog).findByRole("alert")).toHaveTextContent("尚未配置");
  fireEvent.click(within(dialog).getByRole("button", { name: "取消" }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(screen.getByLabelText("食物名称")).toHaveValue("辣椒炒肉");
});
