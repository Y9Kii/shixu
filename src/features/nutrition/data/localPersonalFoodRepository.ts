import type { KeyValueStorage } from "./MealRepository";
import type {
  PersonalFoodRepository,
  PersonalFoodTemplate,
} from "./PersonalFoodRepository";
import { createId } from "../../../shared/createId";
import { isObject, validateMeal } from "../domain/validation";
import { normalizeIntake } from "../domain/normalizeIntake";

interface Snapshot {
  version: 1;
  templates: PersonalFoodTemplate[];
}
const key = "shixu.personal-library.v1";
function validateName(name: unknown): asserts name is string {
  if (typeof name !== "string" || !name.trim() || name.trim().length > 120)
    throw new Error("请填写常吃名称，最多 120 个字。");
}
export function decodeLibrary(raw: string | null): Snapshot {
  if (raw === null) return { version: 1, templates: [] };
  try {
    const snapshot: unknown = JSON.parse(raw);
    if (
      !isObject(snapshot) ||
      snapshot.version !== 1 ||
      !Array.isArray(snapshot.templates)
    ) throw new Error();
    const ids = new Set<string>();
    for (const template of snapshot.templates) {
      if (
        !isObject(template) ||
        typeof template.id !== "string" ||
        !template.id ||
        ids.has(template.id) ||
        !Number.isInteger(template.revision) ||
        Number(template.revision) < 1 ||
        typeof template.createdAt !== "string" ||
        !Number.isFinite(Date.parse(template.createdAt)) ||
        typeof template.updatedAt !== "string" ||
        !Number.isFinite(Date.parse(template.updatedAt))
      ) throw new Error();
      validateName(template.name);
      validateMeal(template.input);
      normalizeIntake(template.input);
      ids.add(template.id);
    }
    return structuredClone(snapshot) as unknown as Snapshot;
  } catch {
    throw new Error("常吃数据无法读取，原数据已保留。请勿清空浏览器数据。");
  }
}
export function createLocalPersonalFoodRepository(
  storage: KeyValueStorage,
  now: () => Date = () => new Date(),
): PersonalFoodRepository {
  function read(): Snapshot {
    let raw: string | null;
    try {
      raw = storage.getItem(key);
    } catch {
      throw new Error("无法读取常吃，请检查浏览器存储权限。");
    }
    return decodeLibrary(raw);
  }
  function write(snapshot: Snapshot) {
    try {
      storage.setItem(key, JSON.stringify(snapshot));
    } catch {
      throw new Error("保存常吃失败：浏览器存储不可用或空间不足，原数据与输入已保留。");
    }
  }
  return {
    async list() {
      return read().templates;
    },
    async create(name, input) {
      validateName(name);
      validateMeal(input);
      normalizeIntake(input);
      const snapshot = read(), timestamp = now().toISOString();
      const template: PersonalFoodTemplate = {
        id: createId(),
        name: name.trim(),
        input: structuredClone(input),
        revision: 1,
        createdAt: timestamp,
        updatedAt: timestamp,
      };
      snapshot.templates.push(template);
      write(snapshot);
      return structuredClone(template);
    },
    async remove(id, revision) {
      const snapshot = read(),
        template = snapshot.templates.find(template => template.id === id);
      if (!template) throw new Error("这项常吃已不存在，请重新读取。");
      if (template.revision !== revision)
        throw new Error("常吃已被修改，请重新读取后核对。");
      snapshot.templates = snapshot.templates.filter(template => template.id !== id);
      write(snapshot);
    },
  };
}
