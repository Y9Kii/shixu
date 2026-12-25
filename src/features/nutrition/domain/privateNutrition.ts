import {convertNet, measuredNet} from "./foodWeight";
import {previewSample, collectNotices, type Sample, type Notice} from "./mainlandEvidence";
import {newFoodItem, type FoodQuantity, type FoodLabel, type FoodItem} from "./food";
import {newFact} from "./defaults";
import {coreKeys} from "./nutrientSpecs";

type State="raw"|"cooked";
type Attributes={state:State;skin:string;method:string};
type Product={brand:string;title:string;pack:string;formula:string};
type Ref=Attributes & {id:string;sample:Sample;product?:Product;notices:Pick<Notice,"category"|"status"|"source">[]};
export type Option=Attributes & {
  ref:string;revision:string;unit:Sample["basis"];product?:Product;version?:string;count?:number;
};
type Ranges=Record<keyof Sample["values"],{count:number;min?:number;max?:number}>;
export type Selection=Attributes & {
  revision?:string;
  ref:string;quantity:{unit:"g"|"ml"|"serving";amount:number};basis?:"gross"|"edible";
  edibleGrams?:number;leftovers?:{state:State;bone:number;other:number};
  batch?:{rawNet:number;cookedNet:number;source:string;version:string;waterOnly:boolean};
};
export type Candidate=Partial<Attributes>&{
  options?:Option[];
  food:string;name:string;basis:string;parent:string|null;ref?:string;conditions?:string;unit?:string;
};
type Request={term:string;selection:Selection};
export type Snapshot={
  hasProducts?:boolean;
  productChoice?:{used:string;product:Product} & ({kind:"estimate";ranges:Ranges}|{kind:"confirmed"});
  request:Request;mode:"CN-mainland"|"synthetic";food:string;name:string;credit:string;
  referenceQuantity:FoodQuantity;source:string;version:string;code:string;conditions:string;
  values:Sample["values"];notices:Notice[];
};
export type Preview={status:"pending"}|{status:"ready";name:string;quantity:FoodQuantity;label:FoodLabel};
export interface NutritionResult {
  mode:Snapshot["mode"]|"builtin";candidates:Candidate[];ambiguous?:boolean;preview?:Preview;
}
// Historical reads check the frozen amount and portion, without reopening today's source file.
export function validPersonalPortion(item:FoodItem){
  const label=item.label;
  if(!label||label.personal===undefined)return true;
  const p=label.personal, s=p?.request?.selection;
  if(!s?.quantity || !p.values || !p.referenceQuantity || !Array.isArray(p.notices) ||
      !["CN-mainland","synthetic"].includes(p.mode) || item.reference || item.recipe || item.localFoodMatch ||
      label.basis.kind!=="consumed" || item.name!==p.name ||
      s.quantity.amount!==item.quantity.amount || s.quantity.unit!==item.quantity.unit ||
      ![p.food,p.request.term,s.ref,p.source,p.version,p.code,p.conditions,p.credit].every(x=>typeof x==="string"&&x.trim()) ||
      !Number.isFinite(p.referenceQuantity.amount) || !(p.referenceQuantity.amount!>0) ||
      !["g","ml","serving"].includes(p.referenceQuantity.unit))return false;
  const fields=[...coreKeys,"sodium"] as const;
  const choice=p.productChoice;
  if(choice){
    if(!s.revision || !choice.used || !choice.product?.title || !choice.product.brand ||
        !choice.product.formula || !choice.product.pack)return false;
    if(choice.kind==="estimate"){
      const count=choice.ranges?.energy?.count;
      if(!s.ref.startsWith("cn:range-") || p.notices.length || !(count>=2) ||
        !fields.every(k=>{
          const r=choice.ranges[k], value=p.values[k];
          if(!r || !Number.isInteger(r.count) || r.count<0 || r.count>count)return false;
          if(r.count<2)return r.min===undefined && r.max===undefined && (r.count>0 || typeof value!=="number");
          return Number.isFinite(r.min)&&Number.isFinite(r.max)&&r.min!>=0&&r.min!<=r.max!&&
            (typeof value!=="number" || (value>=r.min!&&value<=r.max!));
        }) || p.values.energy!==choice.ranges.energy.max)return false;
    }else if(choice.kind!=="confirmed" || s.ref!==choice.used)return false;
  }else if(s.revision)return false;
  if(!fields.every(k=>{
    const v=p.values[k];
    if(v!==null && v!=="trace" && !(typeof v==="number"&&Number.isFinite(v)&&v>=0))return false;
    return k==="sodium" || (label.nutrients[k]?.value??null)===(typeof v==="number"?v:null);
  }))return false;
  if(!p.notices.every(n=>n.code===p.code&&n.version===p.version))return false;
  collectNotices([item],()=>({code:p.code,version:p.version,notices:p.notices}));
  return true;
}
function evidence(ref:Ref){
  const {code,version,conditions}=ref.sample;
  const notices=ref.notices.map(n=>({...n,code,version,conditions}));
  collectNotices([newFoodItem("核对","check")],()=>({code,version,notices}));
  return notices;
}
export function checkSample(ref:Ref){
  evidence(ref);
  const unit=ref.sample.basis==="per100g"?"g":ref.sample.basis==="per100ml"?"ml":"serving";
  if(!previewSample(ref.sample,{unit,amount:unit==="serving"?1:100}))throw Error("样品口径不匹配");
  return true;
}

