import { expect, test } from "vitest";
import { inputWithFacts, memoryStorage } from "../../../test/fixtures";
import { createLocalRepository } from "./localRepository";
import { reviseFoodItem } from "../domain/food";
import { legacyFoodCounts } from "../../../test/legacyFoodCounts";
import type { MealRecord } from "../domain/types";

const key = "shixu.development.v1";
test.each(["energy", "protein", "fat", "carbs", "fiber", "vitamin:c"] as const)("create rejects overflowing daily %s before storage or request mutation", async (nutrient) => {
  const storage = memoryStorage(), repo = createLocalRepository(storage);
  await repo.create(inputWithFacts({ [nutrient]: 1e308 }), "one");
  const raw = storage.getItem(key);
  await expect(repo.create(inputWithFacts({ [nutrient]: 1e308 }), "two")).rejects.toThrow("当日合计");
  expect(storage.getItem(key)).toBe(raw);
  await repo.create(inputWithFacts({ [nutrient]: 1 }), "two");
  expect((await repo.load()).records).toHaveLength(2);
});
test.each([false, true])("update rejects daily overflow with date move=%s and preserves revisions", async (move) => {
  const storage = memoryStorage(), repo = createLocalRepository(storage);
  await repo.create(inputWithFacts({ energy: 1e308 }), "one");
  const input = { ...inputWithFacts({ energy: 1 }), date: move ? "2026-10-24" : "2026-10-25" };
  const second = await repo.create(input, "two"), raw = storage.getItem(key);
  await expect(repo.update(second.id, { ...inputWithFacts({ energy: 1e308 }), date: "2026-10-25" }, 1)).rejects.toThrow("当日合计");
  expect(storage.getItem(key)).toBe(raw);
});
test.each(["serving", "package"] as const)("old ignored %s weight snapshot loads without writes, then explicit edit survives refresh", async (unit) => {
  const storage = memoryStorage(), repo = createLocalRepository(storage);
  storage.setItem(key, JSON.stringify(legacyFoodCounts));
  const saved = JSON.parse(JSON.stringify(legacyFoodCounts.records.find((r) => r.id === `old-${unit}`))) as MealRecord;
  const input = saved.input, item = input.items![0];
  expect(saved.consumed.energy.value).toBeNull();
  const raw = storage.getItem(key);
  const readOnly = createLocalRepository({ getItem: storage.getItem, setItem: () => { throw new Error("write during load"); } });
  // Full structural equality protects notes/history/coverage/energyMethod as well as numbers.
  expect((await readOnly.load()).records).toEqual(legacyFoodCounts.records);
  expect(storage.getItem(key)).toBe(raw);
  const edited = reviseFoodItem(item, { reference: { ...item.reference!, gramsPerUnitUnit: unit } }, "explicit count mapping");
  const updated = await repo.update(saved.id, { ...input, items: [edited] }, 3);
  expect(updated.consumed.energy.value).toBe(77.5);
  expect(updated.id).toBe(saved.id);
  expect(updated.revision).toBe(4);
  expect(updated.input.items![0].history).toHaveLength(2);
  const reloaded = (await createLocalRepository(storage).load()).records;
  expect(reloaded.find((r) => r.id === updated.id)).toEqual(updated);
  expect(reloaded.find((r) => r.id === "old-piece")).toEqual(legacyFoodCounts.records[0]);
});
