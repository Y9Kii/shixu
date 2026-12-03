import { useChineseNutrition } from "./NutritionPresentation";
import type { FoodItem } from "../domain/food";
import { BottomSheet } from "./BottomSheet";
import { FoodItemRow } from "./FoodItemRow";
import type { ItemDraft } from "./foodEditorDraft";

export interface FoodEditSheetProps {
  open: boolean;
  row: ItemDraft;
  item?: FoodItem;
  errorId: string;
  onChange: (patch: Partial<ItemDraft>) => void;
  onRemove: () => void;
  onClose: () => void;
}

export function FoodEditSheet({ open, row, item, errorId, onChange, onRemove, onClose }: FoodEditSheetProps) {
  const chinese=useChineseNutrition();
  return <BottomSheet closeLabel={chinese?"完成修改":undefined} open={open} title="修改食物" onClose={onClose}>
    <FoodItemRow row={row} index={0} rows={[row]} item={item} errorId={errorId}
      changeRow={(_, patch) => onChange(patch)} attribute={() => {}}
      onRemove={onRemove} showCompactNutrition={false} />
  </BottomSheet>;
}
