import userEvent from "@testing-library/user-event";
import { render, screen, within } from "@testing-library/react";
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
  await user.click(screen.getByText("营养统计"));
  for (const days of [7,30]) {
    if (days===30) await user.click(screen.getByRole("button",{name:"近 30 天"}));
    const region=await screen.findByRole("region",{name:`近 ${days} 天营养统计`});
    expect(screen.queryByRole("region",{name:`近 ${days===7?30:7} 天营养统计`})).toBeNull();
    const row=within(region).getByRole("row",{name:/蛋白质/});
    const [sum,average]=within(row).getAllByRole("cell");
    expect(sum).toHaveTextContent("65 克");
    expect(sum).toHaveTextContent("含估算");
    expect(average).toHaveTextContent("25 克（2 天）");
    expect(average).not.toHaveTextContent("含估算");
    expect(region).toHaveTextContent(`未记录 ${days-3} 天`);
  }
});
