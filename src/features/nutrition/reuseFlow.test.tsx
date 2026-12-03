import { beforeEach, expect, test } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { chooseRecordingMode } from "../../test/chooseRecordingMode";
import { chooseDate } from "../../test/chooseDate";
import { FitnessApp } from "../../app/FitnessApp";
import { createLocalRepository } from "./data/localRepository";
import { createLocalPersonalFoodRepository } from "./data/localPersonalFoodRepository";
import { memoryStorage } from "../../test/fixtures";
import { newMealInput, newFact } from "./domain/defaults";
import { newFoodItem, type FoodItem } from "./domain/food";

const today = "2026-10-29";
beforeEach(() => window.history.replaceState(null, "", "#today"));
function addLegacyAiNutrition(food: FoodItem) {
  food.quantity = { amount: 180, unit: "g" };
  food.label = {
    basis: { kind: "per100g" },
    nutrients: {
      energy: {
        ...newFact("energy"),
        value: 200,
        source: "estimate",
        note: "AI候选（旧模型）；每100g营养推断；仅供核对",
      },
    },
  };
}
async function setup(configureFood?: (food: FoodItem) => void) {
  const storage = memoryStorage(), repository = createLocalRepository(storage);
  const personalRepository = createLocalPersonalFoodRepository(storage);
  const food = newFoodItem("虚构酸奶", "original-food");
  food.quantity = { amount: 180, unit: "ml" };
  configureFood?.(food);
  const original = await repository.create({ ...newMealInput("2026-10-28"), name: "虚构昨餐", rawText: "180ml虚构酸奶", items: [food] }, "original");
  const user = userEvent.setup();
  const view = render(<FitnessApp repository={repository} personalRepository={personalRepository} today={today} />);
  await screen.findByRole("button", { name: "记一餐" });
  return { storage, repository, personalRepository, original, user, ...view };
}
async function showYesterday(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: "查看全部记录" }));
  await chooseDate(user, "查看日期", "2026-10-28");
}

async function selectYesterdayAction(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.click(screen.getByRole("button", { name: "虚构昨餐的更多操作" }));
  const actions = within(screen.getByRole("dialog", { name: "更多操作" }));
  await user.click(actions.getByRole("button", { name }));
  expect(screen.queryByRole("dialog", { name: "更多操作" })).not.toBeInTheDocument();
}

test("opens the meal history hash directly and returns to the diet home", async () => {
  window.history.replaceState(null, "", "#meals");
  const { user } = await setup();

  expect(screen.getByRole("heading", { name: "饮食记录" })).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "返回饮食" }));

  expect(screen.getByRole("heading", { name: "食物日志" })).toBeInTheDocument();
  expect(window.location.hash).toBe("#today");
});

test("an empty historical date shows a date-neutral meal list heading", async () => {
  window.history.replaceState(null, "", "#meals");
  const { user } = await setup();
  await chooseDate(user, "查看日期", "2026-10-28");
  expect(screen.getByRole("button", { name: "查看虚构昨餐" })).toBeInTheDocument();

  await chooseDate(user, "查看日期", "2026-10-27");
  expect(screen.getByRole("heading", { name: "还没有记录" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "查看虚构昨餐" })).not.toBeInTheDocument();
});

test("history repeat opens a draft for today and saves a distinct record while retaining yesterday", async () => {
  const { repository, original, user } = await setup();
  await showYesterday(user);
  await selectYesterdayAction(user, "再记一次");
  expect(screen.getByRole("heading", { name: "食物与份量" })).toBeVisible();
  expect(screen.queryByRole("heading", { name: "这餐怎么记？" })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "用餐日期，2026年10月29日" })).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "修改" }));
  expect(screen.getByLabelText("食用数量")).toHaveValue("180");
  expect((await repository.load()).records).toHaveLength(1);
  await user.click(screen.getByRole("button", { name: "完成" }));
  await user.click(screen.getByRole("button", { name: "确认记录" }));
  await screen.findByRole("button", { name: "记一餐" });
  const records = (await repository.load()).records;
  expect(records).toHaveLength(2);
  expect(records.find(r => r.id === original.id)).toEqual(original);
  const repeated = records.find(r => r.id !== original.id)!;
  expect(repeated.input.date).toBe(today);
  expect(repeated.input.items![0].id).not.toBe("original-food");
  expect(repeated.revision).toBe(1);
});

test("history repeat keeps legacy AI nutrition only on the historical record", async () => {
  const { repository, original, user } = await setup(addLegacyAiNutrition);
  await showYesterday(user);
  await selectYesterdayAction(user, "再记一次");
  await user.click(screen.getByRole("button", { name: "确认记录" }));
  await screen.findByRole("button", { name: "记一餐" });

  const records = (await repository.load()).records;
  const repeated = records.find(record => record.id !== original.id)!;
  expect(repeated.input.items![0].label).toBeNull();
  expect(records.find(record => record.id === original.id)!.input.items![0].label?.nutrients.energy?.value).toBe(200);
});

