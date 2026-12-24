import type { FoodItem, FoodQuantity } from "./food";
import { catalogEntryById, localFoodCatalogSnapshot } from "./foodCatalog";
import { foodForReference, identifyFood, refuse } from "./foodIdentity";
import type { FoodAttributes } from "./localFoodKnowledge";

type State = "raw" | "cooked";
type Skin = FoodAttributes["skin"];
interface Ratio {
  catalogId: string; state: State; skin: Skin; method: string;
  value: number; source: string; version: string;
}
export interface Weighing {
  state: State;
  skin: Skin;
  method: string;
  basis?: "gross" | "edible";
  edibleGrams?: number;
  leftovers?: { state: State; bone: number; other: number };
  ediblePerPiece?: number;
  ratio?: Ratio;
}
export interface WeightSnapshot {
  version: 1;
  name: string;
  original: FoodQuantity;
  input: Weighing;
  basis: "gross" | "edible" | "piece";
  method: "measured" | "net" | "piece" | "difference" | "ratio";
  edibleGrams: number;
  referenceGrams: number;
  ratio?: Ratio;
  estimated: boolean;
}

const positive = (n: number) => Number.isFinite(n) && n > 0;
const text = (s: string) => typeof s === "string" && !!s.trim();
export function needsEdibleWeight(name: string, id: string) {
  const q = identifyFood(name);
  if (q.gross) return true;
  return !q.edible && (q.identity ?? foodForReference(id))?.weighing === "gross";
}

function resolve(name: string, original: FoodQuantity, id: string, input: Weighing): WeightSnapshot | null {
  const entry = catalogEntryById(id);
  const identity = foodForReference(id);
  const query = identifyFood(name);
  const {amount, unit} = original;
  if (!entry || !identity || entry.basis.unit !== "g" || !(amount !== null && positive(amount)) ||
      !["g","piece"].includes(unit) || !text(input.method) ||
      !["raw","cooked"].includes(input.state) ||
      (query.identity ? query.identity.id !== identity.id : ![entry.name,...entry.aliases].includes(name)) ||
      (query.raw && input.state !== "raw") || (query.cooked && input.state !== "cooked") ||
      (query.method && query.method !== input.method) ||
      (query.skinless && input.skin !== "skinless") || (query.withSkin && input.skin !== "withSkin") ||
      (query.gross && query.edible) || (input.basis !== undefined && !["gross","edible"].includes(input.basis)) ||
      (query.edible && input.basis === "gross") || (query.gross && input.basis === "edible")) return null;
  const a = entry.attributes;
  if (a.skin !== input.skin || a.state !== input.state ||
      (a.preparation ?? (a.state === "raw" ? "raw" : "unknown")) !== input.method) return null;
  const basis = unit === "piece" ? "piece" : input.basis ??
    (needsEdibleWeight(name,id) ? "gross" : "edible");
  const ratio = input.ratio;
  if (ratio !== undefined && (!positive(ratio.value) || ratio.value > 1 || !text(ratio.source) ||
    !text(ratio.version) || ratio.catalogId !== id || ratio.method !== input.method ||
    ratio.state !== input.state || ratio.skin !== input.skin)) return null;
  function result(g: number, method: WeightSnapshot["method"], used?: Ratio): WeightSnapshot | null {
    if (!positive(g) || (unit === "g" && g > amount!)) return null;
    return { version: 1, name, original, input, basis, method, edibleGrams:g, referenceGrams:g,
      estimated: !!used, ...(used ? {ratio:used} : {}) };
  }
  if (input.edibleGrams !== undefined) return result(input.edibleGrams,"measured");
  if (unit === "piece") {
    const grams = input.ediblePerPiece ?? entry.portions[0]?.edibleGrams.min;
    if (grams === undefined || !positive(grams)) return null;
    if (input.ediblePerPiece === undefined &&
        entry.portions.some(p=>p.edibleGrams.min !== grams || p.edibleGrams.max !== grams)) return null;
    return result(amount*grams,"piece");
  }
  if (basis === "edible") return result(amount,"net");
  if (input.leftovers !== undefined) {
    const {state,bone,other} = input.leftovers;
    if (state !== input.state || ![bone,other].every(v=>Number.isFinite(v) && v>=0)) return null;
    return result(amount-bone-other,"difference");
  }
  if (ratio) return result(amount*ratio.value,"ratio",ratio);
  if (id !== refuse.id || input.state !== "raw" || input.skin !== "withSkin" || input.method !== "raw") return null;
  return result(amount*refuse.ratio,"ratio",{catalogId:id,state:"raw",skin:"withSkin",method:"raw",
    value:refuse.ratio,source:refuse.evidence,version:refuse.version});
}

// Materialize edible reference grams in the existing v1 fields. Older readers
// therefore reproduce consumed without knowing the additional evidence.
export function weighFood(item: FoodItem, catalogId: string, input: Weighing) {
  if (item.recipe || item.kind !== "food" || item.label || item.reference?.weight)
    return {status:"pending" as const, reason:"保留原配方或标注，请核对实际食用量。"};
  const weight = resolve(item.name,item.quantity,catalogId,input);
  if (!weight) return {status:"pending" as const, reason:"请核对部位、皮、生熟和可食重量。"};
  const draft = structuredClone(item);
  delete draft.localFoodMatch;
  draft.quantity = {amount:weight.referenceGrams,unit:"g"};
  draft.reference = {catalogId, catalogSnapshot:localFoodCatalogSnapshot.version, matchMethod:"manual",
    preparationConfirmed:true,portionConfirmed:true,gramsPerUnit:null,weight:structuredClone(weight)};
  return {status:"ready" as const,item:draft};
}

export function validWeight(item: FoodItem): boolean {
  const ref = item.reference;
  if (!ref || ref.weight === undefined) return true;
  const w = ref.weight;
  if (!w || w.version !== 1 || !w.input || !w.original || w.name !== item.name ||
      item.quantity.unit !== "g" || item.quantity.amount !== w.referenceGrams ||
      item.recipe || item.kind !== "food" || !ref.preparationConfirmed || !ref.portionConfirmed ||
      ref.gramsPerUnit !== null || ref.catalogSnapshot !== localFoodCatalogSnapshot.version) return false;
  const actual = resolve(item.name,w.original,ref.catalogId,w.input);
  return !!actual && actual.method===w.method && actual.basis===w.basis &&
    actual.edibleGrams===w.edibleGrams && actual.referenceGrams===w.referenceGrams &&
    actual.estimated===w.estimated && actual.ratio?.source===w.ratio?.source &&
    actual.ratio?.value===w.ratio?.value && actual.ratio?.version===w.ratio?.version;
}
