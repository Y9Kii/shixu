import type { MealInput } from "./types";
import type { FoodItem } from "./food";
import { createId } from "../../../shared/createId";
import { validateMeal } from "./validation";

/** Reuse annotations and portions while giving the new draft its own identity. */
export function copyMealForDate(input: MealInput, date: string): MealInput {
  validateMeal(input);
  const copy = structuredClone(input);
  function renew(items: FoodItem[], live: boolean) {
    for (const item of items) {
      item.id = createId();
      if(live && item.label?.personal) item.label=null;
      if(live){
        if(item.reference?.weight)item.quantity={...item.reference.weight.original};
        item.reference=null;
        delete item.localFoodMatch;
      }
      if (live && item.label) {
        const nutrients = Object.fromEntries(
          Object.entries(item.label.nutrients).filter(([, fact]) =>
            (!fact?.note.includes("AI候选") && !fact?.note.startsWith("通用营养参考：")) || !["estimate", "unknown"].includes(fact.source),
          ),
        );
        item.label = item.label.entryMode === "package" || Object.keys(nutrients).length
          ? { ...item.label, nutrients }
          : null;
      }
      if (item.recipe) renew(item.recipe.ingredients, live);
      for (const entry of item.history)
        if (entry.recipe) renew(entry.recipe.ingredients, false);
    }
  }
  if (copy.items) renew(copy.items, true);
  copy.date = date;
  validateMeal(copy);
  return copy;
}
