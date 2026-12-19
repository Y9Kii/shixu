// Desktop experiment only. Does not import truth or use sample identifiers.
import {direction} from './sideways.mjs';
import {singleTableCandidates,coreFields} from '../single-table.mjs';
const compact=s=>s.normalize('NFKC').replace(/\s/g,'').replace(/^[一—-]+/,'');
const bounds=({poly})=>{
 const x=poly.map(p=>p[0]),y=poly.map(p=>p[1]);
 const l=Math.min(...x),r=Math.max(...x),t=Math.min(...y),b=Math.max(...y);
 return {l,r,t,b,h:b-t,cx:(l+r)/2,cy:(t+b)/2};
};
const median=xs=>xs.sort((a,b)=>a-b)[Math.floor(xs.length/2)];
const candidate=t=>t.status==='single-table-candidate';
const multiple=t=>t.status==='retake-multiple-tables';
export function rotationFor(raw){
 const t=singleTableCandidates(raw);
 if(candidate(t)||multiple(t)||t.evidence.invalidIndexes.length||raw.length<6||t.evidence.basisBoxes.length)return 0;
 const tall=raw.map(bounds).filter(b=>b.h>1.3*(b.r-b.l)).length;
 if(tall>raw.length*.6){
   // In a sideways table, the header is above the body after rotation.
   const header=raw.find(b=>/^每(?:100|份)/.test(compact(b.text)));
   return header&&bounds(header).cx>median(raw.map(b=>bounds(b).cx))?270:90;
 }
 return t.evidence.coreLabelBoxes.length||t.evidence.titleBoxes.length?0:180;
}

