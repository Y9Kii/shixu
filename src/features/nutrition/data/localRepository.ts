import {archivedItems} from "../domain/archived";
import {nutrientSpecs} from "../domain/nutrientSpecs";
import { canonical } from "../domain/canonical";
export { canonical };
import { validatePersonal, targetsForDate } from "../domain/recommendations";
import type { KeyValueStorage, MealRepository } from "./MealRepository";
import { createId } from "../../../shared/createId";
import type { MealRecord, Settings } from "../domain/types";
import { isObject, validateMeal, validateTarget } from "../domain/validation";
import { normalizeIntake } from "../domain/normalizeIntake";
import { sumDay } from "../domain/sumDay";

interface Snapshot {
  version: 1;
  records: MealRecord[];
  settings: Settings;
  appliedRequests: Record<string, { id: string; signature: string }>;
}
const key = "shixu.development.v1";
export function decodeMeals(raw: string | null): Snapshot {
  if (raw === null)
    return {
      version: 1,
      records: [],
      settings: { dailyEnergyTarget: null },
      appliedRequests: {},
    };
  try {
    const parsed: unknown = JSON.parse(raw);
    if (
      !isObject(parsed) ||
      parsed.version !== 1 ||
      !Array.isArray(parsed.records) ||
      !isObject(parsed.settings) ||
      !isObject(parsed.appliedRequests)
    )
      throw new Error();
    validateTarget(parsed.settings.dailyEnergyTarget);
    if (parsed.settings.personal !== undefined)
      validatePersonal(
        parsed.settings
          .personal as import("../domain/recommendations").PersonalSettings,
      );
    const ids = new Set<string>();
    for (const record of parsed.records) {
      if (
        !isObject(record) ||
        typeof record.id !== "string" ||
        !record.id ||
        ids.has(record.id) ||
        !Number.isInteger(record.revision) ||
        Number(record.revision) < 1 ||
        typeof record.createdAt !== "string" ||
        !Number.isFinite(Date.parse(record.createdAt)) ||
        typeof record.updatedAt !== "string" ||
        !Number.isFinite(Date.parse(record.updatedAt))
      )
        throw new Error();
      validateMeal(record.input);
      if (archivedItems(record.input.items)) {
        // Only a frozen, complete v1 receipt can be read without its former reference data.
        validateMeal({...record.input,nutrients:record.consumed});
        if(!isObject(record.consumed) || Object.entries(record.consumed).some(([key,fact]) =>
          !isObject(fact) || fact.unit!==nutrientSpecs[key as keyof typeof nutrientSpecs].unit)) throw Error();
      } else if (
        canonical(record.consumed) !==
        canonical(normalizeIntake(record.input))
      )
        throw new Error();
      ids.add(record.id);
    }
    for (const request of Object.values(parsed.appliedRequests))
      if (
        !isObject(request) ||
        typeof request.id !== "string" ||
        typeof request.signature !== "string"
      )
        throw new Error();
    return parsed as unknown as Snapshot;
  } catch {
    throw new Error(
      "已有记录无法读取，原数据已保留。请勿清空浏览器数据；可先联系开发者检查。",
    );
  }
}
export function createLocalRepository(
  storage: KeyValueStorage,
  now: () => Date = () => new Date(),
): MealRepository & Required<Pick<MealRepository, "savePersonalSettings">> {
  function read(): Snapshot {
    let raw: string | null;
    try {
      raw = storage.getItem(key);
    } catch {
      throw new Error("无法读取浏览器记录，请检查浏览器存储权限。");
    }
    return decodeMeals(raw);
  }
  function write(snapshot: Snapshot) {
    try {
      storage.setItem(key, JSON.stringify(snapshot));
    } catch {
      throw new Error("保存失败：浏览器存储不可用或空间不足，输入已保留。");
    }
  }
  function find(snapshot: Snapshot, id: string, revision: number): MealRecord {
    const record = snapshot.records.find((record) => record.id === id);
    if (!record) throw new Error("这条记录已不存在，请返回列表。");
    if (record.revision !== revision)
      throw new Error("记录已被修改，请重新打开后核对。");
    return record;
  }
  return {
    async load() {
      const { records, settings } = read();
      return { records, settings };
    },
    async create(input, requestId) {
      validateMeal(input);
      if (!requestId || requestId.length > 128)
        throw new Error("保存请求无效，请重新打开表单。");
      const snapshot = read(),
        signature = canonical(input);
      if (Object.hasOwn(snapshot.appliedRequests, requestId)) {
        const previous = snapshot.appliedRequests[requestId];
        if (previous.signature !== signature)
          throw new Error("保存内容已改变，请重新提交。");
        const record = snapshot.records.find(
          (record) => record.id === previous.id,
        );
        if (!record) throw new Error("原记录已删除，不会重复恢复。");
        return structuredClone(record);
      }
      if(archivedItems(input.items))throw Error("旧参考仅供历史回查。");
      const now = new Date().toISOString();
      const record: MealRecord = {
        id: createId(),
        input: structuredClone(input),
        consumed: normalizeIntake(input),
        createdAt: now,
        updatedAt: now,
        revision: 1,
      };
      snapshot.records.push(record);
      sumDay(snapshot.records, input.date);
      snapshot.appliedRequests = {
        ...snapshot.appliedRequests,
        [requestId]: { id: record.id, signature },
      };
      write(snapshot);
      return structuredClone(record);
    },
    async update(id, input, revision) {
      validateMeal(input);
      const snapshot = read(),
        previous = find(snapshot, id, revision);
      if(archivedItems(previous.input.items)||archivedItems(input.items))throw Error("旧餐仅供回查，请使用再记功能。");
      const record: MealRecord = {
        ...previous,
        input: structuredClone(input),
        consumed: normalizeIntake(input),
        revision: previous.revision + 1,
        updatedAt: new Date().toISOString(),
      };
      snapshot.records = snapshot.records.map((existing) =>
        existing.id === id ? record : existing,
      );
      // Removing a nonnegative contribution from the old date cannot introduce
      // overflow. Check the destination; keep deletion available for recovery.
      sumDay(snapshot.records, input.date);
      write(snapshot);
      return structuredClone(record);
    },
    async remove(id, revision) {
      const snapshot = read();
      find(snapshot, id, revision);
      snapshot.records = snapshot.records.filter((record) => record.id !== id);
      write(snapshot);
    },
    async savePersonalSettings(value, effectiveDate) {
      validatePersonal(value);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(effectiveDate))
        throw new Error("目标日期不正确。");
      const snapshot = read();
      const personal = structuredClone(value);
      personal.legacyTarget =
        snapshot.settings.personal?.legacyTarget ??
        (snapshot.settings.personal
          ? null
          : snapshot.settings.dailyEnergyTarget);
      snapshot.settings.personal = personal;
      snapshot.settings.dailyEnergyTarget =
        targetsForDate(snapshot.settings, effectiveDate).energy?.value ?? null;
      write(snapshot);
    },
    async setTarget(value, options) {
      validateTarget(value);
      const snapshot = read();
      if (options) {
        validatePersonal(options.personal);
        const personal = structuredClone(options.personal);
        personal.legacyTarget =
          snapshot.settings.personal?.legacyTarget ??
          (snapshot.settings.personal
            ? null
            : snapshot.settings.dailyEnergyTarget);
        snapshot.settings.personal = personal;
      }
      if (!options && snapshot.settings.personal) {
        const effectiveDate = now().toLocaleDateString("en-CA", {
          timeZone: "Asia/Shanghai",
        });
        const personal = snapshot.settings.personal;
        const previous = personal.versions
          .filter((v) => v.effectiveDate <= effectiveDate)
          .sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate))
          .at(-1);
        personal.versions.push({
          effectiveDate,
          origin: "manual",
          reference: previous?.reference,
          manualOverrides: { ...previous?.manualOverrides, energy: value },
        });
      }
      snapshot.settings.dailyEnergyTarget = value;
      write(snapshot);
    },
  };
}
