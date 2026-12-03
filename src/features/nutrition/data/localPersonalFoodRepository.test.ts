import { expect, test } from "vitest";
import { inputWithFacts, memoryStorage } from "../../../test/fixtures";
import { createLocalRepository } from "./localRepository";
import { createLocalPersonalFoodRepository } from "./localPersonalFoodRepository";

const key = "shixu.personal-library.v1";
test("personal templates persist independently, same names create separate entries, and returned values are isolated", async () => {
  const storage = memoryStorage();
  await createLocalRepository(storage).create(inputWithFacts({ energy: 200 }), "original");
  const original = storage.getItem("shixu.development.v1");
  const repo = createLocalPersonalFoodRepository(storage, () => new Date("2026-10-29T12:00:00Z"));
  const input = inputWithFacts({ protein: 0 });
  const first = await repo.create("  虚构早餐  ", input);
  const second = await repo.create("虚构早餐", input);
  expect(first.name).toBe("虚构早餐");
  expect(first.createdAt).toBe("2026-10-29T12:00:00.000Z");
  expect(first.revision).toBe(1);
  expect(first.id).not.toBe(second.id);
  input.nutrients.protein.value = 70;
  first.input.nutrients.protein.value = 80;
  const loaded = await createLocalPersonalFoodRepository(storage).list();
  expect(loaded).toHaveLength(2);
  expect(loaded[0].input.nutrients.protein.value).toBe(0);
  loaded[0].input.name = "外部修改";
  expect((await repo.list())[0].input.name).toBe("虚构测试餐");
  await expect(repo.remove(first.id, 2)).rejects.toThrow();
  expect(await repo.list()).toHaveLength(2);
  await repo.remove(first.id, 1);
  expect((await repo.list()).map(t => t.id)).toEqual([second.id]);
  expect(storage.getItem("shixu.development.v1")).toBe(original);
});

test.each(["{broken", '{"version":2,"templates":[]}', '{"version":1,"templates":[{}]}'])("damaged personal library is preserved on list/create/delete: %s", async raw => {
  const storage = memoryStorage();
  storage.setItem(key, raw);
  const repo = createLocalPersonalFoodRepository(storage);
  await expect(repo.list()).rejects.toThrow(/保留/);
  await expect(repo.create("虚构", inputWithFacts({ energy: 100 }))).rejects.toThrow();
  await expect(repo.remove("missing", 1)).rejects.toThrow();
  expect(storage.getItem(key)).toBe(raw);
});

test("invalid templates and quota failures retain the prior library", async () => {
  const storage = memoryStorage();
  const repo = createLocalPersonalFoodRepository(storage);
  const first = await repo.create("虚构", inputWithFacts({ energy: 100 }));
  const previous = storage.getItem(key);
  await expect(repo.create(" ", inputWithFacts({ energy: 100 }))).rejects.toThrow();
  const invalid = inputWithFacts({ energy: 100 });
  invalid.date = "invalid";
  await expect(repo.create("虚构", invalid)).rejects.toThrow();
  const unavailable = createLocalPersonalFoodRepository({ getItem: storage.getItem, setItem: () => { throw new Error("quota"); } });
  await expect(unavailable.create("第二份", inputWithFacts({ energy: 200 }))).rejects.toThrow(/保留/);
  await expect(unavailable.remove(first.id, 1)).rejects.toThrow();
  expect(storage.getItem(key)).toBe(previous);
});
