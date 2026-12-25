import { Fragment, useEffect, useRef, useState } from 'react';
import { Camera, Check, ChevronDown, ImagePlus, ScanLine } from 'lucide-react';
import { ConfirmDialog } from '../../../app/ConfirmDialog';
import { nutrientSpecs, coreKeys, displayUnit } from '../domain/nutrientSpecs';
import type { CoreKey, NutrientKey } from '../domain/types';
import { applyReading, beginScan, readPackage, resetLabel, scanIssue, scanResult, selectColumn,
  type PackageRow, type Reading } from './packageScanDraft';
import './packageScan.css';

type Props = {row: PackageRow; update:(patch:Partial<PackageRow>)=>void};
const label = (k:CoreKey) => k==='energy'?'能量':nutrientSpecs[k].label;

export function PackageScan({row,update}:Props) {
  const {scan}=row, result=scan?.result, column=scan?.column;
  const [phase,setPhase]=useState('');
  const [replace,setReplace]=useState<File|null>(null);
  const [discard,setDiscard]=useState(false);
  const [expanded,setExpanded]=useState(false);
  const [focus,setFocus]=useState<CoreKey|null>(null);
  const [pick,setPick]=useState<Reading|null>(null);
  const camera=useRef<HTMLInputElement>(null), gallery=useRef<HTMLInputElement>(null);
  const active=useRef<AbortController|null>(null);
  const prefix=row.item.id+'-';
  const review=focus && column?.fields[focus];
  function stop(){
    active.current?.abort();
    active.current=null;
  }
  useEffect(()=>stop,[]);
  function closeCell(){setFocus(null);setPick(null);}
  function chooseFile(file?:File) {
    if(!file) return;
    if(row.basis!=='unspecified' || row.amount || row.size || row.servingSize || row.packageSize ||
       Object.values(row.facts.values).some(v=>v.trim()) || Object.keys(scan?.pending??{}).length) {
      setReplace(file);
    } else void start(file);
  }
  async function start(file:File){
    setReplace(null); stop(); closeCell(); setExpanded(false);
    const ctrl=new AbortController();
    active.current=ctrl;
    update(beginScan(row));
    setPhase('正在加载营养表…');
    const {signal}=ctrl;
    const steps=[
      setTimeout(()=>setPhase('正在识别表头和数值…'),3000),
      setTimeout(()=>setPhase('正在核对数值与单位…'),6000),
      setTimeout(()=>{
        stop();
        update(scanResult(row,{image:'',columns:[],error:'识别超时，请重拍或手填。'}));
      },60000)
    ];
    const clear=()=>steps.forEach(clearTimeout);
    signal.addEventListener('abort',clear,{once:true});
    try{
      const data=await readPackage(file,signal);
      if(signal.aborted) return;
      update(scanResult(row,data));
      setExpanded(data.columns.length>1);
    }catch{
      if(!signal.aborted) update(scanResult(row,{image:'',columns:[],error:'未能识别，请换一张清晰的照片或手填。'}));
    }finally{
      clear();
      if(active.current===ctrl) active.current=null;
    }
  }
  function manual(){
    stop();closeCell();setExpanded(false);setDiscard(false);
    update(resetLabel(row));
  }
  function openInput(key:CoreKey){
    closeCell();
    const el=document.getElementById(prefix+'nutrient-'+key);
    const details=el?.closest('details');
    if(details) details.open=true;
    el?.focus();el?.scrollIntoView?.({block:'center'});
  }
  const watching=scan?.loading && active.current;
  const error=result?.error || (scan?.loading && !watching ? '识别已中断，请重新选图。':'');
  const filled=coreKeys.filter(k=>row.facts.values[k]?.trim()).length;
  const unresolved=coreKeys.filter(k=>!row.facts.values[k]?.trim() && (k!=='fiber'||column?.fields[k].choices.length));
  const title=!scan?'识别营养表':watching?phase:error?'请重新拍摄':scan.manual?'按新基准手填':
    !column?'选择一列营养值':filled+' 项已填入';
  return <section className="label-scan" aria-label="营养表识别" id={prefix+'scan'} tabIndex={-1}>
    <input ref={camera} aria-label="拍摄营养表" type="file" accept="image/*" capture="environment" hidden
      onChange={e=>{chooseFile(e.target.files?.[0]);e.target.value='';}}/>
    <input ref={gallery} aria-label="选择营养表照片" type="file" accept="image/*" hidden
      onChange={e=>{chooseFile(e.target.files?.[0]);e.target.value='';}}/>
    <div className="label-scan-head">
      {result?.image ? <button type="button" className="label-thumb" aria-label="对照营养表原图" aria-expanded={expanded}
        onClick={()=>setExpanded(!expanded)}><img alt="" src={result.image}/></button>
        : <ScanLine size={24} aria-hidden="true"/>}
      <div role="status"><strong>{title}</strong>
        <p>{error || (watching?'照片只在本机处理':!scan?'拍清一张表的表头和数值，照片留在本机。':
          scan.manual?'已撤回旧换算，请核对手填值。':!column?'对照表头选择，再核对各项数值。':
          column.label+' · '+(unresolved.length?unresolved.map(label).join('、')+'待核对':'请对照包装核对'))}</p>
      </div>
    </div>
    {watching && <progress aria-label="营养表识别中"/>}
    <div className="scan-actions">
      {!watching && <>
        <button type="button" className={scan?'text-button':'secondary-button'} onClick={()=>camera.current?.click()}>
          <Camera size={17} aria-hidden="true"/>{scan?'重拍':'拍照识别'}</button>
        <button type="button" className="text-button" onClick={()=>gallery.current?.click()}>
          <ImagePlus size={17} aria-hidden="true"/>{scan?'换图':'从相册选择'}</button>
      </>}
      {scan && <button type="button" className="text-button"
        onClick={()=>column || scan.manual ? setDiscard(true) : manual()}>改为手填</button>}
      {result?.image && <button type="button" className="text-button" aria-expanded={expanded}
        onClick={()=>setExpanded(!expanded)}>{expanded?'收起原图':'查看原图'}<ChevronDown size={16} aria-hidden="true"/></button>}
    </div>
    {expanded && result?.image && <img className="scan-source" alt="营养成分表原图" src={result.image}/>}
    {!error && result && result.columns.length>1 && <div className="scan-columns">
      {result.columns.map((c,i)=><button type="button" key={i} aria-pressed={column===c}
        onClick={()=>{if(column!==c){closeCell();setExpanded(false);update(selectColumn(row,c));}}}>
        {i?'右列':'左列'} · {c.label}</button>)}
    </div>}
    {scan && Object.entries(scan.pending).map(([k,v])=><div key={k} className="scan-note">
      <strong>原{nutrientSpecs[k].label} {v.value} {displayUnit(v.unit)} 未计入</strong>
      <div className="scan-actions">
        <button type="button" className="text-button" onClick={()=>update(applyReading(row,k as NutrientKey,v.value,v.unit,'手填'))}>已复核，沿用</button>
        <button type="button" className="text-button" onClick={()=>update(applyReading(row,k as NutrientKey,'',v.unit,'手填'))}>放弃旧值</button>
      </div>
    </div>)}
    {column && scan && <div className="scan-notes">
      {unresolved.map(k=><Fragment key={k}><button type="button" aria-expanded={focus===k} onClick={()=>{
        setPick(null);setFocus(focus===k?null:k);
      }}>{label(k)} · {column.fields[k].choices.length?'待核对':'未读到'}<ChevronDown size={15} aria-hidden="true"/></button>
        {!column.fields[k].choices.length && <button className="scan-fix" type="button"
          aria-label={`自行输入${label(k)}`} onClick={()=>openInput(k)}>自行输入</button>}
      </Fragment>)}
      {focus && review && unresolved.includes(focus) && <div className="scan-note">
        <img className="scan-source" alt={review.crop?label(focus)+'行局部':'营养成分表原图'} src={review.crop||result?.image}/>
        <p>{review.raw && <>原文「{review.raw}」 </>}{review.reason}</p>
        {review.choices.map(ch=><label key={ch.value}>
          <input type="radio" name={prefix+'candidate'} checked={ch===pick} onChange={()=>setPick(ch)}/>
          可能为 {ch.value} {displayUnit(ch.unit)}</label>)}
        {!!review.choices.length && <div className="scan-actions">
          <button type="button" className="secondary-button" disabled={!pick}
            onClick={()=>{if(pick){update(applyReading(row,focus,pick.value,pick.unit,'候选'));closeCell();}}}>确认采用</button>
          <button type="button" className="text-button" onClick={()=>openInput(focus)}>自行输入</button>
        </div>}
      </div>}
    </div>}
    {discard && <ConfirmDialog title="重新手填包装信息？" description="保留食品名称，清除这项食品的照片、营养值、基准和食用量。其他食品不受影响。"
      confirm="清除并手填" cancel="保留原填写" error="" onConfirm={manual} onCancel={()=>setDiscard(false)}/>}
    {replace && <ConfirmDialog title="换用这张营养表？" description="保留食品名称，清除这项食品的原营养值、基准和食用量。其他食品不受影响。"
      confirm="换图并识别" cancel="保留原填写" error="" onConfirm={()=>void start(replace)} onCancel={()=>setReplace(null)}/>}
  </section>;
}

export function ScanConfirmation({row,update}:Props) {
  const issue=scanIssue(row);
  return <div className="scan-confirm">
    {issue && <p>{issue}</p>}
    <label><input id={row.item.id+'-verified'} type="checkbox" disabled={!!issue} checked={!!row.scan?.confirmed}
      onChange={e=>update({scan:{...row.scan!,confirmed:e.target.checked}})}/>
      已核对基准、营养值和食用量{row.scan?.confirmed && <Check size={16} aria-hidden="true"/>}</label>
  </div>;
}
