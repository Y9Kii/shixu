import { useState } from "react";
import { flushSync } from "react-dom";
import { BookmarkPlus, Pencil, Repeat2, Trash2 } from "lucide-react";
import { BottomSheet } from "../../../shared/BottomSheet";
import type { PersonalFoodRepository } from "../data/PersonalFoodRepository";
import type { MealRecord } from "../domain/types";
import { SavePersonalFood } from "./PersonalFoodPicker";

export interface MealActionSheetProps {
  record: MealRecord | null;
  personalRepository?: PersonalFoodRepository;
  onClose: () => void;
  onEdit: (record: MealRecord) => void;
  onRepeat?: (record: MealRecord) => void;
  onDelete: (record: MealRecord) => void;
  editorial?: boolean;
}

export function MealActionSheet({
  record, personalRepository, onClose, onEdit, onRepeat, onDelete, editorial = false,
}: MealActionSheetProps) {
  const [naming, setNaming] = useState<MealRecord | null>(null);
  const [saved, setSaved] = useState(false);

  function select(action: (selected: MealRecord) => void) {
    if (!record) return;
    // Restore the row's focus before the next surface captures its opener.
    flushSync(onClose);
    action(record);
  }

  return (
    <>
      {record && (
        <BottomSheet closeLabel={editorial?"关闭":undefined} open title="更多操作" onClose={onClose} className={editorial ? "core-overlay" : undefined}>
          <div className="meal-action-options">
            <button type="button" className="secondary-button" onClick={() => select(onEdit)}>
              <Pencil aria-hidden="true" />编辑记录
            </button>
            {onRepeat && (
              <button type="button" className="secondary-button" onClick={() => select(onRepeat)}>
                <Repeat2 aria-hidden="true" />再记一次
              </button>
            )}
            {personalRepository && (
              <button type="button" className="secondary-button" onClick={() => select(selected => {
                setSaved(false);
                setNaming(selected);
              })}>
                <BookmarkPlus aria-hidden="true" />存为常吃
              </button>
            )}
            <button type="button" className="secondary-button" onClick={() => select(onDelete)}>
              <Trash2 aria-hidden="true" />删除记录
            </button>
          </div>
        </BottomSheet>
      )}
      {naming && personalRepository && (
        <SavePersonalFood
          record={naming}
          repository={personalRepository}
          onClose={() => setNaming(null)}
          onSaved={() => {
            setNaming(null);
            setSaved(true);
          }}
        />
      )}
      {saved && <p className="helper" role="status">已存为常吃，下次记餐时可选择。</p>}
    </>
  );
}
