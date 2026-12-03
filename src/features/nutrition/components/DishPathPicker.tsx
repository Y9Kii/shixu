import { ChevronRight, CookingPot, Scale } from "lucide-react";
import "./mealRecording.css";

export type DishPath = "estimate" | "ingredients";

export interface DishPathPickerProps {
  onSelect: (path: DishPath) => void;
}

const paths = [
  { path: "estimate", title: "按菜名估算", description: "知道菜名和大致份量", icon: CookingPot },
  { path: "ingredients", title: "按食物详细计算", description: "已经称过每种食物的用量", icon: Scale },
] as const;

export function DishPathPicker({ onSelect }: DishPathPickerProps) {
  return (
    <div className="recording-mode-choices dish-path-choices">
      {paths.map(({ path, title, description, icon: Icon }) => (
        <button key={path} type="button" className="recording-mode-choice" onClick={() => onSelect(path)}>
          <span className="recording-mode-icon" aria-hidden="true"><Icon size={20} /></span>
          <span className="recording-mode-copy">
            <span className="recording-mode-title">{title}</span>
            <span className="recording-mode-description">{description}</span>
          </span>
          <ChevronRight size={18} aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}
