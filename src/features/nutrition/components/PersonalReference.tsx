import { useState } from "react";
import { lookupNutrition, personalTerm } from "../data/apiRepository";
import { usingPersonalNutrition } from "../domain/nutritionMode";
import type { Candidate, NutritionResult, Selection, Snapshot } from "../domain/privateNutrition";
import { parseOptionalNumber } from "../domain/validation";
import { SelectField } from "../../../shared/SelectField";
import { factsDraft, unitNames, type ItemDraft } from "./foodEditorDraft";
import { numberText } from "./DailySummary";

type Props = { row: ItemDraft; change: (patch: Partial<ItemDraft>) => void };
const stateName = { raw: "生", cooked: "熟" };
const skinName: Record<string,string> = { withSkin:"带皮", skinless:"去皮", unknown:"皮未说明", notApplicable:"" };
const basisName: Record<string,string> = { per100g:"每 100 克可食部", per100ml:"每 100 毫升", perServing:"每份" };

function Receipt({snapshot:p}:{snapshot:Snapshot}) {
  const show = (v:number|null|"trace",unit:string) =>
    v===null ? "未知" : v==="trace" ? "微量" : numberText(v)+unit;
  const v=p.values, q=p.referenceQuantity;
  return <div className="helper" role="status">
    <p>{p.mode==="synthetic"?"虚构测试 · ":""}{p.name} · 核算量 {numberText(q.amount!)} {unitNames[q.unit]}</p>
    <p>能量 {show(v.energy," kcal")} · 蛋白质 {show(v.protein," g")} · 脂肪 {show(v.fat," g")} · 碳水 {show(v.carbs," g")} · 纤维 {show(v.fiber," g")} · 钠 {show(v.sodium," mg")}</p>
    <p>致敏信息 {p.notices.map(n=>(n.status==="contains"?"含有":"可能含有")+n.category+"（"+n.source+"）").join("、")||"未知"}</p>
    <p style={{overflowWrap:"anywhere"}}>{p.source} · {p.version} · {p.code} · {p.conditions} · {p.credit}</p>
  </div>;
}

export function PersonalReference({row,change}: Props) {
  if(!usingPersonalNutrition() || row.item.kind!=="food" || row.item.attribution!=="food" ||
    row.recipeDraft || row.packageEditing || row.item.reference || row.manualFacts ||
    Object.keys(row.item.manual).length) return null;
  const p=row.item.label?.personal;
  if(p) return <>
    <Receipt snapshot={p}/>
    <button className="text-button" type="button" onClick={()=>change({
      item:{...row.item,label:null},facts:factsDraft({},"label"),basis:"consumed",
    })}>取消本次参考</button>
  </>;
  if(row.item.label || Object.values(row.facts.values).some(s=>s.trim()))return null;
  // A changed identity or weight discards both the old selection and any in-flight response.
  return <Lookup key={JSON.stringify([row.item.id,row.name,row.amount,row.unit])} row={row} change={change}/>;
}

function Lookup({row,change}:Props) {
  const [result,setResult]=useState<NutritionResult>();
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const [selected,setSelected]=useState("");
  const [term,setTerm]=useState("");
  async function search(){
    setBusy(true);setError("");setResult(undefined);setSelected("");
    try {
      const query=personalTerm(row.name,window.localStorage);
      setTerm(query);
      const r=await lookupNutrition(query);
      if(!r.candidates.length)setError("没有适用样品，可手填或保留待补。");
      else setResult(r);
    } catch {setError("个人库未响应，请核对服务和使用权限。")}
    finally {setBusy(false)}
  }
  const candidate=result?.candidates.find(c=>c.ref===selected);
  return <div>
    <button type="button" className="text-button" disabled={busy||!row.name.trim()} onClick={search}>查询个人库</button>
    {error && <p className="helper" role="status">{error}</p>}
    {result && <>
      {result.mode==="synthetic" && <p className="helper">虚构测试样例，仅供验证。</p>}
      <SelectField label="选择个人库样品" value={selected} onChange={setSelected} options={[
        {value:"",label:"请选择样品和状态"},
        ...result.candidates.map(c=>({
          value:c.ref??c.food,disabled:!c.ref,
          label:[c.name,c.state&&stateName[c.state],skinName[c.skin??""],c.method!=="raw"&&c.method].filter(Boolean).join(" · "),
          description:c.ref?[c.conditions,basisName[c.unit??""],c.ref].join(" · "):"请选择具体部位",
        })),
      ]}/>
      {candidate && <Weigh key={selected} row={row} change={change} term={term} candidate={candidate} result={result}/>}
    </>}
  </div>;
}

