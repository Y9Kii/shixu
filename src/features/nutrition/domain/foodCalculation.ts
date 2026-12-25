import { recipeRatio } from "./recipe";
import type { FoodItem } from "./food";
import type {
  IntakeBasis,
  NutrientFact,
  NutrientKey,
  Nutrients,
} from "./types";
import { newMealInput, newFact } from "./defaults";
import { catalogEntryById, foodCatalog } from "./foodCatalog";
import { nutrientSpecs } from "./nutrientSpecs";
import { validateFoodItem, validateFoodItems } from "./foodValidation";
import { isObject, validFact, validNumber } from "./validation";

const mass: Record<string, number> = { g: 1, mg: 0.001, ug: 0.000001 };
function finite(value: number): number {
  if (!Number.isFinite(value) || value < 0)
    throw new Error("换算结果过大，请检查数值与份量。");
  return value;
}
function convert(
  key: string,
  fact: NutrientFact,
  ratio: number | null,
): NutrientFact {
  const unit = nutrientSpecs[key].unit;
  const factor =
    key === "energy"
      ? fact.unit === "kJ"
        ? 1 / 4.184
        : 1
      : mass[fact.unit] / mass[unit];
  return {
    ...fact,
    unit,
    value:
      fact.value === null || ratio === null
        ? null
        : finite(finite(fact.value * factor) * ratio),
    ...(key === "energy"
      ? { energyMethod: fact.energyMethod ?? "declared" }
      : {}),
    history: fact.history.map((h) => ({ ...h })),
  };
}
function grams(item: FoodItem): number | null {
  const { amount, unit } = item.quantity;
  if (amount === null) return null;
  if (unit === "g") return amount;
  if (unit === "ml") return null;
  const size =
    unit === "serving"
      ? item.label?.servingSize
      : unit === "package"
        ? item.label?.packageSize
        : undefined;
  // Label dimensions are authoritative: a volume label is not edible mass.
  if (size) return size.unit === "g" ? finite(amount * size.amount) : null;
  if (
    unit === (item.reference?.gramsPerUnitUnit ?? "piece") &&
    item.reference?.portionConfirmed &&
    item.reference.gramsPerUnit !== null
  )
    return finite(amount * item.reference.gramsPerUnit);
  return null;
}
function milliliters(item: FoodItem): number | null {
  const { amount, unit } = item.quantity;
  if (amount === null) return null;
  if (unit === "ml") return amount;
  const size =
    unit === "serving"
      ? item.label?.servingSize
      : unit === "package"
        ? item.label?.packageSize
        : undefined;
  return size?.unit === "ml" ? finite(amount * size.amount) : null;
}
export function labelRatio(item: FoodItem): number | null {
  if (!item.label) return null;
  const label = item.label;
  if (label.basis.kind === 'unspecified') return null;
  if (label.basis.kind === "consumed") return 1;
  if (label.basis.kind === "per100g") {
    const g = grams(item);
    return g === null ? null : g / 100;
  }
  if (label.basis.kind === "per100ml") {
    const ml = milliliters(item);
    return ml === null ? null : ml / 100;
  }
  const unit = label.basis.kind === "perServing" ? "serving" : "package";
  if (item.quantity.unit === unit) return item.quantity.amount;
  const size = unit === "serving" ? label.servingSize : label.packageSize;
  if (!size) return null;
  const actual = size.unit === "g" ? grams(item) : milliliters(item);
  return actual === null ? null : finite(actual / size.amount);
}
export function calculateFoodItem(item: FoodItem): {
  nutrients: Nutrients;
  warnings: string[];
} {
  validateFoodItem(item);
  const nutrients = item.recipe
    ? calculateFoodMeal(item.recipe.ingredients)
    : newMealInput("").nutrients;
  const warnings: string[] = [];
  if (item.recipe) {
    const ratio = recipeRatio(item.recipe);
    for (const fact of Object.values(nutrients)) {
      if (!fact) continue;
      if (fact.value !== null) fact.value = finite(fact.value * ratio);
      fact.note = [
        fact.note,
        "按录入全部原料与本人份额估算；未调整烹饪损耗或维生素保留。",
      ]
        .filter(Boolean)
        .join("；");
    }
    warnings.push(
      "按输入全部原料估算；油按录入量计入，可修改实际计入量。未调整烹饪损耗或维生素保留。",
    );
  }
  if (item.quantity.amount === 0)
    warnings.push("食用量为零，此项不计入餐食汇总。");
  if (item.attribution === "pending")
    return { nutrients, warnings: ["已知营养需核对归属后才计入。"] };
  const reference = item.reference;
  const entry =
    reference && catalogEntryById(reference.catalogId);
  const weight = entry?.basis.unit === 'ml' ? milliliters(item) : grams(item);
  const description = entry && (foodCatalog.find(candidate => candidate.id === entry.id)?.preparation ?? entry.name);
  if (
    !item.recipe &&
    entry &&
    reference?.preparationConfirmed &&
    reference.portionConfirmed &&
    weight !== null
  ) {
    for (const [key, value] of Object.entries(entry.nutrients)) {
      nutrients[key as NutrientKey] = {
        ...newFact(key as NutrientKey),
        value: finite(value * (weight / 100)),
        source: "estimate",
        coverage: "complete",
        ...(key === "energy" ? { energyMethod: "declared" as const } : {}),
        note: `${entry.source.name} ${entry.source.version}; ${entry.id}; ${description}; ${weight}${entry.basis.unit}可食部` +
          (reference.catalogSnapshot && entry.attributes.state === 'unknown' ? '；生熟未说明' : '') +
          (reference.catalogSnapshot && key === 'fiber' && entry.derivedNutrients?.fiber ? '；structuralZero：单一动物食材纤维结构性零推导，非来源实测；来源原值未知' : ''),
      };
    }
  } else if (entry)
    warnings.push("参考做法与实际可食份量尚未确认，参考营养暂不计入。");
  if (item.label) {
    const ratio = labelRatio(item);
    for (const [key, fact] of Object.entries(item.label.nutrients)) {
      // An AI inference is a fallback, never an override of a usable verified reference.
      if (fact?.source === 'estimate' && fact.note.includes('AI候选') && nutrients[key as NutrientKey]?.value != null) continue;
      if (fact && fact.value !== null && ratio !== null)
        nutrients[key as NutrientKey] = convert(key, fact, ratio);
    }
    if (ratio === null)
      warnings.push("标注基准与食用量缺少对应量或量纲不匹配，暂不能换算。");
    if (item.label.basis.kind === "consumed")
      warnings.push("本次食用标注保持原值；修改数量或做法后请复核。");
  }
  for (const [key, fact] of Object.entries(item.manual)) {
    if (fact && fact.value !== null)
      nutrients[key as NutrientKey] = convert(key, fact, 1);
  }
  if (Object.values(item.manual).some((f) => f?.value !== null))
    warnings.push("手动营养保持原值；修改数量或做法后请复核。");
  if (nutrients.energy.value === null) {
    const macros = [
      ["protein", 4],
      ["fat", 9],
      ["carbs", 4],
    ] as const;
    const known = macros.filter(([key]) => nutrients[key].value !== null);
    if (known.length)
      nutrients.energy = {
        ...newFact("energy"),
        value: finite(
          known.reduce(
            (sum, [key, factor]) =>
              finite(sum + finite(nutrients[key].value! * factor)),
            0,
          ),
        ),
        source: "estimate",
        coverage: "partial",
        energyMethod: "general449",
        note: "仅已知宏量的部分能量贡献，按通用4/9/4 kcal/g计算；不是完整食品热量。",
      };
  }
  return { nutrients, warnings };
}
export function calculateFoodMeal(
  items: FoodItem[],
  overrides: Partial<Nutrients> = {},
  basis: IntakeBasis = { kind: "consumed" },
): Nutrients {
  validateFoodItems(items);
  if (
    !isObject(overrides) ||
    Object.entries(overrides).some(
      ([key, fact]) =>
        !Object.hasOwn(nutrientSpecs, key) || !validFact(fact, key),
    )
  )
    throw new Error("整餐营养覆盖不正确。");
  if (
    !isObject(basis) ||
    typeof basis.kind !== "string" ||
    !["consumed", "per100g", "perServing"].includes(basis.kind) ||
    (basis.kind !== "consumed" &&
      basis.amount !== null &&
      !validNumber(basis.amount))
  )
    throw new Error("整餐标注基准不正确。");
  const rows = items
    .filter((item) => item.quantity.amount !== 0)
    .map((item) => calculateFoodItem(item).nutrients);
  const result = newMealInput("").nutrients;
  const keys = new Set<NutrientKey>([
    ...Object.keys(result),
    ...rows.flatMap((row) => Object.keys(row)),
    ...Object.keys(overrides),
  ] as NutrientKey[]);
  for (const key of keys) {
    const known = rows
      .map((row) => row[key])
      .filter(
        (f): f is NutrientFact => f?.value !== null && f?.value !== undefined,
      );
    result[key] = {
      ...newFact(key),
      value: known.length
        ? known.reduce((total, f) => finite(total + f.value!), 0)
        : null,
      source: known.length
        ? known.some((f) => f.source === "estimate")
          ? "estimate"
          : known.some((f) => f.source === "manual")
            ? "manual"
            : "label"
        : "unknown",
      coverage:
        known.length === rows.length &&
        known.every((f) => f.coverage !== "partial")
          ? "complete"
          : "partial",
      note: known
        .map((f) => f.note)
        .filter(Boolean)
        .join("；"),
    };
    if (key === "energy" && known.length) {
      const methods = new Set(known.map((f) => f.energyMethod ?? "declared"));
      result.energy.energyMethod =
        methods.size === 1 ? [...methods][0] : "mixed";
    }
    const explicit = overrides[key];
    if (explicit && explicit.value !== null) {
      const ratio =
        basis.kind === "consumed"
          ? 1
          : basis.amount === null
            ? null
            : basis.kind === "per100g"
              ? basis.amount / 100
              : basis.amount;
      result[key] = convert(key, explicit, ratio);
    }
  }
  return result;
}
export interface EnergyCoefficients {
  protein: number;
  fat: number;
  carbs: number;
}
export function energyBreakdown(
  nutrients: Nutrients,
  coefficients?: EnergyCoefficients,
) {
  const method = nutrients.energy.energyMethod ?? "declared";
  const factors =
    coefficients ??
    (method === "general449"
      ? { protein: 4, fat: 9, carbs: 4 }
      : { protein: 17, fat: 37, carbs: 17 });
  for (const key of ["protein", "fat", "carbs"] as const)
    if (!validNumber(factors[key])) throw new Error("供能系数不正确。");
  const result = {
    protein: null as number | null,
    fat: null as number | null,
    carbs: null as number | null,
    other: null as number | null,
    complete: false,
    warnings: [] as string[],
  };
  const energy = nutrients.energy;
  if (method === "mixed") {
    result.warnings.push(
      "餐内混合了标注能量和通用4/9/4部分贡献，暂不合并供能比例。",
    );
    return result;
  }
  if (energy.value === null || energy.value === 0) {
    result.warnings.push("总能量未知或为零，无法计算供能比例。");
    return result;
  }
  const useKcal = method === "general449" && !coefficients;
  try {
    const total = finite(
      energy.value *
        (useKcal
          ? energy.unit === "kJ"
            ? 1 / 4.184
            : 1
          : energy.unit === "kJ"
            ? 1
            : 4.184),
    );
    for (const key of ["protein", "fat", "carbs"] as const) {
      const fact = nutrients[key];
      if (fact.value !== null)
        result[key] = finite(
          (finite(fact.value * mass[fact.unit] * factors[key]) / total) * 100,
        );
    }
    result.complete =
      energy.coverage !== "partial" &&
      (["protein", "fat", "carbs"] as const).every(
        (key) =>
          nutrients[key].value !== null &&
          nutrients[key].coverage !== "partial",
      );
    const sum = finite(
      (result.protein ?? 0) + (result.fat ?? 0) + (result.carbs ?? 0),
    );
    result.other = result.complete || sum > 100 ? Math.max(0, 100 - sum) : null;
    if (!result.complete)
      result.warnings.push("宏量或总能量仅部分已知，比例不是完整构成。");
    if (Math.abs(sum - 100) > 0.01)
      result.warnings.push("比例未强制归一；标注可能修约，或含其他供能成分。");
    return result;
  } catch {
    return {
      protein: null,
      fat: null,
      carbs: null,
      other: null,
      complete: false,
      warnings: ["数值过大，供能比例暂不可用；可继续核对或修改原始营养数值。"],
    };
  }
}
