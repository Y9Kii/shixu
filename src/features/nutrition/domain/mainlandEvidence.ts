// Shared calculations for a single verified sample. Never infer allergens.
import {newFoodItem, type FoodQuantity, type FoodItem} from "./food";
import {newFact} from "./defaults";
import {calculateFoodItem, labelRatio} from "./foodCalculation";
import {coreKeys} from "./nutrientSpecs";
import type {CoreKey} from "./types";

export type Evidence={source:string;version:string;code:string;conditions:string};
function checkEvidence(value:Evidence){
  if(![value.source,value.version,value.code,value.conditions].every(v=>typeof v==="string"&&v.trim()))
    throw Error("缺少证据来源、版本、文本编号或适用条件");
}
type Value=number|"trace"|null;
type Field=CoreKey|"sodium";
export type Sample=Evidence & {
  basis:"per100g"|"per100ml"|"perServing";
  energyUnit:"kJ"|"kcal";
  // Grams for macros and fibre, milligrams for sodium. One declared energy only.
  values:Record<Field,Value>;
};
const fields:Field[]=[...coreKeys,"sodium"];

export function previewSample(sample:Sample,quantity:FoodQuantity){
  checkEvidence(sample);
  if(!["kJ","kcal"].includes(sample.energyUnit)||!["per100g","per100ml","perServing"].includes(sample.basis))
    throw Error("计量基准无效");
  const item=newFoodItem("核对","sample");
  item.quantity={...quantity};
  item.label={basis:{kind:sample.basis},nutrients:{}};
  for(const key of fields){
    const value=sample.values[key];
    if(value===null||value==="trace") continue;
    if(!Number.isFinite(value)||value<0) throw Error("无效营养数值");
    if(key==="sodium")continue;
    const fact=newFact(key);
    item.label.nutrients[key]={...fact,source:"label",value,
      unit:key==="energy"?sample.energyUnit:fact.unit};
  }
  if(quantity.amount===null||!Number.isFinite(quantity.amount)||quantity.amount<0)return null;
  const ratio=labelRatio(item);
  if(ratio===null)return null;
  const facts=calculateFoodItem(item).nutrients;
  const values={...sample.values};
  for(const key of fields){
    const v=values[key];
    if(typeof v==="number"){
      const result=key==="sodium"?v*ratio:facts[key].value;
      if(result==null||!Number.isFinite(result)) throw Error("营养结果无效");
      values[key]=result;
    }
  }
  return {sample:structuredClone(sample),quantity:{...quantity},values,energyUnit:"kcal" as const};
}
export function subtotal(rows:NonNullable<ReturnType<typeof previewSample>>[],key:Field){
  let knownTotal:number|null=null, missing=0, traces=0;
  for(const {values} of rows){
    const v=values[key];
    if(v===null)missing++;
    else if(v==="trace")traces++;
    else {
      knownTotal=(knownTotal??0)+v;
      if(!Number.isFinite(knownTotal))throw Error("合计超限");
    }
  }
  return {knownTotal,missing,traces,complete:rows.length>0&&missing+traces===0};
}

export const categories=["含麸质谷物","甲壳纲动物","鱼","蛋","花生","大豆","乳","坚果"] as const;
type Category=typeof categories[number];
export type Notice=Evidence & {category:Category;status:"contains"|"possible"};
export function collectPersonalNotices(items:FoodItem[]){
  return collectNotices(items,item=>item.label?.personal);
}
// Keyed by the explicitly confirmed ingredient or exact product version, never display name.
type Link={code:string;version:string;notices:Notice[]};
type Result={itemId:string;notice:Notice|null};
export function collectNotices(items:FoodItem[],resolve:(item:FoodItem)=>Link|undefined):Result[]{
  const results:Result[]=[];
  for(const item of items){
    const link=resolve(item);
    const matches=link?.notices.filter(n=>n.code===link.code&&n.version===link.version)??[];
    for(const notice of matches){
      checkEvidence(notice);
      if(!categories.includes(notice.category)||!["contains","possible"].includes(notice.status))
        throw Error("致敏证据分类无效");
      results.push({itemId:item.id,notice});
    }
    if(item.recipe?.ingredients.length)results.push(...collectNotices(item.recipe.ingredients,resolve));
    else if(!matches.length)results.push({itemId:item.id,notice:null});
  }
  return results;
}