const names=[
 [/^能量[il/]?energy$/i,'能量'],[/^蛋白质[il/]?protein$/i,'蛋白质'],
 [/^脂肪[il/]?fat$/i,'脂肪'],[/^碳水化合物[il/]?carbohydrates?$/i,'碳水化合物'],
 [/^膳食纤维[il/]?(?:dietary)?fib(?:er|re)$/i,'膳食纤维']
];
function normalize(text,context){
 const token=compact(text);
 if(/^[\u4e00-\u9fff]+[,.][\u4e00-\u9fff]+$/.test(token)){
   const exact=coreFields.find(f=>f.name===token.replace(/[,.]/,''));
   if(exact)return [exact.name,'punctuation-inside-core-label'];
 }
 for(const [re,name] of names)if(re.test(token))return [name,'bilingual-label'];
 if(context){
   if(/^蛋自质$/.test(token))return ['蛋白质','label-glyph-in-table'];
   if(/^(?:磁水化合物|碳水化台物)$/.test(token))return ['碳水化合物','label-glyph-in-table'];
   if(/^[\u4e00-\u9fff]食纤维(?:[il/]?d[a-z]*fiber)?$/i.test(token)&&token!=='膳食纤维')return ['膳食纤维','fiber-label-in-table'];
   if(/^脂防[il/]?fat$/i.test(token))return ['脂肪','bilingual-label'];
   const kj=token.match(/^(\d+(?:\.\d+)?)干焦\(kJ\)$/i);
   if(kj)return [kj[1]+'kJ','explicit-parenthesized-unit'];
   if(/^\d+(?:\.\d+)?克\(\)$/.test(token))return [token.slice(0,-2),'empty-brackets-after-unit'];
 }
 return [text,null];
}
function headerSlope(items){
 const left=items.filter(i=>/^项目(?:\/[a-z]+)?$/i.test(compact(i.text)));
 const right=items.filter(i=>/^NRV%$/i.test(compact(i.text)));
 if(left.length!==1||right.length!==1)return 0;
 const a=bounds(left[0]),b=bounds(right[0]);
 if(b.cx-a.cx<4*Math.max(a.h,b.h))return 0;
 const slope=(b.cy-a.cy)/(b.cx-a.cx);
 if(Math.abs(slope)<.035||Math.abs(slope)>.16)return 0;
 const agree=items.filter(i=>/^\d+(?:\.\d+)?(?:克|千焦|g|kJ|毫克|mg)/i.test(compact(i.text))).filter(i=>{
   const [[x,y],[u,v]]=i.poly;return u>x&&Math.abs((v-y)/(u-x)-slope)<.045;
 });
 return agree.length>=3?slope:0;
}
export function parsePass(raw){
 const initial=singleTableCandidates(raw);
 if(multiple(initial)||initial.evidence.invalidIndexes.length||!Array.isArray(raw))return initial;
 const context=initial.evidence.basisBoxes.length===1&&(initial.evidence.titleBoxes.length===1||initial.evidence.coreLabelBoxes.length>=2);
 const changes=[];
 const items=raw.map((item,index)=>{
   const [text,reason]=normalize(item.text,context);
   if(reason)changes.push({index,original:item.text,text,reason,status:'review'});
   return {...item,text};
 });
 const parsed=singleTableCandidates(items);
 if(!candidate(parsed))return parsed;
 const slope=headerSlope(items);
 if(slope&&parsed.rows.slice(0,4).some(r=>!r.value)){
   const aligned=singleTableCandidates(items.map(i=>{
     const {l,r}=bounds(i),ys=i.poly.map(([x,y])=>y-slope*x),t=Math.min(...ys),b=Math.max(...ys);
     return {...i,poly:[[l,t],[r,t],[r,b],[l,b]]};
   }));
   if(multiple(aligned))return aligned;
   if(candidate(aligned)&&parsed.rows.every((r,i)=>!r.value||r.evidence.selectedValueBox.index===aligned.rows[i].evidence.selectedValueBox?.index)){
     parsed.rows=aligned.rows;parsed.evidence.headerSlope=slope;
   }
 }
 const original=b=>b&&({...b,...raw[b.index]});
 parsed.evidence.changes=changes;
 parsed.evidence.coreLabelBoxes=parsed.evidence.coreLabelBoxes.map(original);
 for(const r of parsed.rows){
   const e=r.evidence;
   e.labelBox=original(e.labelBox);e.selectedValueBox=original(e.selectedValueBox);
   for(const c of e.candidates)c.valueBox=original(c.valueBox);
   if(changes.some(c=>[e.labelBox?.index,e.selectedValueBox?.index].includes(c.index))){
     r.labelRaw=e.labelBox?.text;r.valueRaw=e.selectedValueBox?.text??null;r.warning='标签或单位有识别差异，请对照原图核对';
   }
 }
 return parsed;
}
const conflict=r=>({...r,value:null,unit:null,valueRaw:null,warning:'两次结果不一致，请核对原图',evidence:{...r.evidence,reason:'disagreement',selectedValueBox:null}});
const numericSource=r=>r.evidence.candidates.filter(c=>c.residual<=c.tolerance&&c.reason==='invalid-magnitude'&&/^\d+(?:\.\d+)?$/.test(compact(c.valueBox.text)));
export function resolvePasses(raw,second){
 const a=parsePass(raw),b=parsePass(second);
 if(multiple(b))return b;
 if(!candidate(a))return a;
 if(!candidate(b))return a;
 if(a.basis.kind!==b.basis.kind||a.basis.amount!==b.basis.amount||compact(a.basis.unit)!==compact(b.basis.unit))return singleTableCandidates([]);
 a.rows=a.rows.map((r,i)=>{
   const other=b.rows[i];
   if(!other.value)return r;
   if(r.value)return r.value===other.value&&compact(r.unit)===compact(other.unit)?r:conflict(r);
   if(r.evidence.reason==='ambiguous-values'||r.evidence.reason==='shared-value'||numericSource(r).some(c=>compact(c.valueBox.text)!==other.value))return r;
   return {...other,warning:'局部复识，请核对原图',evidence:{...other.evidence,pass:'crop'}};
 });
 return a;
}

// A missing label needs the same replay whether the first unit is clear or
// ambiguous. A valid value alone never supplies the missing field name.
const energyAnchors = items => items.filter(b => /^\d+[干千]焦$/.test(compact(b.text)));

