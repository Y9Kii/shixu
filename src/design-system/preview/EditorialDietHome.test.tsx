import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { sumDay } from "../../features/nutrition/domain/sumDay";
import { createPreviewRepositories } from "./previewRepositories";
import { EditorialDietHome } from "./EditorialDietHome";
import { newFact } from "../../features/nutrition/domain/defaults";
import { normalizeIntake } from "../../features/nutrition/domain/normalizeIntake";

async function setup(scene: "empty" | "regular" | "partial", variant: "b" | "plus" = "b") {
  const { repository } = await createPreviewRepositories(scene);
  const snapshot = await repository.load();
  const onRecord = vi.fn(), onSetup = vi.fn(), onHistory = vi.fn();
  render(<EditorialDietHome variant={variant} date="2026-12-01" today="2026-12-01"
    records={snapshot.records} summary={sumDay(snapshot.records, "2026-12-01")} target={1900}
    dateControl={<button>日期</button>} recordsContent={<p>实际餐食列表位置</p>}
    onRecord={onRecord} onSetup={onSetup} onHistory={onHistory} />);
  return { onRecord, onSetup };
}
it.each(["b", "plus"] as const)("gives the empty %s page a first-meal action without four missing nutrient placeholders", async variant => {
  const { onRecord } = await setup("empty", variant);
  expect(screen.queryByText("蛋白质")).not.toBeInTheDocument();
  expect(screen.queryByText("待补")).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "记下第一餐" }));
  expect(onRecord).toHaveBeenCalledOnce();
});
it("hides incomplete progress and shares only proven coverage", async () => {
  await setup("partial");
  expect(screen.queryByText(/相当于目标/)).not.toBeInTheDocument();
  expect(screen.getByText("热量 · 已知小计")).toBeVisible();
  expect(screen.getAllByText(/四项营养.*1 餐数据不全/)).toHaveLength(1);
  expect(within(screen.getByRole("region", { name: "今日营养" })).queryAllByText(/^已知小计/)).toHaveLength(0);
});
it("keeps the reference setup action available next to the target context", async () => {
  const { onSetup } = await setup("regular");
  await userEvent.click(screen.getByRole("button", { name: "设置营养参考" }));
  expect(onSetup).toHaveBeenCalledOnce();
});
it("does not hide precise hand-entered energy because another nutrient is estimated", async () => {
  const { repository } = await createPreviewRepositories("partial");
  const meal = (await repository.load()).records.find(record => record.input.name === "虚构云片拌星粒")!;
  meal.input.nutrients.energy = { ...newFact("energy"), value: 1428.1234567, source: "manual" };
  meal.consumed = normalizeIntake(meal.input);
  render(<EditorialDietHome variant="b" date="2026-12-01" today="2026-12-01" records={[meal]}
    summary={sumDay([meal], "2026-12-01")} target={1900} dateControl={null} recordsContent={null}
    onRecord={() => {}} onSetup={() => {}} onHistory={() => {}} />);
  await userEvent.click(screen.getByText("查看完整数值"));
  expect(screen.getByText("1428.1234567")).toBeVisible();
});
