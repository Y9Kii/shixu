import { chooseElementOption, expectSelectedOption, openFoodDetails } from "../../test/chooseOption";
import { beforeEach, expect, test, vi } from "vitest";
import {
  render,
  screen,
  within,
  fireEvent,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { chooseRecordingMode } from "../../test/chooseRecordingMode";
import { chooseDate } from "../../test/chooseDate";
import { FitnessApp } from "../../app/FitnessApp";
import { createLocalRepository } from "./data/localRepository";
import { newFact, newMealInput } from "./domain/defaults";
import { newFoodItem } from "./domain/food";
import { MealEditor } from "./components/MealEditor";
import { FoodMealEditor } from "./components/FoodMealEditor";
import { memoryStorage } from "../../test/fixtures";

beforeEach(() => {
  window.history.replaceState(null, "", "#today");
  localStorage.clear();
});
const today = "2026-10-27";
async function start() {
  const repository = createLocalRepository(memoryStorage());
  const user = userEvent.setup();
  const view = render(<FitnessApp repository={repository} today={today} />);
  await user.click(await screen.findByRole("button", { name: "记一餐" }));
  await chooseRecordingMode(user, "食物与份量");
  return { repository, user, ...view };
}
async function parse(user: ReturnType<typeof userEvent.setup>, text: string) {
  await user.type(screen.getByLabelText("食物与数量"), text);
  await user.click(screen.getByRole("button", { name: "整理食物" }));
  openFoodDetails();
}

test("LAN HTTP without randomUUID can record, reload and edit a food meal", async () => {
  vi.stubGlobal("crypto", {
    getRandomValues: crypto.getRandomValues.bind(crypto),
  });
  try {
    const { repository, user, unmount } = await start();
    await parse(user, "100g螃蟹");
    await user.click(screen.getByRole("button", { name: "确认记录" }));
    expect(await screen.findByTestId("energy-total")).toBeInTheDocument();
    const first = (await repository.load()).records[0];
    expect(first.input.items?.[0].name).toBe("螃蟹");
    unmount();
    render(<FitnessApp repository={repository} today={today} />);
    await user.click(await screen.findByRole("button", { name: "午餐的更多操作" }));
    await user.click(screen.getByRole("button", { name: "编辑记录" }));
    await user.click(screen.getByRole("button", { name: "修改" }));
    await user.clear(screen.getByLabelText("食物名称"));
    await user.type(screen.getByLabelText("食物名称"), "清蒸螃蟹");
    await user.click(screen.getByRole("button", { name: "完成" }));
    await user.click(screen.getByRole("button", { name: "确认记录" }));
    await waitFor(async () => {
      const { records } = await repository.load();
      expect(records).toHaveLength(1);
      expect(records[0].id).toBe(first.id);
      expect(records[0].input.items?.[0].name).toBe("清蒸螃蟹");
      expect(records[0].revision).toBe(2);
    });
  } finally {
    vi.unstubAllGlobals();
  }
});

test("manual food IDs remain valid and distinct when randomUUID is unavailable", () => {
  vi.stubGlobal("crypto", {
    getRandomValues: crypto.getRandomValues.bind(crypto),
  });
  try {
    const ids = Array.from({ length: 100 }, () => newFoodItem("测试食物").id);
    expect(new Set(ids).size).toBe(100);
    for (const id of ids)
      expect(id).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
      );
  } finally {
    vi.unstubAllGlobals();
  }
});