function tasksFor(raw,t,width,height){
 if(!candidate(t))return [];
 const tasks=[];
 const add=(type,index,rect)=>{
   const [x,y,w,h]=rect.map(Math.round);
   if(x>=0&&y>=0&&w>0&&h>0&&x+w<=width&&y+h<=height)tasks.push({type,index,x,y,w,h});
 };
 for(const [index,row] of t.rows.entries()){
   if(row.value)continue;
   const source=numericSource(row);
   if(row.evidence.reason==='no-compatible-value'&&source.length===1){
     const {l,r,cy,h}=bounds(source[0].valueBox);
     for(const pad of [.12,.2])add('unit',index,[l-pad*h,cy-h*.4,r-l+2*pad*h,h*.8]);
   }
   if(index<=1&&row.evidence.labelBox&&row.evidence.reason==='no-compatible-value'&&!row.evidence.candidates.some(c=>c.residual<=c.tolerance)){
     // Cropping a number alone can lose the decimal. Preserve complete named rows.
     const {l,h,cy,r}=bounds(row.evidence.labelBox);
     const ends=raw.filter(b=>/^\d+(?:\.\d+)?(?:克|毫克|mg|g|kJ|千焦)$/i.test(compact(b.text))&&bounds(b).l>r&&bounds(b).cy>cy).map(b=>bounds(b).r);
     if(ends.length){
       const end=median(ends);
       if(end-l<4*h||end-l>10*h)continue;
       for(const pad of [0,.08])add('line',index,[l-.12*h,cy-(.4+pad)*h,end-l+.5*h,h*(1.05+pad*2)]);
     }
   }
 }
 if(!t.rows[0].value&&!t.rows[0].evidence.labelBox&&t.rows[1].evidence.labelBox){
   const header=raw.filter(b=>compact(b.text)==='项目');
   const energyValues=energyAnchors(raw);
   if(header.length===1&&energyValues.length===1){
     const a=bounds(header[0]),b=bounds(t.rows[1].evidence.labelBox),v=bounds(energyValues[0]);
     if(v.cy>a.cy&&v.cy<b.cy&&v.l>b.r&&Math.abs(a.l-b.l)<a.h){
       const h=(b.cy-a.cy)/2;
       for(const pad of [0,.03,.06])add('energy-label',0,[b.l,a.cy+h*.5-pad*h,Math.max(a.r-a.l,(b.r-b.l)*.75),h*(1+pad*2)]);
     }
   }
 }
 if(!t.rows[2].value&&t.rows[2].evidence.reason==='missing-label'){
   for(const [i,item] of raw.entries()){
     const text=compact(item.text);
     if(!/^(?:[\u4e00-\u9fff]肪|脂防|脂.{1,2}[il/]fat)$/i.test(text))continue;
     const {l,r,t:top,h}=bounds(item);
     const belowProtein=t.rows[1].evidence.labelBox&&bounds(t.rows[1].evidence.labelBox).cy<top;
     const aboveCarbs=t.rows[3].evidence.labelBox&&bounds(t.rows[3].evidence.labelBox).cy>top+h;
     if(!belowProtein||!aboveCarbs)continue;
     if(/fat$/i.test(text)){
       for(const pad of [.08,.12])add('label',i,[l-.15*h,top-pad*h,r-l+.5*h,h*(1+pad*2)]);
     }else{
       const values=raw.filter(b=>/^\d+(?:\.\d+)?(?:克|g)$/i.test(compact(b.text))&&bounds(b).l>r&&Math.abs(bounds(b).cy-top-h/2)<h*.35);
       if(values.length===1){
         const end=bounds(values[0]).r;
         for(const pad of [.18,.23,.26])add('fat-row',i,[l-.15*h,top-pad*h,end-l+.2*h,h*(1+pad+.12)]);
       }else if(text==='脂防'&&!values.length){
         const ends=raw.filter(b=>/^\d+(?:\.\d+)?(?:克|毫克|mg|g)$/i.test(compact(b.text))&&bounds(b).l>r&&bounds(b).cy>top+h).map(b=>bounds(b).r);
         if(ends.length){
           const end=median(ends);
           if(end-l>=4*h&&end-l<=10*h)for(const pad of [0,.08])add('fat-line',i,[l-.12*h,top+(.1-pad)*h,end-l+.5*h,h*(1.05+pad*2)]);
         }
       }
     }
   }
 }
 return tasks;
}
function region(raw,t,width,height){
 if(!candidate(t)||!t.evidence.titleBoxes.length)return null;
 const header=t.evidence.basisBoxes[0],title=t.evidence.titleBoxes[0];
 const anchors=[header,title,...t.evidence.coreLabelBoxes,...raw.filter(i=>/^(?:项目|NRV%|营养素参考值%|钠|钙|\d+%|\d+毫克|\d+mg)$/i.test(compact(i.text))&&bounds(i).cy>bounds(title).cy)];
 const boxes=anchors.map(bounds),h=median(boxes.map(b=>b.h));
 const x=Math.max(0,Math.floor(Math.min(...boxes.map(b=>b.l))-h));
 const y=Math.max(0,Math.floor(bounds(title).t-h*.6));
 const right=Math.min(width,Math.ceil(Math.max(...boxes.map(b=>b.r))+h));
 const bottom=Math.min(height,Math.ceil(Math.max(...boxes.map(b=>b.b))+h));
 return right>x&&bottom>y?{x,y,w:right-x,h:bottom-y}:null;
}
export {tasksFor,region};

