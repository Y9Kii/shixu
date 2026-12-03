import { render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { inputWithFacts, memoryStorage } from "../../../test/fixtures";
import { createLocalRepository } from "../data/localRepository";
import { HistoryView } from "./HistoryView";

test.each([
  { energy: null, summary: "热量待补充" },
  { energy: 0, summary: "0 kcal · 已知部分" },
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