test("name saved meal, choose personal food in a new meal, adjust and refresh without modifying original or template", async () => {
  const { repository, personalRepository, original, user, unmount } = await setup();
  await showYesterday(user);
  await selectYesterdayAction(user, "存为常吃");
  const naming = within(screen.getByRole("dialog", { name: "常吃命名" }));
  expect(naming.getByLabelText("常吃名称")).toHaveFocus();
  fireEvent.change(naming.getByLabelText("常吃名称"), { target: { value: "虚构店早餐 A" } });
  await user.click(naming.getByRole("button", { name: "保存常吃" }));
  await screen.findByText("已存为常吃，下次记餐时可选择。");
  expect(screen.getByRole("button", { name: "虚构昨餐的更多操作" })).toHaveFocus();
  expect((await repository.load()).records).toEqual([original]);
  const [template] = await personalRepository.list();
  expect(template.name).toBe("虚构店早餐 A");
  expect(template.input.name).toBe("虚构昨餐");
  await user.click(screen.getByRole("button", { name: "记一餐" }));
  await chooseRecordingMode(user, "食物与份量");
  expect(screen.queryByRole("button", { name: "使用常吃虚构店早餐 A" })).not.toBeInTheDocument();
  const trigger = screen.getByRole("button", { name: "从常吃选择" });
  await user.click(trigger);
  const sheet = screen.getByRole("dialog", { name: "从常吃选择" });
  expect(within(sheet).getByRole("button", { name: "完成" })).toHaveFocus();
  const select = await within(sheet).findByRole("button", { name: "使用常吃虚构店早餐 A" });
  expect(trigger.closest("form")).not.toContainElement(select);
  await user.keyboard("{Escape}");
  expect(sheet).not.toBeInTheDocument();
  expect(trigger).toHaveFocus();
  await user.click(trigger);
  const reopened = screen.getByRole("dialog", { name: "从常吃选择" });
  await user.click(await within(reopened).findByRole("button", { name: "使用常吃虚构店早餐 A" }));
  expect(reopened).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "用餐日期，2026年10月29日" })).toBeInTheDocument();
  const editFood = screen.getByRole("button", { name: "修改" });
  expect(editFood).toHaveFocus();
  await user.click(editFood);
  fireEvent.change(screen.getByLabelText("食用数量"), { target: { value: "240" } });
  await user.click(screen.getByRole("button", { name: "完成" }));
  await user.click(screen.getByRole("button", { name: "确认记录" }));
  await screen.findByRole("button", { name: "记一餐" });
  unmount();
  render(<FitnessApp repository={repository} personalRepository={personalRepository} today={today} />);
  await screen.findByRole("button", { name: "记一餐" });
  await user.click(screen.getByRole("button", { name: "查看虚构昨餐" }));
  expect(screen.getByText("240 ml")).toBeInTheDocument();
  expect((await repository.load()).records.find(r => r.id === original.id)).toEqual(original);
  expect(await personalRepository.list()).toEqual([template]);
});

test("adopting a personal template does not turn its legacy AI nutrition into a new record", async () => {
  const { repository, personalRepository, original, user } = await setup(addLegacyAiNutrition);
  await showYesterday(user);
  await selectYesterdayAction(user, "存为常吃");
  const naming = within(screen.getByRole("dialog", { name: "常吃命名" }));
  fireEvent.change(naming.getByLabelText("常吃名称"), { target: { value: "旧模型常吃" } });
  await user.click(naming.getByRole("button", { name: "保存常吃" }));
  await screen.findByText("已存为常吃，下次记餐时可选择。");
  await user.click(screen.getByRole("button", { name: "记一餐" }));
  await chooseRecordingMode(user, "食物与份量");
  await user.click(screen.getByRole("button", { name: "从常吃选择" }));
  await user.click(await screen.findByRole("button", { name: "使用常吃旧模型常吃" }));
  await user.click(screen.getByRole("button", { name: "确认记录" }));
  await screen.findByRole("button", { name: "记一餐" });

  const records = (await repository.load()).records;
  const adopted = records.find(record => record.id !== original.id)!;
  expect(adopted.input.items![0].label).toBeNull();
  expect((await personalRepository.list())[0].input.items![0].label?.nutrients.energy?.value).toBe(200);
});