// Recovery evidence stays separate from the original OCR. A proposal is never
// a verified edit. Repeated reads of one image are not independent samples.
const sameRead=(lines,re)=>{
 if(lines.length<2||new Set(lines.map(l=>[l.x,l.y,l.w,l.h].join(','))).size<2)return null;
 const texts=lines.map(l=>compact(l.text));
 return texts.every(t=>t===texts[0])?texts[0].match(re):null;
};
function proposal(row,value,unit,reason,reads,source=null){
 return {...row,value,unit,valueRaw:reads[0].text,requiresConfirmation:true,warning:'局部复识候选，请对照原图核对',
  evidence:{...row.evidence,reason,status:'review',reads,source}};
}
export function recover(raw,lines=[],crop=null){
 const t=crop?resolvePasses(raw,crop.result.items):parsePass(raw);
 t.policyVersion='desktop-recovery-v2';
 if(!candidate(t))return t;
 const reads=(type,index)=>lines.filter(l=>l.type===type&&(index===undefined||l.index===index));
 const units=[];
 for(const [i,row] of t.rows.entries()){
   if(row.value||row.evidence.reason!=='no-compatible-value')continue;
   const sources=numericSource(row);
   if(i>0&&sources.length===1&&row.evidence.candidates.filter(c=>c.residual<=c.tolerance&&!c.valueBox.text.includes('%')).length===1){
     const token=compact(sources[0].valueBox.text);
     const crops=reads('unit',i);
     const match=sameRead(crops,/^(\d+(?:\.\d+)?)\s*(g|克)$/i);
     if(!match||crops.some(l=>l.score<.95))continue;
     // An explicit g must be read twice. No digit is trimmed to produce a value.
     const possibleConfusion=match[2]==='g'&&/^\d+\.\d$/.test(match[1])&&token===match[1]+'9';
     if(token===match[1]||possibleConfusion)units.push({i,crops,match,possibleConfusion,source:sources[0].valueBox});
   }
   if(i<2&&!row.evidence.candidates.some(c=>c.residual<=c.tolerance)){
     const crops=reads('line',i);
     const match=sameRead(crops,i===0?/^能量(\d+(?:\.\d+)?)(千焦|千卡|kJ|kcal)$/i:/^蛋白质(\d+(?:\.\d+)?)(克|g)$/i);
     if(match)t.rows[i]=proposal(row,match[1],match[2],'repeated-named-line',crops);
   }
 }
 for(const u of units){
   if(u.possibleConfusion&&new Set(units.filter(p=>p.possibleConfusion).map(p=>p.source.index)).size<2)continue;
   if(units.some(v=>u!==v&&u.source.index===v.source.index))continue;
   t.rows[u.i]=proposal(t.rows[u.i],u.match[1],u.match[2],u.possibleConfusion?'repeated-unit-and-peer-agreement':'unit-visible-on-replay',u.crops,u.source);
 }
 // Missing label: require the actual word in a re-read, the same number
 // in the first energy row and an explicit, independently detected unit.
 if(crop&&t.rows[0].evidence.reason==='missing-label'&&candidate(parsePass(crop.result.items))){
   const label=reads('energy-label');
   const original=energyAnchors(raw);
   const exact=energyAnchors(crop.result.items);
   if(label.some(l=>compact(l.text)==='能量')&&label.every(l=>/^(?:能量?|量)?$/.test(compact(l.text)))&&
     original.length===1&&exact.length===1&&compact(exact[0].text).endsWith('千焦')&&compact(original[0].text).slice(0,-2)===compact(exact[0].text).slice(0,-2)){
     const box=bounds(exact[0]),orig=bounds(original[0]);
     if(Math.abs(box.cy+crop.region.y-orig.cy)<orig.h*.4&&Math.abs(box.cx+crop.region.x-orig.cx)<orig.h*.5){
       t.rows[0]=proposal(t.rows[0],compact(exact[0].text).slice(0,-2),'千焦','recovered-label-and-unit',[exact[0],...label],original[0]);
     }
   }
 }
 if(t.rows[2].evidence.reason!=='missing-label'||t.rows[2].value)return t;
 const indices=new Set(lines.filter(l=>['fat-row','fat-line','label'].includes(l.type)).map(l=>l.index));
 if(indices.size!==1)return t;
 const [index]=indices,original=raw[index];
 if(!original)return t;
 const labels=reads('label',index),rows=reads('fat-row',index),named=reads('fat-line',index);
 const bilingual=/^脂.{1,2}[il/]fat$/i.test(compact(original.text))&&labels.some(l=>/^脂[肪防][il/]?fat$/i.test(compact(l.text)))&&
   labels.every(l=>/fat$/i.test(compact(l.text)))&&t.evidence.changes?.filter(c=>c.reason==='bilingual-label').length>=2;
 const namedMatch=compact(original.text)==='脂防'&&sameRead(named,/^脂防(\d+(?:\.\d+)?)(克|g)$/i);
 const matched=rows.some(l=>/^脂肪\d/.test(compact(l.text)));
 if(!bilingual&&!matched&&!namedMatch)return t;
 const paired=parsePass(raw.map((b,i)=>i===index?{...b,text:'脂肪'}:b));
 if(!candidate(paired))return paired;
 const fat=paired.rows[2],e=fat.evidence;
 if(e.labelBox?.index!==index)return t;
 e.labelBox={...original,index};fat.labelRaw=original.text;
 if(namedMatch&&e.reason==='no-compatible-value'&&!e.candidates.some(c=>c.residual<=c.tolerance)){
   t.rows[2]=proposal(fat,namedMatch[1],namedMatch[2],'repeated-line-with-label-variant',named,original);
 }else if(fat.value&&(!matched||rows.every(l=>compact(l.text).slice(2)===fat.value+fat.unit))&&
   !t.rows.some(r=>r.evidence.selectedValueBox?.index===e.selectedValueBox.index)){
   t.rows[2]=proposal(fat,fat.value,fat.unit,'corroborated-label',[e.selectedValueBox,...labels,...rows],original);
 }
 return t;
}