test("legacy label editor saves on LAN HTTP without randomUUID", async () => {
  vi.stubGlobal("crypto", {
    getRandomValues: crypto.getRandomValues.bind(crypto),
  });
  try {
    const repository = createLocalRepository(memoryStorage());
    const user = userEvent.setup();
    render(
      <MealEditor
        date={today}
        onDirty={() => {}}
        onCancel={() => {}}
        onSave={async (input, requestId) => {
          await repository.create(input, requestId);
        }}
      />,
    );
    expect(screen.queryByLabelText("用餐日期", { selector: 'input[type=date]' })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /用餐日期，/ })).toBeInTheDocument();
    await chooseDate(user, "用餐日期", "2026-10-26");
    await user.type(screen.getByLabelText("餐名"), "测试标注餐");
    await user.type(screen.getByLabelText("热量，千卡"), "120");
    await user.click(screen.getByRole("button", { name: "确认记录" }));
    await waitFor(async () => {
      const { records } = await repository.load();
      expect(records).toHaveLength(1);
      expect(records[0].input.date).toBe("2026-10-26");
      expect(records[0].consumed.energy.value).toBe(120);
    });
  } finally {
    vi.unstubAllGlobals();
  }
});

test("mixed foods require attribution and portion review, persist details and replace the same item energy after reload", async () => {
  const { repository, user, unmount } = await start();
  await parse(user, "1个鸡蛋、50g红薯、蛋白质20g");
  await user.click(screen.getByRole("button", { name: "确认记录" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("归属");
  const pending = screen.getByRole("group", { name: "食物 3" });
  await user.click(
    within(pending).getByRole("button", { name: "确认为独立项" }),
  );
  for (const row of ["食物 1", "食物 2"]) {
    const group = within(screen.getByRole("group", { name: row }));
    chooseElementOption(group.getByLabelText("做法"), "煮");
  }
  expect(screen.getByTestId("meal-preview")).toHaveTextContent("195.5");
  expect(screen.getByText(/供能明细不完整/)).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "确认记录" }));
  expect(await screen.findByTestId("energy-total")).toHaveTextContent("195.5");
  await user.click(screen.getByRole("button", { name: "查看午餐" }));
  expect(screen.getByText("鸡蛋")).toBeInTheDocument();
  expect(screen.getByText("50 g")).toBeInTheDocument();
  unmount();
  render(<FitnessApp repository={repository} today={today} />);
  await user.click(await screen.findByRole("button", { name: "午餐的更多操作" }));
  await user.click(screen.getByRole("button", { name: "编辑记录" }));
  const independent = within(screen.getByRole("group", { name: "食物 3" }));
  openFoodDetails(screen.getByRole('group', { name: '食物 3' }));
  await user.click(independent.getByRole("button", { name: "补充营养标注" }));
  await user.type(independent.getByLabelText("热量，千卡"), "120");
  expect(screen.getByTestId("meal-preview")).toHaveTextContent("235.5");
  await user.click(screen.getByRole("button", { name: "确认记录" }));
  expect(await screen.findByTestId("energy-total")).toHaveTextContent("235.5");
  const snapshot = await repository.load();
  expect(snapshot.records).toHaveLength(1);
  expect(snapshot.records[0].input.items?.[2].history.length).toBeGreaterThan(
    0,
  );
  // This multi-screen save/reload/edit flow can exceed 5s under suite contention.
}, 10_000);

test("whole meal labels coexist with foods, preserve original basis and vitamins", async () => {
  const { user, repository } = await start();
  await parse(user, "神秘家常菜");
  await user.click(screen.getByRole("button", { name: "整餐标注" }));
  chooseElementOption(screen.getByLabelText("数值对应"), "per100g");
  await user.type(screen.getByLabelText("实际食用量"), "200");
  chooseElementOption(screen.getByLabelText("填写来源"), "label");
  await user.type(screen.getByLabelText("热量，千卡"), "150");
  chooseElementOption(screen.getByLabelText("维生素种类"), "vitamin:c");
  await user.click(screen.getByRole("button", { name: "添加维生素" }));
  await user.type(screen.getByLabelText("维生素 C数值"), "10");
  await user.click(screen.getByRole("button", { name: "确认记录" }));
  expect(await screen.findByTestId("energy-total")).toHaveTextContent("300");
  const record = (await repository.load()).records[0];
  expect(record.input.items?.[0].name).toBe("神秘家常菜");
  expect(record.input.nutrients.energy.value).toBe(150);
  expect(record.consumed["vitamin:c"]?.value).toBe(20);
});

