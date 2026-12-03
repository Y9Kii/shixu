import { expect, test } from "vitest";
import { memoryStorage, inputWithFacts } from "../../../test/fixtures";
import { createLocalRepository } from "./localRepository";
import { newMealInput } from "../domain/defaults";
import { parseFoodText } from "../domain/foodParser";
import { newFoodItem } from "../domain/food";

test("food input, original labels and history survive refresh mixed with an unchanged old snapshot", async () => {
  const backing = memoryStorage();
  const repo = createLocalRepository(backing);
  const old = await repo.create(
    inputWithFacts({ energy: 650, protein: 0 }),
    "old",
  );
  const raw = backing.getItem("shixu.development.v1");
  const readOnly = {
    getItem: backing.getItem,
    setItem: () => {
      throw new Error("must not write on read");
    },
  };
  expect((await createLocalRepository(readOnly).load()).records[0]).toEqual(
    old,
  );
  expect(backing.getItem("shixu.development.v1")).toBe(raw);
  const rawText = "三个鸡蛋、蛋白粉（蛋白质20g）";
  const input = {
    ...newMealInput("2026-10-26"),
    name: "混合餐",
    rawText,
    items: parseFoodText(rawText).items,
  };
  const egg = input.items[0];
  // A historical reviewed snapshot is explicit evidence, independent of today's parser.
  egg.reference = { catalogId: 'usda:173424', preparationConfirmed: true, portionConfirmed: true, gramsPerUnit: 50 };
  egg.history.push({ note: "确认大号蛋50g可食部" });
  const saved = await repo.create(input, "food");
  const refreshed = createLocalRepository(backing);
  const records = (await refreshed.load()).records;
  expect(records[0]).toEqual(old);
  expect(records[1]).toEqual(saved);
  expect(records[1].input.items![0].reference!.gramsPerUnit).toBe(50);
  expect(records[1].consumed.energy.value).toBe(312.5);
  const changed = structuredClone(input);
  changed.items[0].quantity.amount = 1;
  const updated = await refreshed.update(saved.id, changed, 1);
  expect(updated.consumed.energy.value).toBe(157.5);
  await expect(refreshed.update(saved.id, input, 1)).rejects.toThrow();
  expect((await refreshed.create(input, "food")).id).toBe(saved.id);
  expect((await refreshed.load()).records).toHaveLength(2);
});
test("malformed new fields never overwrite a stored snapshot", async () => {
  const backing = memoryStorage();
  const repo = createLocalRepository(backing);
  await repo.create(inputWithFacts({ energy: 200 }), "old");
  const old = backing.getItem("shixu.development.v1");
  const input = {
    ...newMealInput("2026-10-26"),
    name: "无效",
    items: parseFoodText("一个鸡蛋").items,
  };
  input.items[0].quantity.amount = NaN;
  await expect(repo.create(input, "bad")).rejects.toThrow();
  expect(backing.getItem("shixu.development.v1")).toBe(old);
  input.items[0].quantity.amount = Number.MAX_VALUE;
  input.items[0].reference = { catalogId: 'usda:173424', preparationConfirmed: true, portionConfirmed: true, gramsPerUnit: 50 };
  await expect(repo.create(input, "huge")).rejects.toThrow();
  expect(backing.getItem("shixu.development.v1")).toBe(old);
});

test("array enum in a persisted food is rejected on load and cannot be overwritten", async () => {
  const backing = memoryStorage();
  const repo = createLocalRepository(backing);
  const input = {
    ...newMealInput("2026-10-26"),
    name: "未知食品",
    items: [newFoodItem("未知菜")],
  };
  await repo.create(input, "valid");
  const snapshot = JSON.parse(backing.getItem("shixu.development.v1")!);
  snapshot.records[0].input.items[0].quantity.unit = ["g"];
  const corrupted = JSON.stringify(snapshot);
  backing.setItem("shixu.development.v1", corrupted);
  await expect(createLocalRepository(backing).load()).rejects.toThrow();
  await expect(
    createLocalRepository(backing).create(input, "new"),
  ).rejects.toThrow();
  expect(backing.getItem("shixu.development.v1")).toBe(corrupted);
});
