import {convertNet, measuredNet} from "./foodWeight";
import {previewSample, collectNotices, type Sample, type Notice} from "./mainlandEvidence";
import {newFoodItem, type FoodQuantity, type FoodLabel, type FoodItem} from "./food";
import {newFact} from "./defaults";
import {coreKeys} from "./nutrientSpecs";

type State="raw"|"cooked";
type Attributes={state:State;skin:string;method:string};
type Ref=Attributes & {id:string;sample:Sample;notices:Pick<Notice,"category"|"status"|"source">[]};
export type Selection=Attributes & {
  ref:string;quantity:{unit:"g"|"ml"|"serving";amount:number};basis?:"gross"|"edible";
  edibleGrams?:number;leftovers?:{state:State;bone:number;other:number};
  batch?:{rawNet:number;cookedNet:number;source:string;version:string;waterOnly:boolean};
};
export type Candidate=Partial<Attributes>&{
  food:string;name:string;basis:string;parent:string|null;ref?:string;conditions?:string;unit?:string;
};
type Request={term:string;selection:Selection};
export type Snapshot={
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

// The public bundle has the rules only. Receipts capture the confirmed portion, never the source table.
export function privatePreview({mode,credit,info,ref,request}:{
  mode:Snapshot["mode"];credit:string;info:Candidate;ref:Ref;request:Request;
}):Preview{
  const s=request.selection;
  const pending={status:"pending"} as const;
  const {amount,unit}=s.quantity;
  if(s.skin!==ref.skin || ref.id!==s.ref || (ref.state===s.state && ref.method!==s.method))return pending;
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
    source,version,code,conditions,values:portion.values,notices:evidence(ref)};
  const label:FoodLabel={basis:{kind:"consumed"},personal,nutrients:{}};
  for(const k of coreKeys){
    const value=portion.values[k];
    if(typeof value==="number")label.nutrients[k]={...newFact(k),value,source:"estimate",
      note:[mode==="synthetic"?"合成试验":"个人库",source,version,code,conditions].join(" · ")};
  }
  return {status:"ready",name:info.name,quantity:s.quantity,label};
}
