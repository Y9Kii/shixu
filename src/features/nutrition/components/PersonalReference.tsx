import { nutritionUnit } from "./NutritionPresentation";
import { BottomSheet } from "./BottomSheet";
import { useState } from "react";
import { ingredientTerm, lookupNutrition, personalTerm } from "../data/apiRepository";
import { usingPersonalNutrition } from "../domain/nutritionMode";
import { productFitsPortion, type Candidate, type NutritionResult, type Option, type Selection, type Snapshot } from "../domain/privateNutrition";
import { canonical } from "../domain/canonical";
import { parseOptionalNumber } from "../domain/validation";
import { SelectField } from "../../../shared/SelectField";
import { factsDraft, unitNames, type ItemDraft } from "./foodEditorDraft";
import { numberText } from "./DailySummary";

type Props = { row: ItemDraft; change: (patch: Partial<ItemDraft>) => void };
const stateName = { raw: "生", cooked: "熟" };
const skinName: Record<string,string> = { withSkin:"带皮", skinless:"去皮", unknown:"皮未说明", notApplicable:"" };
const basisName: Record<string,string> = { per100g:"每 100 克可食部", per100ml:"每 100 毫升", perServing:"每份" };

export function PersonalEvidence({snapshot:p}:{snapshot:Snapshot}) {
  const {batch, leftovers}=p.request.selection;
  const details=[p.source,p.version,p.code,p.conditions,p.credit,...p.notices.map(n=>n.source)];
  return <div className="helper personal-evidence">
    {p.productChoice && <p>{p.productChoice.kind==="estimate"?"估算参考":"已确认商品"} · {p.productChoice.product.brand} · {p.productChoice.product.title} · {p.productChoice.product.pack}</p>}
    {batch && <p>同批仅加水蒸煮 · 生净重 {numberText(batch.rawNet)} 克 · 熟净重 {numberText(batch.cookedNet)} 克</p>}
    {leftovers && <p>骨或壳 {numberText(leftovers.bone)} 克 · 其他未吃部分 {numberText(leftovers.other)} 克</p>}
    <p>{[...new Set(details.filter(Boolean))].join(" · ")}</p>
  </div>;
}

export function PortionNote({snapshot:p}:{snapshot:Snapshot}) {
  const s=p.request.selection, q=p.referenceQuantity;
  const unit=nutritionUnit(unitNames[q.unit],true);
  const gross=s.leftovers || s.basis==="gross";
  return <p>{s.batch && s.state==="cooked"
    ? `熟重 ${numberText(s.quantity.amount)} 克 · 同批折算生重 ${numberText(q.amount!)} 克`
    : gross
      ? `${stateName[s.state]}重 ${numberText(s.quantity.amount)} 克 · 可食核算量 ${numberText(q.amount!)} 克`
      : `${q.unit==="g"?stateName[s.state]+"重 · ":""}核算量 ${numberText(q.amount!)} ${unit}`}</p>;
}

export function AllergenNote({snapshot:p}:{snapshot:Snapshot}) {
  return <p className="personal-notices">{p.notices.length
    ? [...new Set(p.notices.map(n=>(n.status==="contains"?"含有":"可能含有")+n.category))].join("、")
    : "致敏信息未知，请核对包装"}</p>;
}

function show(v:number|null|"trace",unit:string) {
  return v===null ? "未知" : v==="trace" ? "微量" : numberText(v)+unit;
}
const digits=(n:number)=>Number(n.toFixed(3));

function ProductEnergy({snapshot}:{snapshot:Snapshot}) {
  const value=snapshot.values.energy;
  return <span className="product-kcal">{typeof value==="number"
    ? <><strong>{numberText(value)}</strong> 千卡</>
    : show(value,"")}</span>;
}