// A product changes the label, not how the portion was weighed. Only a
// measured water-only batch can link cooked grams to the raw product.
export function productFitsPortion(s:Selection, ref:Attributes){
  if(s.skin!==ref.skin || s.leftovers || s.edibleGrams!==undefined || s.basis==="gross")return false;
  if(!s.batch)return s.state===ref.state && s.method===ref.method;
  return s.batch.waterOnly && s.quantity.unit==="g" && s.state==="cooked" &&
    s.method==="boiledSteamed" && ref.state==="raw" && ref.method==="raw";
}

// The public bundle has the rules only. Receipts capture the confirmed portion, never the source table.
export function privatePreview({mode,credit,info,ref,request,samples}:{
  mode:Snapshot["mode"];credit:string;info:Candidate;ref:Ref;request:Request;samples?:Ref[];
}):Preview{
  const s=request.selection;
  const pending={status:"pending"} as const;
  const {amount,unit}=s.quantity;
  let productChoice:Snapshot["productChoice"];
  if(samples || ref.product){
    if(!s.revision || (samples && s.batch) || !productFitsPortion(s,ref))return pending;
    if(samples){
      if(samples.length<2 || !s.ref.startsWith("cn:range-"))return pending;
      const portions=samples.map(r=>({r,values:previewSample(r.sample,s.quantity)?.values}));
      if(portions.some(({r,values})=>!r.product || typeof values?.energy!=="number" ||
          r.state!==s.state || r.method!==s.method || r.skin!==s.skin))return pending;
      // The server provides unique formulas sorted by stable id. Never mix columns.
      ref=portions.reduce((a,b)=>Number(b.values!.energy)>Number(a.values!.energy)?b:a).r;
      const ranges={} as Ranges;
      for(const k of [...coreKeys,"sodium"] as const){
        const values=portions.map(x=>x.values![k]).filter((v):v is number=>typeof v==="number");
        ranges[k]=values.length<2?{count:values.length}:
          {count:values.length,min:Math.min(...values),max:Math.max(...values)};
      }
      productChoice={kind:"estimate",used:ref.id,product:ref.product!,ranges};
    }else productChoice={kind:"confirmed",used:ref.id,product:ref.product!};
  }
  if(s.skin!==ref.skin || (!samples && ref.id!==s.ref) || (ref.state===s.state && ref.method!==s.method))return pending;
  if(unit!=="g" && (s.edibleGrams!==undefined||s.leftovers||s.batch||s.basis==="gross"))return pending;
  let net=amount;
  if(unit==="g"){
    if(s.edibleGrams!==undefined)net=s.edibleGrams;
    else if(s.basis==="gross" || (!s.basis && info.basis!=="edible")){
      if(!s.leftovers)return pending;
      const result=measuredNet(amount,s.state,s.leftovers);
      if(result===null)return pending;
      net=result;
    }
  }
  if(net>amount||net<=0)return pending;
  if(ref.state!==s.state){
    const b=s.batch;
    if(!b?.waterOnly || unit!=="g" || net>(s.state==="raw"?b.rawNet:b.cookedNet) ||
        (s.state==="raw" ? s.method!=="raw" : s.method==="raw"))return pending;
    const method=s.state==="cooked"?s.method:ref.method;
    const converted=convertNet(net,s.state,ref.state,{...b,method,catalogId:ref.id,waterOnly:true});
    if(!converted)return pending;
    net=converted;
  }
  const referenceQuantity={unit,amount:net};
  const portion=previewSample(ref.sample,referenceQuantity);
  if(!portion)return pending;
  const {source,version,code,conditions}=ref.sample;
  const personal:Snapshot={mode,credit,request,name:info.name,food:info.food,referenceQuantity,
    source,version,code,conditions,values:portion.values,notices:samples?[]:evidence(ref)};
  if(productChoice)personal.productChoice=productChoice;
  else if(info.options?.length)personal.hasProducts=true;
  const label:FoodLabel={basis:{kind:"consumed"},personal,nutrients:{}};
  for(const k of coreKeys){
    const value=portion.values[k];
    if(typeof value==="number")label.nutrients[k]={...newFact(k),value,source:productChoice?.kind==="confirmed"?"label":"estimate",
      note:[mode==="synthetic"?"合成试验":samples?"同类商品估算":productChoice?"已确认商品":"个人库",source,version,code,conditions].join(" · ")};
  }
  return {status:"ready",name:info.name,quantity:s.quantity,label};
}
