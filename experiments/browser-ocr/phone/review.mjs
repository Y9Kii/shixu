import { reviewUnitToken } from '../unit-review.mjs';

export const names = {energy: '能量', protein: '蛋白质', fat: '脂肪', carbs: '碳水', fiber: '膳食纤维'};
export const keys = Object.keys(names);
export const required = keys.slice(0,4);
const number = v => typeof v === 'string' && /^\d+(\.\d+)?$/.test(v) && Number.isFinite(Number(v));
const clean = v => String(v ?? '').normalize('NFKC').replace(/\s/g, '');
function unit(key, text) {
  if (key === 'energy') return /^(千焦|kj)$/i.test(text) ? 'kJ' : /^(千卡|kcal)$/i.test(text) ? 'kcal' : null;
  return /^(克|g)$/i.test(text) ? 'g' : null;
}
export function bounds(box) {
  if (box?.poly?.length !== 4 || !box.poly.every(p => p.length===2 && p.every(Number.isFinite))) return null;
  const x = box.poly.map(p=>p[0]), y = box.poly.map(p=>p[1]);
  const l = Math.min(...x), r = Math.max(...x), t = Math.min(...y), b = Math.max(...y);
  return l < r && t < b ? {l,r,t,b,cx:(l+r)/2,cy:(t+b)/2} : null;
}
function basis(b) {
  const sizeUnit = /^(ml|毫升)$/i.test(b?.unit) ? 'ml' : /^(g|克)$/i.test(b?.unit) ? 'g' : null;
  if (!sizeUnit || !number(b.amount) || Number(b.amount)<=0 || !b.raw) return null;
  if (b.kind === 'perServing') return {kind:b.kind, size:b.amount, sizeUnit, label:'每份 '+b.amount+' '+sizeUnit};
  if (b.kind !== 'per100'+sizeUnit || Number(b.amount)!==100) return null;
  return {kind:b.kind, size:'', sizeUnit, label:sizeUnit==='ml'?'每 100 mL':'每 100 g'};
}

// Only a uniquely located, bare number on a named gram row is eligible.
// Two independently bound gram peers supply the column and unit evidence.
function ambiguousGram(row, rows, header) {
  const e = row.evidence, label = bounds(e?.labelBox);
  if (!label || row.fieldId==='energy' || !row.name || clean(e.labelBox.text)!==row.name ||
      !['no-compatible-value','unknown-unit'].includes(e.reason) || e.columnConflict) return;
  const peers = rows.filter(r=>r!==row && !r.warning && number(r.value) &&
    unit(r.fieldId,r.unit)==='g').map(r=>bounds(r.evidence?.selectedValueBox)).filter(Boolean);
  if (peers.length<2 || peers.some(p=>header && (p.cx<header.l || p.cx>header.r))) return;
  const near = (e.candidates??[]).map(c=>c.valueBox).filter(v=>{
    const a=bounds(v);
    return a && a.l>label.r && Math.abs(a.cy-label.cy)<Math.min(a.b-a.t,label.b-label.t)/2 &&
      (!header || (a.cx>=header.l && a.cx<=header.r)) &&
      peers.every(p=>Math.abs(p.cx-a.cx)<Math.max(p.r-p.l,a.r-a.l)/2);
  });
  if (near.length!==1) return;
  const box=near[0];
  const hypothesis=reviewUnitToken({text:box.text, allowedUnits:['g'], peerUnits:['g','g']})
    .hypotheses.find(h=>h.reason==='g-read-as-9');
  if (hypothesis && number(hypothesis.text.slice(0,-1))) {
    return {box, choice:{value:hypothesis.text.slice(0,-1),unit:'g',source:'原文末尾的 9 可能是 g'}};
  }
}
function cell(key, rows, header) {
  const row=rows.find(r=>r.fieldId===key);
  if (!row) return {choices:[], raw:'', reason:'未读到'};
  const e=row.evidence, box=e?.selectedValueBox, position=bounds(box);
  const within=!header || (position && position.cx>=header.l && position.cx<=header.r);
  const raw=box?.text ?? row.valueRaw ?? '';
  const u=unit(key,row.unit);
  const detail={raw, box, label:e?.labelBox, choices:[], reason:row.warning || ''};
  if ((!within && row.value!=null) || e?.columnConflict) return {...detail, reason:'位置无法与本列对应，请看原图填写'};
  if (number(row.value) && u) {
    const value={value:row.value,unit:u,source:row.warning?'P11 待核对':'P11 预填'};
    return row.warning ? {...detail,choices:[value]} : {...detail,fill:value};
  }
  if (row.value==null) {
    const guess=ambiguousGram(row,rows,header);
    if (guess) return {...detail,raw:guess.box.text,box:guess.box,reason:guess.choice.source,choices:[guess.choice]};
  }
  return {...detail, reason:row.warning || '数值或单位缺失'};
}
export function inspect(record) {
  const t=record?.candidates;
  if (t?.status!=='single-table-candidate') return {error:t?.message || '未能确认唯一的营养表，请重拍或手填。'};
  const groups=t.secondColumn?[t,t.secondColumn]:[t];
  const headers=(t.evidence?.basisBoxes??[]).map(b=>({...bounds(b), text:clean(b.text)})).sort((a,b)=>a.cx-b.cx);
  const manual={error:'表头与数值列无法可靠对应，请对照包装手填或重拍。'};
  if (groups.length===2 && (headers.length!==2 || !(headers[0].r<headers[1].l))) return manual;
  if (groups.length===1 && headers.length>1) return manual;
  const columns=[];
  for(const [index,g] of groups.entries()){
    const b=basis(g.basis), header=groups.length===2?headers[index]:null;
    if(!b || !Array.isArray(g.rows) || new Set(g.rows.map(r=>r.fieldId)).size!==g.rows.length ||
       (header && header.text!==clean(g.basis.raw))) return manual;
    const fields=Object.fromEntries(keys.map(k=>[k,cell(k,g.rows,header)]));
    columns.push({...b,raw:g.basis.raw,fields});
  }
  return {columns};
}