test("unknown foods save without macros and reparsing requires explicit draft replacement", async () => {
  const { user, repository } = await start();
  await parse(user, "外婆的长名字家常菜");
  fireEvent.change(screen.getByLabelText("食物与数量"), {
    target: { value: "新的一餐" },
  });
  await user.click(screen.getByRole("button", { name: "整理食物" }));
  expect(screen.getByRole("dialog")).toHaveTextContent("替换");
  await user.click(screen.getByRole("button", { name: "保留当前草稿" }));
  expect(screen.getByLabelText("食物名称")).toHaveValue("外婆的长名字家常菜");
  await user.click(screen.getByRole("button", { name: "确认记录" }));
  expect(screen.getByRole("dialog")).toHaveTextContent("原文");
  await user.click(screen.getByRole("button", { name: "保留现有食物并保存" }));
  expect(await screen.findByTestId("energy-total")).toHaveTextContent("待补充");
  expect((await repository.load()).records[0].input.rawText).toBe("新的一餐");
});

test("binding nutrient replaces target fact and removes the extra row", async () => {
  const { user, repository } = await start();
  await parse(user, "鸡肉（蛋白质10g）、蛋白质20g");
  const pending = within(screen.getByRole("group", { name: "食物 2" }));
  chooseElementOption(pending.getByLabelText("营养归属食品"), "parsed-1");
  await user.click(pending.getByRole("button", { name: "绑定到食品" }));
  expect(
    screen.queryByRole("group", { name: "食物 2" }),
  ).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "确认记录" }));
  expect(await screen.findByTestId("protein-total")).toHaveTextContent("20");
  expect((await repository.load()).records[0].input.items).toHaveLength(1);
});

