import type { ReactNode } from "react";
import { RecordingFlowHeader } from "./RecordingFlowHeader";
import "./mealRecording.css";

export interface MealRecordingShellProps {
  title: string;
  isEditing: boolean;
  busy: boolean;
  onBackToModes?: () => void;
  backLabel?: string;
  cookbook?: boolean;
  editorial?: boolean;
  compact?: boolean;
  children: ReactNode;
}

export function MealRecordingShell({ title, isEditing, busy, onBackToModes, backLabel, cookbook, editorial, compact, children }: MealRecordingShellProps) {
  return (
    <section className={`editor-view food-editor meal-recording-shell${cookbook ? " cookbook-dish" : ""}${editorial ? " food-editor-journal" : ""}${compact ? " nutrition-editor-journal" : ""}`} data-density={compact ? "compact" : undefined} aria-label={isEditing ? "修改餐食记录" : undefined}>
      <RecordingFlowHeader cookbook={cookbook} title={title} busy={busy} onBackToModes={onBackToModes} backLabel={backLabel} />
      {children}
    </section>
  );
}
