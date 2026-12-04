import type { KeyValueStorage } from "./MealRepository";
import type { MealRecord, Settings } from "../domain/types";
import type { PersonalFoodTemplate } from "./PersonalFoodRepository";
import { createLocalRepository } from "./localRepository";
import { createLocalPersonalFoodRepository } from "./localPersonalFoodRepository";
import { isObject } from "../domain/validation";
import { sumDay } from "../domain/sumDay";

export type BackupDomain = "meals" | "personalFoods";
export interface BackupSection {
  incoming: number;
  added: number;
  skipped: number;
  canRestore: boolean;
  settings?: "restore" | "keep";
  error?: string;
}
export interface BackupPreview {
  exportedAt: string;
  meals: BackupSection;
  personalFoods: BackupSection;
}
export interface LocalBackup {
  exportFile(): Promise<string>;
  preview(text: string): Promise<BackupPreview>;
  restore(preview: BackupPreview, domain: BackupDomain): Promise<void>;
}

interface MealSnapshot {
  version: 1;
  records: MealRecord[];
  settings: Settings;
  appliedRequests: Record<string, { id: string; signature: string }>;
}
interface LibrarySnapshot { version: 1; templates: PersonalFoodTemplate[] }
interface BackupFile {
  format: "shixu-backup";
  version: 1;
  exportedAt: string;
  meals: string | null;
  personalFoods: string | null;
}
interface Plan { before: string | null; after: string; key: string; summary: BackupSection }

const mealsKey = "shixu.development.v1";
const libraryKey = "shixu.personal-library.v1";
const maxBytes = 10 * 1024 * 1024;
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (isObject(value)) return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonical(value[key])}`).join(",")}}`;
  return JSON.stringify(value);
}
function storageFor(key: string, raw: string | null): KeyValueStorage {
  return { getItem: requested => requested === key ? raw : null, setItem: () => { throw new Error("只读校验"); } };
}
async function meals(raw: string | null): Promise<MealSnapshot> {
  const { records, settings } = await createLocalRepository(storageFor(mealsKey, raw)).load();
  const dates = new Map<string, MealRecord[]>();
  for (const record of records) {
    const group = dates.get(record.input.date) ?? [];
    group.push(record);
    dates.set(record.input.date, group);
  }
  for (const [date, group] of dates) sumDay(group, date);
  return raw === null ? { version: 1, records, settings, appliedRequests: {} } : JSON.parse(raw);
}
async function library(raw: string | null): Promise<LibrarySnapshot> {
  const templates = await createLocalPersonalFoodRepository(storageFor(libraryKey, raw)).list();
  return raw === null ? { version: 1, templates } : JSON.parse(raw);
}
function mergeById<T extends { id: string }>(current: T[], incoming: T[]) {
  const ids = new Map(current.map(record => [record.id, record]));
  const result = [...current];
  let skipped = 0;
  for (const record of incoming) {
    const existing = ids.get(record.id);
    if (existing) {
      if (canonical(existing) !== canonical(record)) throw new Error("相同ID的内容有冲突，未覆盖已有数据。请保留两份备份后核对。");
      skipped++;
    } else result.push(record);
  }
  return { result, added: result.length - current.length, skipped };
}
function isEmptySettings(settings: Settings) {
  return settings.dailyEnergyTarget === null && settings.personal === undefined;
}
function read(storage: KeyValueStorage, key: string) {
  try { return storage.getItem(key); }
  catch { throw new Error("无法读取浏览器数据，原数据已保留。请检查存储权限。"); }
}
function errorText(error: unknown) { return error instanceof Error ? error.message : "数据无法校验，原数据已保留。"; }

