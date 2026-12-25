import { Apple, ArrowLeft, ChevronRight, CookingPot, Package } from "lucide-react";
import type { JSX, ReactNode } from "react";
import type { UserRecordingMode } from "./recordingMode";
import {readerAvailable} from './packageScanDraft';
import "./mealRecording.css";

export interface RecordingModePickerProps {
  busy: boolean;
  favorites?: ReactNode;
  onSelect: (mode: UserRecordingMode) => void;
  onCancel: () => void;
}

const choices = [
  { mode: "food", title: "食物与份量", description: "", icon: Apple },
  { mode: "dish", title: "整道菜", description: "按菜名拆分或逐项称重", icon: CookingPot },
  { mode: "package", title: "包装食品", description: "照包装营养表填写", icon: Package },
] as const;

export function RecordingModePicker({ busy, onSelect, onCancel, favorites }: RecordingModePickerProps): JSX.Element {
  return (
    <section className="editor-view recording-mode-picker">
      <button type="button" className="text-button back-button recording-back" disabled={busy} onClick={onCancel}>
        <ArrowLeft size={18} aria-hidden="true" />
        返回饮食
      </button>
      <header className="page-heading recording-picker-heading">
        <h1>这餐怎么记？</h1>
      </header>
      <div className="recording-mode-choices">
        {favorites}
        {choices.map(({ mode, title, description, icon: Icon }) => (
          <button key={mode} type="button" className="recording-mode-choice" disabled={busy} onClick={() => onSelect(mode)}>
            <span className="recording-mode-icon" aria-hidden="true"><Icon size={20} /></span>
            <span className="recording-mode-copy">
              <span className="recording-mode-title">{title}</span>
              {description && <span className="recording-mode-description">{mode==='package' && readerAvailable()?'拍照识别或照表填写':description}</span>}
            </span>
            <ChevronRight size={18} aria-hidden="true" />
          </button>
        ))}
      </div>
    </section>
  );
}
