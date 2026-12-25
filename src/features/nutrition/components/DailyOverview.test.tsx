import { render, screen, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { inputWithFacts } from "../../../test/fixtures";
import { normalizeIntake } from "../domain/normalizeIntake";
import { targetsForDate } from "../domain/recommendations";
import { sumDay } from "../domain/sumDay";
import type { MealRecord, NutrientKey } from "../domain/types";
import { DailyOverview } from "./DailyOverview";

const day = "2026-11-20";

function record(id: string, facts: Partial<Record<NutrientKey, number | null>>): MealRecord {
  const input = { ...inputWithFacts(facts), date: day };
  return {
    id,
    input,
    consumed: normalizeIntake(input),
    createdAt: `${day}T00:00:00Z`,
    updatedAt: `${day}T00:00:00Z`,
    revision: 1,
  };
}

test("places one decorative rice motif inside the daily overview", () => {
  render(<DailyOverview summary={sumDay([], day)} references={{}} count={0} target={null} onSetup={vi.fn()} />);
  const overview = screen.getByRole("region", { name: "今日摄入" });
  const motifs = overview.querySelectorAll(".decorative-motif");
  expect(motifs).toHaveLength(1);
  expect(motifs[0]).toHaveClass("motif-rice");
  expect(motifs[0]).toHaveAttribute("aria-hidden", "true");
});

test("shows one setup action instead of four repeated missing-reference explanations", () => {
  render(<DailyOverview summary={sumDay([], "2026-11-20")} references={{}} count={0} target={null} onSetup={vi.fn()} />);
  expect(screen.getByText("未记录")).toBeInTheDocument();
  expect(screen.getAllByRole("button", { name: "设置营养参考" })).toHaveLength(1);
  expect(screen.getByText("蛋白质")).toBeInTheDocument();
  expect(screen.getByText("膳食纤维")).toBeInTheDocument();
  expect(screen.queryByText(/暂无能量基准|尚无已采用/)).not.toBeInTheDocument();
});

test("labels partial nutrient intake while energy is still unknown", () => {
  const summary = sumDay([record("a", { protein: 12 }), record("b", {})], day);
  render(<DailyOverview summary={summary} references={{}} count={2} target={1800} onSetup={vi.fn()} />);
  const overview = screen.getByRole("region", { name: "今日摄入" });
  expect(within(overview).getByTestId("energy-total")).toHaveTextContent(/^—$/);
  expect(within(overview).getByText("12g")).toBeInTheDocument();
  expect(within(overview).getByText("已知小计")).toBeInTheDocument();
  expect(within(overview).getAllByText("—")).toHaveLength(4);
  expect(overview).not.toHaveTextContent(/0\s*kcal|目标进度/);
});

test("keeps a real zero as known partial energy without claiming progress", () => {
  const summary = sumDay([record("a", { energy: 0 }), record("b", {})], day);
  const references = targetsForDate({ dailyEnergyTarget: 1800 }, day);
  render(<DailyOverview summary={summary} references={references} count={2} target={1800} onSetup={vi.fn()} />);
  expect(screen.getByTestId("energy-total")).toHaveTextContent(/^0$/);
  expect(screen.getByText("kcal")).toBeInTheDocument();
  expect(screen.getByText(/已知小计.*1 餐数据不全/)).toBeInTheDocument();
  expect(screen.queryByText(/目标进度/)).not.toBeInTheDocument();
  expect(screen.getAllByRole("button", { name: "设置营养参考" })).toHaveLength(1);
});

test("hides setup when all manual targets are already available", () => {
  const references = targetsForDate({
    dailyEnergyTarget: 1800,
    personal: { versions: [{
      effectiveDate: day,
      origin: "manual",
      manualOverrides: { energy: 1800, protein: 75, fat: 55, carbs: 230, fiber: 25 },
    }] },
  }, day);
  render(<DailyOverview summary={sumDay([record("a", { energy: 450 })], day)} references={references} count={1} target={1800} onSetup={vi.fn()} />);
  expect(screen.queryByRole("button", { name: "设置营养参考" })).not.toBeInTheDocument();
  expect(screen.getByText(/目标进度 25%/)).toBeInTheDocument();
});

test("shows trace separately from zero and from an estimated partial sum", () => {
  const summary = sumDay([record("a", {protein:0}),record("b", {})], day);
  summary.fiber!.traces = 1;
  Object.assign(summary.protein!,{traces:1,hasEstimate:true});
  render(<DailyOverview summary={summary} references={{}} count={2} target={1800} onSetup={vi.fn()} />);
  expect(screen.getByTestId("fiber-total")).toHaveTextContent(/^微量$/);
  expect(screen.getByTestId("protein-total")).toHaveTextContent(/^0g$/);
  expect(screen.getByText("已知小计 · 另含微量 · 含估算")).toBeVisible();
  expect(screen.getByTestId("carbs-total")).toHaveTextContent(/^—$/);
});
