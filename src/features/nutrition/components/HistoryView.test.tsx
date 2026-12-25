import userEvent from "@testing-library/user-event";
import { render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { inputWithFacts, memoryStorage } from "../../../test/fixtures";
import { createLocalRepository } from "../data/localRepository";
import { HistoryView } from "./HistoryView";

test.each([
  { energy: null, summary: "热量 —" },
  { energy: 0, summary: "0 kcal · 已知小计" },
])("shows $summary when energy is $energy alongside an unknown meal", async ({ energy, summary }) => {
  const date = "2026-11-20";
  const repository = createLocalRepository(memoryStorage());
  const records = [
    await repository.create({ ...inputWithFacts({ energy }), date, name: "午餐" }, "lunch"),
    await repository.create({ ...inputWithFacts({}), date, name: "晚餐" }, "dinner"),
  ];
  render(<HistoryView records={records} date={date} onEdit={vi.fn()} onDelete={vi.fn()} />);

  expect(screen.getByText(summary)).toBeInTheDocument();
});

test("displays separate known totals and complete-day averages for both windows", async () => {
  const repository = createLocalRepository(memoryStorage());
  const user = userEvent.setup();
  for (const [i,protein] of [20,30,15].entries()) {
    const input = {...inputWithFacts({protein}),name:"测试",date:"2026-11-0"+(i+1)};
    if (i===2) Object.assign(input.nutrients.protein,{coverage:"partial",source:"estimate"});
    await repository.create(input, "h"+i);
  }
  render(<HistoryView records={(await repository.load()).records} date="2026-11-03"
    onEdit={vi.fn()} onDelete={vi.fn()} />);
  await user.click(screen.getByText("近 7 天与 30 天营养统计"));
  expect(await screen.findAllByText(/蛋白质 · 已知累计 65 g/)).toHaveLength(2);
  expect(screen.getAllByText(/完整记录日均 25 g（2 天）/)).toHaveLength(2);
  expect(screen.queryByText(/完整记录日均 25 g（2 天） · 含估算/)).not.toBeInTheDocument();
  expect(screen.getByText(/未记录 27 天/)).toBeInTheDocument();
});
