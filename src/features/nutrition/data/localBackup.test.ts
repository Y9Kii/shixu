import { describe, expect, it } from "vitest";
import { inputWithFacts, manualInput, memoryStorage } from "../../../test/fixtures";
import { newFoodItem } from "../domain/food";
import { createLocalRepository } from "./localRepository";
import { createLocalPersonalFoodRepository } from "./localPersonalFoodRepository";
import { createLocalBackup } from "./localBackup";

const mealsKey = "shixu.development.v1";
const libraryKey = "shixu.personal-library.v1";
async function populated() {
  const storage = memoryStorage();
  const repository = createLocalRepository(storage);
  const input = inputWithFacts({ energy: 100.123456789, protein: 0, "vitamin:d": 2.3456789 });
  input.nutrients["vitamin:d"]!.unit = "ug";
  await repository.create(input, "precision");
  const ingredient = newFoodItem("待补鸡胸肉", "chicken");
  ingredient.quantity.amount = 120;
  const dish = newFoodItem("虚构待补菜", "dish");
  dish.recipe = { ingredients: [ingredient], portion: { kind: "fraction", amount: 1, total: 2 } };
  const pending = manualInput({ name: "虚构待补菜", items: [dish] });
  await repository.create(pending, "pending");
  await repository.setTarget(2100.12345, { effectiveDate: "2026-12-04", personal: {
    profile: { ageYears: 30, heightCm: 170.25 },
    versions: [{ effectiveDate: "2026-12-04", origin: "manual", manualOverrides: { energy: 2100.12345 } }],
  } });
  await createLocalPersonalFoodRepository(storage).create("测试常吃", input);
  return { storage, repository };
}

