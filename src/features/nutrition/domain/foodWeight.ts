import {archivedId} from "./archived";
import type { FoodItem, FoodQuantity } from "./food";
import { catalogEntryById, localFoodCatalogSnapshot } from "./foodCatalog";
import { foodForReference, identifyFood, preparationOf } from "./foodIdentity";
import type { FoodAttributes } from "./localFoodKnowledge";

import { canonical } from "./canonical";
import { rangeForCandidates, type NutritionRange } from "./nutritionRange";

type State = "raw" | "cooked";
type Skin = FoodAttributes["skin"];
interface Ratio {
  catalogId: string; state: State; skin: Skin; method: string;
  value: number; source: string; version: string;
}
// Both observations must belong to this same batch and edible basis.
// Losses or added ingredients require the recipe path instead of a water-only yield.
export interface Batch {
  rawNet: number; cookedNet: number; catalogId: string; method: string;
  source: string; version: string; waterOnly: true;
}
export function convertNet(g: number, from: State, to: State, batch: Batch): number | null {
  if (!["raw","cooked"].includes(from) || !["raw","cooked"].includes(to) ||
      !positive(g) || !positive(batch.rawNet) || !positive(batch.cookedNet) ||
      batch.waterOnly !== true || !text(batch.source) || !text(batch.version) ||
      !text(batch.method) || !text(batch.catalogId)) return null;
  const yieldRatio = batch.cookedNet / batch.rawNet;
  const result = from === to ? g : from === "raw" ? g * yieldRatio : g / yieldRatio;
  return positive(yieldRatio) && positive(result) ? result : null;
}

// A conservative estimate picks one coherent sample; it never composes a row
// out of maxima from different samples.
function upperSample(ids: readonly string[], input: Weighing) {
  const entries = ids.map(catalogEntryById);
  const first = entries[0];
  const identity = first && foodForReference(first.id);
  if (!first || !identity || new Set(ids).size !== ids.length || ids.length < 2 ||
      input.batch || input.ratio || input.leftovers || input.basis === "gross" ||
      identity.weighing !== "edible" || input.state !== first.attributes.state ||
      input.skin !== first.attributes.skin ||
      entries.some(e => !e || e.basis.unit !== "g" || e.attributes.edibleBasis !== "edible" ||
        foodForReference(e.id) !== identity || canonical(e.attributes)!==canonical(first.attributes))) return null;
  return entries.filter(e => e !== undefined).sort((a,b)=>b.nutrients.energy-a.nutrients.energy ||
    (a.id < b.id ? -1 : 1));
}
export function estimateUpper(item: FoodItem, ids: string[], input: Weighing) {
  const samples = upperSample(ids,input);
  if (!samples || item.quantity.unit !== "g" || item.reference || item.label ||
    Object.values(item.manual).some(f=>f?.value != null))
    return {status:"pending" as const,reason:"优先核对实测数据或补充同条件参考。"};
  return weighFood(item,samples[0].id,{...input, alternatives:ids});
}

export interface Weighing {
  batch?: Batch;
  alternatives?: string[];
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
  yieldRatio?: number;
  range?: NutritionRange;
}

