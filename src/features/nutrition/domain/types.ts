export type CoreKey = "energy" | "protein" | "fat" | "carbs" | "fiber";
export type VitaminKey = `vitamin:${string}`;
export type NutrientKey = CoreKey | VitaminKey;
export type Unit = "kcal" | "kJ" | "g" | "mg" | "ug";
export type Source = "manual" | "label" | "estimate" | "unknown";
export type MealType = "breakfast" | "lunch" | "dinner" | "snack";
export interface NutrientFact {
  coverage?: "complete" | "partial";
  energyMethod?: "declared" | "general449" | "mixed";
  label: string;
  value: number | null;
  unit: Unit;
  source: Source;
  note: string;
  history: Array<{ value: number | null; unit: Unit; source: Source }>;
}
export type Nutrients = Record<CoreKey, NutrientFact> &
  Partial<Record<VitaminKey, NutrientFact>>;
export type IntakeBasis =
  | { kind: "consumed" }
  | { kind: "per100g" | "perServing"; amount: number | null };
export interface MealInput {
  /** User fragments whose relation to a specific food is still unresolved. */
  inputNotes?: string[];
  rawText?: string;
  items?: import("./food").FoodItem[];
  name: string;
  date: string;
  mealType: MealType;
  basis: IntakeBasis;
  nutrients: Nutrients;
}
export interface MealRecord {
  id: string;
  input: MealInput;
  consumed: Nutrients;
  createdAt: string;
  updatedAt: string;
  revision: number;
}
export interface NutrientTotal {
  label: string;
  unit: Unit;
  knownTotal: number | null;
  knownMeals: number;
  traces?: number;
  /** Distinguish missing information from trace-only inputs when no numeric total exists. */
  hasUnknown?: boolean;
  missingMeals: number;
  hasEstimate: boolean;
}
export type DaySummary = Partial<Record<NutrientKey, NutrientTotal>>;
export interface Settings {
  dailyEnergyTarget: number | null;
  personal?: import("./recommendations").PersonalSettings;
}