function ReceiptDetails({snapshot:p,preview=false}:{snapshot:Snapshot;preview?:boolean}) {
  const v=p.values, choice=p.productChoice;
  const range=choice?.kind==="estimate"?choice.ranges:undefined;
  const names={energy:"能量",protein:"蛋白质",fat:"脂肪",carbs:"碳水",fiber:"纤维",sodium:"钠"};
  return <details><summary>营养明细与食物依据</summary>
      <p>蛋白质 {show(v.protein," g")} · 脂肪 {show(v.fat," g")} · 碳水 {show(v.carbs," g")} · 纤维 {show(v.fiber," g")} · 钠 {show(v.sodium," mg")}</p>
      {range && <p>折合能量范围 {digits(range.energy.min!*4.184)}–{digits(range.energy.max!*4.184)} kJ · {preview?"拟记入":"记入"} {digits(Number(v.energy)*4.184)} kJ</p>}
      {range && (Object.keys(names) as (keyof typeof names)[]).map(k=>{
        const r=range[k];
        return <p key={k}>{names[k]} · {r.count} 款 · {r.count<2?"样本不足":
          digits(r.min!)+"–"+digits(r.max!)+(k==="energy"?" kcal":k==="sodium"?" mg":" g")}</p>;
      })}
      <PersonalEvidence snapshot={p}/>
    </details>;
}

function Receipt({snapshot:p,preview=false}:{snapshot:Snapshot;preview?:boolean}) {
  const v=p.values, choice=p.productChoice;
  const range=choice?.kind==="estimate"?choice.ranges:undefined;
  return <div className="helper personal-receipt" role="status">
    {range ? <>
      <p><strong>{preview?"待确认":"含估算"} · 同类商品 {range.energy.count} 款</strong> · {digits(range.energy.min!)}–{digits(range.energy.max!)} 千卡</p>
      <p>按较高热量{preview?"拟记入":"记入"} {digits(Number(v.energy))} 千卡</p>
    </> : <>
      {choice && <p>{preview?"待确认商品":"已确认商品"} · {choice.product.title} · {choice.product.pack}</p>}
      <p><strong>本次 {show(v.energy," 千卡")}</strong>{!choice && typeof v.energy==="number" && " · 含估算"}</p>
    </>}
    <PortionNote snapshot={p}/>
    <AllergenNote snapshot={p}/>
    <ReceiptDetails snapshot={p} preview={preview}/>
  </div>;
}

export function PersonalReference({row,change,direct=false}: Props & {direct?:boolean}) {
  if(!usingPersonalNutrition() || row.item.kind!=="food" || row.item.attribution!=="food" ||
    row.recipeDraft || row.packageEditing || row.item.reference || row.manualFacts ||
    Object.keys(row.item.manual).length) return null;
  const p=row.item.label?.personal;
  if(p) return <>
    {!direct && <Receipt snapshot={p}/>}
    {(p.productChoice || p.hasProducts) && <Lookup key={JSON.stringify([row.item.id,p.request])} row={row} change={change} direct={direct} replacing/>}
    {!direct && <button className="text-button" type="button" onClick={()=>change({
      item:{...row.item,label:null},facts:factsDraft({},"label"),basis:"consumed",
    })}>取消本次参考</button>}
  </>;
  if(row.item.label || Object.values(row.facts.values).some(s=>s.trim()))return null;
  // A changed identity or weight discards both the old selection and any in-flight response.
  return <Lookup key={JSON.stringify([row.item.id,row.name,row.amount,row.unit])} row={row} change={change} direct={direct}/>;
}

