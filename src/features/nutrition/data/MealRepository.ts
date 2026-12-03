import type { MealInput, MealRecord, Settings } from "../domain/types";
export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}
export interface MealRepository {
  load(): Promise<{ records: MealRecord[]; settings: Settings }>;
  create(input: MealInput, requestId: string): Promise<MealRecord>;
  update(id: string, input: MealInput, revision: number): Promise<MealRecord>;
  remove(id: string, revision: number): Promise<void>;
  setTarget(
    value: number | null,
    options?: {
      personal: import("../domain/recommendations").PersonalSettings;
      effectiveDate: string;
    },
  ): Promise<void>;
  savePersonalSettings?(
    value: import("../domain/recommendations").PersonalSettings,
    effectiveDate: string,
  ): Promise<void>;
}
