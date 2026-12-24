import type { PersonalFoodTemplate } from "../data/PersonalFoodRepository";
import type { MealInput, MealRecord, MealType } from "./types";
import type { FoodItem, FoodQuantity } from "./food";
import { catalogEntryById } from "./foodCatalog";
import { foodForReference, identifyFood } from "./foodIdentity";
import { canonical } from "./canonical";
import { windowDates } from "./mealWindow";

export interface FrequentFood {
  mealType: MealType;
  catalogId?: string;
  templateId?: string;
  name: string;
  count: number;
  lastDate: string;
  portion: FoodQuantity | null;
  basis: string;
  // Reopen the confirmed meal supplying the modal portion, not the latest by accident.
  example: { id: string; date: string; revision: number };
  reference?: { name:string; cut:string; code:string; source:string; version:string; url:string };
}
type Identity = Pick<FrequentFood,"catalogId"|"templateId"|"name"|"basis"|"portion"> & {key:string};

// Earlier copies renewed item IDs and did not store their template ID. Accept
// a unique template only when its label, brand/name, sizes and facts still agree.
function templateSignature(input: MealInput) {
  return canonical({name:input.name, basis:input.basis.kind, facts:input.nutrients,
    items:input.items?.map(i=>({name:i.name,unit:i.quantity.unit,label:i.label,manual:i.manual,
      catalog:i.reference?.catalogId,preparation:i.preparation,recipe:i.recipe && i.recipe.ingredients.map(
        child=>({name:child.name,quantity:child.quantity,label:child.label,manual:child.manual,
          preparation:child.preparation,reference:child.reference}))})) ?? []});
}
function catalogIdentity(item:FoodItem): Identity | null {
  const ref=item.reference;
  if (!ref || !ref.preparationConfirmed || !ref.portionConfirmed || item.kind!=="food" ||
      item.attribution!=="food" || item.recipe || item.label || Object.keys(item.manual).length) return null;
  const entry=catalogEntryById(ref.catalogId);
  if (!entry) return null;
  const w=ref.weight;
  const portion=w?.original ?? item.quantity;
  const query=identifyFood(item.name);
  const family=foodForReference(entry.id);
  if (query.identity && family && query.identity!==family &&
      !(w?.yieldRatio && [query.identity.id,family.id].every(x=>x==="rice" || x==="rice-meal"))) return null;
  if (!w && (query.gross || (family?.weighing==="gross" && !query.edible && portion.unit==="g"))) return null;
  const basis=w?.basis ?? (portion.unit==="g" ? "edible" : portion.unit);
  const name=family && query.identity===family ? family.name : item.name;
  const key=canonical(["catalog",entry.id,name,ref.catalogSnapshot??null,
    w?.input.state??entry.attributes.state,w?.input.skin??entry.attributes.skin,
    w?.input.method??item.preparation?.method??entry.attributes.preparation??null,basis,portion.unit,
    ref.gramsPerUnit,w?.input.ediblePerPiece??null,w?.input.batch?.method??null]);
  return {key,name,catalogId:entry.id,basis,portion};
}
function templateIdentity(template:PersonalFoodTemplate,input:MealInput):Identity {
  const one=input.items?.length===1 ? input.items[0] : undefined;
  const portion=one ? one.reference?.weight?.original ?? one.quantity :
    input.items?.length || input.basis.kind==="consumed" ? null :
      {unit:input.basis.kind==="per100g" ? "g" as const : "serving" as const,amount:input.basis.amount};
  const basis=one?.reference?.weight?.basis ?? one?.label?.basis.kind ?? input.basis.kind;
  return {key:canonical(["template",template.id,basis,portion?.unit??null]),
    templateId:template.id,name:template.name,basis,portion};
}
interface Vote { record:MealRecord; amount:number|null }
function compare(a:string,b:string) {return a<b ? -1 : a>b ? 1 : 0;}
function recent(a:Vote,b:Vote) {
  return compare(b.record.input.date,a.record.input.date) || compare(b.record.createdAt,a.record.createdAt) ||
    compare(a.record.id,b.record.id);
}

export function frequentFoods(records:MealRecord[],templates:PersonalFoodTemplate[],end:string):FrequentFood[] {
  const start=windowDates(end,30)[0];
  const known=new Map<string,PersonalFoodTemplate|null>();
  for (const template of templates) {
    const key=templateSignature(template.input);
    known.set(key,known.has(key)?null:template);
  }
  const groups=new Map<string,{food:Identity;votes:Map<string,Vote>}>();
  for (const record of records) {
    const input=record.input;
    if (input.date<start || input.date>end) continue;
    const template=templates.length ? known.get(templateSignature(input)) : null;
    const identities=(input.items??[]).map(catalogIdentity).filter(f=>f!==null);
    if(template && !identities.length) identities.push(templateIdentity(template,input));
    for (const food of identities) {
      const amount=food.portion?.amount??null;
      if(amount===0) continue;
      const key=input.mealType+food.key;
      if(!groups.has(key)) groups.set(key,{food,votes:new Map()});
      const votes=groups.get(key)!.votes;
      const previous=votes.get(record.id);
      // One vote per meal; two known portions of one food in it add together.
      const total=previous ? amount===null || previous.amount===null ? null : previous.amount+amount : amount;
      votes.set(record.id,{record,amount:total!==null && Number.isFinite(total)?total:null});
    }
  }
  const candidates: (FrequentFood & {key:string})[]=[];
  for (const {food,votes} of groups.values()) {
    if (votes.size<3) continue;
    const ordered=Array.from(votes.values()).sort(recent);
    const counts=new Map<number,number>();
    for(const {amount} of ordered) if(amount!==null) counts.set(amount,(counts.get(amount)??0)+1);
    const mode=ordered.reduce((best,vote)=>
      (counts.get(vote.amount!)??0)>(counts.get(best.amount!)??0)?vote:best);
    const {id,input,revision}=mode.record;
    candidates.push({...food,mealType:input.mealType,count:votes.size,lastDate:ordered[0].record.input.date,
      portion:food.portion && mode.amount!==null ? {amount:mode.amount,unit:food.portion.unit} : null,
      example:{id,date:input.date,revision}});
  }
  candidates.sort((a,b)=>b.count-a.count || compare(b.lastDate,a.lastDate) ||
    compare(a.catalogId??a.templateId!,b.catalogId??b.templateId!) || compare(a.key,b.key));
  return (["breakfast","lunch","dinner","snack"] as const).flatMap(type=>
    candidates.filter(c=>c.mealType===type).slice(0,5).map(({key:_,...candidate})=>candidate));
}
