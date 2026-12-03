import { useId, useState } from "react";
import { Coffee, Cookie, MoreHorizontal, Soup, Utensils } from "lucide-react";
import { EmptyMealsIllustration } from "../../../shared/DecorativeMotif";
import type { PersonalFoodRepository } from "../data/PersonalFoodRepository";
import { mealLabels, sourceLabels } from "../domain/nutrientSpecs";
import type { MealRecord } from "../domain/types";
import { numberText } from "./DailySummary";
import { MealActionSheet } from "./MealActionSheet";
import { MealDetailSheet } from "./MealDetailSheet";

const icons = {
  breakfast: Coffee,
  lunch: Utensils,
  dinner: Soup,
  snack: Cookie,
};
const mealOrder = { breakfast: 0, lunch: 1, dinner: 2, snack: 3 };

export function MealList({
  records,
  onEdit,
  onDelete,
  onRepeat,
  personalRepository,
  presentation,
  energyUnit = "kcal",
  editorialDetails = false,
}: {
  records: MealRecord[];
  onEdit: (record: MealRecord) => void;
  onDelete: (record: MealRecord) => void;
  onRepeat?: (record: MealRecord) => void;
  personalRepository?: PersonalFoodRepository;
  presentation?: "journal";
  energyUnit?: "kcal" | "千卡";
  editorialDetails?: boolean;
}) {
  const [detailId, setDetailId] = useState<string | null>(null);
  const [actionId, setActionId] = useState<string | null>(null);
  const listId = useId();
  const detail = records.find(record => record.id === detailId) ?? null;
  const actions = records.find(record => record.id === actionId) ?? null;

  if (!records.length)
    return (
      <div className="empty-state">
        <EmptyMealsIllustration />
        <h2>还没有记录</h2>
        <p>点击「记一餐」，写下食物和数量。营养不清楚也可以先保存。</p>
      </div>
    );

  return (
    <div className="meal-list">
      {[...records]
        .sort(
          (a, b) =>
            mealOrder[a.input.mealType] - mealOrder[b.input.mealType] ||
            a.createdAt.localeCompare(b.createdAt),
        )
        .map((record, index) => {
          const Icon = icons[record.input.mealType];
          const energy = record.consumed.energy;
          const metadataId = `${listId}-meal-${index}`;
          const foods = record.input.items?.slice(0, 3).map(item => item.name).join("、");
          const displayName = presentation === "journal" && foods && record.input.name === mealLabels[record.input.mealType]
            ? foods + (record.input.items!.length > 3 ? `等 ${record.input.items!.length} 项` : "")
            : record.input.name;
          return (
            <article className={`meal-entry${presentation === "journal" ? " meal-entry-journal" : ""}`} key={record.id}>
              <button
                type="button"
                className="meal-summary"
                aria-label={`查看${displayName}`}
                aria-describedby={`${metadataId}-type ${presentation === "journal" ? metadataId + "-status " : ""}${metadataId}-energy`}
                aria-haspopup="dialog"
                onClick={() => setDetailId(record.id)}
              >
                {presentation === "journal" ? <span className="journal-meal-type" id={`${metadataId}-type`}>{mealLabels[record.input.mealType]}</span> : <span className="meal-icon">
                  <Icon aria-hidden="true" />
                </span>}
                <span className="meal-description">
                  <strong>{displayName}</strong>
                  <small id={`${metadataId}-${presentation === "journal" ? "status" : "type"}`}>
                    {presentation !== "journal" && <>{mealLabels[record.input.mealType]} ·{" "}</>}
                    {energy.value === null
                      ? "热量待补充"
                      : `${sourceLabels[energy.source]}${energy.coverage === "partial" ? " · 已知部分" : ""}`}
                  </small>
                </span>
                <span className="meal-energy numeric" id={`${metadataId}-energy`}>
                  {energy.value === null ? "—" : numberText(energy.value)}
                  <small>{energyUnit}</small>
                </span>
              </button>
              <button
                type="button"
                className="meal-menu"
                aria-label={`${record.input.name}的更多操作`}
                aria-haspopup="dialog"
                onClick={() => setActionId(record.id)}
              >
                <MoreHorizontal aria-hidden="true" />
              </button>
            </article>
          );
        })}
      <MealDetailSheet record={detail} onClose={() => setDetailId(null)} onEdit={onEdit} editorial={editorialDetails} />
      <MealActionSheet
        record={actions}
        editorial={editorialDetails}
        personalRepository={personalRepository}
        onClose={() => setActionId(null)}
        onEdit={onEdit}
        onRepeat={onRepeat}
        onDelete={onDelete}
      />
    </div>
  );
}
