import { Dumbbell, NotebookPen, SlidersHorizontal } from "lucide-react";

export type ModuleId = "today" | "meals" | "training" | "settings";
export type TopLevelModuleId = Exclude<ModuleId, "meals">;
export const modules = [
  { id: "today", label: "饮食", icon: NotebookPen },
  { id: "training", label: "训练", icon: Dumbbell },
  { id: "settings", label: "我的", icon: SlidersHorizontal },
] as const;

export function topLevelModule(id: ModuleId): TopLevelModuleId {
  return id === "meals" ? "today" : id;
}

export function readModule(): ModuleId {
  const id = window.location.hash.slice(1);
  if (id === "meals") return id;
  return modules.find((module) => module.id === id)?.id ?? "today";
}
