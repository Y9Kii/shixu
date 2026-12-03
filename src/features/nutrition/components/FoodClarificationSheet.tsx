import { useChineseNutrition } from "./NutritionPresentation";
import { useId } from "react";
import type { ClarificationPrompt } from "../domain/foodMatcher";
import type { LocalFoodMatchAnswer } from "../domain/localFoodMatchEvidence";
import { BottomSheet } from "./BottomSheet";

export interface FoodClarificationSheetProps {
  open: boolean;
  clarification: ClarificationPrompt;
  onAnswer: (answer: LocalFoodMatchAnswer) => void;
  onDefer: () => void;
  onClose: () => void;
}

export function FoodClarificationTrigger({ onClick }: { onClick: () => void }) {
  return <button type="button" className="secondary-button" aria-haspopup="dialog" onClick={onClick}>
    补充信息，让结果更准确
  </button>;
}

export function FoodClarificationSheet({ open, clarification, onAnswer, onDefer, onClose }: FoodClarificationSheetProps) {
  const chinese=useChineseNutrition();
  const questionId = useId();
  return <BottomSheet closeLabel={chinese?"关闭":undefined} open={open} title="帮助算得更准" onClose={onClose}>
    <div className="food-clarification-options" role="group" aria-labelledby={questionId}>
      <p id={questionId}>{clarification.prompt}</p>
      {clarification.options.map(({ label, value }) =>
        <button type="button" className="secondary-button" key={value}
          onClick={() => onAnswer({ facet: clarification.facet, value })}>{label}</button>
      )}
    </div>
    <button type="button" className="text-button food-clarification-defer" onClick={onDefer}>稍后再说</button>
  </BottomSheet>;
}