export function createLocalBackup(storage: KeyValueStorage): LocalBackup {
  // Plans remain private to the adapter: UI counters/payloads cannot authorize a write.
  const plans = new WeakMap<BackupPreview, Partial<Record<BackupDomain, Plan>>>();
  async function validateFile(file: unknown): Promise<BackupFile> {
    if (!isObject(file) || file.format !== "shixu-backup" || file.version !== 1)
      throw new Error("不是受支持的食序备份，或备份版本较新；未修改任何数据。");
    if (typeof file.exportedAt !== "string" || !Number.isFinite(Date.parse(file.exportedAt)) ||
      ![file.meals, file.personalFoods].every(value => value === null || typeof value === "string") ||
      Object.keys(file).some(key => !["format", "version", "exportedAt", "meals", "personalFoods"].includes(key)))
      throw new Error("备份格式不完整，未修改任何数据。");
    await meals(file.meals as string | null);
    await library(file.personalFoods as string | null);
    return file as unknown as BackupFile;
  }
  return {
    async exportFile() {
      const file: BackupFile = { format: "shixu-backup", version: 1, exportedAt: new Date().toISOString(), meals: read(storage, mealsKey), personalFoods: read(storage, libraryKey) };
      await validateFile(file);
      const text = JSON.stringify(file, null, 2);
      if (new Blob([text]).size > maxBytes) throw new Error("备份超过10 MiB，本版暂不支持；原数据已保留。");
      return text;
    },
    async preview(text) {
      if (text.length > maxBytes || new Blob([text]).size > maxBytes) throw new Error("备份超过10 MiB，未读取或恢复内容。");
      let parsed: unknown;
      try { parsed = JSON.parse(text); }
      catch { throw new Error("备份不是有效JSON，未修改任何数据。"); }
      const file = await validateFile(parsed);
      const sourceMeals = await meals(file.meals), sourceLibrary = await library(file.personalFoods);
      const preview: BackupPreview = {
        exportedAt: file.exportedAt,
        meals: { incoming: sourceMeals.records.length, added: 0, skipped: 0, canRestore: false },
        personalFoods: { incoming: sourceLibrary.templates.length, added: 0, skipped: 0, canRestore: false },
      };
      const prepared: Partial<Record<BackupDomain, Plan>> = {};
      for (const domain of ["meals", "personalFoods"] as const) {
        if (file[domain] === null) continue;
        try {
          const key = domain === "meals" ? mealsKey : libraryKey;
          const before = read(storage, key);
          let after: string;
          if (domain === "meals") {
            const current = await meals(before), merged = mergeById(current.records, sourceMeals.records);
            const requests = { ...current.appliedRequests };
            for (const [id, request] of Object.entries(sourceMeals.appliedRequests)) {
              if (Object.hasOwn(requests, id) && canonical(requests[id]) !== canonical(request))
                throw new Error("保存请求标识有冲突，未修改餐食数据。");
              Object.defineProperty(requests, id, { value: request, enumerable: true, configurable: true, writable: true });
            }
            const restoreSettings = isEmptySettings(current.settings) && !isEmptySettings(sourceMeals.settings);
            const snapshot = { ...(before === null ? sourceMeals : current), records: merged.result, settings: restoreSettings ? sourceMeals.settings : current.settings, appliedRequests: requests };
            after = JSON.stringify(snapshot);
            await meals(after);
            preview.meals = { incoming: sourceMeals.records.length, added: merged.added, skipped: merged.skipped, settings: restoreSettings ? "restore" : "keep", canRestore: canonical(snapshot) !== canonical(current) };
          } else {
            const current = await library(before), merged = mergeById(current.templates, sourceLibrary.templates);
            const snapshot = { ...(before === null ? sourceLibrary : current), templates: merged.result };
            after = JSON.stringify(snapshot);
            await library(after);
            preview.personalFoods = { incoming: sourceLibrary.templates.length, added: merged.added, skipped: merged.skipped, canRestore: canonical(snapshot) !== canonical(current) };
          }
          prepared[domain] = { before, after, key, summary: { ...preview[domain] } };
        } catch (error) { preview[domain].error = errorText(error); }
      }
      plans.set(preview, prepared);
      return preview;
    },
    async restore(preview, domain) {
      const plan = plans.get(preview)?.[domain];
      if (!plan) throw new Error(preview[domain]?.error ?? "请先选择备份并重新预览。");
      if (read(storage, plan.key) !== plan.before) throw new Error("预览后浏览器数据已有变化，请重新预览再恢复。");
      if (!plan.summary.canRestore) return;
      // No asynchronous work between freshness check and this single-key commit.
      try { storage.setItem(plan.key, plan.after); }
      catch { throw new Error("恢复失败：浏览器存储不可用或空间不足，原数据已保留。可重试或保留备份稍后恢复。"); }
      delete plans.get(preview)![domain];
    },
  };
}