function Lookup({row,change:apply,replacing=false,direct}:Props & {replacing?:boolean;direct:boolean}) {
  const [open,setOpen]=useState(false);
  const [result,setResult]=useState<NutritionResult>();
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const [selected,setSelected]=useState("");
  const [term,setTerm]=useState("");
  function close(){setOpen(false);setResult(undefined);setError("")}
  function change(patch:Partial<ItemDraft>){close();apply(patch)}
  async function search(){
    setOpen(true);setBusy(true);setError("");setResult(undefined);setSelected("");
    try {
      const name=row.item.preparation?.note.includes("AI候选")?ingredientTerm(row.name):row.name;
      const query=replacing?row.name:personalTerm(name,window.localStorage);
      setTerm(query);
      const r=await lookupNutrition(query);
      if(!r.candidates.length)setError("没有适用样品，可直接保存或自愿填写标注。");
      else {
        setResult(r);
        const only=r.candidates[0];
        if(r.candidates.length===1 && only.options)setSelected(only.ref??only.food);
      }
    } catch {setError("个人库未响应，请核对服务和使用权限。")}
    finally {setBusy(false)}
  }
  const candidate=result?.candidates.find(c=>(c.ref??c.food)===selected);
  const compare=direct && replacing && !!candidate?.options;
  const action=replacing?"改选商品":"查营养";
  const content=<div className="personal-lookup">
    {busy && <p role="status">正在查询…</p>}
    {!direct && result && <button type="button" className="text-button" onClick={close}>取消选择</button>}
    {error && <p className="helper" role="status">{error}</p>}
    {result && <>
      {result.mode==="synthetic" && <p className="helper">虚构测试样例，仅供验证。</p>}
      {!(result.candidates.length===1 && candidate?.options) && <SelectField label="选择个人库样品" value={selected} onChange={setSelected} options={[
        {value:"",label:"请选择样品和状态"},
        ...result.candidates.map(c=>({
          value:c.ref??c.food,disabled:!c.ref&&!c.options,
          label:[c.name,c.state&&stateName[c.state],skinName[c.skin??""],c.method!=="raw"&&c.method].filter(Boolean).join(" · "),
          description:c.ref?[c.conditions,basisName[c.unit??""]].join(" · "):"请选择具体部位",
        })),
      ]}/>}
      {candidate?.ref && !replacing
        ? <Weigh key={selected} row={row} change={change} term={term} candidate={candidate} result={result}/>
        : candidate?.options && <ProductPicker key={selected} row={row} change={change}
            term={term} candidate={candidate} replacing={replacing} onCancel={compare?close:undefined}/>}
      {replacing && candidate && !candidate.options && <p className="helper">当前没有可选的商品标签。</p>}
    </>}
  </div>;
  return <>
    <button type="button" className={direct?"text-button personal-action":"text-button"} disabled={busy||!row.name.trim()}
      aria-haspopup={direct?"dialog":undefined} onClick={search}>
      {direct?action:replacing?"改选具体商品":"查询个人库"}
    </button>
    {direct ? <BottomSheet title={action} open={open} closeLabel={compare?"":"取消选择"} onClose={close}>
      {!compare && <p>{row.name} · {row.amount ? row.amount+" "+nutritionUnit(unitNames[row.unit],true) : "份量待补"}</p>}
      {content}
    </BottomSheet> : content}
  </>;
}