function render(bitmap,angle,rect){
 const canvas=document.createElement('canvas'),swapped=angle%180!==0;
 canvas.width=rect?.w??(swapped?bitmap.height:bitmap.width);
 canvas.height=rect?.h??(swapped?bitmap.width:bitmap.height);
 const ctx=canvas.getContext('2d');
 if(rect)ctx.drawImage(bitmap,rect.x,rect.y,rect.w,rect.h,0,0,rect.w,rect.h);
 else{
   ctx.translate(angle===90||angle===180?canvas.width:0,angle===180||angle===270?canvas.height:0);
   ctx.rotate(angle*Math.PI/180);ctx.drawImage(bitmap,0,0);
 }
 return canvas;
}

// predict and replay share one pinned Worker. Only an unambiguous single
// table can request additional recognition. Never try to crop away a second table.
export async function recognize(bitmap,predict,{replay,band=true,preflight=false,missing=true}){
 const original=render(bitmap,0);
 if(!preflight)return standard(bitmap,predict,replay,band,missing,original);
 const preview=await direction(original,replay);
 if(!preview.angle)return {...await standard(bitmap,predict,replay,band,missing,original),preview};

 // Never use preview text as a value. Only the full, rotated original can
 // supply a table. Preserve multi-table rejection and retry on uncertainty.
 const trial=await finish(bitmap,predict,replay,band,missing,null,preview.angle);
 if(multiple(trial.candidates)||(
    candidate(trial.candidates)&&trial.candidates.rows.slice(0,4).every(r=>r.value!=null)
 ))return {...trial,preview};
 const fallback=await standard(bitmap,predict,replay,band,missing,original);
 return {...fallback,preview,discardedPreviewTrial:trial};
}

