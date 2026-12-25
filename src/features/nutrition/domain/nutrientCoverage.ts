import type { FoodItem } from "./food";
import { labelRatio } from "./foodCalculation";
import type { CoreKey, MealInput, NutrientFact } from "./types";

export type Portions = Pick<MealInput, "items"> & { nutrients?: Partial<MealInput["nutrients"]> };

// Read only frozen inputs. Never consult the current catalog or change consumed
// (older backups verify its exact serialized value against the original input).
export function coverageDetails(input: Portions, key: CoreKey) {
  let traces = 0, missing = 0, countable = true;
  function visit(item: FoodItem) {
    if (item.quantity.amount === 0) return;
    if (item.attribution === "pending") { missing++; return; }
    if (item.manual[key]?.value != null) return;
    const label = item.label;
    if (label?.nutrients[key]?.value != null && labelRatio(item) !== null) return;
    if (label?.personal?.values[key] === "trace") { traces++; return; }
    if (item.recipe) item.recipe.ingredients.forEach(visit);
    else if (item.reference || key === "energy") countable = false;
    else missing++;
  }
  if (input.nutrients?.[key]?.value == null) input.items?.forEach(visit);
  return { traces, missing: countable ? missing : undefined };
}

export function factNote(fact: NutrientFact, traces = 0) {
  return [
    fact.value != null && fact.coverage === "partial" && "已知小计",
    fact.value != null && traces > 0 && "另含微量",
    fact.value != null && fact.source === "estimate" && "含估算",
  ].filter(Boolean).join(" · ");
}
