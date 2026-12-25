import type { FoodItem } from "./food";
import { labelRatio } from "./foodCalculation";
import type { CoreKey, MealInput, NutrientFact, NutrientTotal } from "./types";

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

function valueNote(partial: boolean, traces: number, estimated: boolean) {
  return [
    partial && "已知小计",
    traces > 0 && "另含微量",
    estimated && "含估算",
  ].filter(Boolean).join(" · ");
}

export function factNote(fact: NutrientFact, traces = 0, hasMissing = false) {
  if (fact.value == null) return traces && hasMissing ? "另有缺项" : "";
  return valueNote(fact.coverage === "partial", traces, fact.source === "estimate");
}

export function dailyNote(total?: NutrientTotal, sharedCoverage = false) {
  if (total?.knownTotal == null) return total?.traces && total.hasUnknown ? "另有缺项" : "";
  return valueNote(!sharedCoverage && total.missingMeals > 0, total.traces ?? 0, total.hasEstimate);
}
