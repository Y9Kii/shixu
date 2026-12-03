import { ArrowLeft } from "lucide-react";
import type { JSX } from "react";
import "./mealRecording.css";

export interface RecordingFlowHeaderProps {
  title: string;
  cookbook?: boolean;
  busy: boolean;
  onBackToModes?: () => void;
  backLabel?: string;
}

export function RecordingFlowHeader({
  title,
  cookbook,
  busy,
  onBackToModes,
  backLabel = "返回记录方式",
}: RecordingFlowHeaderProps): JSX.Element {
  return (
    <header className="page-heading recording-flow-header">
      {onBackToModes && (
        <button type="button" className="text-button recording-back" disabled={busy} aria-label={cookbook ? backLabel : undefined} onClick={onBackToModes}>
          <ArrowLeft size={18} aria-hidden="true" />
          {!cookbook && backLabel}
        </button>
      )}
      <h1>{cookbook ? "食序" : title}</h1>
    </header>
  );
}
