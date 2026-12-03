import { expect, test } from "vitest";
import {
  inputWithFacts,
  manualInput,
  memoryStorage,
} from "../../../test/fixtures";
import { createLocalRepository } from "./localRepository";
import { sumDay } from "../domain/sumDay";

test("fresh storage contains no sample records or prescribed target", async () => {
  expect(await createLocalRepository(memoryStorage()).load()).toEqual({
    records: [],
    settings: { dailyEnergyTarget: null },
  });
});
test("new repository instance reads persisted zero and unknown values", async () => {
  const storage = memoryStorage();
  await createLocalRepository(storage).create(
    inputWithFacts({ energy: 650, protein: 0 }),
    "a",
  );
  const { records } = await createLocalRepository(storage).load();
  expect(records).toHaveLength(1);
  expect(records[0].consumed.energy.value).toBe(650);
  expect(records[0].consumed.protein.value).toBe(0);
  expect(records[0].consumed.fiber.value).toBeNull();
});
test("identical retried save is idempotent but different payload conflicts", async () => {
  const repo = createLocalRepository(memoryStorage()),
    input = inputWithFacts({ energy: 650 });
  const first = await repo.create(input, "a");
  const retry = await repo.create(input, "a");
  expect(retry.id).toBe(first.id);
  expect((await repo.load()).records).toHaveLength(1);
  await expect(
    repo.create(inputWithFacts({ energy: 700 }), "a"),
  ).rejects.toThrow();
});
test("updating replaces the original record and moves its daily attribution", async () => {
  const repo = createLocalRepository(memoryStorage());
  const first = await repo.create(inputWithFacts({ energy: 650 }), "a");
  const updated = await repo.update(
    first.id,
    { ...inputWithFacts({ energy: 700 }), date: "2026-10-24" },
    first.revision,
  );
  const { records } = await repo.load();
  expect(records).toHaveLength(1);
  expect(updated.revision).toBe(2);
  expect(updated.createdAt).toBe(first.createdAt);
  expect(sumDay(records, "2026-10-25").energy!.knownTotal).toBeNull();
  expect(sumDay(records, "2026-10-24").energy!.knownTotal).toBe(700);
});
test("stale edits and stale deletion cannot overwrite the newer revision", async () => {
  const repo = createLocalRepository(memoryStorage()),
    first = await repo.create(inputWithFacts({ energy: 650 }), "a");
  await repo.update(first.id, inputWithFacts({ energy: 700 }), 1);
  await expect(
    repo.update(first.id, inputWithFacts({ energy: 900 }), 1),
  ).rejects.toThrow();
  await expect(repo.remove(first.id, 1)).rejects.toThrow();
  expect((await repo.load()).records[0].consumed.energy.value).toBe(700);
});
test("deletion cannot be undone accidentally by a late create retry", async () => {
  const repo = createLocalRepository(memoryStorage()),
    input = inputWithFacts({ energy: 650 }),
    first = await repo.create(input, "a");
  await repo.remove(first.id, 1);
  await expect(repo.create(input, "a")).rejects.toThrow();
  await expect(repo.remove(first.id, 1)).rejects.toThrow();
  expect((await repo.load()).records).toHaveLength(0);
});
test("failed write preserves the previous snapshot instead of reporting success", async () => {
  const backing = memoryStorage();
  await createLocalRepository(backing).create(
    inputWithFacts({ energy: 200 }),
    "old",
  );
  const broken = {
    getItem: backing.getItem,
    setItem: () => {
      throw new Error("quota exceeded");
    },
  };
  await expect(
    createLocalRepository(broken).create(
      inputWithFacts({ energy: 650 }),
      "new",
    ),
  ).rejects.toThrow();
  expect((await createLocalRepository(backing).load()).records).toHaveLength(1);
});
test.each(["{broken", '{"version":9}', '{"version":1,"records":[]}'])(
  "corrupt snapshot is not silently replaced: %s",
  async (raw) => {
    const backing = memoryStorage();
    backing.setItem("shixu.development.v1", raw);
    const repo = createLocalRepository(backing);
    await expect(repo.load()).rejects.toThrow();
    await expect(repo.create(manualInput(), "a")).rejects.toThrow();
    expect(backing.getItem("shixu.development.v1")).toBe(raw);
  },
);
test("a parsed snapshot with a damaged stored record is rejected", async () => {
  const backing = memoryStorage(),
    repo = createLocalRepository(backing);
  await repo.create(inputWithFacts({ energy: 200 }), "a");
  const raw = JSON.parse(backing.getItem("shixu.development.v1")!);
  raw.records[0].input.date = "2026-02-30";
  backing.setItem("shixu.development.v1", JSON.stringify(raw));
  await expect(repo.load()).rejects.toThrow();
});
test("target can be cleared and invalid target cannot alter saved value", async () => {
  const repo = createLocalRepository(memoryStorage());
  await repo.setTarget(1800);
  await expect(repo.setTarget(0)).rejects.toThrow();
  expect((await repo.load()).settings.dailyEnergyTarget).toBe(1800);
  await repo.setTarget(null);
  expect((await repo.load()).settings.dailyEnergyTarget).toBeNull();
});
test("mutating returned objects does not mutate persisted meals", async () => {
  const repo = createLocalRepository(memoryStorage());
  const record = await repo.create(inputWithFacts({ energy: 650 }), "a");
  record.input.name = "changed externally";
  expect((await repo.load()).records[0].input.name).toBe("虚构测试餐");
});