function ProductPicker({row,change,term,candidate,replacing,onCancel}:Props & {term:string;candidate:Candidate;replacing:boolean;onCancel?:()=>void}){
  const [picked,setPicked]=useState("");
  const [busy,setBusy]=useState(false);
  const [draft,setDraft]=useState<NutritionResult["preview"]>();
  const [error,setError]=useState("");
  const unit=row.unit;
  const previous=row.item.label?.personal;
  const portion=previous?.request.selection;
  const options=candidate.options!.filter(o=>o.unit===(unit==="g"?"per100g":unit==="ml"?"per100ml":""));
  const products=options.filter(o=>o.product && (!previous ||
    (previous.food===candidate.food && productFitsPortion(previous.request.selection,o))));
  const ranges=options.filter(o=>o.count);
  async function preview(o:Option){
    setDraft(undefined);setError("");setPicked(o.ref);
    setBusy(true);
    try {
      const amount=parseOptionalNumber(row.amount);
      if(!amount||amount<=0||(unit!=="g"&&unit!=="ml")){setError("请先确认用量和单位。");return}
      if(portion && (portion.quantity.amount!==amount || portion.quantity.unit!==unit))throw Error();
      const selection:Selection=portion ? {...portion,ref:o.ref,revision:o.revision} :
        {ref:o.ref,revision:o.revision,state:o.state,method:o.method,skin:o.skin,quantity:{amount,unit}};
      const {preview}=await lookupNutrition(term,selection);
      if(preview?.status!=="ready" || preview.label.personal?.food!==candidate.food ||
          canonical(preview.label.personal.request.selection)!==canonical(selection) ||
          (previous && canonical(preview.label.personal.referenceQuantity)!==canonical(previous.referenceQuantity)))throw Error();
      setDraft(preview);
    }catch{setError("商品或份量已变化，请重新查询并核对。")}
    finally{setBusy(false)}
  }
  const ready=draft?.status==="ready"?draft:undefined;
  const pending=ready?.label.personal;
  function confirm(){
    if(!ready)return;
    change({
      name:ready.name,basis:"consumed",facts:factsDraft(ready.label.nutrients,"label"),
      item:{...row.item,name:ready.name,quantity:ready.quantity,label:ready.label,reference:null},
    });
  }
  const selector=products.length>0 && <SelectField label="选择具体商品" value={products.some(o=>o.ref===picked)?picked:""}
      onChange={v=>{const o=products.find(x=>x.ref===v);if(o)void preview(o);else{setPicked("");setDraft(undefined)}}}
      options={[{value:"",label:"按实际包装选择"},...products.map(o=>({value:o.ref,
        label:o.product!.title,description:[o.product!.brand,o.product!.pack,o.state==="raw"?"原品":"熟制",basisName[o.unit]].join(" · ")}))]}/>;
  const unavailable=!products.length && <p className="helper">{replacing
      ? "没有与本次称重和做法匹配的商品，已保留原参考。请核对食材、状态和单位。"
      : `仅有${[...new Set(candidate.options!.map(o=>basisName[o.unit]))].join("、")}的标签，请核实实际用量与单位。`}</p>;
  if(onCancel && previous){
    const current=previous.productChoice;
    const title=current?.kind==="confirmed"?current.product.title:current?"同类商品估算":"通用参考 · 含估算";
    return <section className="product-compare">
      <PortionNote snapshot={previous}/>
      <div className="product-line">
        <span>当前 · {title}</span>
        <ProductEnergy snapshot={previous}/>
      </div>
      <div className="product-safety">
        {current?.kind==="confirmed" && <span>{current.product.pack}</span>}
        <AllergenNote snapshot={previous}/>
      </div>
      {unavailable}
      {!!products.length && <fieldset disabled={busy}>
        <div className="product-line">
          <div className="product-select">{pending && "待确认 · "}{selector}</div>
          {pending && <ProductEnergy snapshot={pending}/>}
        </div>
        {busy && <p role="status">正在核对商品…</p>}
        {error && <p role="alert">{error}</p>}
        {pending && <>
          <div className="product-safety" role="status">
            <span>{pending.productChoice?.product.pack}</span>
            <AllergenNote snapshot={pending}/>
          </div>
          <ReceiptDetails snapshot={pending} preview/>
        </>}
      </fieldset>}
      <div className="product-actions">
        <button type="button" className="secondary-button" onClick={onCancel}>取消</button>
        {pending && <button type="button" className="primary-button" onClick={confirm}>确认使用</button>}
      </div>
    </section>;
  }
  return <fieldset disabled={busy}>
    <legend>{candidate.name} · 商品标签</legend>
    {unavailable}
    {!replacing && ranges.map(o=><button type="button" key={o.ref} className="text-button" onClick={()=>preview(o)}>
      查看同类商品估算 · {o.count} 款 · {o.method==="raw"?"原品":o.method}</button>)}
    {selector}
    {error && <p role="alert" className="helper">{error}</p>}
    {pending && <>
      <Receipt snapshot={pending} preview/>
      <button type="button" className="primary-button" onClick={confirm}>
        {pending.productChoice?.kind==="estimate"?"确认按估算记入":"确认使用此商品"}
      </button>
    </>}
  </fieldset>;
}

function Weigh({row,change,term,candidate:c,result}:Props & {term:string;candidate:Candidate;result:NutritionResult}){
  const [basis,setBasis]=useState(c.basis==="edible"?"edible":"gross");
  const [batch,setBatch]=useState(false);
  const [fields,setFields]=useState<Record<string,string>>({});
  const [preview,setPreview]=useState<NutritionResult["preview"]>();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const gross=c.basis!=="edible";
  // A single candidate opens automatically. With multiple candidates the user
  // explicitly selected a sample, so respect its preparation for labels too.
  const options=result.candidates.length===1 ? c.options : c.options?.filter(o=>
    o.state===c.state && o.method===c.method && o.skin===c.skin);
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
  return <>
  {!!options?.length && !batch && <ProductPicker row={row} change={change} term={term} candidate={{...c,options}} replacing={false}/>}
  <fieldset disabled={busy}>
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
    {batch && options?.some(o=>o.product && o.state==="raw" && o.unit==="per100g" && o.skin===c.skin) &&
      <p className="helper">先采用本次份量，再改选具体商品。</p>}
    <button type="button" className="text-button" onClick={calculate}>核对本次份量</button>
    {error && <p role="alert" className="helper">{error}</p>}
    {preview?.status==="ready" && <>
      <Receipt snapshot={preview.label.personal!}/>
      <button className="primary-button" type="button" onClick={()=>change({
        name:preview.name, basis:"consumed", facts:factsDraft(preview.label.nutrients,"label"),
        item:{...row.item,name:preview.name,quantity:preview.quantity,label:preview.label,reference:null},
      })}>采用本次份量</button>
    </>}
  </fieldset>
  </>;
}