describe("local backup recovery", () => {
  it("round trips persisted inputs, snapshots, IDs, precision, unknowns, profiles and personal foods through real repositories", async () => {
    const source = await populated();
    const text = await createLocalBackup(source.storage).exportFile();
    const target = memoryStorage(), backup = createLocalBackup(target);
    const preview = await backup.preview(text);
    expect(preview.meals).toMatchObject({ incoming: 2, added: 2, skipped: 0, settings: "restore", canRestore: true });
    expect(preview.personalFoods).toMatchObject({ incoming: 1, added: 1, canRestore: true });
    await backup.restore(preview, "meals");
    expect(await createLocalRepository(target).load()).toEqual(await source.repository.load());
    expect(await createLocalPersonalFoodRepository(target).list()).toEqual([]);
    await backup.restore(preview, "personalFoods");
    expect(await createLocalPersonalFoodRepository(target).list()).toEqual(await createLocalPersonalFoodRepository(source.storage).list());
    const records = (await createLocalRepository(target).load()).records;
    expect(records[0].consumed.energy.value).toBe(100.123456789);
    expect(records[0].consumed.protein.value).toBe(0);
    expect(records[0].consumed.fiber.value).toBeNull();
    expect(records[0].input.nutrients["vitamin:d"]).toMatchObject({ unit: "ug", value: 2.3456789 });
    expect(records[1].input.items![0].recipe).toMatchObject({ portion: { amount: 1, total: 2 }, ingredients: [{ id: "chicken", quantity: { amount: 120 } }] });
    expect(records[1].consumed.energy.value).toBeNull();
  });

  it("skips identical IDs on repeated recovery rather than counting meals or templates twice", async () => {
    const { storage, repository } = await populated();
    const backup = createLocalBackup(storage), text = await backup.exportFile();
    const before = storage.getItem(mealsKey), beforeLibrary = storage.getItem(libraryKey);
    const preview = await backup.preview(text);
    expect(preview.meals).toMatchObject({ added: 0, skipped: 2, canRestore: false });
    expect(preview.personalFoods).toMatchObject({ added: 0, skipped: 1, canRestore: false });
    await backup.restore(preview, "meals");
    expect(storage.getItem(mealsKey)).toBe(before);
    expect(storage.getItem(libraryKey)).toBe(beforeLibrary);
    expect((await repository.load()).records).toHaveLength(2);
  });

  it("rejects a same-ID changed record without writing any part of that domain", async () => {
    const { storage, repository } = await populated();
    const text = await createLocalBackup(storage).exportFile();
    const record = (await repository.load()).records[0];
    await repository.update(record.id, inputWithFacts({ energy: 999 }), record.revision);
    const before = storage.getItem(mealsKey), backup = createLocalBackup(storage);
    const preview = await backup.preview(text);
    expect(preview.meals.canRestore).toBe(false);
    expect(preview.meals.error).toMatch(/冲突/);
    await expect(backup.restore(preview, "meals")).rejects.toThrow(/冲突/);
    expect(storage.getItem(mealsKey)).toBe(before);
  });

  it("keeps existing targets and profiles while adding missing records", async () => {
    const source = await populated();
    const target = memoryStorage(), repository = createLocalRepository(target);
    await repository.setTarget(1800);
    const backup = createLocalBackup(target), preview = await backup.preview(await createLocalBackup(source.storage).exportFile());
    expect(preview.meals.settings).toBe("keep");
    await backup.restore(preview, "meals");
    expect((await repository.load()).settings).toEqual({ dailyEnergyTarget: 1800 });
    expect((await repository.load()).records).toHaveLength(2);
  });

  it("preserves save request tombstones so a late original create cannot undo deletion after recovery", async () => {
    const storage = memoryStorage(), repository = createLocalRepository(storage);
    const input = inputWithFacts({ energy: 12 });
    const record = await repository.create(input, "deleted-save");
    await repository.remove(record.id, record.revision);
    const target = memoryStorage(), backup = createLocalBackup(target);
    await backup.restore(await backup.preview(await createLocalBackup(storage).exportFile()), "meals");
    await expect(createLocalRepository(target).create(input, "deleted-save")).rejects.toThrow(/已删除/);
    expect((await createLocalRepository(target).load()).records).toEqual([]);
  });

  it("blocks conflicting save request IDs even when record IDs are distinct", async () => {
    const a = memoryStorage(), b = memoryStorage();
    await createLocalRepository(a).create(inputWithFacts({ energy: 10 }), "same-request");
    await createLocalRepository(b).create(inputWithFacts({ energy: 20 }), "same-request");
    const before = b.getItem(mealsKey), backup = createLocalBackup(b);
    const preview = await backup.preview(await createLocalBackup(a).exportFile());
    expect(preview.meals.error).toMatch(/冲突/);
    await expect(backup.restore(preview, "meals")).rejects.toThrow();
    expect(b.getItem(mealsKey)).toBe(before);
  });

  it.each(["not json", JSON.stringify({ format: "shixu-backup", version: 99 }), JSON.stringify({ format: "other", version: 1 })])("rejects malformed or unsupported backup without touching storage (%s)", async text => {
    const { storage } = await populated(), before = storage.getItem(mealsKey);
    await expect(createLocalBackup(storage).preview(text)).rejects.toThrow();
    expect(storage.getItem(mealsKey)).toBe(before);
  });

  it("rejects damaged consumed snapshots and duplicate IDs instead of silently repairing imported nutrition", async () => {
    const { storage } = await populated();
    const text = await createLocalBackup(storage).exportFile();
    for (const damage of ["value", "id"]) {
      const file = JSON.parse(text), snapshot = JSON.parse(file.meals);
      if (damage === "value") snapshot.records[0].consumed.energy.value = 1234;
      else snapshot.records.push(snapshot.records[0]);
      file.meals = JSON.stringify(snapshot);
      const target = memoryStorage();
      await expect(createLocalBackup(target).preview(JSON.stringify(file))).rejects.toThrow();
      expect(target.getItem(mealsKey)).toBeNull();
    }
  });

  it("rejects an oversized backup before parsing and an unreadable current snapshot without overwriting it", async () => {
    const storage = memoryStorage(), backup = createLocalBackup(storage);
    await expect(backup.preview("x".repeat(10 * 1024 * 1024 + 1))).rejects.toThrow(/10/);
    const source = await populated();
    storage.setItem(mealsKey, "broken original");
    const preview = await backup.preview(await createLocalBackup(source.storage).exportFile());
    expect(preview.meals.error).toBeTruthy();
    await expect(backup.restore(preview, "meals")).rejects.toThrow();
    expect(storage.getItem(mealsKey)).toBe("broken original");
  });

  it("rejects a stale preview when another write happened before confirmation", async () => {
    const source = await populated(), target = memoryStorage(), backup = createLocalBackup(target);
    const preview = await backup.preview(await createLocalBackup(source.storage).exportFile());
    await createLocalRepository(target).create(inputWithFacts({ energy: 7 }), "new");
    const before = target.getItem(mealsKey);
    await expect(backup.restore(preview, "meals")).rejects.toThrow(/变化|重新预览/);
    expect(target.getItem(mealsKey)).toBe(before);
  });

  it("keeps old values on a quota failure and allows retry with the same preview", async () => {
    const source = await populated(), target = memoryStorage();
    await createLocalRepository(target).setTarget(1600);
    let fail = true;
    const backup = createLocalBackup({ getItem: target.getItem, setItem: (key, value) => { if (fail) throw new Error("quota"); target.setItem(key, value); } });
    const preview = await backup.preview(await createLocalBackup(source.storage).exportFile()), before = target.getItem(mealsKey);
    await expect(backup.restore(preview, "meals")).rejects.toThrow(/恢复失败/);
    expect(target.getItem(mealsKey)).toBe(before);
    fail = false;
    await backup.restore(preview, "meals");
    expect((await createLocalRepository(target).load()).records).toHaveLength(2);
  });

  it("exports only known saved domains and never reads unrelated storage or configuration", async () => {
    const source = await populated(), reads: string[] = [];
    const text = await createLocalBackup({
      getItem: key => { reads.push(key); if (![mealsKey, libraryKey].includes(key)) throw new Error("private key read"); return source.storage.getItem(key); },
      setItem: () => { throw new Error("export wrote storage"); },
    }).exportFile();
    expect(new Set(reads)).toEqual(new Set([mealsKey, libraryKey]));
    expect(JSON.parse(text)).toMatchObject({ format: "shixu-backup", version: 1 });
  });

  it("blocks combined daily overflow even though each imported record is valid on its own", async () => {
    const source = memoryStorage(), target = memoryStorage();
    await createLocalRepository(source).create(inputWithFacts({ energy: 1e308 }), "incoming");
    await createLocalRepository(target).create(inputWithFacts({ energy: 1e308 }), "existing");
    const before = target.getItem(mealsKey), backup = createLocalBackup(target);
    const preview = await backup.preview(await createLocalBackup(source).exportFile());
    expect(preview.meals.error).toBeTruthy();
    await expect(backup.restore(preview, "meals")).rejects.toThrow();
    expect(target.getItem(mealsKey)).toBe(before);
  });

  it("preserves raw package labels and original units instead of replacing them with normalized intake", async () => {
    const storage = memoryStorage();
    const item = newFoodItem("测试包装", "package");
    item.quantity = { amount: 35.123456789, unit: "g" };
    const facts = inputWithFacts({ energy: 1000.123456789, protein: 0, "vitamin:d": 3.123456789 }).nutrients;
    facts.energy.unit = "kJ";
    item.label = { entryMode: "package", basis: { kind: "per100g" }, nutrients: facts, packageSize: { amount: 125.123456789, unit: "g" } };
    const original = await createLocalRepository(storage).create(manualInput({ items: [item] }), "packaged");
    const target = memoryStorage(), backup = createLocalBackup(target);
    await backup.restore(await backup.preview(await createLocalBackup(storage).exportFile()), "meals");
    const loaded = (await createLocalRepository(target).load()).records[0];
    expect(loaded).toEqual(original);
    expect(loaded.input.items![0].label!.nutrients.energy).toMatchObject({ unit: "kJ", value: 1000.123456789 });
    expect(loaded.input.items![0].quantity.amount).toBe(35.123456789);
  });

  it("blocks a changed personal-food ID while allowing the independent meal domain to restore", async () => {
    const { storage } = await populated();
    const text = await createLocalBackup(storage).exportFile();
    const file = JSON.parse(text), snapshot = JSON.parse(file.personalFoods);
    snapshot.templates[0].name = "保留的新名称";
    const target = memoryStorage();
    target.setItem(libraryKey, JSON.stringify(snapshot));
    const before = target.getItem(libraryKey), backup = createLocalBackup(target), preview = await backup.preview(text);
    expect(preview.personalFoods.error).toMatch(/冲突/);
    await backup.restore(preview, "meals");
    await expect(backup.restore(preview, "personalFoods")).rejects.toThrow(/冲突/);
    expect((await createLocalRepository(target).load()).records).toHaveLength(2);
    expect(target.getItem(libraryKey)).toBe(before);
  });

  it("does not trust a forged preview or return data to another adapter", async () => {
    const { storage } = await populated(), a = createLocalBackup(memoryStorage()), target = memoryStorage(), b = createLocalBackup(target);
    const preview = await a.preview(await createLocalBackup(storage).exportFile());
    await expect(b.restore(preview, "meals")).rejects.toThrow(/预览/);
    expect(target.getItem(mealsKey)).toBeNull();
  });
});