async function standard(bitmap,predict,replay,band,missing,original){
 const initial=await predict(original,960,true);
 const hint=initial.metrics?.trace?.probe?.angle;
 if(!hint)return finish(bitmap,predict,replay,band,missing,initial,rotationFor(initial.items));
 // Never parse the interrupted pass. Recheck the entire rotated image,
 // including the multi-table guard. On uncertainty rerun the original logic.
 const trial=await finish(bitmap,predict,replay,band,missing,initial,hint);
 if(multiple(trial.candidates)||(
    candidate(trial.candidates)&&trial.candidates.rows.slice(0,4).every(r=>r.value!=null)
 ))return trial;
 const full=await predict(render(bitmap,0),960);
 const angle=rotationFor(full.items);
 const fallback=angle===hint?{...trial,initial:full}:await finish(bitmap,predict,replay,band,missing,full,angle);
 return {...fallback,orientationFallback:{partial:initial,discarded:angle===hint?null:trial}};
}

// Narrow only the second detection, never the whole-image multi-table check.
export function energyBand(t,rect){
 if(!candidate(t)||t.rows[0].evidence.reason!=='missing-label'||
    !t.rows.slice(1,4).every(r=>r.value!=null&&r.evidence.labelBox))return null;
 const protein=bounds(t.rows[1].evidence.labelBox),fat=bounds(t.rows[2].evidence.labelBox);
 if(protein.t<=rect.y||fat.cy<=protein.b)return null;
 const h=Math.ceil(protein.b+protein.h*.5-rect.y);
 return h<rect.h*.7?{...rect,h}:null;
}

// A smaller second pass must corroborate both the energy token and its neighbour.
export function corroboratesEnergy(raw,t,second,check){
 if(!candidate(t)||!candidate(check)||check.rows[0].value==null)return false;
 const local=parsePass(second);
 if(!candidate(local)||local.evidence.titleBoxes.length!==1||
    local.rows[1].value!==t.rows[1].value||local.rows[1].unit!==t.rows[1].unit)return false;
 const tokens=items=>items.map(i=>compact(i.text)).filter(x=>/^\d+(?:\.\d+)?(?:千焦|kJ|千卡|kcal)$/i.test(x));
 const a=tokens(raw),b=tokens(second);
 const energy=check.rows[0];
 return a.length===1&&b.length===1&&a[0]===b[0]&&a[0]===energy.value+energy.unit&&
   check.rows.slice(1).every((r,i)=>r.value===t.rows[i+1].value&&r.unit===t.rows[i+1].unit);
}

