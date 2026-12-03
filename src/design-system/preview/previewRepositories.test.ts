import { expect, it } from "vitest";
import { createPreviewRepositories } from "./previewRepositories";
import { newMealInput } from "../../features/nutrition/domain/defaults";

it("keeps edits in one preview separate from a fresh preview session", async () => {
  const first = await createPreviewRepositories("empty");
  await first.repository.create({ ...newMealInput("2026-12-01"), name: "仅此演示" }, "demo");
  const second = await createPreviewRepositories("empty");
  expect((await first.repository.load()).records).toHaveLength(1);
  expect((await second.repository.load()).records).toHaveLength(0);
});

it("preserves an unmatched ingredient and its quantity in the partial scenario", async () => {
  const preview = await createPreviewRepositories("partial");
  const { records } = await preview.repository.load();
  const dish = records.find(record => record.input.name === "鸡胸肉炒杏鲍菇")!;
  expect(dish.input.items![0].recipe!.ingredients.map(item => [item.name, item.quantity.amount])).toEqual([
    ["鸡胸肉", 120], ["杏鲍菇", 80], ["花生油", 8],
  ]);
  expect(dish.consumed.energy.value).toBeCloseTo(100.32, 2);
  expect(dish.consumed.energy.coverage).toBe("partial");
});