const positive = (n: number) => Number.isFinite(n) && n > 0;
const text = (s: string) => typeof s === "string" && !!s.trim();
export function measuredNet(amount:number,state:State,leftovers:NonNullable<Weighing["leftovers"]>){
  const {bone,other}=leftovers;
  if(leftovers.state!==state || ![bone,other].every(v=>Number.isFinite(v) && v>=0))return null;
  const net=amount-bone-other;
  return positive(net)?net:null;
}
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
  const rice = identity?.id === "rice" || identity?.id === "rice-meal";
  const riceBatch = rice && input.batch && (query.identity?.id === "rice" || query.identity?.id === "rice-meal");
  if (!entry || !identity || entry.basis.unit !== "g" || !(amount !== null && positive(amount)) ||
      !["g","piece"].includes(unit) || !text(input.method) ||
      !["raw","cooked"].includes(input.state) ||
      (query.identity ? !riceBatch && query.identity.id !== identity.id : ![entry.name,...entry.aliases].includes(name)) ||
      (query.raw && input.state !== "raw") || (query.cooked && input.state !== "cooked") ||
      (query.method && query.method !== input.method) ||
      (query.skinless && input.skin !== "skinless") || (query.withSkin && input.skin !== "withSkin") ||
      (query.gross && query.edible) || (input.basis !== undefined && !["gross","edible"].includes(input.basis)) ||
      (query.edible && input.basis === "gross") || (query.gross && input.basis === "edible")) return null;
  const a = entry.attributes;
  const target = a.state;
  if (target === "unknown" || a.skin !== input.skin ||
      (query.identity?.id === "rice-meal" && input.state !== "cooked")) return null;
  const direct = target === input.state;
  const batch = input.batch;
  if (direct) {
    const method = a.state === "raw" ? "raw" : preparationOf(id,a.preparation);
    if (method !== input.method) return null;
  } else if (!batch || batch.catalogId !== id || batch.method !== input.method ||
      batch.method === "raw" || batch.method === "unknown" ||
      (target === "cooked" && batch.method !== preparationOf(id,a.preparation))) return null;
  const samples = input.alternatives && upperSample(input.alternatives,input);
  if (input.alternatives && (!samples || samples[0].id !== id || unit !== "g")) return null;
  const basis = unit === "piece" ? "piece" : input.basis ??
    (needsEdibleWeight(name,id) ? "gross" : "edible");
  const ratio = input.ratio;
  if (ratio !== undefined && (!positive(ratio.value) || ratio.value > 1 || !text(ratio.source) ||
    !text(ratio.version) || ratio.catalogId !== id || ratio.method !== input.method ||
    ratio.state !== input.state || ratio.skin !== input.skin)) return null;
  function result(g: number, method: WeightSnapshot["method"], used?: Ratio): WeightSnapshot | null {
    if (!positive(g) || (unit === "g" && g > amount!)) return null;
    const referenceGrams = direct ? g : convertNet(g,input.state,target as State,batch!);
    if (!referenceGrams || (!direct && g > (input.state==="raw" ? batch!.rawNet : batch!.cookedNet))) return null;
    const range = samples && rangeForCandidates(samples,{amount:g,unit:"g",basis:"edible"});
    return { version: 1, name, original, input, basis, method, edibleGrams:g, referenceGrams,
      estimated: !!used || !!range, ...(used ? {ratio:used} : {}),
      ...(!direct ? {yieldRatio:batch!.cookedNet/batch!.rawNet} : {}), ...(range ? {range} : {}) };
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
    const net=measuredNet(amount,input.state,input.leftovers);
    return net===null?null:result(net,"difference");
  }
  if (ratio) return result(amount*ratio.value,"ratio",ratio);
  return null;
}

// Materialize edible reference grams in the existing v1 fields. Older readers
// therefore reproduce consumed without knowing the additional evidence.
export function weighFood(item: FoodItem, catalogId: string, input: Weighing) {
  if (item.recipe || item.kind !== "food" || item.label || item.reference?.weight ||
      (item.reference?.matchMethod === "manual" && item.reference.catalogId !== catalogId))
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
      ref.gramsPerUnit !== null) return false;
  if (archivedId(ref.catalogId)) {
    const n=w.original.amount, m=w.input;
    if(!ref.catalogSnapshot || n===null || !positive(n) || !positive(w.edibleGrams) ||
       !positive(w.referenceGrams) || !["raw","cooked"].includes(m.state) ||
       !["g","piece"].includes(w.original.unit) || !text(m.method))return false;
    let net:number|null;
    switch(w.method) {
      case "net": net=n;break;
      case "difference": net=m.leftovers?measuredNet(n,m.state,m.leftovers):null;break;
      case "measured": net=m.edibleGrams??null;break;
      case "ratio":
        if(!w.ratio || w.ratio.catalogId!==ref.catalogId || w.ratio.value>1 ||
           w.ratio.method!==m.method || w.ratio.state!==m.state || w.ratio.skin!==m.skin ||
           !text(w.ratio.source)||!text(w.ratio.version))return false;
        net=n*w.ratio.value;break;
      case "piece":
        if(w.original.unit!=="piece")return false;
        net=m.ediblePerPiece===undefined?w.edibleGrams:m.ediblePerPiece*n;break;
      default:return false;
    }
    if(net===null || Math.abs(net-w.edibleGrams)>1e-10 || (w.original.unit==="g" && net>n))return false;
    net=w.edibleGrams;
    if(w.yieldRatio===undefined)return net===w.referenceGrams;
    const b=m.batch;
    return !!b && b.catalogId===ref.catalogId && b.cookedNet/b.rawNet===w.yieldRatio &&
      convertNet(net,m.state,m.state==="raw"?"cooked":"raw",b)===w.referenceGrams;
  }
  if(ref.catalogSnapshot!==localFoodCatalogSnapshot.version)return false;
  const actual = resolve(item.name,w.original,ref.catalogId,w.input);
  return !!actual && canonical(actual) === canonical(w);
}
