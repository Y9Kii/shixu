import type { MealInput } from "../domain/types";

export type UserRecordingMode = "food" | "dish" | "package";
export type RecordingMode = UserRecordingMode | "legacy";

export function recordingModeForInput(input?: MealInput): RecordingMode {
  const items = input?.items ?? [];
  const hasRecipe = items.some(item => item.recipe);
  const hasPackage = items.some(item => item.label?.entryMode === "package");
  if (hasRecipe) return !hasPackage && items.length === 1 ? "dish" : "legacy";
  if (hasPackage) {
    return items.every(item => item.label?.entryMode === "package") ? "package" : "legacy";
  }
  return "food";
}