test("invalid numeric text stays editable, focuses row error and does not save", async () => {
  const { user, repository } = await start();
  await parse(user, "酸奶");
  await user.click(screen.getByRole("button", { name: "补充营养标注" }));
  const energy = screen.getByLabelText("热量，千卡");
  await user.type(energy, "1e");
  await user.click(screen.getByRole("button", { name: "确认记录" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("食物 1");
  expect(energy).toHaveValue("1e");
  // The row renders before problem() moves focus in requestAnimationFrame.
  // Wait for that observable result, not just the earlier alert commit.
  await waitFor(() => expect(energy).toHaveFocus());
  expect((await repository.load()).records).toHaveLength(0);
});

test("dimensional item label remains original and pending until actual matching quantity", async () => {
  const { user, repository } = await start();
  await parse(user, "酸奶");
  await user.click(screen.getByRole("button", { name: "补充营养标注" }));
  chooseElementOption(screen.getByLabelText("标注基准"), "per100ml");
  await user.type(screen.getByLabelText("热量，千卡"), "60");
  await user.type(screen.getByLabelText("食用数量"), "250");
  expect(screen.getByText(/量纲|单位不匹配/)).toBeInTheDocument();
  chooseElementOption(screen.getByLabelText("食用单位"), "ml");
  expect(screen.getByTestId("meal-preview")).toHaveTextContent("150");
  await user.click(screen.getByRole("button", { name: "确认记录" }));
  await screen.findByTestId("energy-total");
  const item = (await repository.load()).records[0].input.items![0];
  expect(item.label?.basis.kind).toBe("per100ml");
  expect(item.label?.nutrients.energy?.value).toBe(60);
});

test("theme defaults light and persists independently through remount", async () => {
  const repository = createLocalRepository(memoryStorage());
  const { unmount } = render(
    <FitnessApp repository={repository} today={today} />,
  );
  await screen.findByRole("button", { name: "记一餐" });
  expect(screen.queryByLabelText("外观模式")).not.toBeInTheDocument();
  fireEvent.click(screen.getAllByRole("link", { name: "我的" })[0]);
  expectSelectedOption(screen.getByLabelText("外观模式"), "light");
  chooseElementOption(screen.getByLabelText("外观模式"), "dark");
  unmount();
  render(<FitnessApp repository={repository} today={today} />);
  const settings = (await screen.findAllByRole("link", { name: "我的" }))[0];
  fireEvent.click(settings);
  await waitFor(() =>
    expectSelectedOption(screen.getByLabelText("外观模式"), "dark"),
  );
  expect((await repository.load()).records).toHaveLength(0);
});

test("renaming a confirmed reference food resets preparation and portion assumptions", async () => {
  const { user } = await start();
  await parse(user, "1个鸡蛋");
  chooseElementOption(screen.getByLabelText("做法"), "煮");
  expect(within(screen.getByRole("region", { name: "本餐营养" })).getByText("77.5 kcal")).toBeVisible();
  await user.clear(screen.getByLabelText("食物名称"));
  await user.type(screen.getByLabelText("食物名称"), "牛肉");
  expectSelectedOption(screen.getByLabelText("做法"), "未说明");
  expect(within(screen.getByRole("region", { name: "本餐营养" })).getByText("这更像一道菜，请先拆成食材再计算")).toBeVisible();
});

test("portion edits recalculate references while retaining consumed manual values and prior label history", async () => {
  const { user, repository } = await start();
  await parse(user, "1个鸡蛋（蛋白质20g）");
  chooseElementOption(screen.getByLabelText("做法"), "煮");
  await user.clear(screen.getByLabelText("食用数量"));
  await user.type(screen.getByLabelText("食用数量"), "2");
  await user.click(screen.getByRole("button", { name: "确认记录" }));
  expect(await screen.findByTestId("protein-total")).toHaveTextContent("20");
  const item = (await repository.load()).records[0].input.items![0];
  expect(item.quantity.amount).toBe(2);
  expect(item.history[0].quantity?.amount).toBe(1);
  expect(item.manual.protein?.value).toBe(20);
});

test("same food protein contribution is replaced by explicit energy and unique annotation inputs retain separate values", async () => {
  const { user, repository } = await start();
  await parse(user, "酸奶、面包");
  for (const group of screen.getAllByRole("group", { name: /^食物 [12]$/ }))
    await user.click(
      within(group).getByRole("button", { name: "补充营养标注" }),
    );
  const first = within(screen.getByRole("group", { name: "食物 1" })),
    second = within(screen.getByRole("group", { name: "食物 2" }));
  await user.type(first.getByLabelText("蛋白质数值"), "20");
  expect(screen.getByTestId("meal-preview")).toHaveTextContent("80");
  await user.type(first.getByLabelText("热量，千卡"), "120");
  await user.type(second.getByLabelText("热量，千卡"), "90");
  expect(screen.getByTestId("meal-preview")).toHaveTextContent("210");
  expect(first.getByLabelText("热量，千卡")).toHaveValue("120");
  expect(second.getByLabelText("热量，千卡")).toHaveValue("90");
  expect(first.getByLabelText("热量，千卡").id).not.toBe(
    second.getByLabelText("热量，千卡").id,
  );
  await user.click(screen.getByRole("button", { name: "确认记录" }));
  expect(await screen.findByTestId("energy-total")).toHaveTextContent("210");
  expect(
    (await repository.load()).records[0].input.items![0].label?.nutrients
      .protein?.value,
  ).toBe(20);
});

test("bound manual overrides can be edited independently from original dimensional labels", async () => {
  const { user, repository } = await start();
  await parse(user, "100g酸奶、蛋白质20g");
  let food = within(screen.getByRole("group", { name: "食物 1" }));
  await user.click(food.getByRole("button", { name: "补充营养标注" }));
  chooseElementOption(food.getByLabelText("标注基准"), "per100g");
  await user.type(food.getByLabelText("蛋白质数值"), "10");
  const pending = within(screen.getByRole("group", { name: "食物 2" }));
  chooseElementOption(pending.getByLabelText("营养归属食品"), "parsed-1");
  await user.click(pending.getByRole("button", { name: "绑定到食品" }));
  food = within(screen.getByRole("group", { name: "食物 1" }));
  await user.click(food.getByRole("button", { name: "补充营养标注" }));
  const manual = within(food.getByRole("group", { name: "本次手动覆盖" }));
  expect(manual.getByLabelText("蛋白质数值")).toHaveValue("20");
  await user.clear(manual.getByLabelText("蛋白质数值"));
  await user.type(manual.getByLabelText("蛋白质数值"), "30");
  await user.clear(food.getByLabelText("食用数量"));
  await user.type(food.getByLabelText("食用数量"), "200");
  await user.click(screen.getByRole("button", { name: "确认记录" }));
  expect(await screen.findByTestId("protein-total")).toHaveTextContent("30");
  const item = (await repository.load()).records[0].input.items![0];
  expect(item.label?.nutrients.protein?.value).toBe(10);
  expect(item.label?.basis.kind).toBe("per100g");
  expect(item.manual.protein?.value).toBe(30);
  expect(item.manual.protein?.history.some((f) => f.value === 20)).toBe(true);
});

test("clearing a consumed food annotation removes its contribution while retaining original history", async () => {
  const { user, repository } = await start();
  await parse(user, "鸡肉（蛋白质20g）");
  await user.click(screen.getByRole("button", { name: "补充营养标注" }));
  await user.clear(screen.getByLabelText("蛋白质数值"));
  await user.click(screen.getByRole("button", { name: "确认记录" }));
  expect(await screen.findByTestId("protein-total")).toHaveTextContent(
    /^待补$/,
  );
  const item = (await repository.load()).records[0].input.items![0];
  expect(item.manual.protein?.value).toBeNull();
  expect(item.manual.protein?.history.some((f) => f.value === 20)).toBe(true);
});

test("binding P20 preserves unrelated explicit consumed energy, fat and vitamin facts", async () => {
  const repository = createLocalRepository(memoryStorage()),
    user = userEvent.setup();
  const target = newFoodItem("鸡肉", "target");
  target.manual = {
    energy: { ...newFact("energy"), value: 120, source: "manual" },
    protein: { ...newFact("protein"), value: 10, source: "manual" },
    fat: { ...newFact("fat"), value: 5, source: "manual" },
    "vitamin:c": { ...newFact("vitamin:c"), value: 7, source: "manual" },
  };
  const pending = {
    ...newFoodItem("蛋白质补充", "supplement"),
    kind: "nutrient" as const,
    attribution: "pending" as const,
    manual: {
      protein: { ...newFact("protein"), value: 20, source: "manual" as const },
    },
  };
  await repository.create(
    { ...newMealInput(today), name: "保留原值", items: [target, pending] },
    "binding-preserve",
  );
  render(<FitnessApp repository={repository} today={today} />);
  await user.click(await screen.findByRole("button", { name: "保留原值的更多操作" }));
  await user.click(screen.getByRole("button", { name: "编辑记录" }));
  expect(screen.getByTestId("meal-preview")).toHaveTextContent("120");
  const supplement = within(screen.getByRole("group", { name: "食物 2" }));
  chooseElementOption(supplement.getByLabelText("营养归属食品"), "target");
  await user.click(supplement.getByRole("button", { name: "绑定到食品" }));
  expect(screen.getByTestId("meal-preview")).toHaveTextContent("120");
  await user.click(screen.getByRole("button", { name: "确认记录" }));
  expect(await screen.findByTestId("energy-total")).toHaveTextContent("120");
  const item = (await repository.load()).records[0].input.items![0];
  expect(item.manual.energy?.value).toBe(120);
  expect(item.manual.protein?.value).toBe(20);
  expect(item.manual.fat?.value).toBe(5);
  expect(item.manual["vitamin:c"]?.value).toBe(7);
  expect(item.manual.protein?.history.some((f) => f.value === 10)).toBe(true);
});

test("invalid date opens the meal metadata and focuses the date without saving", async () => {
  const user = userEvent.setup();
  const repository = createLocalRepository(memoryStorage());
  render(<FoodMealEditor date={today} seed={newMealInput("")} onDirty={() => {}} onCancel={() => {}}
    onSave={async (input, requestId) => { await repository.create(input, requestId); }} />);
  await parse(user, "家常菜");
  await user.click(screen.getByRole("button", { name: "确认记录" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("日期");
  const trigger = screen.getByRole("button", { name: "用餐日期，请选择日期" });
  await waitFor(() => expect(trigger).toHaveFocus());
  expect(trigger).toHaveAttribute("aria-invalid", "true");
  expect((await repository.load()).records).toHaveLength(0);
  await chooseDate(user, "用餐日期", "2026-10-26");
  expect(trigger).toBeVisible();
  expect(trigger).toHaveFocus();
});

test("invalid name locates the offending metadata field and preserves the draft", async () => {
  const { user, repository } = await start();
  await parse(user, "家常菜");
  await user.click(screen.getByRole("button", { name: "整餐标注" }));
  const input = screen.getByLabelText("餐名");
  const value = "餐".repeat(121);
  fireEvent.change(input, { target: { value } });
  await user.click(screen.getByRole("button", { name: "确认记录" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("120");
  await waitFor(() => expect(input).toHaveFocus());
  expect(input).toHaveAttribute("aria-invalid", "true");
  expect(input).toHaveValue(value);
  expect((await repository.load()).records).toHaveLength(0);
});

test("independent nutrient journal entry shows its known nutrient instead of missing optional food weight", async () => {
  const { user } = await start();
  await parse(user, "蛋白质20g");
  await user.click(screen.getByRole("button", { name: "确认为独立项" }));
  await user.click(screen.getByRole("button", { name: "确认记录" }));
  await screen.findByTestId("protein-total");
  await user.click(screen.getByRole("button", { name: "查看午餐" }));
  expect(screen.getByText("蛋白质 20 g")).toBeInTheDocument();
  expect(screen.queryByText("份量待补")).not.toBeInTheDocument();
});

test("clearing a pending supplement before binding preserves target nutrition and keeps supplement provenance", async () => {
  const repository = createLocalRepository(memoryStorage()),
    user = userEvent.setup();
  const target = newFoodItem("鸡肉", "target");
  target.manual = {
    energy: { ...newFact("energy"), value: 120, source: "manual" },
    protein: { ...newFact("protein"), value: 10, source: "manual" },
    fat: { ...newFact("fat"), value: 5, source: "manual" },
    "vitamin:c": { ...newFact("vitamin:c"), value: 7, source: "manual" },
  };
  const pending = {
    ...newFoodItem("蛋白质补充", "supplement"),
    kind: "nutrient" as const,
    attribution: "pending" as const,
    rawText: "蛋白质20g",
    manual: {
      protein: { ...newFact("protein"), value: 20, source: "manual" as const },
    },
  };
  await repository.create(
    { ...newMealInput(today), name: "核对空白补充", items: [target, pending] },
    "binding-cleared",
  );
  render(<FitnessApp repository={repository} today={today} />);
  await user.click(
    await screen.findByRole("button", { name: "核对空白补充的更多操作" }),
  );
  await user.click(screen.getByRole("button", { name: "编辑记录" }));
  const supplement = within(screen.getByRole("group", { name: "食物 2" }));
  await user.click(supplement.getByRole("button", { name: "补充营养标注" }));
  await user.clear(supplement.getByLabelText("蛋白质数值"));
  chooseElementOption(supplement.getByLabelText("营养归属食品"), "target");
  await user.click(supplement.getByRole("button", { name: "绑定到食品" }));
  expect(
    screen.queryByRole("group", { name: "食物 2" }),
  ).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "确认记录" }));
  expect(await screen.findByTestId("protein-total")).toHaveTextContent("10");
  const item = (await repository.load()).records[0].input.items![0];
  expect(item.manual.energy?.value).toBe(120);
  expect(item.manual.protein?.value).toBe(10);
  expect(item.manual.fat?.value).toBe(5);
  expect(item.manual["vitamin:c"]?.value).toBe(7);
  expect(
    item.history.some(
      (h) =>
        h.rawText === "蛋白质20g" &&
        h.nutrients?.protein?.value === null &&
        h.nutrients.protein.history.some((f) => f.value === 20),
    ),
  ).toBe(true);
});