test("selecting a template protects nonempty draft until explicit confirmation and deletion needs confirmation", async () => {
  const { repository, personalRepository, original, user } = await setup();
  const template = await personalRepository.create("虚构常吃", original.input);
  await user.click(screen.getByRole("button", { name: "记一餐" }));
  await chooseRecordingMode(user, "食物与份量");
  await user.type(screen.getByLabelText("食物与数量"), "保留这份草稿");
  const trigger = screen.getByRole("button", { name: "从常吃选择" });
  await user.click(trigger);
  await user.click(await screen.findByRole("button", { name: "使用常吃虚构常吃" }));
  expect(screen.getByRole("dialog")).toHaveTextContent("替换当前记餐草稿");
  await user.click(screen.getByRole("button", { name: "保留当前草稿" }));
  expect(screen.getByLabelText("食物与数量")).toHaveValue("保留这份草稿");
  expect(trigger).toHaveFocus();
  await user.click(trigger);
  await user.click(await screen.findByRole("button", { name: "使用常吃虚构常吃" }));
  await user.click(screen.getByRole("button", { name: "替换为这份常吃" }));
  expect(screen.getByRole("button", { name: "修改" })).toHaveFocus();
  await user.click(screen.getByText("食物依据"));
  await user.click(screen.getByRole("button", { name: "编辑整餐标注" }));
  expect(screen.getByLabelText("食物与数量")).toHaveValue("180ml虚构酸奶");
  expect((await repository.load()).records).toHaveLength(1);
  await user.click(screen.getByRole("button", { name: "从常吃选择" }));
  const favorites = within(screen.getByRole("dialog", { name: "从常吃选择" }));
  const remove = await favorites.findByRole("button", { name: "删除常吃虚构常吃" });
  await user.click(remove);
  expect(await personalRepository.list()).toEqual([template]);
  const confirmation = within(screen.getByRole("dialog", { name: "删除这项常吃？" }));
  await user.click(confirmation.getByRole("button", { name: "取消" }));
  expect(await personalRepository.list()).toEqual([template]);
  expect(remove).toHaveFocus();
  await user.click(remove);
  await user.click(screen.getByRole("button", { name: "删除这项常吃" }));
  await favorites.findByText("还没有常吃");
  await user.click(favorites.getByRole("button", { name: "完成" }));
  expect(await personalRepository.list()).toEqual([]);
  expect(screen.getByLabelText("食用数量")).toHaveValue("180");
  expect((await repository.load()).records).toEqual([original]);
});

test("library write failure keeps naming input and retry; deletion errors retain the template and draft", async () => {
  const { storage, repository, original, personalRepository, user, unmount } = await setup();
  const existing = await personalRepository.create("虚构常吃", original.input);
  unmount();
  let rejectWrites = true;
  const recoverable = createLocalPersonalFoodRepository({
    getItem: storage.getItem,
    setItem: (key, value) => {
      if (rejectWrites) throw new Error("quota");
      storage.setItem(key, value);
    },
  });
  render(<FitnessApp repository={repository} personalRepository={recoverable} today={today} />);
  await screen.findByRole("button", { name: "记一餐" });
  await showYesterday(user);
  const menu = screen.getByRole("button", { name: "虚构昨餐的更多操作" });
  await selectYesterdayAction(user, "存为常吃");
  const naming = within(screen.getByRole("dialog", { name: "常吃命名" }));
  fireEvent.change(naming.getByLabelText("常吃名称"), { target: { value: "保留命名" } });
  await user.click(naming.getByRole("button", { name: "保存常吃" }));
  expect(await naming.findByRole("alert")).toHaveTextContent("保留");
  expect(naming.getByLabelText("常吃名称")).toHaveValue("保留命名");
  expect(await personalRepository.list()).toEqual([existing]);
  const retry = naming.getByRole("button", { name: "保存常吃" });
  expect(retry).toBeEnabled();
  rejectWrites = false;
  await user.click(retry);
  await screen.findByText("已存为常吃，下次记餐时可选择。");
  expect(screen.queryByRole("dialog", { name: "常吃命名" })).not.toBeInTheDocument();
  expect(menu).toHaveFocus();
  const savedTemplates = await personalRepository.list();
  expect(savedTemplates).toEqual([
    existing,
    expect.objectContaining({ name: "保留命名", input: original.input }),
  ]);

  rejectWrites = true;
  await user.click(screen.getByRole("button", { name: "记一餐" }));
  await chooseRecordingMode(user, "食物与份量");
  await user.type(screen.getByLabelText("食物与数量"), "尚未整理");
  await user.click(screen.getByRole("button", { name: "从常吃选择" }));
  await user.click(await screen.findByRole("button", { name: "删除常吃虚构常吃" }));
  await user.click(screen.getByRole("button", { name: "删除这项常吃" }));
  expect(await within(screen.getByRole("dialog", { name: "删除这项常吃？" })).findByRole("alert")).toHaveTextContent("保留");
  expect(screen.getByLabelText("食物与数量")).toHaveValue("尚未整理");
  expect(await personalRepository.list()).toEqual(savedTemplates);
  expect((await repository.load()).records).toEqual([original]);
});

test("existing-record editing cannot adopt a personal template into the update path", async () => {
  const { repository, original, user } = await setup();
  await showYesterday(user);
  await selectYesterdayAction(user, "编辑记录");
  expect(screen.getByRole("button", { name: "用餐日期，2026年10月28日" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "从常吃选择" })).not.toBeInTheDocument();
  expect((await repository.load()).records).toEqual([original]);
});
