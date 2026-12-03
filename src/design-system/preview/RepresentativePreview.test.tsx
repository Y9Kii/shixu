import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it } from "vitest";
import { RepresentativePreview } from "./RepresentativePreview";
import { createPreviewRepositories } from "./previewRepositories";
import { newMealInput } from "../../features/nutrition/domain/defaults";
import { parseFoodText } from "../../features/nutrition/domain/foodParser";

it("edits the same record through the editorial home and recomputes its real summary", async () => {
  window.history.replaceState(null, "", "#today");
  const repositories = await createPreviewRepositories("regular");
  const before = (await repositories.repository.load()).records.find(record => record.input.name === "鸡胸肉炒杏鲍菇")!;
  render(<RepresentativePreview repositories={repositories} variant="b" page="diet" scene="regular" dark={false} showControls={false} />);
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: "鸡胸肉炒杏鲍菇的更多操作" }));
  await user.click(screen.getByRole("button", { name: "编辑记录" }));
  const chicken = screen.getByRole("group", { name: "食物 1" });
  const amount = within(chicken).getByRole("textbox", { name: "食用数量" });
  await user.clear(amount);
  await user.type(amount, "100");
  await user.click(screen.getByRole("button", { name: "确认记录" }));
  await waitFor(() => expect(screen.getByRole("region", { name: "今日摄入" })).toHaveTextContent("379.7"));
  const after = (await repositories.repository.load()).records;
  expect(after).toHaveLength(2);
  const changed = after.find(record => record.id === before.id)!;
  expect(changed.revision).toBe(before.revision + 1);
  expect(changed.consumed.energy.value).toBeCloseTo(217.32, 2);
});

it("distinguishes recorded-but-unknown nutrition from a day without meals", async () => {
  window.history.replaceState(null, "", "#today");
  const repositories = await createPreviewRepositories("unknown");
  render(<RepresentativePreview repositories={repositories} variant="plus" page="diet" scene="unknown" dark={false} showControls={false} />);
  expect(await screen.findByRole("heading", { name: /餐食已记下/ })).toBeVisible();
  expect(screen.queryByRole("button", { name: "记下第一餐" })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "记一餐" })).toBeVisible();
  expect(screen.getByRole("button", { name: "查看一份还没有参考的家常菜" })).toBeVisible();
});
it("opens the real recording flow from the new first-meal action", async () => {
  window.history.replaceState(null, "", "#today");
  const repositories = await createPreviewRepositories("empty");
  render(<RepresentativePreview repositories={repositories} variant="b" page="diet" scene="empty" dark={false} showControls={false} />);
  await userEvent.click(await screen.findByRole("button", { name: "记下第一餐" }));
  expect(screen.getByRole("heading", { name: "这餐怎么记？" })).toBeVisible();
  expect(screen.getByRole("button", { name: /食物与份量/ })).toBeVisible();
  expect((await repositories.repository.load()).records).toHaveLength(0);
});
it("uses actual food names beneath the meal anchor without renaming a generic saved title", async () => {
  window.history.replaceState(null, "", "#today");
  const repositories = await createPreviewRepositories("empty");
  await repositories.repository.create({ ...newMealInput("2026-12-01"), name: "午餐",
    items: parseFoodText("燕麦40g，花生油8g").items }, "generic-name");
  render(<RepresentativePreview repositories={repositories} variant="b" page="diet" scene="empty" dark={false} showControls={false} />);
  await userEvent.click(await screen.findByRole("button", { name: "查看燕麦、花生油" }));
  expect(screen.getByRole("dialog", { name: "午餐" })).toBeVisible();
  expect((await repositories.repository.load()).records[0].input.name).toBe("午餐");
});
