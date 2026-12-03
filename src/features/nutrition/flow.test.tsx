import { chooseElementOption, expectSelectedOption } from "../../test/chooseOption";
import { chooseDate } from "../../test/chooseDate";
import { expect, test, beforeEach } from "vitest";
import {
  render,
  screen,
  act,
  within,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { chooseRecordingMode } from "../../test/chooseRecordingMode";
import { FitnessApp } from "../../app/FitnessApp";
import { createLocalRepository } from "./data/localRepository";
import { memoryStorage, inputWithFacts } from "../../test/fixtures";
import type { MealRepository } from "./data/MealRepository";

beforeEach(() => {
  window.history.replaceState(null, "", "#today");
});
test("moving a meal to yesterday updates the overview and its date label", async () => {
  const user = userEvent.setup(),
    repository = createLocalRepository(memoryStorage());
  await repository.create(
    { ...inputWithFacts({ energy: 700 }), name: "餐 A" },
    "date-a",
  );
  await repository.create(
    { ...inputWithFacts({ energy: 200 }), name: "餐 B" },
    "date-b",
  );
  render(<FitnessApp repository={repository} today="2026-10-25" />);
  await screen.findByRole("button", { name: "记一餐" });
  expect(screen.queryByLabelText("查看日期", { selector: 'input[type=date]' })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: /查看日期，/ })).toBeInTheDocument();
  await user.click(await screen.findByRole("button", { name: "餐 B的更多操作" }));
  await user.click(screen.getByRole("button", { name: "编辑记录" }));
  expect(screen.queryByLabelText("用餐日期", { selector: 'input[type=date]' })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: /用餐日期，/ })).toBeInTheDocument();
  await chooseDate(user, "用餐日期", "2026-10-24");
  await user.click(screen.getByRole("button", { name: "确认记录" }));
  await waitFor(() =>
    expect(screen.getByTestId("energy-total")).toHaveTextContent("200"),
  );
  const historicalOverview = screen.getByRole("region", { name: "当日摄入" });
  expect(within(historicalOverview).getByText("当日摄入")).toBeVisible();
  expect(
    screen.getByRole("heading", { name: "当天" }),
  ).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "今天" }));
  expect(screen.getByTestId("energy-total")).toHaveTextContent("700");
  const todayOverview = screen.getByRole("region", { name: "今日摄入" });
  expect(within(todayOverview).getByText("今日摄入")).toBeVisible();
  expect(screen.getByRole("heading", { name: "今天" })).toBeInTheDocument();
});
test("diet home puts the overview between the date and the record action", async () => {
  const repository = createLocalRepository(memoryStorage());
  render(<FitnessApp repository={repository} today="2026-10-25" />);

  const date = await screen.findByRole("button", { name: /查看日期，/ });
  const overview = screen.getByRole("region", { name: "今日摄入" });
  const record = screen.getByRole("button", { name: "记一餐" });
  const today = screen.getByRole("heading", { name: "今天" });
  const history = screen.getByRole("button", { name: "查看全部记录" });
  for (const [first, second] of [[date, overview], [overview, record], [record, today], [today, history]]) {
    expect(first!.compareDocumentPosition(second!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  }
});
test("clicking the active settings link preserves its unsaved draft and dirty guard", async () => {
  const user = userEvent.setup(),
    repository = createLocalRepository(memoryStorage());
  render(<FitnessApp repository={repository} today="2026-10-25" />);
  await screen.findByRole("button", { name: "记一餐" });
  const navigation = within(
    screen.getByRole("navigation", { name: "应用导航" }),
  );
  await user.click(navigation.getByRole("link", { name: "我的" }));
  await user.type(screen.getByLabelText("每日热量目标"), "1800");
  await user.click(navigation.getByRole("link", { name: "我的" }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  await user.click(navigation.getByRole("link", { name: "饮食" }));
  expect(screen.getByRole("dialog")).toBeInTheDocument();
});
test("following today rolls forward while an intentionally selected history day stays selected", async () => {
  const repository = createLocalRepository(memoryStorage());
  const user = userEvent.setup();
  const { rerender } = render(
    <FitnessApp repository={repository} today="2026-10-25" />,
  );
  await screen.findByRole("button", { name: "记一餐" });
  rerender(<FitnessApp repository={repository} today="2026-10-26" />);
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "查看日期，2026年10月26日" })).toBeInTheDocument(),
  );
  await chooseDate(user, "查看日期", "2026-10-23");
  rerender(<FitnessApp repository={repository} today="2026-10-27" />);
  expect(screen.getByRole("button", { name: "查看日期，2026年10月23日" })).toBeInTheDocument();
});
test("rolling today does not silently change an already opened meal draft date", async () => {
  const repository = createLocalRepository(memoryStorage()),
    user = userEvent.setup();
  const { rerender } = render(
    <FitnessApp repository={repository} today="2026-10-25" />,
  );
  await user.click(await screen.findByRole("button", { name: "记一餐" }));
  await chooseRecordingMode(user, "食物与份量");
  await user.click(screen.getByRole("button", { name: "整理食物" }));
  await user.click(screen.getByRole("button", { name: "整餐标注" }));
  await user.click(screen.getByText("2026-10-25 · 午餐"));
  expect(screen.queryByLabelText("用餐日期", { selector: 'input[type=date]' })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: /用餐日期，/ })).toBeInTheDocument();
  rerender(<FitnessApp repository={repository} today="2026-10-26" />);
  expect(screen.getByRole("button", { name: "用餐日期，2026年10月25日" })).toBeInTheDocument();
});
test("settings draft participates in navigation discard protection", async () => {
  const user = userEvent.setup(),
    repository = createLocalRepository(memoryStorage());
  render(<FitnessApp repository={repository} today="2026-10-25" />);
  await screen.findByRole("button", { name: "记一餐" });
  const navigation = within(
    screen.getByRole("navigation", { name: "应用导航" }),
  );
  await user.click(navigation.getByRole("link", { name: "我的" }));
  await user.type(screen.getByLabelText("每日热量目标"), "1800");
  await user.click(navigation.getByRole("link", { name: "饮食" }));
  expect(screen.getByRole("dialog")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "继续编辑" }));
  expect(screen.getByLabelText("每日热量目标")).toHaveValue("1800");
  expect((await repository.load()).settings.dailyEnergyTarget).toBeNull();
});
test("pending target save keeps its failure visible instead of navigating away", async () => {
  const user = userEvent.setup(),
    base = createLocalRepository(memoryStorage());
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const repository: MealRepository = {
    ...base,
    setTarget: async () => {
      await gate;
      throw new Error("目标保存失败");
    },
  };
  render(<FitnessApp repository={repository} today="2026-10-25" />);
  await screen.findByRole("button", { name: "记一餐" });
  const navigation = within(
    screen.getByRole("navigation", { name: "应用导航" }),
  );
  await user.click(navigation.getByRole("link", { name: "我的" }));
  await user.type(screen.getByLabelText("每日热量目标"), "1800");
  await user.click(screen.getByRole("button", { name: "保存目标" }));
  await user.click(navigation.getByRole("link", { name: "饮食" }));
  expect(screen.getByLabelText("每日热量目标")).toBeInTheDocument();
  await act(async () => release());
  expect(await screen.findByRole("alert")).toHaveTextContent("目标保存失败");
});
test.each(["energy", "portion"])(
  "incomplete %s numeric text cannot silently erase an existing value",
  async (field) => {
    const user = userEvent.setup(),
      repository = createLocalRepository(memoryStorage());
    await repository.create(inputWithFacts({ energy: 650 }), "seed");
    render(<FitnessApp repository={repository} today="2026-10-25" />);
    await user.click(await screen.findByRole("button", { name: "虚构测试餐的更多操作" }));
    await user.click(screen.getByRole("button", { name: "编辑记录" }));
    if (field === "portion")
      chooseElementOption(screen.getByLabelText("数值对应"), "per100g");
    const input = screen.getByLabelText(
      field === "energy" ? "热量，千卡" : "实际食用量",
    );
    await user.clear(input);
    await user.type(input, "1e");
    await user.click(screen.getByRole("button", { name: "确认记录" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("保存失败");
    expect((await repository.load()).records[0].consumed.energy.value).toBe(
      650,
    );
    expect(input).toHaveValue("1e");
  },
);
test("incomplete target text cannot clear a saved target", async () => {
  const user = userEvent.setup(),
    repository = createLocalRepository(memoryStorage());
  await repository.setTarget(1800);
  render(<FitnessApp repository={repository} today="2026-10-25" />);
  await screen.findByRole("button", { name: "记一餐" });
  await user.click(
    within(screen.getByRole("navigation", { name: "应用导航" })).getByRole(
      "link",
      { name: "我的" },
    ),
  );
  const input = screen.getByLabelText("每日热量目标");
  await user.clear(input);
  await user.type(input, "1e");
  await user.click(screen.getByRole("button", { name: "保存目标" }));
  expect(await screen.findByRole("alert")).toBeInTheDocument();
  expect((await repository.load()).settings.dailyEnergyTarget).toBe(1800);
});
test("changing default source does not relabel values already entered", async () => {
  const user = userEvent.setup(),
    repository = createLocalRepository(memoryStorage());
  render(<FitnessApp repository={repository} today="2026-10-25" />);
  await user.click(await screen.findByRole("button", { name: "记一餐" }));
  await chooseRecordingMode(user, "食物与份量");
  await user.click(screen.getByRole("button", { name: "整理食物" }));
  await user.click(screen.getByRole("button", { name: "整餐标注" }));
  await user.type(screen.getByLabelText("餐名"), "混合来源测试");
  chooseElementOption(screen.getByLabelText("填写来源"), "label");
  await user.type(screen.getByLabelText("热量，千卡"), "650");
  chooseElementOption(screen.getByLabelText("填写来源"), "manual");
  await user.type(screen.getByLabelText("蛋白质数值"), "20");
  await user.click(screen.getByRole("button", { name: "确认记录" }));
  await screen.findByTestId("energy-total");
  const record = (await repository.load()).records[0];
  expect(record.input.nutrients.energy.source).toBe("label");
  expect(record.input.nutrients.protein.source).toBe("manual");
});
test("manual create, edit and confirmed delete update the same daily total", async () => {
  const repository = createLocalRepository(memoryStorage()),
    user = userEvent.setup();
  render(<FitnessApp repository={repository} today="2026-10-25" />);
  await user.click(await screen.findByRole("button", { name: "记一餐" }));
  await chooseRecordingMode(user, "食物与份量");
  await user.click(screen.getByRole("button", { name: "整理食物" }));
  await user.click(screen.getByRole("button", { name: "整餐标注" }));
  await user.type(screen.getByLabelText("餐名"), "测试午餐");
  await user.type(screen.getByLabelText("热量，千卡"), "650");
  await user.click(screen.getByRole("button", { name: "确认记录" }));
  expect(await screen.findByTestId("energy-total")).toHaveTextContent("650");
  await user.click(screen.getByRole("button", { name: "测试午餐的更多操作" }));
  await user.click(screen.getByRole("button", { name: "编辑记录" }));
  await user.clear(screen.getByLabelText("热量，千卡"));
  await user.type(screen.getByLabelText("热量，千卡"), "700");
  await user.click(screen.getByRole("button", { name: "确认记录" }));
  expect(await screen.findByTestId("energy-total")).toHaveTextContent("700");
  expect((await repository.load()).records).toHaveLength(1);
  const actions = screen.getByRole("button", { name: "测试午餐的更多操作" });
  await user.click(actions);
  await user.click(screen.getByRole("button", { name: "删除记录" }));
  const confirmation = screen.getByRole("dialog");
  expect(confirmation).toHaveTextContent("测试午餐");
  expect((await repository.load()).records).toHaveLength(1);
  await user.click(within(confirmation).getByRole("button", { name: "取消" }));
  expect(actions).toHaveFocus();
  expect((await repository.load()).records).toHaveLength(1);
  await user.click(actions);
  await user.click(screen.getByRole("button", { name: "删除记录" }));
  await user.click(screen.getByRole("button", { name: "删除这条记录" }));
  expect(await screen.findByTestId("energy-total")).toHaveTextContent("待记录");
  expect((await repository.load()).records).toHaveLength(0);
});
test("failed save retains editable inputs and never changes stored totals", async () => {
  const base = createLocalRepository(memoryStorage()),
    repository: MealRepository = {
      ...base,
      create: async () => {
        throw new Error("存储不可用");
      },
    };
  const user = userEvent.setup();
  render(<FitnessApp repository={repository} today="2026-10-25" />);
  await user.click(await screen.findByRole("button", { name: "记一餐" }));
  await chooseRecordingMode(user, "食物与份量");
  await user.click(screen.getByRole("button", { name: "整理食物" }));
  await user.click(screen.getByRole("button", { name: "整餐标注" }));
  await user.type(screen.getByLabelText("餐名"), "失败测试餐");
  await user.type(screen.getByLabelText("热量，千卡"), "650");
  await user.click(screen.getByRole("button", { name: "确认记录" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("保存失败");
  expect(screen.getByLabelText("热量，千卡")).toHaveValue("650");
  expect((await repository.load()).records).toHaveLength(0);
});
test("unknown grams stay unknown while explicit zero calories is displayed", async () => {
  const user = userEvent.setup();
  render(
    <FitnessApp
      repository={createLocalRepository(memoryStorage())}
      today="2026-10-25"
    />,
  );
  await user.click(await screen.findByRole("button", { name: "记一餐" }));
  await chooseRecordingMode(user, "食物与份量");
  await user.click(screen.getByRole("button", { name: "整理食物" }));
  await user.click(screen.getByRole("button", { name: "整餐标注" }));
  await user.type(screen.getByLabelText("餐名"), "零值测试");
  await user.type(screen.getByLabelText("热量，千卡"), "0");
  await user.click(screen.getByRole("button", { name: "确认记录" }));
  expect(await screen.findByTestId("energy-total")).toHaveTextContent("0");
  expect(screen.getByTestId("fiber-total")).toHaveTextContent(/^待补$/);
});
test("load error is presented instead of masquerading as a new empty account", async () => {
  const repository = {
    ...createLocalRepository(memoryStorage()),
    load: async () => {
      throw new Error("数据不可读");
    },
  };
  render(<FitnessApp repository={repository} today="2026-10-25" />);
  expect(await screen.findByRole("alert")).toHaveTextContent("数据不可读");
  expect(
    screen.queryByRole("button", { name: "记一餐" }),
  ).not.toBeInTheDocument();
});
test("saving a personal target retains visible success feedback", async () => {
  const user = userEvent.setup(),
    repository = createLocalRepository(memoryStorage());
  render(<FitnessApp repository={repository} today="2026-10-25" />);
  await screen.findByRole("button", { name: "记一餐" });
  await user.click(
    within(screen.getByRole("navigation", { name: "应用导航" })).getByRole(
      "link",
      { name: "我的" },
    ),
  );
  await user.type(screen.getByLabelText("每日热量目标"), "1800");
  await user.click(screen.getByRole("button", { name: "保存目标" }));
  expect(await screen.findByRole("status")).toHaveTextContent("目标已保存");
  expect((await repository.load()).settings.dailyEnergyTarget).toBe(1800);
});
test("portion and declared label source survive the complete form flow", async () => {
  const user = userEvent.setup(),
    repository = createLocalRepository(memoryStorage());
  render(<FitnessApp repository={repository} today="2026-10-25" />);
  await user.click(await screen.findByRole("button", { name: "记一餐" }));
  await chooseRecordingMode(user, "食物与份量");
  await user.click(screen.getByRole("button", { name: "整理食物" }));
  await user.click(screen.getByRole("button", { name: "整餐标注" }));
  await user.type(screen.getByLabelText("餐名"), "虚构份量测试");
  chooseElementOption(screen.getByLabelText("数值对应"), "per100g");
  await user.type(screen.getByLabelText("实际食用量"), "200");
  chooseElementOption(screen.getByLabelText("填写来源"), "label");
  await user.type(screen.getByLabelText("热量，千卡"), "150");
  expectSelectedOption(screen.getByLabelText("热量来源"), "label");
  chooseElementOption(screen.getByLabelText("维生素种类"), "vitamin:c");
  await user.click(screen.getByRole("button", { name: "添加维生素" }));
  await user.type(screen.getByLabelText("维生素 C数值"), "10");
  await user.click(screen.getByRole("button", { name: "确认记录" }));
  expect(await screen.findByTestId("energy-total")).toHaveTextContent("300");
  const record = (await repository.load()).records[0];
  expect(record.consumed.energy.source).toBe("label");
  expect(record.input.nutrients.energy.value).toBe(150);
  expect(record.consumed["vitamin:c"]!.value).toBe(20);
});
test("dirty cancellation requires an explicit discard instead of losing input", async () => {
  const user = userEvent.setup(),
    repository = createLocalRepository(memoryStorage());
  render(<FitnessApp repository={repository} today="2026-10-25" />);
  await user.click(await screen.findByRole("button", { name: "记一餐" }));
  await chooseRecordingMode(user, "食物与份量");
  await user.click(screen.getByRole("button", { name: "整理食物" }));
  await user.click(screen.getByRole("button", { name: "整餐标注" }));
  await user.type(screen.getByLabelText("餐名"), "未保存测试");
  await user.click(screen.getByRole("button", { name: "取消记餐" }));
  expect(screen.getByRole("dialog")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "继续编辑" }));
  expect(screen.getByLabelText("餐名")).toHaveValue("未保存测试");
  await user.click(screen.getByRole("button", { name: "取消记餐" }));
  await user.click(screen.getByRole("button", { name: "放弃修改" }));
  expect(await screen.findByTestId("energy-total")).toHaveTextContent("待记录");
  expect((await repository.load()).records).toHaveLength(0);
});
test("pending save locks submission and does not report a saved record early", async () => {
  const user = userEvent.setup(),
    base = createLocalRepository(memoryStorage());
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const repository: MealRepository = {
    ...base,
    create: async (input, id) => {
      await gate;
      return base.create(input, id);
    },
  };
  render(<FitnessApp repository={repository} today="2026-10-25" />);
  await user.click(await screen.findByRole("button", { name: "记一餐" }));
  await chooseRecordingMode(user, "食物与份量");
  await user.click(screen.getByRole("button", { name: "整理食物" }));
  await user.click(screen.getByRole("button", { name: "整餐标注" }));
  await user.type(screen.getByLabelText("餐名"), "延迟测试");
  await user.type(screen.getByLabelText("热量，千卡"), "650");
  await user.click(screen.getByRole("button", { name: "确认记录" }));
  expect(screen.getByRole("button", { name: "正在保存…" })).toBeDisabled();
  expect(screen.getByLabelText("餐名")).toBeDisabled();
  expect((await base.load()).records).toHaveLength(0);
  await act(async () => {
    release();
  });
  expect(await screen.findByTestId("energy-total")).toHaveTextContent("650");
  expect((await base.load()).records).toHaveLength(1);
});