// Narrow replays require an unambiguous table and explicit units. No values
// are inferred from the order of the rows, percentages or missing labels.
export function missingTasks(raw,t,width,height){
 if(!candidate(t))return [];
 const work=[];
 const token=i=>i.text.normalize('NFKC').replace(/\s/g,'');
 function add(type,index,l,r,cy,h,scale){
   const [x,y,w,hh]=[l-.15*h,cy-scale*h/2,r-l+.35*h,scale*h].map(Math.round);
   if(x>=0&&y>=0&&w>0&&hh>0&&x+w<=width&&y+hh<=height)
     work.push({type,index,x,y,w,h:hh});
 }
 const carbs=t.rows[3],e=carbs.evidence;
 // Preserve any existing region retry, including its multi-table checks.
 if(!carbs.value&&(t.rows[0].value||!region(raw,t,width,height))&&e.labelBox&&e.reason==='no-compatible-value'&&
    !e.candidates.some(c=>c.residual<=c.tolerance)){
   const {l,r,cy,h}=bounds(e.labelBox);
   const anchors=raw.filter(i=>/^\d+(?:\.\d+)?(?:毫克|mg|克|g)$/i.test(token(i))&&bounds(i).cy>cy&&bounds(i).r>r);
   if(!anchors.length)return [];
   const end=median(anchors.map(({poly})=>(poly[1][0]+poly[2][0])/2));
   if(end-r<h||end-r>4*h||end-l>10*h)return [];
   add('carb-name-value',e.labelBox.index,l,end,cy,h,1.15);
   add('carb-value',e.labelBox.index,r,end,cy,h,1.15);
   return work.length===2?work:[];
 }
 if(!carbs.value||!e.labelBox||!t.rows.slice(0,3).every(r=>r.evidence.reason==='missing-label'))return [];
 const find=re=>raw.filter(i=>re.test(compact(i.text)));
 const headers=find(/^项目$/),energies=find(/^\d+(?:\.\d+)?(?:千焦|kJ)$/i);
 const labels=find(/^(?:防|脂防|脂肪)$/),sat=find(/^饱和脂肪$/);
 if([headers,energies,labels,sat].some(group=>group.length!==1))return [];
 const header=bounds(headers[0]),energy=bounds(energies[0]),label=bounds(labels[0]),lower=bounds(sat[0]);
 const left=(headers[0].poly[0][0]+headers[0].poly[3][0])/2;
 if(!(header.cy<energy.cy&&energy.cy<label.cy&&label.cy<lower.cy&&lower.cy<bounds(e.labelBox).cy)||
    Math.abs(left-label.l)>header.h||energy.l<=label.r)return [];
 const values=raw.filter(i=>/^\d+(?:\.\d*)?(?:克|g)$/i.test(token(i))).filter(i=>{
   const b=bounds(i);
   return b.cy>energy.cy&&b.cy<lower.cy&&b.l>label.r&&Math.abs(b.r-energy.r)<energy.h*.5;
 }).sort((a,b)=>bounds(a).cy-bounds(b).cy);
 if(values.length!==2)return [];
 const [protein,fat]=values.map(bounds),gap=protein.cy-energy.cy;
 if(gap<energy.h*.5||gap>energy.h*1.5||Math.abs(fat.cy-label.cy)>fat.h*.3||
    Math.abs(fat.cy-protein.cy-gap)>gap*.3||Math.abs(lower.cy-fat.cy-gap)>gap*.3)return [];
 for(const [j,item] of [energies[0],...values].entries()){
   const b=bounds(item);
   add('named-block',raw.indexOf(item),left,b.r,b.cy,b.h,.95);
   if(j===2){
     add('named-block',raw.indexOf(item),left,b.r,b.cy,b.h,1.05);
     add('fat-value',raw.indexOf(item),energy.l,b.r,b.cy,b.h,.95);
   }
 }
 return work.length===5?work:[];
}