function Weigh({row,change,term,candidate:c,result}:Props & {term:string;candidate:Candidate;result:NutritionResult}){
  const [basis,setBasis]=useState(c.basis==="edible"?"edible":"gross");
  const [batch,setBatch]=useState(false);
  const [fields,setFields]=useState<Record<string,string>>({});
  const [preview,setPreview]=useState<NutritionResult["preview"]>();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const gross=c.basis!=="edible";
  const canConvert=row.unit==="g" && c.state==="raw" && !result.candidates.some(other=>
    other.food===c.food && other.state==="cooked" && other.skin===c.skin && other.unit==="per100g");
  function reset(){setPreview(undefined);setError("")}
  function input(k:string,label:string){
    return <label className="field"><span>{label}</span>
      <input inputMode="decimal" value={fields[k]??""} onChange={e=>{
        reset();setFields({...fields,[k]:e.target.value});
      }}/>
    </label>;
  }
  function grams(value:string,zero=false){
    const n=parseOptionalNumber(value);
    if(n===null||(!zero&&n===0))throw Error("请填写有效重量，没有剩余请填 0。");
    return n;
  }
  async function calculate(){
    reset();setBusy(true);
    try {
      const unit=row.unit;
      if(unit!=="g"&&unit!=="ml"&&unit!=="serving")throw Error("请先按样品基准填写克、毫升或份。");
      const state=batch?"cooked":c.state!;
      const selection:Selection={ref:c.ref!,skin:c.skin!,state,method:batch?"boiledSteamed":c.method!,
        quantity:{amount:grams(row.amount),unit}};
      if(gross){
        if(basis==="gross")selection.leftovers={state,bone:grams(fields.bone??"",true),other:grams(fields.other??"",true)};
        selection.basis=basis==="gross"?"gross":"edible";
      }
      if(batch)selection.batch={rawNet:grams(fields.raw??""),cookedNet:grams(fields.cooked??""),
        source:"本人同批净重实测",version:"1",waterOnly:true};
      const response=await lookupNutrition(term,selection);
      if(response.mode!==result.mode || response.preview?.status!=="ready" ||
          !response.candidates.some(updated=>updated.ref===c.ref && updated.food===c.food &&
            updated.state===c.state && updated.skin===c.skin && updated.method===c.method &&
            updated.basis===c.basis && updated.conditions===c.conditions && updated.unit===c.unit))
        throw Error("样品、状态或份量不匹配，请重新核对。");
      setPreview(response.preview);
    } catch(e){setError(e instanceof Error?e.message:"请重新核对。")}
    finally {setBusy(false)}
  }
  return <fieldset disabled={busy}>
    <legend>{batch?"熟重":stateName[c.state!]+"重"} · {basisName[c.unit??""]}</legend>
    {gross && <>
      <SelectField label="称重方式" value={basis} options={[
        {value:"gross",label:c.basis==="shellOn"?"带壳称重":"带骨称重"},
        {value:"edible",label:"已称可食净重"},
      ]} onChange={v=>{reset();setBasis(v)}}/>
      {basis==="gross" && <>
        {input("bone",c.basis==="shellOn"?"同状态壳重（克）":"同状态骨重（克）")}
        {input("other","其他未吃部分（克）")}
      </>}
    </>}
    {canConvert && <label className="helper"><input type="checkbox" checked={batch}
      onChange={e=>{reset();setBatch(e.target.checked)}}/> 本次称熟重，确认同批只加水蒸煮</label>}
    {batch && <>{input("raw","同批生净重（克）")}{input("cooked","同批熟净重（克）")}</>}
    <button type="button" className="text-button" onClick={calculate}>核对本次份量</button>
    {error && <p role="alert" className="helper">{error}</p>}
    {preview?.status==="ready" && <>
      <Receipt snapshot={preview.label.personal!}/>
      <button className="text-button" type="button" onClick={()=>change({
        name:preview.name, basis:"consumed", facts:factsDraft(preview.label.nutrients,"label"),
        item:{...row.item,name:preview.name,quantity:preview.quantity,label:preview.label,reference:null},
      })}>采用本次份量</button>
    </>}
  </fieldset>;
}
