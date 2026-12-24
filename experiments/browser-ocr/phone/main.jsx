import React, {useRef, useState, useEffect} from 'react';
import {createId} from '../../../src/shared/createId';
import {createLocalRepository} from '../../../src/features/nutrition/data/localRepository';
import {PackageFoodEditor} from '../../../src/features/nutrition/components/PackageFoodEditor';
import {MealRecordDetails} from '../../../src/features/nutrition/components/MealRecordDetails';
import {displayUnit,mealLabels,nutrientSpecs} from '../../../src/features/nutrition/domain/nutrientSpecs';
import {keys,names,inspect} from './review.mjs';
import {empty,write,bind,edit,prepare} from './draft.js';
import './phone.css';

const repository=createLocalRepository({
  getItem:key=>localStorage.getItem('phone-demo.'+key),
  setItem:(key,v)=>localStorage.setItem('phone-demo.'+key,v)
});
function Totals({facts}) {
  return <dl className="totals">{keys.map(k=><div key={k}><dt>{names[k]}</dt>
    <dd>{facts[k]?.value==null?'未填':Number(facts[k].value.toFixed(2))+' '+displayUnit(facts[k].unit)}</dd>
  </div>)}</dl>;
}

export function PhoneApp({scan,preview}){
  const [draft,setDraft]=useState(empty), [photo,setPhoto]=useState(null);
  const [info,setInfo]=useState(null), [focus,setFocus]=useState(''), [pick,setPick]=useState(null);
  const [phase,setPhase]=useState(''), [message,setMessage]=useState(''), [error,setError]=useState('');
  const [meal,setMeal]=useState('snack'), [checked,setChecked]=useState(false);
  const [history,setHistory]=useState(null), [busy,setBusy]=useState(false);
  const active=useRef(null), held=useRef(null), saving=useRef(false), request=useRef(null);
  const upload=useRef(), camera=useRef();
  const {row,column,pending,origins}=draft;
  function change(next){
    setDraft(next); setChecked(false); setError(''); setPick(null); setFocus('');
  }
  function stop(){
    active.current?.abort(); active.current=null;
    held.current?.close(); held.current=null;
  }
  useEffect(()=>()=>stop(),[]);
  function reset(){
    stop(); setPhase(''); setMessage(''); setInfo(null); setPhoto(null);
    change(empty()); request.current=null; setHistory(null);
  }
  function manual(){
    if(!photo) stop();
    setPhase(''); setInfo(null);
    change(bind(draft,null));
    setMessage('请对照包装手填基准和营养值。');
  }
  async function load(e){
    const file=e.target.files?.[0]; e.target.value='';
    if(!file || saving.current) return;
    reset();
    const ctrl=new AbortController();
    active.current=ctrl;
    const valid=()=>active.current===ctrl;
    setPhase('正在加载照片和本地模型…');
    const timers=[
      setTimeout(()=>valid()&&setPhase('正在识别表头和营养数值…'),3000),
      setTimeout(()=>valid()&&setPhase('正在核对数值与单位…'),6000),
      setTimeout(()=>{
        if(!valid()) return;
        stop(); setPhase(''); setInfo({error:'识别超时，请重拍、换图或手填。'});
      },60000)
    ];
    try{
      const bitmap=await createImageBitmap(file,{imageOrientation:'from-image'});
      if(!valid()){bitmap.close();return;}
      held.current=bitmap;
      const record=await scan(bitmap,ctrl.signal);
      if(!valid())return;
      const view={bitmap,angle:record.rotationDegrees||0,source:record.source};
      const next=inspect(record);
      setPhoto({...view,url:preview(view)}); setInfo(next);
      if(next.columns?.length===1) change(bind(empty(),next.columns[0]));
    }catch{
      if(valid()){
        stop(); setPhase(''); setInfo({error:'未能读取图片或运行本地识别，请换图或手填。'});
      }
    }finally{
      timers.forEach(clearTimeout);
      if(valid()){setPhase('');active.current=null;}
    }
  }
  function choose(col){
    setMessage(column?'已撤回之前的换算，请重新输入实际食用量。':'请核对所选列中的各项读数。');
    change(bind(draft,col));
  }
  function patch(_,p){
    if(p.basis && p.basis!==row.basis) {
      setInfo(null);
      setMessage('已切换到手填基准，旧列和换算已撤回。请重新核对读数与食用量。');
    }
    change(edit(draft,p));
  }
  function jump(key) {
    setPick(null);setFocus('');
    const el=document.getElementById(row.item.id+'-nutrient-'+key);
    const details=el?.closest('details');
    if(details) details.open=true;
    el?.focus(); el?.scrollIntoView({block:'center'});
  }
  async function showHistory(notice=''){
    try{
      const {records}=await repository.load();
      setHistory(records);setMessage(notice);setError('');
    }catch{setError('无法打开本机历史，请检查浏览器存储权限。');}
  }
  const editing=!phase && !info?.error && (!info?.columns || !!column);
  let prepared,reason='';
  if(editing) try{prepared=prepare(draft,meal);}catch(err){reason=err.message;}
  async function save(){
    if(!checked || !prepared || saving.current || !editing)return;
    saving.current=true;setBusy(true);
    try{
      const {input}=prepared, signature=JSON.stringify(input);
      if(request.current?.signature!==signature) request.current={signature,id:createId()};
      const saved=await repository.create(input,request.current.id);
      const {records}=await repository.load();
      const matches=records.filter(r=>r.id===saved.id);
      if(matches.length!==1 || keys.some(k=>matches[0].consumed[k].value!==prepared.consumed[k].value))
        throw Error('回查失败');
      reset();setHistory(records);setMessage('已保存，本机回查一致。');
    }catch{
      setError('未能确认保存结果，草稿已保留。请先查历史，再用原草稿重试。');
    }finally{saving.current=false;setBusy(false);}
  }
  const cell=column?.fields[focus];
  const crop=photo && cell ? preview(photo,cell) : '';
  return <main className="app-frame phone">
    <header><span>食序　/　手机试用</span>
      <button type="button" disabled={busy||!!phase} onClick={()=>{if(history){setHistory(null);setMessage('');}else showHistory();}}>{history?'返回记餐':'本机历史'}</button>
    </header>
    <h1>{history?'本机历史':'包装记餐'}</h1>
    <p className="note">照片仅在本机识别。试用记录仅保存在当前浏览器，与正式记录分开。</p>
    {message && <p role="status">{message}</p>}
    {error && <p role="alert">{error}</p>}
    {history ? <>
      <p>共 {history.length} 笔</p>
      {history.map(r=><article key={r.id}><small>{r.input.date} · {mealLabels[r.input.mealType]}</small>
        <h2>{r.input.name}</h2><Totals facts={r.consumed}/><details><summary>查看包装与食用量</summary>
          <MealRecordDetails record={r}/>
          {r.input.items?.map(item=>item.label && <div key={item.id}>
            <p>包装原值 · {{per100g:'每 100 g',per100ml:'每 100 mL',perServing:'每份',perPackage:'整包'}[item.label.basis.kind]}</p>
            <Totals facts={item.label.nutrients}/>
          </div>)}
        </details></article>)}
    </> : <fieldset disabled={busy} className="flow">
      <section>
        <h2>拍清表头和数值</h2>
        <p className="note">一张照片只保留一张表。换图将重新开始本次填写。</p>
        <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={load}/>
        <input ref={upload} type="file" accept="image/*" hidden onChange={load}/>
        <div className="actions">
          <button className="primary-button" onClick={()=>camera.current.click()}>{photo||info?'重拍':'拍照'}</button>
          <button onClick={()=>upload.current.click()}>{photo||info?'换图':'选照片'}</button>
          {(phase||info) && <button onClick={manual}>改为手填</button>}
        </div>
        {phase && <div role="status"><progress aria-label="识别进度"/>{phase}</div>}
        {info?.error && <p role="alert">{info.error}</p>}
        {photo && <details open={!!info?.error || !!info?.columns && !column}>
          <summary>查看原图</summary><img src={photo.url} alt="当前营养成分表原图"/></details>}
      </section>
      {info?.columns?.length===2 && <section><h2>先选择包装上的一列</h2>
        <div className="actions">{info.columns.map((c,i)=><button key={i} aria-pressed={column===c}
          onClick={()=>column!==c && choose(c)}>{i?'右列':'左列'} · {c.label}</button>)}</div></section>}
      {column && <section className="review"><h2>核对读数 · {column.label}</h2>
        <p className="note">表头原文「{column.raw}」。点开疑点看图，已预填项可在下方一起修改。</p>
        {keys.map(k=>{
          const c=column.fields[k], text=row.facts.values[k], state=text?(origins[k]==='预填'?'已预填':origins[k]==='候选'?'人工确认':'手填'):(c.choices.length||c.raw?'待核对':'缺失');
          return <div key={k}>
            <button className="read" aria-expanded={focus===k} onClick={()=>{setPick(null);setFocus(focus===k?'':k);}}>
              <span>{names[k]}</span><b>{text?text+' '+row.facts.units[k]:k==='fiber'?'可留空':'—'}</b>
              <span className={!text&&k!=='fiber'?'uncertain':''}>{state} {focus===k?'−':'＋'}</span>
            </button>
            {focus===k && <div className="inspect">
              <img src={crop||photo.url} alt={crop?'当前营养行局部':'本次识别的完整原图'}/>
              <p>{c.raw?'原文「'+c.raw+'」':'未取得可靠原文'}　{c.reason}</p>
              {c.choices.map(ch=><label key={ch.value}><input type="radio" name="choice" checked={pick===ch}
                onChange={()=>setPick(ch)}/>可能为 {ch.value} {ch.unit}</label>)}
              <div className="actions">
                {c.choices.length>0 && <button disabled={!pick} onClick={()=>change(write(draft,k,pick.value,pick.unit,'候选'))}>确认采用</button>}
                <button onClick={()=>jump(k)}>自行输入</button>
              </div></div>}
          </div>;
        })}
      </section>}
      {Object.keys(pending).length>0 && <section><h2>上个基准的手填值未计入</h2>
        {Object.entries(pending).map(([k,v])=><div key={k}>{nutrientSpecs[k].label}　{v.value} {v.unit}
          <div className="actions">
            <button onClick={()=>change(write(draft,k,v.value,v.unit,'手填'))}>已复核，沿用</button>
            <button onClick={()=>change(write(draft,k,'',v.unit,'手填'))}>放弃旧值</button>
          </div></div>)}</section>}
      {editing && <>
        <PackageFoodEditor row={row} index={0} changeRow={patch} errorId="" onRemove={reset}/>
        <section>
          <h2>本次摄入</h2>
          <p className="note">请填写实际食用量。能量、蛋白质、脂肪和碳水均需核对，膳食纤维可留空。</p>
          <div className="actions">{Object.entries(mealLabels).map(([k,v])=>
            <button key={k} aria-pressed={meal===k} onClick={()=>{setMeal(k);setChecked(false);}}>{v}</button>)}</div>
          {prepared?<Totals facts={prepared.consumed}/>:<p className="note">{reason}</p>}
          <label className="verify"><input type="checkbox" checked={checked} disabled={!prepared}
            onChange={e=>setChecked(e.target.checked)}/>已核对基准、营养值和实际食用量</label>
          <button className="primary-button save" disabled={!checked||!prepared} onClick={save}>{busy?'正在保存…':'确认保存'}</button>
        </section>
      </>}
    </fieldset>}
  </main>;
}