export function missingRecovery(raw,t,lines){
 if(!candidate(t))return null;
 const clean=s=>s.normalize('NFKC').replace(/\s/g,'');
 const text=l=>clean(l.text);
 const reliable=(l,min)=>Number.isFinite(l.score)&&l.score>=min;
 const a=lines.filter(l=>l.type==='carb-name-value'),b=lines.filter(l=>l.type==='carb-value');
 const row=t.rows[3],e=row.evidence;
 if(!row.value&&e.reason==='no-compatible-value'&&a.length===1&&b.length===1&&
    !e.candidates.some(c=>c.residual<=c.tolerance)&&e.labelBox&&
    [a[0],b[0]].every(l=>l.index===e.labelBox.index&&reliable(l,.8))){
   const m=text(a[0]).match(/^(碳水化合物|碳水化台物|磁水化合物)(\d+\.\d+)(克|g)$/i);
   if(m&&m[1]===clean(e.labelBox.text)&&m[2]+m[3]===text(b[0])){
     const rows=t.rows.slice();
     rows[3]=proposal(row,m[2],m[3],'named-row-and-decimal-value',[a[0],b[0]],e.labelBox);
     return {...t,rows};
   }
 }
 const block=lines.filter(l=>l.type==='named-block'),single=lines.filter(l=>l.type==='fat-value');
 if(block.length!==4||single.length!==1||!t.rows.slice(0,3).every(r=>r.evidence.reason==='missing-label')||
    ![...block,...single].every(l=>reliable(l,.9)))return null;
 const [energy,protein,fat,repeat]=block;
 const matches=[text(energy).match(/^能量(\d+(?:\.\d+)?)(千焦|kJ)$/i),
   text(protein).match(/^蛋白质(\d+(?:\.\d+)?)(克|g)$/i),
   text(fat).match(/^脂[肪防](\d+(?:\.\d+)?)(克|g)$/i)];
 if(fat.h===repeat.h||matches.some(x=>!x)||text(fat)!==text(repeat)||fat.index!==repeat.index||fat.index!==single[0].index||
    new Set([energy.index,protein.index,fat.index]).size!==3)return null;
 for(const [i,m] of matches.entries()){
   const source=raw[block[i].index];
   if(!source||!reliable(source,.8))return null;
   const token=m[1]+m[2];
   if(i===2&&text(single[0])!==token)return null;
   // A dangling decimal in the initial read is never a numeric source.
   if(text(source)!==token&&!(i===2&&/^\d+$/.test(m[1])&&text(source)===m[1]+'.'+m[2]))return null;
 }
 const rows=t.rows.slice();
 for(const [i,m] of matches.entries()){
   rows[i]=proposal(rows[i],m[1],m[2],'named-block-replay',i===2?[fat,repeat,single[0]]:[block[i]],raw[block[i].index]);
 }
 return {...t,rows};
}

async function finish(bitmap,predict,replay,band,missing,initial,rotationDegrees){
 const image=rotationDegrees?render(bitmap,rotationDegrees):bitmap;
 const result=rotationDegrees?await predict(image,960):initial;
 const raw=result.items,t=parsePass(raw),{width,height}=image;
 const lines=[],tasks=tasksFor(raw,t,width,height);
 const extra=missing?missingTasks(raw,t,width,height):[];
 tasks.push(...extra);
 // Single-crop replay is cheaper for the extended narrow rows. Keep the
 // original batch layout for existing tasks and for wide padded inputs.
 const step=extra.length&&tasks.every(b=>b.w*48<=320*b.h)?1:6;
 for(let i=0;i<tasks.length;i+=step){
   const work=tasks.slice(i,i+step);
   const crops=work.map(b=>{
     const c=render(image,0,b);
     return {width:b.w,height:b.h,rgba:c.getContext('2d').getImageData(0,0,b.w,b.h).data};
   });
   const batch=await replay(crops);
   if(batch.results.length!==work.length)throw Error('Missing local replay result');
   batch.results.forEach((v,j)=>lines.push({...work[j],...v}));
 }
 if(extra.length){
   const recovered=missingRecovery(raw,recover(raw,lines),lines);
   if(recovered)return {initial:rotationDegrees?initial:null,rotationDegrees,source:{width,height},result,lines,crop:null,candidates:recovered};
 }
 let crop=null;
 if(candidate(t)&&!t.rows[0].value){
   const rect=region(raw,t,width,height);
   if(rect){
     // SDK min mode sets a short-side floor here, not a downsampling ratio.
     const top=band&&energyBand(t,rect);
     if(top){
       const attempt={region:top,limit:320,result:await predict(render(image,0,top),320)};
       const check=recover(raw,lines,attempt);
       if(multiple(check)||corroboratesEnergy(raw,t,attempt.result.items,check)){
         return {initial:rotationDegrees?initial:null,rotationDegrees,source:{width,height},result,lines,crop:attempt,candidates:check};
       }
       crop={attempt};
     }
     const limit=Math.max(rect.w,rect.h)>2*320?320:960;
     crop={...crop,region:rect,limit,result:await predict(render(image,0,rect),limit)};
   }
 }
 return {initial:rotationDegrees?initial:null,rotationDegrees,source:{width,height},result,lines,crop,candidates:recover(raw,lines,crop)};
}

