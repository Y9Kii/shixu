// Desktop experiment only. Does not import truth or use sample identifiers.
import {tableCandidates} from '../table.mjs';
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
 if(multiple(t)||t.evidence.invalidIndexes.length||raw.length<6||t.rows.some(r=>r.value!=null))return 0;
 // A legible vertical header does not imply an upright table. Recover the
 // reading direction from the header and the energy row on the body side.
 if(t.evidence.basisBoxes.length===1){
   const header=bounds(t.evidence.basisBoxes[0]);
   const vertical=raw.filter(b=>{const q=bounds(b);return q.h>1.3*(q.r-q.l);});
   const anchors=vertical.filter(b=>/^(?:能量|\d+(?:kJ|千焦))$/.test(compact(b.text)));
   const dx=anchors.map(b=>bounds(b).cx-header.cx);
   if(header.h>1.5*(header.r-header.l)&&vertical.length>=6&&dx.length&&
      vertical.some(b=>/^(?:项目|营养成分表|碳水化合物)$/.test(compact(b.text)))&&
      dx.every(x=>Math.abs(x)>.4*(header.r-header.l)&&x*dx[0]>0))
     return dx[0]<0?270:90;
 }
 if(candidate(t)||t.evidence.basisBoxes.length)return 0;
 const tall=raw.map(bounds).filter(b=>b.h>1.3*(b.r-b.l)).length;
 // Short isolated glyphs can dilute the tall-box majority. Require
 // at least twice as many vertical lines as horizontal ones.
 const wide=raw.map(bounds).filter(b=>b.r-b.l>1.5*b.h).length;
 if(tall>raw.length*.6||(tall>raw.length*.5&&tall>=2*wide)){
   // In a sideways table, the header is above the body after rotation.
   const header=raw.find(b=>/^每(?:100|份)/.test(compact(b.text)));
   return header&&bounds(header).cx>median(raw.map(b=>bounds(b).cx))?270:90;
 }
 return t.evidence.coreLabelBoxes.length||t.evidence.titleBoxes.length||uprightBilingualRows(raw)||uprightEnglishRows(raw)?0:180;
}

// A complete upright English heading and aligned rows can rule out the
// generic 180° retry. This is only direction evidence. The existing parser
// still decides whether a single Chinese table is usable.
function uprightEnglishRows(raw){
 if(raw.some(b=>/营养|營養|每|项目|項目|能量|蛋白|脂肪|碳水|纤维|纖維|千焦|克|毫升/i.test(b.text)))return false;
 const clear=raw.filter(item=>{
   const b=bounds(item);
   return item.score>=.9&&b.r-b.l>b.h;
 });
 const titles=clear.filter(b=>/^nutrition(?:info[a-z]*|facts)$/i.test(compact(b.text)));
 if(titles.length!==1)return false;
 const title=bounds(titles[0]);
 const lines=[];
 for(const item of clear){
   const name=compact(item.text).toLowerCase().replace(/\d+(?:\.\d+)?m?g$/,'');
   const b=bounds(item);
   if(!/^(?:energy|calories|protein|(?:total)?fat|fat-total|(?:total)?carbohydrates?(?:-total)?|sodium)$/.test(name)||
      b.t<=title.b||b.l>title.r||b.r<title.l-title.h)continue;
   const field=name.replace(/-?total/g,'').replace(/s$/,'').replace(/^calorie$/,'energy');
   lines.push({...b,name:field});
 }
 if(lines.length<4||!lines.some(b=>b.name==='protein')||!lines.some(b=>b.name==='energy'))return false;
 const x=median(lines.map(b=>b.l));
 lines.sort((a,b)=>a.cy-b.cy);
 return new Set(lines.map(b=>b.name)).size===lines.length&&
   lines.every((b,i)=>Math.abs(b.l-x)<b.h&&(!i||b.cy-lines[i-1].cy>.5*b.h));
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
// OCR reading order can put the right glyph first. Keep both original boxes
// and let the normal row matcher check the value and ownership.
function splitEnergyLabel(raw){
 const left=[],right=[];
 raw.forEach((b,i)=>{
   if(b.text.trim()==='能')left.push(i);
   if(b.text.trim()==='量')right.push(i);
 });
 if(left.length!==1||right.length!==1)return null;
 const a=bounds(raw[left[0]]),b=bounds(raw[right[0]]),h=Math.min(a.h,b.h);
 if(!h||Math.max(a.h,b.h)>1.5*h||Math.abs(a.cy-b.cy)>.25*h||
    b.l-a.r<-.3*h||b.l-a.r>.8*h||b.cx<=a.cx)return null;
 const numbers=raw.filter(item=>{
   if(!/^\d/.test(compact(item.text))||compact(item.text).includes('%'))return false;
   const v=bounds(item);
   return v.cx>a.cx&&Math.abs(v.cy-a.cy)<.5*h;
 });
 if(numbers.length!==1||bounds(numbers[0]).l<=b.r||
    !/^\d+(?:\.\d+)?(?:kJ|千焦|千卡|kcal)$/i.test(numbers[0].text.trim()))return null;
 return [left[0],right[0]];
}

// A literal gram unit separates two numbers. Keep the percent as evidence
// only; it must never become part of the nutrient value or a second box.
function separateNrv(items,changes){
 if(!items.some(b=>/NRV|参考值/i.test(b.text)))return;
 const fused=[];
 for(const [index,b] of items.entries()){
   if(!/[%％]/.test(b.text))continue;
   const m=b.text.normalize('NFKC').trim().match(/^((?:蛋白质|脂肪|碳水化合物|膳食纤维)?\d+(?:\.\d+)?(?:克|g))(\d{1,3}%)$/);
   if(m)fused.push({index,text:m[1],percent:m[2]});
 }
 if(fused.length<2)return;
 for(const {index,text,percent} of fused){
   const item=items[index],a=bounds(item);
   if(items.some(b=>b!==item&&/^\d/.test(compact(b.text))&&
       Math.abs(bounds(b).cy-a.cy)<.45*a.h))continue;
   changes.push({index,original:item.text,text,percent,reason:'separate-nrv',status:'review'});
   item.text=text;
 }
}

const literal=b=>b.text.normalize('NFKC').trim();
const gramCell=b=>/^\d+(?:\.\d+)?克\(g\)$/.test(literal(b));
function reviewCell(items,changes,index,text,reason){
 changes.push({index,original:items[index].text,text,reason,status:'review'});
 items[index].text=text;
}
function recoverProteinLabel(table,items,changes){
 const [energy,protein,fat]=table.rows.map(r=>r.evidence);
 if(protein.reason!=='missing-label'||!energy.selectedValueBox||!fat.labelBox)return;
 const a=bounds(energy.labelBox),b=bounds(fat.labelBox),h=Math.min(a.h,b.h);
 if(Math.abs(a.l-b.l)>.5*h||b.cy<=a.cy||b.cy-a.cy>3*h)return;
 const labels=items.filter(i=>/^.{6,}。蛋白质$/.test(literal(i))&&!/能量|蛋白质.+|脂肪|碳水化合物|膳食纤维/.test(i.text));
 if(labels.length!==1)return;
 const label=labels[0],p=bounds(label);
 if(p.l>a.l-2*h||p.r<=a.l||Math.abs(p.r-b.r)>h||Math.abs(p.cy-(a.cy+b.cy)/2)>.4*h)return;
 const cells=items.filter(i=>{
   const q=bounds(i);
   return q.l>p.r&&Math.abs(q.cy-p.cy)<.5*h&&/\d/.test(i.text);
 }).sort((u,v)=>bounds(u).l-bounds(v).l);
 if(cells.length!==2||!gramCell(cells[0])||!/^\d+%$/.test(literal(cells[1])))return;
 const value=bounds(cells[0]);
 if(value.r<bounds(cells[1]).l&&Math.abs(value.r-bounds(energy.selectedValueBox).r)<.5*h)
   reviewCell(items,changes,items.indexOf(label),'蛋白质','sentence-fused-protein-label');
}
function recoverOverlappingValue(table,items,changes){
 const [,protein,fat,carbs]=table.rows.map(r=>r.evidence);
 if(carbs.reason!=='no-compatible-value'||carbs.labelBox?.text!=='碳水化合物')return;
 const p=bounds(carbs.labelBox);
 const peers=[protein.selectedValueBox,fat.selectedValueBox];
 if(!peers.every(b=>b&&/^\d+(?:\.\d+)?克$/.test(literal(b))))return;
 const cells=items.filter(i=>{
   const q=bounds(i);
   return q.cx>p.r&&Math.abs(q.cy-p.cy)<.5*p.h&&q.l<bounds(peers[1]).r&&/\d/.test(i.text);
 });
 if(cells.length!==1||!/^勿\d+(?:\.\d+)?克$/.test(literal(cells[0])))return;
 // Only the final radical of 物 can overlap the left edge of the amount.
 const cell=cells[0],q=bounds(cell);
 if(q.l<p.r&&q.l>p.r-(p.r-p.l)/5&&peers.every(b=>Math.abs(bounds(b).r-q.r)<.35*p.h))
   reviewCell(items,changes,items.indexOf(cell),literal(cell).slice(1),'overlapping-carb-radical');
}
// A two-character suffix alone is not a label. Require the physical row
// between an explicit energy cell and a second gram cell above named carbs.
function recoverProteinSuffix(table,items,changes){
 const [,protein,,carbs]=table.rows.map(r=>r.evidence);
 if(protein.reason!=='missing-label'||!carbs.selectedValueBox||carbs.labelBox.text!=='碳水化合物')return;
 const labels=items.filter(b=>/^[白百]质$/.test(literal(b)));
 if(labels.length!==1||items.some(b=>literal(b).includes('蛋白质')))return;
 const label=labels[0],p=bounds(label),col=bounds(carbs.labelBox);
 if(label.score<.8||p.cy>=col.cy||Math.abs(p.l-col.l)>p.h||p.r>col.r+p.h)return;
 const cells=items.filter(b=>{
   const q=bounds(b);
   return q.l>p.r&&Math.abs(q.cy-p.cy)<.4*p.h&&/\d/.test(b.text)&&!/%$/.test(literal(b));
 });
 if(cells.length!==1||!(/^\d+(?:\.\d+)?g$/.test(literal(cells[0]))||gramCell(cells[0])))return;
 const v=bounds(cells[0]);
 if(cells[0].score<.8||v.cy>=bounds(carbs.selectedValueBox).cy)return;
 const aligned=items.filter(b=>{
   const q=bounds(b);
   return q.l<v.cx&&v.cx<q.r&&Math.min(Math.abs(q.l-v.l),Math.abs(q.r-v.r))<.5*p.h;
 });
 const above=aligned.filter(b=>/^\d+kJ$/.test(literal(b))&&bounds(b).cy<v.cy);
 if(above.length!==1)return;
 const step=v.cy-bounds(above[0]).cy;
 if(step<.6*p.h||step>1.5*p.h)return;
 const below=aligned.filter(b=>Math.abs(bounds(b).cy-v.cy-step)<.35*step&&/\d/.test(b.text));
 if(below.length!==1||bounds(below[0]).cy>=bounds(carbs.selectedValueBox).cy||
    !(/^\d+(?:\.\d+)?g$/.test(literal(below[0]))||gramCell(below[0])))return;
 reviewCell(items,changes,items.indexOf(label),'蛋白质','protein-suffix-between-aligned-values');
}
// If the title is lost, require an intact three-column layout. A detached
// integer can only be outside the value column when three distinct printed
// percentages establish its position. Never interpret that integer as NRV.
function untitledGramLayout(table,items,cells){
 const e=table.evidence,base=e.basisBoxes[0],energy=table.rows[0].evidence.selectedValueBox;
 const left=items.filter(b=>literal(b)==='项目');
 const refs=items.filter(b=>/参考值|NRV/i.test(literal(b)));
 if(e.duplicateIndexes.length||!energy||!/^每100克(?:\([g9]\))?$/.test(literal(base))||
    base.score<.8||left.length!==1||refs.length!==1||
    table.rows.slice(0,4).some(r=>!r.evidence.labelBox||literal(r.evidence.labelBox)!==r.name||
      r.evidence.labelBox.score<.9)||cells.some(c=>literal(c).startsWith('勿')))return;
 const [l,h,p,v]=[left[0],base,refs[0],energy].map(bounds);
 if(l.r>=h.l||h.r>=p.l||Math.abs(l.cy-h.cy)>h.h||Math.abs(p.cy-h.cy)>h.h||
    v.t<=h.b||v.cx<h.l||v.cx>h.r||v.b>=bounds(cells[0]).cy||
    cells.some(c=>bounds(c).cx<h.l||bounds(c).cx>h.r||bounds(c).r>=p.l))return;
 const column=items.filter(b=>bounds(b).cy>p.b&&bounds(b).cx>=p.l&&bounds(b).cx<=p.r&&/\d/.test(literal(b)));
 const percents=column.filter(b=>/^\d{1,3}%$/.test(literal(b))&&b.score>=.8);
 if(percents.length<3)return;
 const x=median(percents.map(b=>bounds(b).cx));
 const boxes=column.map(bounds).sort((a,b)=>a.cy-b.cy);
 if(boxes.some((q,i)=>Math.abs(q.cx-x)>.5*q.h||(i&&q.cy-boxes[i-1].cy<.8*q.h)))return;
 const stray=column.filter(b=>!percents.includes(b));
 if(stray.length>1||stray.some(b=>!/^\d+$/.test(literal(b))||bounds(b).l<p.l))return;
 return {detached:stray[0]};
}
// Repeated, right-aligned Chinese gram cells can corroborate the unit
// independently of a damaged NRV column. Require every row to survive a
// second geometry check. Never interpret an unlabelled trailing digit.
function repeatedGramColumn(table,items,changes){
 const {basisBoxes,coreLabelBoxes}=table.evidence;
 if(!table.rows[0].value||coreLabelBoxes.length<4||basisBoxes.length!==1||
    items.some((b,i)=>i!==basisBoxes[0].index&&/每份|每100|每百|per100|perserving/i.test(compact(b.text))))return;
 const rows=table.rows.slice(1,4);
 const cells=items.filter(b=>/^勿?\d+(?:\.\d+)?克\([g9]\)$/.test(literal(b)))
   .sort((a,b)=>bounds(a).cy-bounds(b).cy);
 if(cells.length!==3||cells.filter(b=>literal(b).endsWith('(9)')).length<2)return;
 const untitled=table.evidence.titleBoxes.length===0;
 const layout=untitled&&untitledGramLayout(table,items,cells);
 if(untitled&&!layout)return;
 const right=median(cells.map(b=>bounds(b).r));
 const trial=items.slice(),updates=[];
 for(const [i,cell] of cells.entries()){
   const label=rows[i].evidence.labelBox,v=bounds(cell),text=literal(cell),index=items.indexOf(cell);
   if(!label||label.score<.9||cell.score<.75||Math.abs(v.r-right)>.5*v.h||
      bounds(label).cx>=v.l||Math.abs(bounds(label).cy-v.cy)>.65*v.h||
      (text.startsWith('勿')&&i!==2))return;
   if(items.some(b=>b!==cell&&b!==layout?.detached&&/\d/.test(b.text)&&!/%$/.test(literal(b))&&
      Math.abs(bounds(b).cy-v.cy)<.5*v.h&&bounds(b).cx>bounds(label).cx&&
      (bounds(b).l<v.r||bounds(b).h>.35*v.h&&b.score>=.5)))return;
   if(text.endsWith('(9)')){
     trial[index]={...cell,text:text.slice(0,-3)};
     updates.push({index,original:cell.text,text:trial[index].text,status:'review',
       reason:'repeated-explicit-gram-column'});
   }
 }
 const first=singleTableCandidates(trial);
 if(!candidate(first))return;
 if(!untitled)recoverOverlappingValue(first,trial,updates);
 const checked=singleTableCandidates(trial);
 if(!candidate(checked)||checked.rows.slice(1,4).some((r,i)=>
    r.evidence.selectedValueBox?.index!==items.indexOf(cells[i]))||
    table.rows.some((r,i)=>r.value!=null&&r.evidence.selectedValueBox?.index!==checked.rows[i].evidence.selectedValueBox?.index))return;
 for(const {index} of updates)items[index]=trial[index];
 changes.push(...updates);
}
// A confusable protein label alone does not authorize a value. Two intact
// bilingual gram rows and a separate NRV must confirm the column layout.
function proteinWithUnitConflict(table,items,changes){
 const [energy,protein,fat,carbs]=table.rows;
 if(protein.evidence.reason!=='missing-label'||!energy.value||!fat.value||!carbs.value||
    table.evidence.basisBoxes.length!==1||!/^每100克\(g\)$/i.test(literal(table.evidence.basisBoxes[0])))return;
 const labels=items.filter(b=>literal(b)==='蛋百质');
 if(labels.length!==1||labels[0].score<.9||items.some(b=>/每份|每百|per100|serving/i.test(compact(b.text))))return;
 const label=labels[0],p=bounds(label),above=bounds(energy.evidence.labelBox),below=bounds(fat.evidence.labelBox);
 const peers=[fat,carbs].map(r=>r.evidence.selectedValueBox);
 if(!peers.every(b=>b&&gramCell(b))||p.cy<=above.cy||p.cy>=below.cy||
    Math.abs(p.cy-(above.cy+below.cy)/2)>.35*p.h||
    [above,below].some(b=>Math.abs(b.l-p.l)>.5*p.h))return;
 const cells=items.filter(b=>bounds(b).cx>p.r&&Math.abs(bounds(b).cy-p.cy)<.5*p.h&&/\d/.test(b.text));
 const value=cells.find(b=>/^\d+(?:\.\d+)?克\(\d\)$/.test(literal(b)));
 const nrv=cells.find(b=>/^\d+%$/.test(literal(b)));
 if(cells.length!==2||!value||!nrv||value.score<.8||nrv.score<.8||bounds(nrv).l<=bounds(value).r||
    peers.some(b=>Math.abs(bounds(b).r-bounds(value).r)>.55*p.h))return;
 const li=items.indexOf(label),vi=items.indexOf(value),trial=items.slice();
 trial[li]={...label,text:'蛋白质'};
 trial[vi]={...value,text:literal(value).slice(0,-3)};
 const checked=singleTableCandidates(trial);
 if(!candidate(checked)||checked.rows[1].evidence.selectedValueBox?.index!==vi||
    table.rows.some((r,i)=>r.value!=null&&r.evidence.selectedValueBox?.index!==checked.rows[i].evidence.selectedValueBox?.index))return;
 reviewCell(items,changes,li,trial[li].text,'protein-label-between-confirmed-rows');
 reviewCell(items,changes,vi,trial[vi].text,'protein-explicit-gram-with-column-peers');
}
function repairCells(table,items,changes){
 if(items.some(b=>b.text.includes('蛋百质')))proteinWithUnitConflict(table,items,changes);
 if(items.some(b=>b.text.includes('克')&&literal(b).endsWith('(9)')))repeatedGramColumn(table,items,changes);
 recoverProteinSuffix(table,items,changes);
 recoverOverlappingValue(table,items,changes);
 recoverProteinLabel(table,items,changes);
 const peers=table.rows.slice(1).map(r=>r.evidence.selectedValueBox).filter(Boolean);
 for(const {evidence:e} of table.rows.slice(1)){
   if(e.reason!=='no-compatible-value'||!e.labelBox)continue;
   const cells=e.candidates.filter(c=>c.residual<=c.tolerance).map(c=>c.valueBox);
   if(cells.length!==2)continue;
   const value=cells.find(b=>/^\d+(?:\.\d+)?克\(9\)$/.test(literal(b)));
   const percent=cells.find(b=>/^\d+%$/.test(literal(b)));
   if(!value||!percent||bounds(percent).l<=bounds(value).r)continue;
   const {r,h}=bounds(value);
   if(peers.some(b=>gramCell(b)&&Math.abs(bounds(b).r-r)<.4*h))
     reviewCell(items,changes,value.index,literal(value).slice(0,-3),'explicit-gram-conflicting-parenthesis');
 }
}

// Require agreement within each bilingual label, independent of language order.
const pairedNames=[
 ['能量','energy','能量|熱量|總熱量'],
 ['蛋白质','protein','蛋白质|蛋白質'],
 ['脂肪','totalfat|fat,?total|fat','脂肪|總脂肪|脂肪總量'],
 ['碳水化合物','(?:total)?carbohydrates?','(?:總)?碳水化合物'],
 ['膳食纤维','(?:dietary)?fib(?:re|er)','膳食纤维|膳食纖維']
].map(([name,en,cn])=>[name,new RegExp('^(?:(?:'+cn+')/?(?:'+en+')|(?:'+en+')/?(?:'+cn+'))$','i')]);
// Positive evidence for reading direction only. A label containing an
// attached amount may orient a photo, but is not a parsed field.
function uprightBilingualRows(raw){
 const seen=[];
 for(const item of raw){
   const token=item.text.normalize('NFKC').replace(/\s/g,'').replace(/\d+(?:\.\d+)?g$/i,'');
   const field=pairedNames.find(([,re])=>re.test(token));
   if(!field)continue;
   const b=bounds(item);
   if(b.r-b.l<=b.h)continue;
   if(seen.some(a=>a.name!==field[0]&&Math.min(a.r,b.r)>Math.max(a.l,b.l)&&
      Math.abs(a.cy-b.cy)>.5*Math.max(a.h,b.h)))return true;
   seen.push({...b,name:field[0]});
 }
 return false;
}
// Chinese serving text and a separate per-serving column must agree.
// Accept paired mass or paired volume units only. The quantity is never
// inferred from the package count, even for a serving of exactly 100 mL.
function bilingualServing(raw,tokens){
 const declarations=[],columns=[];
 let competing=false;
 for(const [i,t] of tokens.entries()){
   if(/^(?:servingsize\/?食用[份分]量|食用[份分]量\/?serving(?:size)?):/i.test(t))declarations.push(i);
   else if(/^(?:perserving\/?每食用[份分]量|每食用[份分]量(?:\/perserv?ing)?)$/i.test(t))columns.push(i);
   else if(/每100|每百|per100|servingsize|每份|每一份|每食用[份分]量|^100(?:$|公克|克|g|ml|毫升)/i.test(t))competing=true;
 }
 if(!declarations.length||!columns.length)return null;
 if(competing||declarations.length!==1||columns.length!==1)return {conflict:true};
 const [index]=declarations,[header]=columns;
 const amount=tokens[index].match(/^[^:]+:([1-9]\d*(?:\.\d+)?|0\.\d*[1-9]\d*)(克\/?g|g\/?克|毫升\/?ml|ml\/?毫升)$/i);
 if(!amount||!uprightBilingualRows(raw))return null;
 const column=bounds(raw[header]);
 if(bounds(raw[index]).cy>=column.cy)return null;
 const unit=amount[2].includes('克')?'g':'ml';
 return {index,column,text:'每份('+amount[1]+unit+')',reason:'bilingual-serving'};
}
function pairedCells(raw){
 const labels=new Set(),cells=new Map();
 for(const [i,item] of raw.entries()){
   const token=item.text.normalize('NFKC').replace(/\s/g,'');
   const match=pairedNames.find(([,pattern])=>pattern.test(token));
   if(match){
     labels.add(match[0]);
     // Existing bilingual anchors must retain their original evidence type.
     // They corroborate local reads of damaged labels in recoverRows.
     if(!names.some(([re])=>re.test(token)))cells.set(i,[match[0],'paired-core-label']);
     continue;
   }
   const amount=token.match(/^(\d+(?:\.\d+)?)(g\/?克|克\/?g|kcal\/?千卡|千卡\/?kcal)$/i);
   if(amount)cells.set(i,[amount[1]+(amount[2].includes('克')?'g':'kcal'),'paired-equivalent-unit']);
 }
 return labels.size>=2?cells:null;
}
// A mass printed for one pack is a serving only if the column says so.
// Competing per-100 headers make the column order ambiguous even when
// the other column has no detected values.
function packServing(raw,{basisBoxes,titleBoxes,coreLabelBoxes}){
 const tokens=raw.map(b=>b.text.normalize('NFKC').replace(/\s/g,''));
 const index=tokens.findIndex(t=>t.startsWith('每份食用量:'));
 if(index<0)return null;
 const match=/^每份食用量:1(?:袋|包)\(((?:[1-9]\d*(?:\.\d+)?|0\.\d*[1-9]\d*))(克|g)\)$/.exec(tokens[index]);
 if(!match)return null;
 const header=tokens.indexOf('每份');
 if(header<0)return null;
 if(basisBoxes.length||titleBoxes.length!==1||coreLabelBoxes.length<2||
    tokens.some((t,i)=>i!==index&&i!==header&&/每份|每一份|每百|每100|per100|servingsize|^100(?:$|公克|克|g|ml|毫升)/i.test(t)))return {conflict:true};
 const y=bounds(raw[index]).cy,column=bounds(raw[header]);
 if(y<=bounds(titleBoxes[0]).cy||y>=column.cy||coreLabelBoxes.some(b=>bounds(b).cy<=column.cy))return null;
 return {index,column,text:'每份('+match[1]+match[2]+')'};
}
function ambiguousServing(t){
 return {...t,status:'retake-uncertain-table',message:'请确认每份与每百列，仅保留一个计量基准。',
   basis:{kind:'unknown',amount:null,unit:null,raw:null},rows:[],
   evidence:{...t.evidence,servingConflict:true}};
}
// A slash can separate lines of one bilingual label. Require the matching
// translation in the same column, without borrowing another nutrient's text.
function wrappedLabel(raw,index){
 const label=raw[index],token=label.text.normalize('NFKC').trim();
 if(!token.endsWith('/'))return null;
 const name=token.slice(0,-1);
 const entry=pairedNames.find(([cn])=>cn===name);
 if(!entry)return null;
 const a=bounds(label);
 const below=raw.filter(b=>{
   if(b===label||!/^\/?[A-Za-z ,]+$/.test(b.text.trim()))return false;
   const q=bounds(b);
   return q.cy>a.cy&&q.cy-a.cy<=1.3*a.h&&Math.abs(a.l-q.l)<=.5*a.h;
 });
 if(below.length!==1||!entry[1].test(token+below[0].text.replace(/\s/g,'')))return null;
 return {name,part:raw.indexOf(below[0])};
}
// A bare "per serving" heading licenses counts of servings only. Never
// manufacture a weight or substitute a per-100 basis to parse the rows.
function servingWithoutSize(raw,initial){
 const e=initial.evidence;
 if(e.basisBoxes.length||e.titleBoxes.length!==1||e.duplicateIndexes.length||e.coreLabelBoxes.length<4)return null;
 const tokens=raw.map(b=>compact(b.text)),index=tokens.indexOf('每份');
 if(index<0||raw[index].score<.9)return null;
 const column=bounds(raw[index]);
 if(tokens.some((s,i)=>i!==index&&(
   /每|份|食用量|per|serving|100(?:克|毫升|g|ml)|^100$/i.test(s)||
   (bounds(raw[i]).cy<=column.cy+column.h/2&&/\d/.test(s)))))return null;
 if(raw.some(b=>bounds(b).cy>column.cy&&/^\d/.test(compact(b.text))&&
    !compact(b.text).endsWith('%')&&Math.abs(bounds(b).cx-column.cx)>column.h))return null;
 const left=raw.filter(b=>compact(b.text)==='项目'),right=raw.filter(b=>/^(?:NRV|营养素参考值)%$/i.test(compact(b.text)));
 if(left.length!==1||right.length!==1||bounds(e.titleBoxes[0]).cy>=column.cy||
    bounds(left[0]).r>=column.l||bounds(right[0]).l<=column.r||
    [left[0],right[0]].some(b=>Math.abs(bounds(b).cy-column.cy)>.5*column.h))return null;
 const parsed=tableCandidates(raw);
 const rows=coreFields.map(({fieldId,name})=>{
   const found=parsed.rows.find(r=>r.name===name);
   if(!found)return {fieldId,name,value:null,unit:null,labelRaw:null,valueRaw:null,requiresConfirmation:true,
     warning:'未识别，请核对原图',evidence:{reason:'missing-label',labelBox:null,selectedValueBox:null,candidates:[]}};
   return {...found,fieldId};
 });
 if(rows.slice(0,4).some(r=>!r.value))return null;
 for(const r of rows){
   if(!r.evidence.labelBox)continue;
   const label=bounds(r.evidence.labelBox),cell=r.evidence.selectedValueBox;
   if(!cell||label.r>=column.l||label.cy<=column.cy)return null;
   const v=bounds(cell);
   if(v.cy<=column.cy||v.cx<column.l||v.cx>column.r||v.r>=bounds(right[0]).l)return null;
 }
 const basisBox={...raw[index],index};
 return {...initial,status:'single-table-candidate',message:'仅按份记录，未标明每份重量或容量，请核对原图。',
   basis:{kind:'perServing',amount:null,unit:null,raw:basisBox.text},rows,
   evidence:{...e,basisBoxes:[basisBox],changes:[{index,original:basisBox.text,text:basisBox.text,
     reason:'serving-without-declared-size',status:'review'}]}};
}
export function parsePass(raw){
 const initial=singleTableCandidates(raw);
 if(multiple(initial)||initial.evidence.invalidIndexes.length||!Array.isArray(raw))return initial;
 const context=initial.evidence.basisBoxes.length===1&&(initial.evidence.titleBoxes.length===1||initial.evidence.coreLabelBoxes.length>=2);
 const pack=raw.some(b=>b.text.includes('每份')||b.text.includes('食用量'))?packServing(raw,initial.evidence):null;
 const serving=pack??(raw.some(b=>/serving/i.test(b.text))?
   bilingualServing(raw,raw.map(b=>b.text.normalize('NFKC').replace(/\s/g,''))):null);
 if(serving?.conflict)return ambiguousServing(initial);
 if(!serving&&!initial.evidence.basisBoxes.length&&raw.some(b=>b.text.includes('每份'))){
   const bare=servingWithoutSize(raw,initial);
   if(bare)return bare;
 }
 const paired=(initial.evidence.basisBoxes.length===1||serving?.reason)?pairedCells(raw):null;
 const changes=[];
 const items=raw.map((item,index)=>{
   const wrapped=context&&item.text.includes('/')&&wrappedLabel(raw,index);
   if(wrapped){
     changes.push({index,original:item.text,text:wrapped.name,reason:'wrapped-bilingual-label',
       status:'review',parts:[index,wrapped.part].map(i=>({...raw[i],index:i}))});
     return {...item,text:wrapped.name};
   }
   const [text,reason]=serving?.index===index?[serving.text,serving.reason??'single-pack-serving']:paired?.get(index)??normalize(item.text,context);
   if(reason)changes.push({index,original:item.text,text,reason,status:'review'});
   return {...item,text};
 });
 if(candidate(initial)&&initial.evidence.titleBoxes.length===1)separateNrv(items,changes);
 const split=candidate(initial)&&initial.rows[0].evidence.reason==='missing-label'&&
   initial.evidence.titleBoxes.length===1&&splitEnergyLabel(raw);
 if(split){
   items[split[0]].text='能量';
   changes.push({index:split[0],original:raw[split[0]].text,text:'能量',reason:'split-energy-label',
     status:'review',parts:split.map(index=>({...raw[index],index}))});
 }
 if(candidate(initial)&&context&&initial.evidence.titleBoxes.length===1)repairCells(initial,items,changes);
 else if(candidate(initial)&&context&&!initial.evidence.titleBoxes.length&&!changes.length&&
    items.some(b=>literal(b).endsWith('克(9)')))repeatedGramColumn(initial,items,changes);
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
 if(serving){
   const selected=parsed.rows.filter(r=>r.value!=null).map(r=>r.evidence.selectedValueBox);
   if(selected.length<2||selected.some(cell=>{
     if(!cell)return true;
     const v=bounds(cell);
     return v.cy<=serving.column.cy||v.r<serving.column.l||v.l>serving.column.r;
   }))return ambiguousServing(initial);
   parsed.evidence.basisBoxes=parsed.evidence.basisBoxes.map(original);
   parsed.basis.raw=raw[serving.index].text;
 }
 parsed.evidence.changes=changes;
 parsed.evidence.coreLabelBoxes=parsed.evidence.coreLabelBoxes.map(original);
 for(const r of parsed.rows){
   const e=r.evidence;
   e.labelBox=original(e.labelBox);e.selectedValueBox=original(e.selectedValueBox);
   if(split&&e.labelBox?.index===split[0]){
     e.labelParts=changes.find(c=>c.reason==='split-energy-label').parts;
     e.status='review';
   }
   for(const c of e.candidates)c.valueBox=original(c.valueBox);
   // A second gram amount on the same row must not win just because
   // the other cell has a damaged parenthesized unit.
   if(r.value!=null&&r.fieldId!=='energy'&&e.candidates.some(c=>
      c.valueBox.index!==e.selectedValueBox?.index&&c.residual<=c.tolerance&&
      /^\d+(?:\.\d+)?克\(9\)$/.test(literal(c.valueBox)))){
     r.value=null;r.unit=null;r.valueRaw=null;r.warning='同行存在多个克重，请核对原图';
     e.reason='ambiguous-values';e.status='review';e.selectedValueBox=null;
   }
   if(changes.some(c=>[e.labelBox?.index,e.selectedValueBox?.index].includes(c.index))){
     r.labelRaw=e.labelBox?.text;r.valueRaw=e.selectedValueBox?.text??null;r.warning='标签或单位有识别差异，请对照原图核对';
   }
 }
 return parsed;
}
const conflict=r=>({...r,value:null,unit:null,valueRaw:null,warning:'两次结果不一致，请核对原图',evidence:{...r.evidence,reason:'disagreement',selectedValueBox:null}});
const numericSource=r=>r.evidence.candidates.filter(c=>c.residual<=c.tolerance&&c.reason==='invalid-magnitude'&&/^\d+(?:\.\d+)?$/.test(compact(c.valueBox.text)));
function samePosition(original,local,region){
 const a=bounds(original),b=bounds(local);
 return Math.abs(b.cx+region.x-a.cx)<a.h*.5&&Math.abs(b.cy+region.y-a.cy)<a.h*.4;
}

// Two reads of the same pixels corroborate location and digits, not certainty.
// Only an explicitly named energy row with a separate NRV column qualifies.
function energyUnitEvidence(row){
 const e=row.evidence;
 if(row.value||e.reason!=='no-compatible-value'||e.labelBox?.text.trim()!=='能量')return null;
 const boxes=e.candidates.filter(c=>c.residual<=c.tolerance).map(c=>c.valueBox);
 const values=boxes.filter(b=>!compact(b.text).includes('%'));
 if(values.length!==1||values[0].score<.90||!/^(\d+)干焦$/.test(values[0].text.trim()))return null;
 const percent=boxes.filter(b=>/^\d+%$/.test(compact(b.text))&&bounds(b).l>bounds(values[0]).r);
 return {source:values[0],label:e.labelBox,percent};
}

function corroboratedEnergyUnit(a,b,region){
 const x=energyUnitEvidence(a),y=energyUnitEvidence(b);
 if(!x||!y||x.source.text.trim()!==y.source.text.trim()||
    !samePosition(x.label,y.label,region)||!samePosition(x.source,y.source,region)||
    y.percent.length!==1||x.percent.length>1||
    x.percent.some(p=>compact(p.text)!==compact(y.percent[0].text)))return null;
 return proposal(a,x.source.text.trim().slice(0,-2),'千焦','energy-unit-with-named-row-and-crop',
   [y.source,y.label,y.percent[0]],x.source);
}

// An explicit kJ column can survive a missing label. Never infer an
// amount from row order. Match original and crop in source coordinates.
function recoverTopRows(a,b,raw,second,region){
 if(!region||!candidate(a)||multiple(b)||a.rows[0].evidence.reason!=='missing-label'||
    (b.rows?.[0]&&b.rows[0].evidence.reason!=='missing-label')||![a,b].every(t=>t.evidence.invalidIndexes.length===0&&
      t.evidence.titleBoxes.length===1&&t.evidence.basisBoxes.length===1))return;
 const [header,local]=[a,b].map(t=>t.evidence.basisBoxes[0]);
 if(literal(header)!==literal(local)||!samePosition(header,local,region))return;
 const energy=/^(\d+)(?:[千干]焦\([kK]J\)|[kK]J)$/;
 const unique=(items,re)=>{
   const hits=items.filter(x=>re.test(literal(x)));
   return hits.length===1?hits[0]:null;
 };
 if([raw,second].some(items=>items.filter(c=>/\d.*(?:千焦|干焦|kJ|千卡|kcal)/i.test(literal(c))).length!==1))return;
 const x=unique(raw,energy),y=unique(second,energy);
 if(!x||!y||!samePosition(x,y,region)||Math.min(x.score,y.score)<.85||
    literal(x).replace('干焦','千焦')!==literal(y)||literal(y).includes('干'))return;
 const e=bounds(x),head=bounds(header),h=e.h;
 if(e.cy-head.cy<.5*h||e.cy-head.cy>1.8*h||Math.abs(e.cx-head.cx)>h)return;
 const aligned=(items,val)=>{
   const u=bounds(val);
   return !items.some(i=>i!==val&&/\d/.test(literal(i))&&!literal(i).endsWith('%')&&
     Math.abs(bounds(i).cy-u.cy)<.45*u.h&&bounds(i).r>u.l&&bounds(i).l<u.r);
 };
 if(!aligned(raw,x)||!aligned(second,y))return;
 const [row,protein,fat,carbs]=a.rows;
 if(row.value||!carbs.value||!(fat.value||protein.value))return;
 const g=/^\d+(?:\.\d+)?(?:g|克\(g\))$/;
 const below=raw.filter(c=>g.test(literal(c))&&bounds(c).cy>e.cy&&Math.abs(bounds(c).cx-e.cx)<h)
    .sort((i,j)=>bounds(i).cy-bounds(j).cy);
 const [p,f]=below;
 if(!f||!aligned(raw,p)||!aligned(raw,f))return;
 const step=bounds(p).cy-e.cy;
 if(step<.5*h||step>1.6*h||Math.abs(bounds(f).cy-bounds(p).cy-step)>.3*step)return;
 const match=cell=>second.filter(c=>literal(c)===literal(cell)&&samePosition(cell,c,region));
 const ps=match(p),fs=match(f);
 if(ps.length!==1||fs.length!==1||!aligned(second,ps[0])||!aligned(second,fs[0])||[p,f,ps[0],fs[0]].some(c=>c.score<.85)||
    [protein,fat].some((r,i)=>r.value&&r.value!==literal(below[i]).match(/^[\d.]+/)[0]))return;
 const unit=literal(y).includes('千焦')?'千焦':'kJ';
 a.rows[0]=proposal(row,literal(y).match(energy)[1],unit,'coincident-energy-units',[y,ps[0],fs[0]],x);
 if(!candidate(b)||!fat.value||protein.evidence.reason!=='missing-label'||b.rows[1].evidence.reason!=='missing-label')return;
 const label=b.rows[2].evidence.labelBox;
 if(!label||literal(label)!=='脂肪')return;
 const q=bounds(ps[0]),anchor=bounds(label);
 const parts=second.filter(c=>bounds(c).l>=anchor.l-.3*h&&bounds(c).r<q.l&&Math.abs(bounds(c).cy-q.cy)<.3*h)
    .sort((i,j)=>bounds(i).l-bounds(j).l);
 if(parts.length!==2||parts.map(literal).join('')!=='蛋质'||parts.some(c=>c.score<.9)||
    Math.abs(bounds(parts[0]).l-anchor.l)>.3*h||Math.abs(bounds(parts[1]).l-bounds(parts[0]).r)>.95*h||
    Math.abs(anchor.cy-q.cy-step)>.3*step)return;
 a.rows[1]=proposal(protein,literal(p).match(/^[\d.]+/)[0],'g','split-protein-with-confirmed-column',[ps[0],...parts],p);
}
// An explicit serving amount and a separate "per serving" column can
// coexist. Recheck a bounded region only when the full pass shows one
// title and one amount column, but no usable nutrient labels.
function servingRegion(raw,t,width,height){
 const e=t.evidence;
 if(t.status!=='retake-uncertain-table'||e.invalidIndexes.length||e.coreLabelBoxes.length||
    e.titleBoxes.length!==1||e.basisBoxes.length!==1||!/^每份\d+(?:\.\d+)?(?:g|克|ml|毫升),?$/i.test(literal(e.basisBoxes[0])))return null;
 const matches=re=>raw.filter(b=>re.test(literal(b))).map(bounds);
 const item=matches(/^项目$/),column=matches(/^每份$/),energy=matches(/^\d+kJ$/),salt=matches(/^\d+mg$/);
 if([item,column,energy,salt].some(list=>list.length!==1))return null;
 const head=bounds(e.titleBoxes[0]),a=energy[0],z=salt[0],l=item[0],u=column[0];
 const grams=matches(/^\d+(?:\.\d+)?g$/).sort((a,b)=>a.cy-b.cy);
 if(grams.length<3||grams.length>8||head.b>=u.cy||l.r>=u.l||u.cy>=a.cy)return null;
 const step=(z.cy-a.cy)/(grams.length+1);
 if(step<.5*a.h||step>1.5*a.h||Math.abs(l.cy-u.cy)>step||
    [u,...grams,z].some(b=>Math.abs(b.l-a.l)>step)||
    grams.some((b,i)=>Math.abs(b.cy-a.cy-step*(i+1))>.3*step))return null;
 const percentages=matches(/^\d+%$/).filter(b=>b.l>a.r&&b.cy>a.cy&&b.cy<=z.b);
 if(!percentages.length)return null;
 const x=Math.max(0,Math.floor(l.l-2*step)),y=Math.max(0,Math.floor(head.t-step));
 const r=Math.min(width,Math.ceil(Math.max(...percentages.map(b=>b.r))+2*step));
 const bottom=Math.min(height,Math.ceil(z.b+2*step));
 return {x,y,w:r-x,h:bottom-y};
}
function recoverServing(raw,a,second,b,region){
 if(!region||!candidate(b)||!servingRegion(raw,a,Infinity,Infinity)||b.basis.kind!=='perServing'||
    b.evidence.basisBoxes.length!==1||b.evidence.titleBoxes.length!==1||
    !b.rows[2].value||!b.rows[3].value||b.rows[0].value)return a;
 const basis=a.evidence.basisBoxes[0],local=b.evidence.basisBoxes[0];
 if(literal(basis).replace(/,$/,'')!=='每份'+b.basis.amount+b.basis.unit||
    Math.abs(bounds(local).l+region.x-bounds(basis).l)>bounds(basis).h*.5||
    Math.abs(bounds(local).cy+region.y-bounds(basis).cy)>bounds(basis).h*.5||
    !samePosition(a.evidence.titleBoxes[0],b.evidence.titleBoxes[0],region))return a;
 const unique=(items,re)=>{
   const hits=items.filter(v=>re.test(literal(v)));
   return hits.length===1?hits[0]:null;
 };
 const paired=cell=>cell&&cell.score>=.8&&raw.filter(v=>literal(v)===literal(cell)&&
   v.score>=.8&&samePosition(v,cell,region)).length===1;
 const cells=b.rows.slice(2,4).map(r=>r.evidence.selectedValueBox);
 if(!cells.every(paired)||b.rows[2].evidence.labelBox?.text!=='脂肪'||
    b.rows[3].evidence.labelBox?.text!=='碳水化合物')return a;
 const energy=unique(second,/^\d+kJ$/);
 const lead=unique(second,/^能蛋$/),end=unique(second,/^量$/),suffix=unique(second,/^[白百]质$/);
 if(!paired(energy)||!lead||!end||!suffix||lead.score<.9||end.score<.9||suffix.score<.75)return a;
 const top=bounds(energy),fat=bounds(cells[0]),step=(fat.cy-top.cy)/2;
 const protein=unique(second.filter(v=>bounds(v).cy>top.cy&&bounds(v).cy<fat.cy&&/\d/.test(literal(v))&&
   Math.abs(bounds(v).l-top.l)<step),/^\d+(?:\.\d+)?g$/);
 if(step<=0||!paired(protein)||Math.abs(bounds(protein).cy-top.cy-step)>.25*step)return a;
 if(b.rows[1].value&&(b.rows[1].value!==literal(protein).slice(0,-1)||
    b.rows[1].evidence.selectedValueBox?.index!==second.indexOf(protein)))return a;
 const left=bounds(lead),u=bounds(end),v=bounds(suffix);
 if(left.t>top.cy||left.b<bounds(protein).cy||left.cx>=Math.min(u.cx,v.cx)||
    Math.abs(u.l-left.r)>.5*step||Math.abs(v.l-left.r)>.5*step||Math.max(u.r,v.r)>=top.l||
    Math.abs(u.cy-top.cy)>.4*step||Math.abs(v.cy-bounds(protein).cy)>.4*step)return a;
 for(const cell of [energy,protein,...cells]){
   const q=bounds(cell);
   if([second,raw].some(items=>items.filter(item=>{
     const d=bounds(item),dx=items===raw?region.x:0,dy=items===raw?region.y:0;
     return /\d/.test(literal(item))&&Math.abs(d.cy-dy-q.cy)<.45*step&&d.r-dx>q.l&&d.l-dx<q.r;
   }).length!==1))return a;
 }
 b.rows[0]=proposal(b.rows[0],literal(energy).slice(0,-2),'kJ','split-serving-energy',[energy,lead,end],energy);
 if(!b.rows[1].value)b.rows[1]=proposal(b.rows[1],literal(protein).slice(0,-1),'g','split-serving-protein',[protein,lead,suffix],protein);
 for(const r of b.rows.slice(0,4)){r.evidence.pass='crop';r.requiresConfirmation=true;}
 b.evidence.changes.push({original:basis.text,text:local.text,reason:'serving-region',status:'review',region});
 return b;
}
export function resolvePasses(raw,second,region){
 const a=parsePass(raw),b=parsePass(second);
 if(multiple(b))return b;
 if(!candidate(a))return recoverServing(raw,a,second,b,region);
 if(!candidate(b)){
   recoverTopRows(a,b,raw,second,region);
   return a;
 }
 if(a.basis.kind!==b.basis.kind||a.basis.amount!==b.basis.amount||compact(a.basis.unit)!==compact(b.basis.unit))return singleTableCandidates([]);
 if(region&&!a.rows[0].value&&!b.rows[0].value){
   a.rows[0]=corroboratedEnergyUnit(a.rows[0],b.rows[0],region)??a.rows[0];
 }
 a.rows=a.rows.map((r,i)=>{
   const other=b.rows[i];
   if(!other.value)return r;
   if(i===0&&other.evidence.labelParts&&!r.value){
     const tokens=raw.filter(v=>/^\d+(?:\.\d+)?(?:kJ|千焦|千卡|kcal)$/i.test(v.text.trim()));
     if(tokens.length!==1||tokens[0].text.trim()!==other.evidence.selectedValueBox?.text.trim()||
        !region||!samePosition(tokens[0],other.evidence.selectedValueBox,region))return r;
   }
   if(r.value)return r.value===other.value&&compact(r.unit)===compact(other.unit)?r:conflict(r);
   if(r.evidence.reason==='ambiguous-values'||r.evidence.reason==='shared-value'||numericSource(r).some(c=>compact(c.valueBox.text)!==other.value))return r;
   return {...other,warning:'局部复识，请核对原图',evidence:{...other.evidence,pass:'crop'}};
 });
 recoverTopRows(a,b,raw,second,region);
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
function fatBetweenNamedRows(raw,t){
 const indexes=raw.flatMap((b,i)=>b.text.trim()==='脂防'?[i]:[]);
 if(indexes.length!==1)return null;
 const [index]=indexes,source=raw[index],label=bounds(source);
 const [,protein,,carbs]=t.rows;
 if(![protein,carbs].every(r=>r.value&&r.evidence.labelBox&&r.evidence.selectedValueBox&&!r.evidence.pass))return null;
 const above=bounds(protein.evidence.labelBox),below=bounds(carbs.evidence.labelBox);
 if(!(above.cy<label.cy&&label.cy<below.cy)||
    [above,below].some(b=>Math.abs(b.l-label.l)>label.h*.5))return null;
 const paired=parsePass(raw.map((b,i)=>i===index?{...b,text:'脂肪'}:b));
 if(!candidate(paired))return null;
 const fat=paired.rows[2],e=fat.evidence,value=e.selectedValueBox;
 const fused=paired.evidence.changes.find(c=>c.reason==='separate-nrv'&&c.index===value?.index);
 if(!fat.value||e.labelBox?.index!==index||!value||
    !/^\d+(?:\.\d+)?(?:克|g)(?:\(g\))?$/i.test(fused?.text??value.text.normalize('NFKC').replace(/\s/g,''))||
    t.rows.some(r=>r.evidence.selectedValueBox?.index===value.index))return null;
 const nearby=e.candidates.filter(c=>c.residual<=c.tolerance).map(c=>c.valueBox);
 const pct=nearby.filter(b=>/^\d+%$/.test(compact(b.text))&&bounds(b).l>bounds(value).r);
 if(fused?nearby.length!==1:nearby.length!==2||pct.length!==1)return null;
 const original={...source,index};
 const result=proposal({...fat,labelRaw:source.text,evidence:{...e,labelBox:original}},
   fat.value,fat.unit,'fat-label-between-protein-and-carbs',[value,...pct],original);
 return {...result,warning:'脂肪行名称有识别差异，请对照原图核对'};
}

// On curved packaging the label and amount columns can have different
// local slopes. Use a known energy pair to measure the vertical offset.
// Commit only after the entire block agrees, including every existing value.
function recoverOffsetColumn(t){
 const block=t.rows.slice(0,4),energy=block[0].evidence;
 if(energy.reason!=='unique-value'||!energy.selectedValueBox||
    t.evidence.titleBoxes.length!==1||t.evidence.changes.length||
    !block.some(r=>!r.value)||!block.every(r=>r.evidence.labelBox?.text.trim()===r.name&&
      ['unique-value','ambiguous-values','shared-value'].includes(r.evidence.reason)))return;
 const labels=block.map(r=>bounds(r.evidence.labelBox));
 const gaps=labels.slice(1).map((b,i)=>b.cy-labels[i].cy);
 const pitch=median([...gaps]),anchor=bounds(energy.selectedValueBox);
 const offset=anchor.cy-labels[0].cy;
 if(pitch<=0||Math.abs(offset)<.2*pitch||Math.abs(offset)>.5*pitch||
    gaps.some(g=>Math.abs(g-pitch)>.2*pitch)||
    labels.some(b=>Math.abs(b.l-labels[0].l)>.4*pitch||b.r>=anchor.l))return;
 const pending=[];
 for(const [i,row] of block.entries()){
   if(!i)continue;
   const expected=labels[i].cy+offset;
   const nearby=row.evidence.candidates.map(c=>c.valueBox).filter(b=>
     !/^\d+%$/.test(compact(b.text))&&Math.abs(bounds(b).cy-expected)<.5*pitch);
   if(nearby.length!==1)return;
   const box=nearby[0],v=bounds(box);
   const m=box.text.normalize('NFKC').trim().match(/^(\d+(?:\.\d+)?)(克|g)(?:\(g\))?$/i);
   if(!m||Math.abs(v.cy-expected)>.24*pitch||v.l<=labels[i].r||
      Math.abs(v.r-anchor.r)>.35*pitch||
      t.rows.some(r=>r!==row&&r.evidence.selectedValueBox?.index===box.index))return;
   if(row.value){
     if(row.evidence.selectedValueBox?.index!==box.index)return;
     continue;
   }
   pending.push([i,{...row,value:m[1],unit:m[2],valueRaw:box.text,requiresConfirmation:true,
     warning:'按整列位置匹配，请核对原图',
     evidence:{...row.evidence,selectedValueBox:box,reason:'energy-anchored-column',status:'review',
       previousReason:row.evidence.reason,anchorIndex:energy.selectedValueBox.index,pitch,offset,residual:v.cy-expected}}]);
 }
 for(const [i,row] of pending)t.rows[i]=row;
}

// Both local crops must actually read the full amount and unit. A matching
// neighbouring gram cell supplies layout evidence, not the recovered digits.
function corroboratedGram(raw,t,i,source,crops,match){
 if(crops.length!==2||t.evidence.titleBoxes.length!==1||t.evidence.basisBoxes.length!==1||
    !raw.some(b=>literal(b)==='NRV%')||!t.rows[0].value||!t.rows[1].value)return null;
 const label=t.rows[i].evidence.labelBox;
 if(!label||!['脂肪','膳食纤维'].includes(literal(label))||label.score<.95)return null;
 const [text,value]=match;
 if(!/^\d+\.\dg$/.test(text)||![value+'8',value+'9'].includes(literal(source)))return null;
 const a=bounds(source);
 if(crops.some(c=>literal(c)!==text||!(c.score>=.9&&c.score>source.score)||
     !(c.x<=a.l&&c.x+c.w>=a.r&&Math.abs(c.y+c.h/2-a.cy)<1&&Math.abs(c.h-.8*a.h)<1)))return null;
 const sameRow=t.rows[i].evidence.candidates.filter(c=>c.residual<=c.tolerance);
 const nrv=sameRow.find(c=>/^\d+%$/.test(literal(c.valueBox)))?.valueBox;
 if(sameRow.length!==2||!nrv||bounds(nrv).l<=a.r)return null;
 if(t.rows.some((r,k)=>k!==i&&r.evidence.candidates.some(c=>c.valueBox.index===source.index&&c.residual<=c.tolerance)))return null;
 const column=raw.filter(b=>Math.abs(bounds(b).cx-a.cx)<.5*a.h);
 if(column.some(b=>/^\d+\.\d{2,}(?:g|克)$/.test(literal(b))))return null;
 const peer=column.find(b=>{
   const q=bounds(b);
   return b.score>=.95&&/^\d+\.\dg$/.test(literal(b))&&literal(b).length===text.length&&
     a.cy-q.cy>.5*a.h&&a.cy-q.cy<1.5*a.h&&Math.abs(q.r-q.l-(a.r-a.l))<.25*a.h;
 });
 if(!peer)return null;
 const result=proposal(t.rows[i],value,'g','gram-replays-with-aligned-peer',crops,source);
 result.evidence.gramPeer=peer;
 result.evidence.nrvBox=nrv;
 return result;
}
export function recover(raw,lines=[],crop=null){
 return confirmEnergyContext(raw,recoverRows(raw,lines,crop),lines);
}
function recoverRows(raw,lines,crop){
 const t=crop?resolvePasses(raw,crop.result.items,crop.region):parsePass(raw);
 t.policyVersion='desktop-recovery-v2';
 if(!candidate(t))return t;
 if(!crop&&!lines.length)recoverOffsetColumn(t);
 const reads=(type,index)=>lines.filter(l=>l.type===type&&(index===undefined||l.index===index));
 const corroborated=[];
 const units=[];
 for(const [i,row] of t.rows.entries()){
   if(row.value||row.evidence.reason!=='no-compatible-value')continue;
   const sources=numericSource(row);
   if(i>0&&sources.length===1&&row.evidence.candidates.filter(c=>c.residual<=c.tolerance&&!c.valueBox.text.includes('%')).length===1){
     const token=compact(sources[0].valueBox.text);
     const crops=reads('unit',i);
     const match=sameRead(crops,/^(\d+(?:\.\d+)?)\s*(g|克)$/i);
     if(match&&!crop){
       const supported=corroboratedGram(raw,t,i,sources[0].valueBox,crops,match);
       if(supported)corroborated.push([i,supported]);
     }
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
 for(const [i,supported] of corroborated)if(!t.rows[i].value)t.rows[i]=supported;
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
 if(!indices.size){
   const fat=fatBetweenNamedRows(raw,t);
   if(fat)t.rows[2]=fat;
   return t;
 }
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
 if(rect?.slope){
   ctx.translate(rect.w/2,rect.h/2);
   ctx.rotate(-Math.atan(rect.slope));
   ctx.drawImage(bitmap,-rect.x-rect.w/2,-rect.y-rect.h/2);
 }else if(rect)ctx.drawImage(bitmap,rect.x,rect.y,rect.w,rect.h,0,0,rect.w,rect.h);
 else{
   ctx.translate(angle===90||angle===180?canvas.width:0,angle===180||angle===270?canvas.height:0);
   ctx.rotate(angle*Math.PI/180);ctx.drawImage(bitmap,0,0);
 }
 return canvas;
}

function qualityMetrics(image,b){
 const a=bounds(b);
 const x=Math.max(0,Math.floor(a.l)),y=Math.max(0,Math.floor(a.t));
 const w=Math.min(image.width-x,Math.ceil(a.r)-x),h=Math.min(image.height-y,Math.ceil(a.b)-y);
 if(w<8||h<8)return null;
 const data=image.read(x,y,w,h);
 const hist=new Uint32Array(256),edge=new Uint32Array(256);
 const sums=new Uint32Array(w);
 let glareRows=0,white=0,mid=0;
 for(let j=0;j<h;j++){
   let saturated=0;
   for(let i=0;i<w;i++){
     const k=(j*w+i)*4;
     const v=(data[k]+2*data[k+1]+data[k+2])>>2;
     hist[v]++;
     sums[i]+=v;
     if(i)edge[Math.abs(v-((data[k-4]+2*data[k-3]+data[k-2])>>2))]++;
     if(i<.25*w&&Math.min(data[k],data[k+1],data[k+2])>=250)saturated++;
     if(i>=.25*w&&Math.min(data[k],data[k+1],data[k+2])>=250)mid++;
   }
   if(saturated>=.05*w)glareRows++;
   white+=saturated;
 }
 const quantile=(counts,q,n=w*h)=>{
   let acc=0;
   return counts.findIndex(c=>(acc+=c)>=q*n);
 };
 return {band:reflectedBand(sums,x,w,h),contrast:quantile(hist,.95)-quantile(hist,.05),peak:quantile(hist,.95),edge:quantile(edge,.98,(w-1)*h),glareRows:glareRows/h,white:white*4/(w*h),mid:mid*4/(3*w*h)};
}
function lowVisibility(metrics,weakLabels){
 // Broad clipping in a leading digit, corroborated by the same light
 // streak in an adjacent row. Uniform white paper is not a streak.
 const clipped=q=>q.peak>=250&&q.glareRows>=.75&&q.white>=.2&&q.mid<.02;
 if(metrics.some((q,i)=>clipped(q)&&metrics.some((r,j)=>Math.abs(i-j)===1&&
    r.glareRows>=.1&&r.white>=.04&&r.mid<.02&&r.peak<235)))return 'glare';
 if(weakLabels&&metrics.filter(q=>q.contrast<55&&q.peak<150&&q.edge<15).length>=3)return 'low-contrast';
 return null;
}
// Use final value boxes as anchors. Keep recognition and pixel evidence
// separate: projecting a box must never create a numeric candidate.
function visibilityRegions(t,raw){
 const selected=new Map(t.rows.map(r=>r.evidence?.selectedValueBox).filter(b=>Number.isInteger(b?.index)).map(b=>[b.index,b]));
 const regions=[];
 for(const [index,b] of raw.entries()){
   const value=selected.get(index);
   const sameBox=value&&JSON.stringify(value.poly)===JSON.stringify(b.poly);
   const text=literal(sameBox?value:b).replace(/\s/g,'');
   const m=text.match(/^(.*?)(\d+(?:\.\d+)?)(克(?:\([gG9]\)|g)?|g)(\d+%?|%)?$/i);
   if(!m||/毫$|\d/.test(m[1])||m[1]&&!/蛋白质|脂肪|碳水化合物|膳食纤维|糖/.test(m[1]))continue;
   const a=bounds(b);
   if(a.h<8||a.r-a.l<8)continue;
   const weight=s=>Array.from(s).reduce((n,c)=>n+(/[\u4e00-\u9fff]/.test(c)?1:.55),0);
   const unit=(a.r-a.l)/weight(text);
   regions.push({index,selected:!!sameBox,a,l:a.l+unit*weight(m[1]),
     r:a.r-unit*weight(m[4]??''),merged:!!(m[1]||m[4])});
 }
 if(!regions.length)return [];
 const anchors=regions.filter(b=>b.selected);
 const groups=(anchors.length?anchors:regions).map(b=>regions.filter(c=>Math.abs(c.r-b.r)<.7*b.a.h));
 const column=groups.sort((a,b)=>b.length-a.length)[0];
 const right=median(column.map(b=>b.r));
 return column.sort((a,b)=>a.a.cy-b.a.cy).map(b=>{
   const {a,index,selected,merged}=b;
   const r=merged?Math.max(b.r,Math.min(right,b.r+.35*a.h)):b.r;
   return {index,selected,merged,poly:[[Math.round(b.l),a.t],[Math.round(r),a.b]]};
 });
}

// A narrow bright band must persist down the patch, against a darker
// background, and continue at the same position in a neighbouring row.
function reflectedBand(sums,x,w,h){
 const background=median([...sums])/h;
 if(background>190)return null;
 let start=0,best=0,end=0;
 for(let i=0;i<w;i++){
   if(sums[i]<h*Math.max(230,background+65)){start=i+1;continue}
   if(i+1-start>best){best=i+1-start;end=i+1}
 }
 return best>=Math.max(3,.09*h)&&best<.48*w?{center:x+end-best/2,width:best}:null;
}
function alignedGlare(patches){
 return patches.some(({box,metrics},i)=>{
   const next=patches[i+1],band=metrics.band;
   if(!band||!next?.metrics.band)return false;
   const a=bounds(box),b=bounds(next.box),h=Math.max(a.h,b.h);
   return b.cy-a.cy>.55*h&&b.cy-a.cy<1.6*h&&
     Math.abs(next.metrics.band.center-band.center)<.35*h;
 });
}
export function checkVisibility(record,image){
 const t=record.candidates;
 if(!candidate(t))return record;
 const raw=record.result.items;
 const boxes=t.evidence?.stackRegions??visibilityRegions(t,raw);
 const patches=boxes.map(box=>({box,metrics:qualityMetrics(image,box)})).filter(p=>p.metrics);
 const weakLabels=['蛋白质','脂肪','碳水化合物'].some(name=>!raw.some(b=>literal(b)===name));
 const metrics=patches.map(p=>p.metrics);
 const reason=(metrics.length>=3&&lowVisibility(metrics,weakLabels))||
   (alignedGlare(patches)&&'glare');
 const status=reason?'retake':metrics.length<3?'insufficient-regions':'checked';
 const visibility={status,reason:reason||null,regions:patches.map(p=>p.box),metrics};
 if(status==='checked')return {...record,visibility};
 if(!reason)return {...record,visibility,candidates:{...t,requiresConfirmation:true,
   message:'数值区域定位不足，无法确认图片质量，请核对原图。',evidence:{...t.evidence,visibility}}};
 return {...record,visibility,candidates:{status:'retake-uncertain-table',rows:[],
   basis:{kind:'unknown',amount:null,unit:null,raw:null},requiresConfirmation:true,
   message:reason==='glare'?'数值区域反光，请调整角度后重拍。':'营养表文字模糊，请对焦后重拍。',
   evidence:{...t.evidence,visibility}}};
}

// Map the final upright value boxes onto the original canvas. Read only
// the small patches after orientation selection, never an abandoned trial.
function uprightReader(original,angle){
 const swapped=angle%180!==0;
 const width=swapped?original.height:original.width,height=swapped?original.width:original.height;
 return {width,height,read(x,y,w,h){
   if(!angle)return original.getContext('2d').getImageData(x,y,w,h).data;
   const c=document.createElement('canvas');c.width=w;c.height=h;
   const ctx=c.getContext('2d');
   ctx.translate((angle===90||angle===180?width:0)-x,(angle===180||angle===270?height:0)-y);
   ctx.rotate(angle*Math.PI/180);
   ctx.drawImage(original,0,0);
   return ctx.getImageData(0,0,w,h).data;
 }};
}

// GB 28050, Annex A. Forward check only. No value is derived from NRV.
const nrvReference={energy:8400,protein:60,fat:60,carbs:300,fiber:25};
function nrvConflict(row,pct){
 const scale=100/nrvReference[row.fieldId];
 // Allow half of each printed unit, including integer quantities.
 const digits=row.value.split('.')[1]?.length??0;
 const tolerance=.5+.5*10**(-digits)*scale;
 return Math.abs(Number(row.value)*scale-pct)>tolerance+1e-8;
}
function nrvAlarm(record){
 const t=record.candidates,raw=record.result.items;
 if(!candidate(t)||!['per100g','per100ml'].includes(t.basis.kind)||
    t.evidence.basisBoxes.length!==1||t.evidence.titleBoxes.length!==1)return;
 const headers=raw.filter(b=>/NRV|营养素参考值/i.test(literal(b)));
 if(headers.length!==1||!/^(?:NRV|营养素参考值)%$/i.test(literal(headers[0]))||
    !(headers[0].score>=.95))return;
 const h=bounds(headers[0]),base=bounds(t.evidence.basisBoxes[0]);
 if(h.l<=base.r||Math.abs(h.cy-base.cy)>.55*h.h)return;
 const aligned=[];
 for(const [index,row] of t.rows.entries()){
   const e=row.evidence,v=e.selectedValueBox,label=e.labelBox;
   if(e.reason!=='unique-value'||!v||!label||!(label.score>=.95)||
      !/^\d+(?:\.\d+)?$/.test(row.value)||literal(label)!==row.name||
      !(row.fieldId==='energy'?/^(?:千焦|kJ)$/i:/^(?:克|g)$/).test(row.unit)||
      literal(v)!==row.value+row.unit||raw[v.index]?.text!==v.text)continue;
   const near=e.candidates.filter(c=>c.residual<=c.tolerance);
   const p=near.find(c=>/^(?:0|[1-9]\d{0,2})%$/.test(literal(c.valueBox)))?.valueBox;
   if(near.length!==2||!near.some(c=>c.valueBox.index===v.index)||
      !p||!(p.score>=.95)||raw[p.index]?.text!==p.text)continue;
   const a=bounds(v),b=bounds(p);
   if(a.l<=bounds(label).r||a.r>=b.l||b.cx<h.l||b.cx>h.r||b.t<=h.b||
      Math.abs(a.cx-base.cx)>base.h||Math.abs(a.cy-b.cy)>.5*a.h||
      t.rows.some(other=>other!==row&&other.evidence.candidates?.some(c=>
        c.residual<=c.tolerance&&[v.index,p.index].includes(c.valueBox.index))))continue;
   aligned.push({index,v,p,conflict:nrvConflict(row,Number(literal(p).slice(0,-1)))});
 }
 // A shifted column or a different reference system is not a single bad cell.
 if(aligned.length<3||aligned.filter(x=>x.conflict).length!==1)return;
 const alarm=aligned.find(x=>x.conflict);
 if(aligned.some(x=>Math.abs(bounds(x.p).cx-bounds(alarm.p).cx)>.55*bounds(alarm.p).h))return;
 return alarm;
}
export async function reviewNrv(record,image,replay){
 const alarm=nrvAlarm(record);
 if(!alarm)return record;
 const {index,v,p}=alarm,t=record.candidates,row=t.rows[index];
 const rects=[];
 for(const [box,type] of [[v,'nrv-value'],[p,'nrv-percent']]){
   const a=bounds(box);
   for(const [ratio,pad] of [[.8,.15],[.94,.28]]){
     const x=Math.max(0,Math.round(a.l-a.h*pad)),y=Math.max(0,Math.round(a.cy-a.h*ratio/2));
     const w=Math.min(image.width,Math.round(a.r+a.h*pad))-x;
     const h=Math.min(image.height,Math.round(a.cy+a.h*ratio/2))-y;
     if(w<8||h<8)return record;
     rects.push({type,index,x,y,w,h});
   }
 }
 const batch=await replay(rects.map(({x,y,w,h})=>({width:w,height:h,rgba:image.read(x,y,w,h)})));
 if(batch.results.length!==rects.length)throw Error('Incomplete NRV replay');
 const reads=rects.map((b,i)=>({...b,...batch.results[i]}));
 const percents=reads.slice(2);
 const reliable=percents.some(b=>b.score>=.9&&literal(b)===literal(p))&&
   !percents.some(b=>b.score>=.85&&literal(b)!==literal(p));
 // A label can itself print inconsistent figures. Only retain an
 // independently corroborated literal, never a competing local reading.
 const confirmed=v.score>=.95&&reads.slice(0,2).every(b=>
   b.score>=.95&&literal(b)===literal(v));
 const audit={source:v,percent:p,reads,status:!reliable?'unconfirmed-percent':
   confirmed?'literal-confirmed':'unresolved'};
 const rows=t.rows.slice();
 // Even if a different local value would agree with the percentage,
 // this check may only withhold a conflicting result, never replace it.
 const evidence={...row.evidence,nrvCheck:audit};
 rows[index]=reliable&&!confirmed?{...row,value:null,unit:null,valueRaw:null,requiresConfirmation:true,
   warning:'含量与参考百分比冲突，请对照原图核对',evidence:{...evidence,
   status:'review',reason:'nrv-conflict',selectedValueBox:null}}:reliable?{...row,evidence,requiresConfirmation:true,
   warning:'原图含量复读一致，参考百分比不符，请核对'}:{...row,evidence};
 return {...record,lines:[...record.lines,...reads],candidates:{...t,rows}};
}

// predict and replay share one pinned Worker. Only an unambiguous single
// table can request additional recognition. Never try to crop away a second table.
// Use a common edge of the printed name column as the vertical guide.
// Numeric boxes never vote on the orientation of their own column.
function labelDrift(rows, original, header) {
  const anchors = rows.map(r => r.evidence.labelBox)
    .filter(b => original(b) && !/[0-9%]/.test(compact(b.text)))
    .map(bounds).filter(p => p.cy > header.b && p.h > 0);
  if (anchors.length < 3) return null;
  const height = median(anchors.map(p => p.h));
  const fits = [];
  for (const edge of ['l', 'r', 'cx']) {
    const slopes = [];
    for (const a of anchors) for (const b of anchors) {
      if (b.cy - a.cy >= height) slopes.push((b[edge]-a[edge])/(b.cy-a.cy));
    }
    if (!slopes.length) return null;
    const slope = median(slopes);
    const offsets = anchors.map(p => p[edge] - slope*p.cy);
    const residual = Math.max(...offsets) - Math.min(...offsets);
    if (residual <= height) fits.push({slope, residual});
  }
  if (!fits.length) return null;
  fits.sort((a,b) => a.residual - b.residual);
  const span = Math.max(...anchors.map(a => a.cy)) - header.cy;
  const best = fits[0];
  // Similar fits with incompatible directions cannot justify a veto.
  if (fits.some(f => f.residual <= best.residual + height/2 &&
    Math.abs(f.slope - best.slope)*span > height)) return null;
  return best;
}

// Compare only original upright boxes. A crop can reuse the same index
// in a different coordinate system. Never borrow another column's value.
export function checkBasisAlignment(record){
 const {candidates:t,result:{items}}=record;
 if(!candidate(t)||t.evidence.basisBoxes.length!==1)return record;
 const head=t.evidence.basisBoxes[0];
 function original(b){
   const src=items[b?.index];
   return !!(src?.poly && b?.poly && src.poly.length===b.poly.length) && src.poly.every(([x,y],i)=>b.poly[i][0]===x&&b.poly[i][1]===y);
 }
 if(!original(head))return record;
 const text=compact(head.text);
 const merged=/每份/.test(text)&&/每100(?:克|g|毫升|ml)/i.test(text);
 if(!merged&&!/^每(?:100(?:克|g|毫升|ml)(?:\((?:g|ml)\))?|份(?:\(?\d+(?:\.\d+)?(?:克|g|毫升|ml)\)?)?)$/i.test(text))return record;
 const h=bounds(head);
 // A serving declaration above the table is not a column header.
 if(!merged&&!items.some(b=>{
   if(!/^(?:项目|营养成分|营养素|NRV%|营养素参考值%?)$/i.test(compact(b.text)))return false;
   const a=bounds(b);
   return (a.r<h.l||a.l>h.r)&&Math.abs(a.cy-h.cy)<=Math.max(a.h,h.h);
 }))return record;
 const fit=labelDrift(t.rows, original, h);
 if (!fit) return record;
 const {slope:drift,residual}=fit;
 // A merged header has no sub-box coordinates. Its text order can
 // veto a reading on the opposite side but cannot supply a new value.
 const firstServing = text.indexOf('每份') < text.indexOf('每100');
 const targetLeft = (t.basis.kind==='perServing') === firstServing;
 let changed=false;
 const rows=t.rows.map(row=>{
   if(row.value==null)return row;
   const b=row.evidence.selectedValueBox;
   if(!original(b))return row;
   const a=bounds(b);
   if(a.cy<=h.b)return row;
   const dx=(a.cy-h.cy)*drift;
   if(merged){
     if(targetLeft ? a.l-dx<h.cx : a.r-dx>h.cx)return row;
   }else if(Math.max(h.l+dx-a.r,a.l-h.r-dx)<=residual)return row;
   changed=true;
   return {...row,value:null,unit:null,valueRaw:null,requiresConfirmation:true,
     warning:'数值列和计量基准无法对应，请核对原图',
     evidence:{...row.evidence,reason:'basis-column-conflict',status:'review',
       columnConflict:{header:head,valueBox:b,merged,drift},selectedValueBox:null}};
 });
 return changed?{...record,candidates:{...t,rows}}:record;
}

// Without a shared title, require one uninterrupted grid of explicit
// label/amount/percentage triples. Never assign a label by row position.
function continuationGrid(parts,headers,height,split,width,unknown){
 // Exclude only non-numeric fragments clipped at the image edge and
 // fully outside the grid. A second caption inside the grid still blocks.
 const edge=b=>width&&b.l>headers[5].r+height&&b.r>=width-1&&b.cy>headers[5].cy&&
   /^[\u4e00-\u9fff]{1,2}$/.test(literal(b))&&!/味|包|表|料|款|型|钠/.test(literal(b));
 const body=parts.filter(b=>!headers.includes(b)&&!edge(b));
 const halves=[body.filter(b=>b.cx<split),body.filter(b=>b.cx>=split)];
 const span=headers[5].r-headers[0].l;
 if(headers[3].l-headers[2].r>height||height<=0||
    Math.abs(split-(headers[0].l+span/2))>height)return false;
 const seq=[['能量','蛋白质','脂肪'],['碳水化合物','膳食纤维','钠']];
 const lanes=[];
 for(const [i,half] of halves.entries()){
  const [head,base,ref]=headers.slice(i*3,i*3+3);
  const rows=half.slice().sort((a,b)=>a.cy-b.cy);
  if(rows.length<9)return false;
  const ys=[];
  for(const [j,name] of seq[i].entries()){
   const [label,v,p]=rows.slice(3*j,3*j+3).sort((a,b)=>a.cx-b.cx);
   if(width&&v.score<.95&&name!=='钠'&&/^\d+[^\d.\s]\d+(?:g|克)$/i.test(literal(v))){
     if(unknown.size)return false;
     unknown.set(name,v);
   }
   if(literal(label)!==name||[label,p].some(b=>!(b.score>=.95))||(!unknown.has(name)&&!(v.score>=.95))||
      Math.abs(label.l-head.l)>height||label.r>=v.l||v.r>=p.l||
      v.cx<base.l||v.cx>base.r||p.cx<ref.l||p.cx>ref.r||
      !/^\d{1,3}%$/.test(literal(p))||
      name==='钠'&&!/^\d+(?:\.\d+)?(?:mg|毫克)$/i.test(literal(v)))return false;
   const y=median([label.cy,v.cy,p.cy]);
   if([label,v,p].some(b=>Math.abs(b.cy-y)>height/2))return false;
   ys.push(y);
  }
  const pitch=(ys[2]-ys[0])/2;
  if(pitch<height*.6||pitch>height*2||Math.abs(ys[1]-ys[0]-pitch)>.25*pitch||
     ys[0]<=base.cy||ys[0]-base.cy>2*pitch)return false;
  // A subordinate fat row may continue below the left body. Anything
  // else outside the grid could be a separate caption or product.
  if(rows.slice(9).some(b=>i!==0||b.cy<=ys[2]+pitch/2||
     !/^(?:反式|饱和)脂肪(?:酸)?\d+(?:\.\d+)?(?:g|克)$/i.test(compact(b.text))))return false;
  lanes.push({ys,pitch});
 }
 const [a,b]=lanes;
 return Math.abs(a.pitch-b.pitch)<=.25*Math.min(a.pitch,b.pitch)&&
   a.ys.every((y,j)=>Math.abs(y-b.ys[j])<=Math.min(a.pitch,b.pitch)/2);
}


// A single centred title may govern two *complementary* lists of rows.
// Do not merge distinct bases, named products or a repeated nutrient.
export function complementaryPanels(record) {return matchPanels(record,0)}
function matchPanels(record,width) {
 const t=record.candidates;
 if(!multiple(t)||record.crop||record.lines.length)return record;
 const e=t.evidence,raw=record.result.items;
 if(e.titleBoxes.length>1||e.basisBoxes.length!==2||e.invalidIndexes.length||
    e.duplicateIndexes.length||e.coreLabelBoxes.length<4)return record;
 const title=e.titleBoxes[0];
 if(title&&(literal(title)!=='营养成分表'||title.score<.95))return record;
 const names=e.coreLabelBoxes.map(b=>b.name);
 if(new Set(names).size!==names.length||!coreFields.slice(0,4).every(f=>names.includes(f.name)))return record;
 const parts=raw.map((b,index)=>({...b,index,...bounds(b)}));
 const leftToRight=(a,b)=>a.cx-b.cx;
 const bases=e.basisBoxes.map(b=>parts[b.index]).sort(leftToRight);
 const items=parts.filter(b=>literal(b)==='项目').sort(leftToRight);
 const refs=parts.filter(b=>/^(?:NRV|营养素参考值)%$/i.test(literal(b))).sort(leftToRight);
 if(items.length!==2||refs.length!==2||literal(refs[0])!==literal(refs[1])||
    literal(bases[0])!==literal(bases[1])||
    !/^每(?:100(?:克|g|毫升|ml)|份\([1-9]\d*(?:\.\d+)?(?:克|g|毫升|ml)\))$/i.test(literal(bases[0])))return record;
 const headers=[items[0],bases[0],refs[0],items[1],bases[1],refs[1]];
 const height=median(headers.map(b=>b.h));
 const unknown=new Map();
 const bar=title?parts[title.index]:null,split=(refs[0].r+items[1].l)/2;
 const headerFloor=b=>width&&bases.includes(b) ? .85 : .9;
 if(headers.some((b,i)=>!(b.score>=headerFloor(b))||i&&headers[i-1].r>=b.l||bar&&b.cy<=bar.cy)||
    Math.max(...headers.map(b=>b.cy))-Math.min(...headers.map(b=>b.cy))>height||
    (bar?split<bar.l||split>bar.r:!continuationGrid(parts,headers,height,split,width,unknown))||parts.some(b=>b!==bar&&!headers.includes(b)&&
      b.cx>=headers[0].l&&b.cx<=headers[5].r&&b.cy<=Math.max(...headers.map(h=>h.cy))))return record;
 const sodium=parts.filter(b=>literal(b)==='钠');
 if(sodium.length!==1)return record;
 const regions=[],fields=new Map(),panels=[];
 for(let i=0;i<2;i++){
   const group=parts.filter(b=>b===bar||Number(b.cx>split)===i);
   const p=singleTableCandidates(group);
   if(!candidate(p)||p.evidence.basisBoxes.length!==1)return record;
   panels.push(p);
   const restore=b=>b?{...b,index:group[b.index].index}:null;
   for(const row of p.rows){
     const x=row.evidence;
     if(!x.labelBox)continue;
     const v=restore(x.selectedValueBox),label=restore(x.labelBox);
     const unread=unknown.get(row.name);
     if(unread&&!v&&row.value===null&&literal(label)===row.name&&!fields.has(row.fieldId)){
       fields.set(row.fieldId,{...row,warning:'数值不清，请核对原图',evidence:{...x,panel:i,labelBox:label,
         reason:'ambiguous-grid-cell',candidates:x.candidates.map(c=>({...c,valueBox:restore(c.valueBox)}))}});
       regions.push({index:unread.index,poly:unread.poly,selected:false,merged:false});
       continue;
     }
     if(unread||fields.has(row.fieldId)||!v||literal(label)!==row.name||label.score<.95||
        !row.value||literal(v)!==row.value+row.unit)return record;
     const a=bounds(v),h=bases[i];
     const near=x.candidates.filter(c=>c.residual<=c.tolerance);
     const pct=near.find(c=>/^\d{1,3}%$/.test(literal(c.valueBox)))?.valueBox;
     if(near.length!==2||!pct||bounds(pct).cx<refs[i].l||bounds(pct).cx>refs[i].r||
        bounds(label).r>=a.l||a.r>=bounds(pct).l||a.cy<=h.cy||
        a.cx<h.l||a.cx>h.r||bounds(label).cx>h.l)return record;
     if(pct.score>=.95&&nrvConflict(row,Number(literal(pct).slice(0,-1))))return record;
     const strong=v.score>=.95;
     fields.set(row.fieldId,{...row,...(strong?{}:{value:null,unit:null,valueRaw:null,warning:'读数待核对'}),
       evidence:{...x,panel:i,labelBox:label,selectedValueBox:strong?v:null,
         reason:strong?x.reason:'weak-panel-value',
         candidates:x.candidates.map(c=>({...c,valueBox:restore(c.valueBox)}))}});
     regions.push({index:v.index,poly:v.poly,selected:strong,merged:false});
   }
 }
 if(fields.size!==names.length||[...fields.values()].filter(r=>r.value!==null).length<3||
    panels[0].basis.raw!==panels[1].basis.raw)return record;
 const rows=panels[0].rows.map(r=>fields.get(r.fieldId)??r);
 return {...record,candidates:{...panels[0],rows,evidence:{...e,complementaryPanels:true,...(!bar?{continuationGrid:true}:{}),stackRegions:regions}}};
}


// Recheck the two existing printed headers, never replace either text.
// A rejected proposal is never returned, even if a single read agrees.
export async function reviewGrid(record,image,replay){
 const t=record.candidates,e=t.evidence;
 if(!multiple(t)||!replay||record.crop||record.lines.length||e.titleBoxes.length||
    e.basisBoxes.length!==2||!e.basisBoxes.some(b=>b.score<.9)||
    e.basisBoxes.some(b=>!(b.score>=.85)))return record;
 const raw=record.result.items;
 const plan=matchPanels(record,image.width);
 if(plan===record||!plan.candidates.evidence.continuationGrid)return record;
 const tasks=[];
 for(const h of e.basisBoxes){
   const b=raw[h.index];
   const pair=[boundedCell(b,raw,image,.8,.2),boundedCell(b,raw,image,.7,.1)];
   if(pair.some(x=>!x)||JSON.stringify(pair[0])===JSON.stringify(pair[1]))return record;
   for(const rect of pair)tasks.push({...rect,index:h.index,type:'grid-header'});
 }
 const batch=await replay(tasks.map(({x,y,w,h})=>({width:w,height:h,rgba:image.read(x,y,w,h)})));
 if(batch.results.length!==tasks.length)throw Error('Incomplete grid header replay');
 const lines=tasks.map((v,i)=>({...v,...batch.results[i]}));
 if(lines.some(l=>!(l.score>=.90)||literal(l)!==literal(raw[l.index]))||
    e.basisBoxes.some(h=>!lines.some(l=>l.index===h.index&&l.score>=.95)))return {...record,lines};
 plan.candidates.evidence.headerReads=lines;
 return {...plan,lines};
}


// Two explicit amounts on the same row of one table. This route never
// joins fragments across OCR passes or guesses missing units.
export function sharedLabelColumns(record) {
 const t=record.candidates;
 if(!multiple(t)||record.crop||record.lines.length)return record;
 const e=t.evidence,raw=record.result.items;
 if(e.titleBoxes.length!==1||e.basisBoxes.length!==2||e.invalidIndexes.length||e.duplicateIndexes.length)return record;
 const title=e.titleBoxes[0],items=raw.map((b,index)=>({...b,index,...bounds(b)}));
 const projects=items.filter(b=>literal(b)==='项目');
 const headers=e.basisBoxes.map(b=>items[b.index]).sort((a,b)=>a.cx-b.cx);
 if(projects.length!==1||literal(title)!=='营养成分表'||title.score<.95)return record;
 const [project]=projects,[left,right]=headers;
 if(project.score<.95||project.r>=left.l||left.r>=right.l||bounds(title).cy>=project.t||
    headers.some(h=>h.score<.95||Math.abs(h.cy-project.cy)>Math.min(project.h,h.h)/2))return record;
 const serving=/^每份(?:[1-9]\d*(?:\.\d+)?(?:克|g|毫升|ml)|\([1-9]\d*(?:\.\d+)?(?:克|g|毫升|ml)\))$/i;
 const hundred=/^每100(?:克|g|毫升|ml)$/i;
 if(!headers.some(h=>serving.test(literal(h)))||!headers.some(h=>hundred.test(literal(h))))return record;
 const bases=headers.map(h=>tableCandidates([h]).basis);
 if(bases.some(b=>b.kind==='unknown')||new Set(bases.map(b=>/^(?:g|克)$/i.test(b.unit))).size!==1)return record;
 const labels=items.filter(b=>coreFields.some(f=>f.name===literal(b))||literal(b)==='钠');
 if(!coreFields.slice(0,4).every(f=>labels.some(b=>literal(b)===f.name))||
    new Set(labels.map(literal)).size!==labels.length||
    labels.some(b=>b.score<.95||b.cy<=project.b||b.l>project.r||b.r>=left.l))return record;
 const values=items.filter(b=>b.index!==title.index&&b!==project&&!headers.includes(b)&&!labels.includes(b));
 if(values.length!==2*labels.length||values.some(b=>b.cy<=Math.max(left.b,right.b)||
    !/^\d+(?:\.\d+)?[\p{L}]{1,3}$/u.test(literal(b))))return record;
 const used=new Set(),regions=[],columns=[];
 for(const [i,h] of headers.entries()){
   const matches=new Map();
   for(const label of labels){
     const name=literal(label);
     const cells=values.filter(b=>b.cx>=h.l&&b.cx<=h.r&&
       Math.abs(b.cy-label.cy)<Math.min(b.h,label.h)/2);
     if(cells.length!==1||used.has(cells[0].index))return record;
     const v=cells[0],text=literal(v);
     const m=text.match(/^(\d+(?:\.\d+)?)(千焦|kJ|克|g|毫克|mg)$/i);
     const expected=name==='能量'?/^(?:千焦|kJ)$/i:name==='钠'?/^(?:毫克|mg)$/i:/^(?:克|g)$/i;
     if((m&&!expected.test(m[2]))||v.l<=label.r||i===0&&v.r>=right.l||i===1&&v.l<=left.r)return record;
     used.add(v.index);
     if(name==='钠')continue;
     const strong=m!==null&&v.score>=.95;
     matches.set(name,{value:strong?m[1]:null,unit:strong?m[2]:null,labelRaw:name,
       valueRaw:strong?text:null,requiresConfirmation:true,warning:strong?null:'读数待核对',
       evidence:{labelBox:label,selectedValueBox:strong?v:null,candidates:[{valueBox:v}],
        reason:strong?'shared-label-column':m?'weak-column-value':'unknown-unit',header:h}});
     regions.push({index:v.index,poly:v.poly,selected:strong,merged:false});
   }
   const rows=coreFields.map(f=>({...f,...(matches.get(f.name)??{
     labelRaw:null,value:null,valueRaw:null,unit:null,requiresConfirmation:true,warning:'未标注，保留未知',
     evidence:{labelBox:null,selectedValueBox:null,candidates:[],reason:'missing-label'}
   })}));
   if(rows.filter(r=>r.value!==null).length<3)return record;
   columns.push({basis:bases[i],rows});
 }
 if(used.size!==values.length)return record;
 return {...record,candidates:{...t,...columns[0],secondColumn:columns[1],
   status:'single-table-candidate',message:'同表两列，请分别核对计量基准和读数。',
   evidence:{...e,sharedLabels:true,stackRegions:regions}}};
}

// Use the original detector coordinates. Keep the crop on our side of
// each neighbour's centre bisector. Never pad into another centre.
export function boundedCell(box,items,image,scale,pad){
 const a=bounds(box);
 let l=0,r=image.width,t=0,b=image.height;
 for(const other of items){
   if(other===box)continue;
   const o=bounds(other);
   if(o.r>a.l&&o.l<a.r){
     if(o.cy===a.cy)return null;
     const middle=(a.cy+o.cy)/2;
     if(o.cy<a.cy)t=Math.max(t,middle);
     else b=Math.min(b,middle);
   }
   if(o.b>a.t&&o.t<a.b&&Math.abs(o.cy-a.cy)<Math.min(o.h,a.h)/2){
     if(o.l<a.r&&o.r>a.l)return null;
     if(o.r<=a.l)l=Math.max(l,(a.l+o.r)/2);
     else r=Math.min(r,(a.r+o.l)/2);
   }
 }
 const x=Math.ceil(Math.max(l,a.l-pad*a.h)),y=Math.ceil(Math.max(t,a.cy-scale*a.h/2));
 const w=Math.floor(Math.min(r,a.r+pad*a.h))-x,h=Math.floor(Math.min(b,a.cy+scale*a.h/2))-y;
 if(w<8||h<8||h<a.h*.6||w<a.r-a.l-1)return null;
 return {x,y,w,h};
}
// A local reread can only corroborate an already bound literal.
// It cannot invent digits, resolve missing units, or transfer values.
export async function reviewBoundCells(record,image,replay){
 const t=record.candidates,e=t.evidence,checked=record.visibility;
 if(!candidate(t)||!(e?.sharedLabels||e?.complementaryPanels)||
    checked?.status!=='checked'||!replay||record.crop||record.lines.length)return record;
 const raw=record.result.items,pending=[],tasks=[];
 for(const col of [t,t.secondColumn].filter(Boolean))for(const row of col.rows){
   const q=row.evidence;
   if(row.value!==null||!['weak-panel-value','weak-column-value'].includes(q?.reason))continue;
   const near=q.candidates.filter(c=>q.reason==='weak-column-value'||c.residual<=c.tolerance)
     .map(c=>c.valueBox).filter(b=>!literal(b).endsWith('%'));
   if(near.length!==1)continue;
   const [source]=near,index=source.index,box=raw[index];
   if(!box||box.text!==source.text||!(box.score>=.85&&box.score<.95)||
      !checked.regions.some(r=>r.index===index&&r.selected===false))continue;
   const token=literal(box);
   const match=token.match(row.fieldId==='energy'?/^(\d+(?:\.\d+)?)(千焦|kJ)$/i:/^(\d+(?:\.\d+)?)(克|g)$/i);
   if(!match)continue;
   if(pending.some(p=>p.index===index)||pending.length>=3)return record;
   const [a,b]=[boundedCell(box,raw,image,1,.1),boundedCell(box,raw,image,.8,.2)];
   if(!a||!b||a.x===b.x&&a.y===b.y&&a.w===b.w&&a.h===b.h)continue;
   pending.push({row,source,index,token,match});
   for(const rect of [a,b])tasks.push({...rect,index,type:'bound-cell'});
 }
 if(!tasks.length)return record;
 const batch=await replay(tasks.map(({x,y,w,h})=>({width:w,height:h,rgba:image.read(x,y,w,h)})));
 if(batch.results.length!==tasks.length)throw Error('Incomplete bound cell replay');
 const lines=tasks.map((v,i)=>({...v,...batch.results[i]})),updates=new Map();
 for(const {row,source,index,token,match} of pending){
   const reads=lines.filter(r=>r.index===index);
   if(reads.length!==2||!reads.every(b=>b.score>=.95&&literal(b)===token))continue;
   updates.set(row,{...proposal(row,match[1],match[2],'bound-cell-replay',reads,source),
     evidence:{...row.evidence,reason:'bound-cell-replay',status:'review',reads,selectedValueBox:source}});
 }
 const patch=col=>({...col,rows:col.rows.map(r=>updates.get(r)??r)});
 const out=patch(t);
 if(t.secondColumn)out.secondColumn=patch(t.secondColumn);
 return {...record,lines,candidates:out};
}


// Derive the vertical offset between label and value centres only
// from explicit single-table pairs. No nutrient is inferred from order.
function columnGuide(record){
 const t=record.candidates,e=t.evidence;
 if(!candidate(t)||t.secondColumn||record.crop||record.lines.length||
    e?.basisBoxes?.length!==1||e?.titleBoxes?.length!==1||e.changes?.length)return;
 const raw=record.result.items;
 const boxes=raw.map((b,index)=>({...b,index,...bounds(b)}));
 const pairs=t.rows.filter(r=>r.value!==null).map(r=>{
  const l=boxes[r.evidence.labelBox?.index],v=boxes[r.evidence.selectedValueBox?.index];
  return {r,l,v};
 });
 if(pairs.length<3||pairs.some(({l,v,r})=>!l||!v||l.r>=v.l||v.h<8||
    literal(v)!==r.value+r.unit||r.evidence.reason!=='unique-value'))return;
 const h=median(pairs.map(p=>p.v.h)),left=median(pairs.map(p=>p.l.l));
 const dy=median(pairs.map(p=>p.l.cy-p.v.cy)),vx=median(pairs.map(p=>p.v.cx));
 if(pairs.some(({l,v})=>Math.abs(l.l-left)>h||Math.abs(l.cy-v.cy-dy)>.5*h||
    Math.abs(v.cx-vx)>h))return;
 return {raw,boxes,pairs,h,left,dy,vx};
}
function cellRect(image,x1,y1,x2,y2){
 const x=Math.max(0,Math.round(x1)),y=Math.max(0,Math.round(y1));
 const w=Math.min(Math.round(x2),image.width)-x,h=Math.min(Math.round(y2),image.height)-y;
 return w>=8&&h>=8?{x,y,w,h}:null;
}
export async function reviewPartialName(record,image,replay){
 const t=record.candidates;
 if(!replay||!candidate(t)||!t.rows.some(r=>r.evidence.reason==='missing-label'))return record;
 const guide=columnGuide(record);
 if(!guide)return record;
 const {raw,boxes,pairs,h,left,dy,vx}=guide;
 const matches=t.rows.flatMap((r,i)=>r.evidence.reason!=='missing-label'?[]:
   boxes.filter(b=>literal(b).length>=2&&literal(b).length<r.name.length&&
     r.name.endsWith(literal(b))&&Math.abs(b.l-left)<h).map(l=>({l,i,r})));
 if(matches.length!==1)return record;
 const [{l,i,r}]=matches;
 const possible=boxes.filter(v=>v.l>l.r&&Math.abs(v.cx-vx)<h&&Math.abs(l.cy-v.cy-dy)<.45*h&&/\d/.test(literal(v)));
 if(possible.length!==1)return record;
 const [v]=possible;
 if(!(v.score>=.95)||!/^\d+(?:\.\d+)?(?:g|克)$/i.test(literal(v))||
    pairs.some(p=>p.v===v||p.l===l||Math.abs(p.l.cy-l.cy)<.55*h))return record;
 const rects=[cellRect(image,l.l-.30*h,l.cy-.35*h,Math.min(v.l-1,l.r+.30*h),l.cy+.35*h),
   cellRect(image,left-.15*h,v.cy+dy-.425*h,v.l-1,v.cy+dy+.425*h)];
 if(rects.some(b=>!b)||rects[0].w===rects[1].w&&rects[0].h===rects[1].h)return record;
 const batch=await replay(rects.map(({x,y,w,h})=>({width:w,height:h,rgba:image.read(x,y,w,h)})));
 if(batch.results.length!==2)throw Error('Incomplete name replay');
 const lines=rects.map((b,k)=>({...b,type:'partial-name',index:l.index,...batch.results[k]}));
 const next={...record,lines};
 if(!lines.every(b=>b.score>=.95&&literal(b)===r.name))return next;
 const trial=parsePass(raw.map((b,j)=>j===l.index?{...b,text:literal(lines[0])}:b));
 if(!candidate(trial)||trial.basis.raw!==t.basis.raw||trial.evidence.changes?.length||
    t.rows.some((old,j)=>j!==i&&(old.value!==trial.rows[j].value||old.unit!==trial.rows[j].unit)))return next;
 const row=trial.rows[i],ev=row.evidence;
 if(ev.reason!=='unique-value'||ev.labelBox?.index!==l.index||ev.selectedValueBox?.index!==v.index||
    row.value===null||literal(v)!==row.value+row.unit)return next;
 const rows=t.rows.slice();
 rows[i]={...row,requiresConfirmation:true,warning:'名称经局部复读，请核对原图',
    evidence:{...ev,reason:'confirmed-name',status:'review',source:raw[l.index],reads:lines}};
 return {...next,candidates:{...t,rows}};
}


// The normal 180° retry may finally expose a vertical title and header.
// Prefer one complete, upright pass to a crop of an empty sideways table.
export function remainingTurn(raw,t){
 const e=t.evidence;
 if(!candidate(t)||t.rows.some(r=>r.value!=null)||e.titleBoxes.length!==1||
    e.basisBoxes.length!==1||e.coreLabelBoxes.length<2)return 0;
 const title=bounds(e.titleBoxes[0]),header=bounds(e.basisBoxes[0]);
 if(title.h<1.5*(title.r-title.l)||header.h<1.5*(header.r-header.l))return 0;
 const angle=rotationFor(raw);
 if(angle!==90&&angle!==270)return 0;
 const sign=angle===90?1:-1;
 if((header.cx-title.cx)*sign<=0||!e.coreLabelBoxes.every(b=>(bounds(b).cx-header.cx)*sign>0))return 0;
 return (180+angle)%360;
}

export async function recognize(bitmap,predict,{replay,band=true,preflight=false,missing=true}){
 const original=render(bitmap,0);
 const record=sharedLabelColumns(complementaryPanels(await chooseOrientation(bitmap,predict,replay,band,preflight,missing,original)));
 const reader=uprightReader(original,record.rotationDegrees);
 const grid=await reviewGrid(record,reader,replay);
 const inspected=checkBasisAlignment(await reviewNrv(checkVisibility(await reviewPartialName(grid,reader,replay),reader),reader,replay));
 return reviewBoundCells(inspected,reader,replay);
}
async function chooseOrientation(bitmap,predict,replay,band,preflight,missing,original){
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

// A complete rotated pass can establish orientation even with a missing
// nutrient. Never use an interrupted probe's text as field evidence.
function uprightPartial(trial){
 const t=trial.candidates;
 if(!candidate(t)||![90,270].includes(trial.rotationDegrees)||t.evidence.basisBoxes.length!==1||
    t.evidence.invalidIndexes.length||t.rows.slice(0,4).filter(r=>r.value!=null).length<2)return false;
 const header=bounds(t.evidence.basisBoxes[0]),carbs=t.rows[3];
 if(!carbs.value||!carbs.evidence.labelBox||header.r-header.l<1.5*header.h)return false;
 const label=bounds(carbs.evidence.labelBox);
 return label.r-label.l>1.5*label.h&&label.cy>header.b&&
   (t.evidence.titleBoxes.length===1||t.evidence.coreLabelBoxes.length>=4);
}
async function standard(bitmap,predict,replay,band,missing,original){
 const initial=await predict(original,960,true);
 const hint=initial.metrics?.trace?.probe?.angle;
 if(!hint)return finish(bitmap,predict,replay,band,missing,initial,rotationFor(initial.items));
 // Never parse the interrupted pass. Recheck the entire rotated image,
 // including the multi-table guard. On uncertainty rerun the original logic.
 const trial=await finish(bitmap,predict,replay,band,missing,initial,hint);
 if(multiple(trial.candidates)||uprightPartial(trial)||(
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
// Project a regular column of explicit amounts onto the label column. Use
// row order only to aim the crops. Each accepted name must be read in full.
function labelGaps(raw,t,width,height){
 const [energy,protein,fat,carbs]=t.rows;
 if(!carbs.value||carbs.evidence.labelBox?.text!=='碳水化合物'||
    ![protein,fat].every(r=>r.evidence.reason==='missing-label')||
    t.evidence.titleBoxes.length!==1||t.evidence.basisBoxes.length!==1)return [];
 const anchors=raw.filter(b=>/^\d+kJ$/.test(literal(b)));
 if(anchors.length!==1)return [];
 const top=anchors[0],bottom=carbs.evidence.selectedValueBox;
 if(!bottom||!/^(\d+\.)?\d+g$/.test(literal(bottom)))return [];
 const a=bounds(top),b=bounds(bottom),col=bounds(carbs.evidence.labelBox),step=(b.cy-a.cy)/3;
 if(step<.6*a.h||step>1.5*a.h||Math.abs(a.cx-b.cx)>step||col.cx>=a.l)return [];
 const middle=raw.filter(v=>{
   const q=bounds(v);
   return q.cy>a.cy&&q.cy<b.cy&&Math.abs(q.cx-a.cx)<step&&/\d/.test(v.text);
 }).sort((u,v)=>bounds(u).cy-bounds(v).cy);
 if(middle.length!==2||!middle.every((v,i)=>v.score>=.95&&/^\d+\.\dg$/.test(literal(v))&&
    Math.abs(bounds(v).cy-a.cy-(i+1)*step)<.25*step))return [];
 if(energy.value?energy.evidence.selectedValueBox?.index!==raw.indexOf(top):
   energy.evidence.reason!=='missing-label'||top.score<.95||!/^项目每/.test(literal(t.evidence.basisBoxes[0])))return [];
 if(!energy.value){
   // Only replace an identical full-frame retry, never a narrower table check.
   const retry=region(raw,t,width,height);
   if(!retry||retry.x||retry.y||retry.w!==width||retry.h!==height||Math.min(width,height)<960)return [];
 }
 const x=Math.round(Math.max(0,col.l-.12*step)),w=Math.round(a.l-.15*step-x),h=Math.round(.98*step);
 if(w<1.6*step||w>4*step||x+w>width)return [];
 const offset=energy.value?bounds(energy.evidence.labelBox).cy-a.cy:0;
 const tasks=[];
 for(const [i,cell] of [top,...middle].entries()){
   if(i===0&&energy.value)continue;
   const cy=bounds(cell).cy+offset+(col.cy-b.cy-offset)*(i+1)/4;
   const y=Math.round(cy-h/2);
   if(y<0||y+h>height)return [];
   tasks.push({type:'projected-label',index:i,sourceIndex:raw.indexOf(cell),x,y,w,h});
 }
 return tasks;
}

// Interpolate between two known rows. Read each gap in context and in
// isolation, with non-overlapping vertical intervals even for adjacent zeros.
function valueGaps(raw,t,width,height){
 const [energy,protein,fat,carbs]=t.rows;
 if(!energy.value||!energy.evidence.selectedValueBox||t.evidence.basisBoxes.length!==1||
    !protein.evidence.labelBox||!carbs.evidence.labelBox||fat.value)return [];
 const names=['能量','蛋白质','脂肪','碳水化合物','钠'];
 const labels=t.rows.slice(0,4).map(r=>r.evidence.labelBox);
 const merged=!labels[2]&&fat.evidence.reason==='missing-label'&&!protein.value&&carbs.value;
 if(merged){
   const fragments=raw.filter(b=>literal(b)==='脂防');
   if(fragments.length!==1)return [];
   labels[2]=fragments[0];
 }else if(t.evidence.titleBoxes.length!==1)return [];
 const first=protein.value?1:0,last=carbs.value?3:4;
 if(last===4){
   const sodium=raw.filter(b=>literal(b)==='钠');
   if(sodium.length!==1)return [];
   labels.push(sodium[0]);
 }
 if(labels.some((b,i)=>!b||b.score<.8||literal(b)!==(merged&&i===2?'脂防':names[i])))return [];
 const p=labels.map(bounds),step=(p[last].cy-p[first].cy)/(last-first);
 if(!(step>0)||p.slice(first).some((b,j)=>Math.abs(b.cy-p[first].cy-j*step)>.2*step||
    b.h<.65*step||b.h>2*step||Math.abs(b.l-p[first].l)>1.5*step))return [];
 const top=t.rows[first].evidence.selectedValueBox;
 const lower=last===3?[carbs.evidence.selectedValueBox]:raw.filter(b=>
   /^\d+mg$/.test(literal(b))&&Math.abs(bounds(b).cy-p[last].cy)<.35*step);
 if(!top||lower.length!==1||!lower[0])return [];
 const a=bounds(top),b=bounds(lower[0]),dy=(b.cy-a.cy)/(last-first);
 if(Math.abs(dy-step)>.2*step||Math.abs(a.cx-b.cx)>.6*step)return [];
 // A tall merged token has unreliable edges. Use the energy column as its
 // horizontal reference. Leave padding for a single missing decimal.
 const pad=last-first===2 ? .2*step : 0;
 const l=Math.round(merged?a.l:Math.min(a.l,b.l)-pad),r=Math.round(merged?a.r:Math.max(a.r,b.r)+pad);
 if(l<=Math.max(...p.slice(first+1,last).map(v=>v.r))||r>width||r-l>6*step)return [];
 const inside=raw.filter(v=>{
   const q=bounds(v);
   return q.cx>l&&q.cx<r&&q.cy>a.cy+.4*dy&&q.cy<b.cy-.4*dy;
 });
 if(merged){
   if(inside.length!==1||!(/^\d+$/.test(literal(inside[0])))||inside[0].score>=.6||
      bounds(inside[0]).h<1.6*step||bounds(inside[0]).t>p[1].cy||bounds(inside[0]).b<p[2].cy)return [];
 }else if(inside.some(v=>v.score>=.3||bounds(v).h>.4*step))return [];
 const tasks=[];
 for(let i=first+1;i<last;i++){
   const label=p[i],cy=a.cy+(i-first)*dy;
   if(t.rows[i].value||Math.abs(cy-label.cy)>.35*step)return [];
   const h=Math.floor((last-first===2?1.15:.98)*dy),y=Math.round(cy-h/2),x=Math.max(0,Math.round(label.l-.12*step));
   if(y<0||y+h>height||r-x>12*step)return [];
   for(const [type,left] of [['gap-value',l],['gap-row',x]])
     tasks.push({type,index:i,sourceIndex:labels[i].index??raw.indexOf(labels[i]),x:left,y,w:r-left,h});
 }
 return tasks;
}

// If the basis is unreadable, a local change can redirect a shared value
// into the wrong row. Require an intact, ordered amount column before replay.
function columnPlan(raw,t){
 const e=t.evidence;
 if(t.status!=='retake-uncertain-table'||e.invalidIndexes.length||e.basisBoxes.length||
    e.titleBoxes.length!==1||e.coreLabelBoxes.length!==4)return null;
 const matches=re=>raw.map((b,index)=>({...b,index})).filter(b=>re.test(literal(b)));
 const headers=matches(/^每/);
 if(headers.length!==1||!/^每100[89]$/.test(literal(headers[0]))||matches(/^NRV%$/).length!==1)return null;
 const labels=[...e.coreLabelBoxes,...matches(/^钠$/)].sort((u,v)=>bounds(u).cy-bounds(v).cy);
 const names=['能量','蛋白质','脂肪','碳水化合物','钠'];
 if(labels.length!==5||labels.some((l,i)=>literal(l)!==names[i]||!(l.score>=.9)))return null;
 const a=bounds(headers[0]),p=labels.map(bounds),pitch=(p[4].cy-p[0].cy)/4;
 if(pitch<=0||p.some((q,i)=>q.r>=a.l||Math.abs(q.cy-p[0].cy-i*pitch)>.35*pitch))return null;
 const values=matches(/\d/).filter(b=>{
   const q=bounds(b);
   return q.cy>a.cy&&Math.abs(q.cx-a.cx)<pitch;
 }).sort((u,v)=>bounds(u).cy-bounds(v).cy);
 if(matches(/\d/).some(b=>bounds(b).cy>a.cy&&bounds(b).l<a.r&&!values.some(v=>v.index===b.index))||
    values.length!==5||!/^\d+kJ$/.test(literal(values[0]))||!/^\d+mg$/.test(literal(values[4])))return null;
 const first=bounds(values[0]),step=(bounds(values[4]).cy-first.cy)/4;
 if(Math.abs(step-pitch)>.15*pitch||first.cy-a.cy<.6*step||first.cy-a.cy>1.6*step||
    values.some((b,i)=>Math.abs(bounds(b).cy-first.cy-i*step)>.2*step||!(b.score>=.8)||bounds(b).l<=p[i].r))return null;
 const grams=values.slice(1,4);
 if(!grams.some(b=>/^\d+\.\dg$/.test(literal(b)))||
    !grams.every(b=>/^\d+\.\d[g89]$/.test(literal(b))))return null;
 return {header:headers[0],values,labels};
}
// An incomplete label column cannot justify positional assignments. Recheck
// only the basis, then require literal label/value pairs from the original pass.
function isolatedHeader(raw,t){
 const e=t.evidence;
 if(t.status!=='retake-uncertain-table'||e.invalidIndexes.length||e.basisBoxes.length||
    e.titleBoxes.length!==1||!e.coreLabelBoxes.length||e.coreLabelBoxes.length>=4)return;
 const headers=raw.filter(b=>/每|份|serving|per\s*100/i.test(literal(b)));
 const refs=raw.filter(b=>/NRV|营养素参考值/i.test(literal(b)));
 if(headers.length!==1||!/^每100[89]$/.test(literal(headers[0]))||
    refs.length!==1||!/^(?:NRV|营养素参考值)%$/i.test(literal(refs[0]))||
    ![headers[0],refs[0],e.titleBoxes[0]].every(b=>b.score>=.85))return;
 const h=bounds(headers[0]),ref=bounds(refs[0]);
 if(h.h<=0||h.r>=ref.l||Math.abs(h.cy-ref.cy)>.5*h.h||bounds(e.titleBoxes[0]).cy>=h.cy)return;
 const cells=raw.filter(b=>/\d/.test(literal(b))&&b!==headers[0]&&!literal(b).endsWith('%'));
 if(cells.length<3||cells.some(b=>{
   const q=bounds(b);
   return q.cy<=h.cy||q.cx<h.l||q.cx>h.r||q.r>=ref.l||
     !/^\d+(?:\.\d+)?(?:kJ|千焦|g|克|mg|毫克)$/i.test(literal(b));
 }))return;
 return {...headers[0],index:raw.indexOf(headers[0])};
}
function headerReads(header,width,height){
 const b=bounds(header),dx=Math.round((b.r-b.l)*.08);
 if(!dx||b.l<dx||b.r+dx>width||b.t<0||b.b>height)return [];
 return [0,dx].map(p=>({type:'basis-only',index:header.index,x:b.l-p,y:b.t,w:b.r-b.l+2*p,h:b.h}));
}
function recoverHeader(raw,t,lines){
 const header=isolatedHeader(raw,t);
 if(!header)return null;
 const pair=lines.filter(l=>l.type==='basis-only'),tasks=headerReads(header,Infinity,Infinity);
 if(pair.length!==2||tasks.length!==2||!pair.every((l,i)=>l.score>=.9&&literal(l)==='每100g'&&
    Object.entries(tasks[i]).every(([k,v])=>v===l[k])))return null;
 const trial=parsePass(raw.map((b,i)=>i===header.index?{...b,text:literal(pair[0])}:b));
 if(!candidate(trial)||trial.basis.kind!=='per100g'||trial.evidence.changes.length)return null;
 const filled=trial.rows.filter(r=>r.value!=null);
 if(!filled.length||filled.some(r=>{
   const {labelBox:a,selectedValueBox:v}=r.evidence;
   if(!a||!v||a.score<.9||v.score<.9||literal(a)!==r.name||literal(v)!==r.value+r.unit)return true;
   const label=bounds(a),cell=bounds(v);
   return label.r>=cell.l||Math.abs(label.cy-cell.cy)>.45*cell.h;
 }))return null;
 trial.evidence.basisBoxes=[header];
 trial.evidence.changes.push({index:header.index,original:header.text,text:literal(pair[0]),
   reason:'independent-basis',status:'review',reads:pair});
 trial.basis.raw=header.text;
 trial.policyVersion=t.policyVersion;
 return trial;
}
function columnTasks(raw,t,width,height){
 const plan=columnPlan(raw,t);
 if(!plan){
   const header=isolatedHeader(raw,t);
   return header?headerReads(header,width,height):[];
 }
 const tasks=[];
 for(const cell of [plan.header,...plan.values.slice(1,4)]){
   if(literal(cell).endsWith('g'))continue;
   const b=bounds(cell);
   for(const pad of [0,.08]){
     const dx=Math.round((b.r-b.l)*pad);
     if(b.l-dx<0||b.r+dx>width||b.t<0||b.b>height)return [];
     tasks.push({type:'column-unit',index:cell.index,x:b.l-dx,y:b.t,w:b.r-b.l+2*dx,h:b.h});
   }
 }
 return tasks;
}
function recoverColumn(raw,t,lines){
 const plan=columnPlan(raw,t);
 if(!plan)return null;
 const reads=b=>lines.filter(l=>l.type==='column-unit'&&l.index===b.index);
 const {header,values}=plan;
 const basis=reads(header);
 if(basis.length!==2||basis[0].w===basis[1].w||!basis.every(l=>literal(l)==='每100g'&&l.score>=.9))return null;
 const trial=parsePass(raw.map((b,i)=>i===header.index?{...b,text:'每100g'}:b));
 if(!candidate(trial)||trial.rows[0].evidence.selectedValueBox?.index!==values[0].index||
    trial.rows.slice(1,4).some(r=>r.value!=null)||trial.rows.slice(0,4).some((r,i)=>r.evidence.labelBox?.index!==plan.labels[i].index))return null;
 trial.evidence.basisBoxes=[header];
 trial.evidence.changes.push({index:header.index,original:header.text,text:'每100g',reason:'repeated-basis',status:'review',reads:basis});
 trial.basis.raw=header.text;
 for(let i=1;i<=3;i++){
   const box=values[i],pair=reads(box);
   let text=literal(box);
   if(!text.endsWith('g')){
     if(pair.length!==2||pair[0].w===pair[1].w||!pair.every(l=>l.score>=.85&&literal(l)===literal(pair[0])))continue;
     const m=literal(pair[0]).match(/^(\d+\.\d)g$/);
     if(!m||![m[1]+'8',m[1]+'9'].includes(text))continue;
     text=literal(pair[0]);
   }
   trial.rows[i]=proposal(trial.rows[i],text.slice(0,-1),'g','ordered-column-with-confirmed-basis',
     pair.length?pair:[box],box);
   trial.rows[i].evidence.selectedValueBox=box;
 }
 return trial;
}
// A tall detection spanning several rows may hide both labels and values.
// Locate horizontal strips only when the header, energy and carbohydrate
// anchors agree on a single column. Positions never supply numerical data.
function mergedPlan(raw,t,width=Infinity,height=Infinity){
 const e=t.evidence;
 if(!Array.isArray(raw)||multiple(t)||e.invalidIndexes.length||e.basisBoxes.length!==1||e.titleBoxes.length!==1||
    e.coreLabelBoxes.length>1||t.rows.some(r=>r.value!=null))return null;
 const header=e.basisBoxes[0],h=bounds(header);
 if(!/^每100(?:ml|毫升|克|g)$/i.test(literal(header)))return null;
 function find(re){
   const hits=raw.filter(c=>re.test(literal(c)));
   return hits.length===1?hits[0]:null;
 }
 const energy=find(/^\d+(?:千焦|kj)$/i),carb=find(/^.水化合物$/),sodium=find(/^\d+(?:毫克|mg)$/i);
 if(!energy||!carb||carb.score<.8||energy.score<.8||header.score<.85)return null;
 const a=bounds(energy),c=bounds(carb),s=sodium&&bounds(sodium);
 const step=s?(s.cy-a.cy)/4:(c.cy-a.cy)/3;
 if(step<=0||Math.abs(c.cy-a.cy-3*step)>.4*step||Math.abs(a.cx-h.cx)>.35*step||
    Math.abs(a.cy-h.cy-step)>.3*step||c.r>h.l+.6*step||c.cx>=h.l||
    (s&&Math.abs(s.cx-h.cx)>.4*step)||!raw.some(v=>{
      const q=bounds(v);
      return q.h>2.5*step&&q.cx<h.l&&q.b>=a.cy+1.6*step&&q.t<=a.cy;
    }))return null;
 const left=Math.round(c.l),right=Math.round(Math.max(a.r,h.r)),middle=Math.round(h.l);
 if(raw.some(b=>{const q=bounds(b);return q.cx>=middle&&q.cx<=right&&q.cy>a.cy+.5*step&&q.cy<a.cy+3.5*step&&/\d/.test(literal(b));}))return null;
 const rects=[];
 for(let i=0;i<4;i++){
   const y=Math.round(a.cy+(i-.5)*step);
   for(const [type,x,r] of [['row',left,right],['name',left,middle],['value',middle,right]]){
     if((type==='name'&&i!==0)||(type==='row'&&i===0))continue;
     if(x<0||y<0||r>width||y+Math.round(step)>height||r<=x)return null;
     rects.push({type:'strip-'+type,index:i,x,y,w:r-x,h:Math.round(step)});
   }
 }
 const row=rects.find(b=>b.index===1&&b.type==='strip-row');
 const dx=Math.round(.08*row.w),dy=Math.round(.08*row.h);
 if(!dx||!dy||row.x<dx||row.y<dy||row.x+row.w+dx>width||row.y+row.h+dy>height)return null;
 rects.push({...row,type:'strip-check',x:row.x-dx,y:row.y-dy,w:row.w+2*dx,h:row.h+2*dy});
 return {rects,carb,energy};
}
function slantedStrips(raw,t,width,height){
 const plan=mergedPlan(raw,t,width,height);
 if(!plan)return [];
 const {rects,energy,carb}=plan;
 const header=t.evidence.basisBoxes[0],p=header.poly;
 const slope=(p[1][1]-p[0][1])/(p[1][0]-p[0][0]);
 if(!Number.isFinite(slope)||Math.abs(slope)<.02||Math.abs(slope)>.18)return [];
 const a=bounds(energy),s=rects[0].h,c=bounds(carb),h=bounds(header);
 const cells=[];
 function add(i,l,r,cy,ratio){
   const x=Math.round(l),w=Math.round(r-l),hh=Math.round(s*ratio),y=Math.round(cy-hh/2);
   if(x<s*.25||x+w>width-s*.25||y<hh*.4||y+hh>height-hh*.4)return;
   cells.push({index:i,x,y,w,h:hh,slope,type:'inclined'});
 }
 if(!candidate(t)){
   for(const i of [1,2]){
     for(const ratio of [.85,1.1]){
       add(i,c.l,a.r,a.cy+i*s+slope*((c.l+a.r)/2-a.cx),ratio);
       add(i,a.cx-.6*s,a.cx+.6*s,a.cy+i*s,ratio);
     }
   }
 }else{
   for(const ratio of [1,1.1]){
     add(3,h.cx-.8*s,h.cx+.8*s,c.cy+slope*(h.cx-c.cx),ratio);
   }
 }
 return cells;
}
function confirmSlanted(raw,t,trial,lines,carbs,c){
 const wanted=slantedStrips(raw,t,Infinity,Infinity);
 if(!wanted.length)return;
 const matches=wanted.map(rect=>lines.filter(l=>Object.entries(rect).every(([k,v])=>l[k]===v)));
 if(matches.some(list=>list.length!==1))return;
 const reads=matches.flat(),rows=trial.rows;
 if(candidate(t)){
   const text=literal(reads[0]);
   if(rows[3].value||reads.length!==2||!reads.every(b=>b.score>=.8&&literal(b)===text)||
      !/^\d+\.\dg$/.test(text)||!/^碳水化合物/.test(literal(carbs))||
      literal(carbs).slice(5)!==literal(c)||!['8','9'].some(d=>text.slice(0,-1)+d===literal(c)))return;
   rows[3]=proposal(rows[3],text.slice(0,-1),'g','inclined-carb-unit',reads,c);
   return;
 }
 if(reads.length!==8||rows[1].value||rows[2].value||!rows[3].value)return;
 for(const i of [1,2]){
   const group=reads.filter(r=>r.index===i),[a,v,b,w]=group;
   const token=literal(v);
   if(!/^\d+(?:\.\d+)?克$/.test(token)||literal(w)!==token||v.score<.8||w.score<.8)return;
   if(i===1&&![a,b].every(l=>l.score>=.85&&literal(l)==='蛋白质'+token))return;
   if(i===2&&(![a,b].some(l=>l.score>=.75&&/^脂[肪防]/.test(literal(l)))||
      ![a,b].every(l=>/^.[肪防]/.test(literal(l))&&literal(l).slice(2)===token)))return;
   rows[i]=proposal(rows[i],token.slice(0,-1),'克','inclined-row-and-cell',[v,w,a,b]);
 }
}
function recoverStrips(raw,t,lines){
 const plan=mergedPlan(raw,t);
 if(!plan)return null;
 const {rects,carb,energy}=plan;
 const reads=rects.map(rect=>lines.filter(line=>Object.entries(rect).every(([k,v])=>line[k]===v)));
 if(reads.some(list=>list.length!==1))return null;
 const [name,amount,protein,p,fat,f,carbs,c,check]=reads.map(list=>list[0]);
 if(literal(amount)!==literal(energy)||amount.score<.8)return null;
 const exactName=literal(name)==='能量'&&name.score>=.9;
 const carbPair=carbs.score>=.8&&c.score>=.9&&/^.水化合物/.test(literal(carbs))&&
   /^\d+(?:\.\d+)?(?:克|g)$/.test(literal(c))&&literal(carbs).slice(5)===literal(c);
 if(!exactName&&!carbPair)return null;
 if(!exactName&&literal(name)&&name.score>=.6)return null;
 // Only rebuild the damaged label for table validation. Values below
 // come directly from the raw cells and matching replay results.
 const trial=parsePass(raw.map(v=>v===carb?{...v,text:'碳水化合物'}:v));
 if(!candidate(trial)||trial.rows.some(r=>r.value!=null))return null;
 if(literal(carb)!=='碳水化合物'){
   if(!carbPair)return null;
   trial.evidence.changes.push({index:raw.indexOf(carb),original:carb.text,text:'碳水化合物',
     reason:'strip-label',status:'review',reads:[carbs,c]});
 }
 const rows=trial.rows;
 const [digits,unit]=literal(energy).match(/^(\d+)(.+)$/).slice(1);
 rows[0]=proposal(rows[0],digits,unit==='千焦'?unit:'kJ','strip-energy',[amount,name],energy);
 if(carbPair)rows[3]=proposal(rows[3],literal(c).slice(0,-1),literal(c).slice(-1),'strip-carbs',[c,carbs],carb);
 const gram=b=>/^\d+(?:\.\d+)?(?:克|g)$/.test(literal(b));
 if(exactName&&gram(p)&&protein.score>=.85&&p.score>=.5&&literal(protein)==='蛋白质'+literal(p)&&
    check.score>=.8&&literal(check)===literal(protein)){
   rows[1]=proposal(rows[1],literal(p).slice(0,-1),literal(p).slice(-1),'strip-protein',[p,protein,check]);
   if(gram(f)&&f.score>=.9&&fat.score>=.75&&/^脂[肪防]/.test(literal(fat))&&literal(fat).slice(2)===literal(f))
     rows[2]=proposal(rows[2],literal(f).slice(0,-1),literal(f).slice(-1),'strip-fat',[f,fat]);
 }
 confirmSlanted(raw,t,trial,lines,carbs,c);
 return trial;
}
// Read the named row with and without vertical context. A numeric
// prefix or a percentage alone never determines the energy unit.
function energyContextTasks(raw,t,width,height){
 if(!candidate(t)||t.evidence.basisBoxes.length!==1||!t.rows[1].value||!t.rows[3].value)return [];
 const e=t.rows[0].evidence;
 if(e.reason!=='no-compatible-value'||e.labelBox?.text!=='能量')return [];
 const hits=e.candidates.filter(c=>c.residual<=c.tolerance&&!literal(c.valueBox).includes('%'));
 if(hits.length!==1)return [];
 const b=hits[0].valueBox,text=literal(b);
 if(!/^\d+干(?:集|焦\(+[kK]\))$/.test(text)||b.score<.8)return [];
 const v=bounds(b),x=bounds(e.labelBox).l;
 if(v.l<=bounds(e.labelBox).r||!raw.some(i=>/^\d+%$/.test(literal(i))&&bounds(i).l>v.r&&Math.abs(bounds(i).cy-v.cy)<.4*v.h))return [];
 // Use the common horizontal extent of a sheared quadrilateral when
 // expanding vertically, so neighboring columns stay outside the crop.
 const bare=text.endsWith('集');
 const right=bare?Math.min(b.poly[1][0],b.poly[2][0]):v.r;
 const tasks=[1,bare?1.2:.8].map(scale=>({type:'energy-context',index:b.index,x,
   y:Math.round(v.cy-v.h*scale/2),w:right-x,h:Math.round(v.h*scale)}));
 return tasks.every(l=>l.x>=0&&l.y>=0&&l.w>0&&l.x+l.w<=width&&l.y+l.h<=height)?tasks:[];
}
function confirmEnergyContext(raw,t,lines){
 if(!candidate(t)||t.rows[0].value)return t;
 const reads=lines.filter(l=>l.type==='energy-context');
 if(reads.length!==2||reads[0].h===reads[1].h||reads[0].index!==reads[1].index)return t;
 const source=raw[reads[0].index];
 if(!source||t.rows[0].evidence.reason!=='no-compatible-value'||
    !energyContextTasks(raw,t,Infinity,Infinity).some(task=>task.index===reads[0].index))return t;
 const digits=literal(source).match(/^\d+/)?.[0];
 const valid=reads.every(l=>{
   const m=literal(l).match(/^能量[\u4e00-\u9fff]?(\d+)千焦(?:\([kK]J\)+)?$/);
   return l.score>=.8&&m&&m[1]===digits;
 });
 if(valid)t.rows[0]=proposal(t.rows[0],digits,'千焦','two-energy-contexts',reads,source);
 return t;
}
// Check the whole line when a detected fat label has swallowed its
// amount, or a label-only crop is missing context. Keep the outer
// label and value rows as independent positional anchors.
function fatContextTasks(raw,t,gaps,width,height){
 const [energy,protein,fat,carbs]=t.rows;
 if(!energy.value||!carbs.value||fat.evidence.reason!=='missing-label'||
    t.evidence.titleBoxes.length!==1||t.evidence.basisBoxes.length!==1)return [];
 const projected=gaps.find(l=>l.index===2);
 let source,left;
 if(projected){
   source=raw[projected.sourceIndex];left=projected.x;
   if(!source||source.score<.95||!/^\d+\.\dg$/.test(literal(source)))return [];
 }else{
   const matches=raw.filter(c=>/^脂肪\d+\.\d[89]$/.test(literal(c)));
   if(matches.length!==1||!protein.value||!protein.evidence.labelBox||!carbs.evidence.labelBox)return [];
   source=matches[0];
   const p=bounds(protein.evidence.labelBox),c=bounds(carbs.evidence.labelBox),f=bounds(source);
   if(source.score<.8||p.cy>=f.cy||c.cy<=f.cy||Math.abs((p.cy+c.cy)/2-f.cy)>.2*p.h||
      Math.abs(f.l-p.l)>.5*p.h||Math.abs(f.l-c.l)>.5*p.h||f.r<=p.r)return [];
   left=source.poly[0][0];
 }
 const b=bounds(source),right=source.poly[2][0];
 const tasks=[.65,.8].map(scale=>({type:'fat-context',index:raw.indexOf(source),x:left,
   y:Math.round(b.cy-scale*b.h/2),w:right-left,h:Math.round(b.h*scale)}));
 return tasks.every(l=>l.x>=0&&l.y>=0&&l.w>0&&l.x+l.w<=width&&l.y+l.h<=height)?tasks:[];
}
function confirmFatContext(raw,t,lines){
 const context=lines.filter(l=>l.type==='fat-context');
 if(context.length!==2||context[0].index!==context[1].index||context[0].h===context[1].h)return null;
 const source=raw[context[0].index],row=t.rows[2];
 if(!source||row.evidence.reason!=='missing-label'||!t.rows[1].value||!t.rows[3].value)return null;
 const token=literal(source),merged=token.match(/^脂肪(\d+\.\d)[89]$/);
 if(merged){
   if(!context.every(l=>l.score>=.9&&literal(l)==='脂肪'+merged[1]+'g'))return null;
   return proposal(row,merged[1],'g','confirmed-merged-fat',context,source);
 }
 const label=lines.find(l=>l.type==='projected-label'&&l.index===2&&l.sourceIndex===context[0].index);
 if(!label||label.score<.6||!/^脂[防坊]$/.test(literal(label))||!/^\d+\.\dg$/.test(token)||
    !context.some(l=>l.score>=.9&&literal(l)===literal(label)+token)||
    !context.every(l=>l.score>=.8&&[literal(label)+token,literal(label).slice(1)+token].includes(literal(l))))return null;
 return proposal(row,token.slice(0,-1),'g','confirmed-projected-fat',[source,label,...context],source);
}
// When detection joins a column vertically, the header and carbohydrate
// label can locate horizontal strips without relying on a detected energy
// cell. The projection only chooses crops, never labels or numbers.
function stackedGrid(raw,t,width=Infinity,height=Infinity){
 const e=t.evidence;
 if(t.status!=='retake-uncertain-table'||e.invalidIndexes.length||e.coreLabelBoxes.length||
    e.titleBoxes.length!==1||e.basisBoxes.length!==1)return;
 const header=e.basisBoxes[0],h=bounds(header);
 if(!/^每100(?:ml|毫升|克|g)$/i.test(literal(header))||raw.filter(b=>/每|份|serving/i.test(literal(b))).length!==1)return;
 const unique=re=>{
   const hits=raw.filter(b=>re.test(literal(b)));
   return hits.length===1?hits[0]:null;
 };
 const carb=unique(/^.水化合物$/),sodium=unique(/^\d+(?:毫克|mg)$/i),ref=unique(/^(?:营养素参考值|NRV)%$/i);
 if(![carb,sodium,ref,header,e.titleBoxes[0]].every(b=>b?.score>=.9))return;
 const c=bounds(carb),s=bounds(sodium),r=bounds(ref);
 if(bounds(e.titleBoxes[0]).cy>=h.cy||c.cx>=h.l||c.r>=s.l||s.cx<h.l||s.cx>h.r||
    r.l<=s.r||Math.abs(r.cy-h.cy)>.45*h.h)return;
 const pitch=(c.cy-h.cy)/4,gap=(s.cy-c.cy)/pitch;
 if(pitch<12||pitch<.55*h.h||pitch>1.5*h.h||Math.abs(gap-Math.round(gap))>.25||gap<.8||gap>2.25)return;
 const body=raw.filter(b=>bounds(b).cy>h.cy&&bounds(b).cy<s.t&&/\d/.test(literal(b)));
 const stacks=body.filter(b=>bounds(b).t<h.cy+pitch&&bounds(b).b>=c.cy&&bounds(b).h>3*pitch);
 if(body.length!==2||stacks.length!==2||!stacks.every(b=>/^\d+$/.test(literal(b))))return;
 const [v,n]=stacks.map(bounds).sort((a,b)=>a.cx-b.cx);
 if(v.cx<h.l||v.cx>h.r||v.l>=s.cx||v.r<=s.cx||v.r>=n.l||n.cx<r.l||n.cx>r.r)return;
 const left=Math.round(c.l-.15*pitch),split=Math.round((c.r+s.l)/2),right=Math.round(v.r+.25*pitch);
 if(left<0||split>=v.cx||right>width||right>=n.l)return;
 const tasks=[];
 for(let i=0;i<4;i++){
   const y=Math.round(h.cy+(i+.5)*pitch),heightPx=Math.round(pitch);
   if(y<0||y+heightPx>height||y+heightPx>s.t)return;
   for(const [type,x,end] of [['stack-label',left,split],['stack-value',split,right],['stack-row',left,right]]){
     tasks.push({type,index:i,x,y,w:end-x,h:heightPx});
   }
 }
 return {tasks,carb};
}
function recoverStack(raw,t,lines){
 const plan=stackedGrid(raw,t);
 if(!plan)return null;
 const matches=plan.tasks.map(task=>lines.filter(l=>Object.entries(task).every(([k,v])=>l[k]===v)));
 if(matches.some(a=>a.length!==1))return null;
 const reads=matches.flat();
 const verified=[];
 for(let i=0;i<4;i++){
   const [label,cell,row]=reads.slice(3*i,3*i+3);
   const name=literal(label),token=literal(cell);
   const match=token.match(i===0?/^(\d+)(kJ|千焦)$/:/^(\d+(?:\.\d+)?)(g|克)$/);
   if(!match||![label,cell,row].every(b=>b.score>=.85)||literal(row)!==name+token||
      name!==coreFields[i].name)continue;
   verified.push({i,label,cell,row,match});
 }
 if(![1,3].every(i=>verified.some(a=>a.i===i)))return null;
 const last=verified.find(a=>a.i===3);
 const trial=parsePass(raw.map(b=>b===plan.carb?{...b,text:last.label.text}:b));
 if(!candidate(trial)||trial.rows.some(r=>r.value!=null))return null;
 trial.evidence.changes.push({index:raw.indexOf(plan.carb),original:plan.carb.text,text:last.label.text,
   reason:'stack-label',status:'review',reads:[last.label,last.row]});
 for(const {i,label,cell,row,match} of verified){
   trial.rows[i]={...proposal(trial.rows[i],match[1],match[2],'stacked-cells',[cell,label,row]),labelRaw:label.text};
 }
 // Inspect all three projected gram regions, including a withheld row.
 trial.evidence.stackRegions=reads.filter(l=>l.type==='stack-value'&&l.index>0)
   .map(({index,x,y,w,h})=>({row:index,poly:[[x,y],[x+w,y+h]]}));
 return trial;
}
function sparseGrid(raw,t,width=Infinity,height=Infinity){
 const e=t.evidence;
 if(t.status!=='retake-uncertain-table'||e.invalidIndexes.length||e.basisBoxes.length!==1||
    e.titleBoxes.length||e.coreLabelBoxes.length)return null;
 const header=e.basisBoxes[0],h=bounds(header);
 if(!/^每100(?:g|克|ml|毫升)$/i.test(literal(header))||header.score<.85)return null;
 const names=raw.filter(c=>/^.水化合物$/.test(literal(c)));
 if(names.length!==1)return null;
 const name=names[0],c=bounds(name);
 if(c.r>=h.l||name.score<.75)return null;
 const column=raw.filter(b=>bounds(b).cy>h.cy&&bounds(b).cx>h.l&&bounds(b).cx<h.r)
   .sort((a,b)=>bounds(a).cy-bounds(b).cy);
 if(column.length!==5||!column.slice(1,4).every(b=>/^\d+\.\dg$/.test(literal(b))&&b.score>=.95)||
    !/^\d+mg$/.test(literal(column[4]))||!/^\d+$/.test(literal(column[0])))return null;
 const a=bounds(column[0]),z=bounds(column[4]),step=Math.round((z.cy-a.cy)/4);
 if(step<=0||Math.abs(a.cy-h.cy-step)>.3*step||Math.abs(c.cy-bounds(column[3]).cy)>.3*step||
    column.some((b,i)=>Math.abs(bounds(b).cy-a.cy-step*i)>.15*step||Math.abs(bounds(b).cx-h.cx)>.35*step))return null;
 const left=Math.round(c.l-step/8),mid=Math.round((h.l+z.l)/2),right=Math.round(Math.max(a.r,z.r)+step/6);
 const tasks=[];
 for(const i of [1,3]){
   for(const ratio of [1,1.1]){
     const y=Math.round(a.cy+(i-ratio*.5)*step),hh=Math.round(step*ratio);
     for(const [kind,x,r] of [['name',left,c.r],['value',mid,right],['row',left,right]]){
       if(x<0||y<0||r>width||y+hh>height||r<=x)return null;
       tasks.push({type:'grid-'+kind,index:i,x,y,w:r-x,h:hh});
     }
   }
 }
 return {tasks,column,name};
}
// Require the printed gram tokens, repeated value crops, label crops
// and full row readings. Never infer the intervening row or energy.
function recoverGrid(raw,t,lines){
 const plan=sparseGrid(raw,t);
 if(!plan)return null;
 const {name,column,tasks}=plan;
 const matches=tasks.map(rect=>lines.filter(l=>Object.entries(rect).every(([k,v])=>l[k]===v)));
 if(matches.some(list=>list.length!==1))return null;
 const reads=matches.flat();
 const evidence=[];
 for(const index of [1,3]){
   const token=literal(column[index]);
   const group=reads.filter(l=>l.index===index);
   const amounts=group.filter(l=>l.type==='grid-value'),rows=group.filter(l=>l.type==='grid-row');
   const label=group.find(l=>l.type==='grid-name'&&(index===1?literal(l)==='蛋白质':/^.水化合物$/.test(literal(l))));
   if(!label||group.some(l=>l.type==='grid-name'&&l.score>=.8&&literal(l)!==literal(label)))return null;
   if(!amounts.every(l=>l.score>=.9&&literal(l)===token)||!rows.every(l=>l.score>=.8&&literal(l).endsWith(token)))return null;
   const names=rows.map(l=>literal(l).slice(0,-token.length));
   if(index===1){
     if(literal(label)!=='蛋白质'||label.score<.5||!names.includes('蛋白质')||
        !names.every(n=>/^蛋白质?$/.test(n)))return null;
   }else if(!/^.水化合物$/.test(literal(label))||label.score<.65||
            !names.some(n=>/^.水化合物$/.test(n))||!names.every(n=>/^.水化[合台]物$/.test(n)))return null;
   evidence.push({index,label,group});
 }
 const {x,y,w,h,score}=evidence[0].label;
 const updated=raw.map(v=>v===name?{...v,text:'碳水化合物'}:v);
 updated.push({text:'蛋白质',score,poly:[[x,y],[x+w,y],[x+w,y+h],[x,y+h]]});
 const trial=parsePass(updated);
 if(!candidate(trial)||trial.rows.some((r,i)=>i!==1&&i!==3&&r.value!=null))return null;
 for(const {index,group} of evidence){
   const row=trial.rows[index],source=column[index];
   if(row.evidence.selectedValueBox?.index!==raw.indexOf(source)||row.value!==literal(source).slice(0,-1))return null;
   trial.rows[index]=proposal(row,row.value,row.unit,'confirmed-grid-row',[source,...group],source);
 }
 trial.evidence.changes.push({index:raw.indexOf(name),original:name.text,text:'碳水化合物',reason:'grid-label',status:'review'},
   {index:raw.length,original:null,text:'蛋白质',reason:'grid-label-replay',status:'review'});
 return trial;
}
// Check a single energy cell before paying for another text detection.
// Only previously empty rows qualify. Any disagreement keeps the region pass.
function energyReplayPlan(raw,t,width=Infinity,height=Infinity){
 if(!candidate(t)||t.evidence.basisBoxes.length!==1||t.evidence.titleBoxes.length!==1)return null;
 const [energy,protein,fat,carbs]=t.rows;
 if(energy.value||!protein.value||!carbs.value||!protein.evidence.labelBox)return null;
 const hits=raw.filter(c=>/\d.*(?:千卡|kcal|千焦|干焦|kj)/i.test(literal(c)));
 if(hits.length!==1||hits[0].score<.85)return null;
 const source=hits[0],text=literal(source),v=bounds(source),p=bounds(protein.evidence.labelBox);
 const marked=/^\d+干焦\(kJ\)$/i.test(text);
 const named=energy.evidence.labelBox?.text==='能量'&&/^\d+干焦$/.test(text);
 if(named){
   if(!fat.value||energy.evidence.reason!=='no-compatible-value')return null;
 }else if(energy.evidence.reason!=='missing-label'||(!marked&&(!fat.value||!/^\d+kj$/i.test(text))))return null;
 const header=bounds(t.evidence.basisBoxes[0]),peer=protein.evidence.selectedValueBox;
 if(!peer||v.cy<=header.cy||v.cy>=bounds(peer).cy||p.r>=v.l||Math.abs(bounds(peer).cx-v.cx)>v.h||
    raw.some(c=>c!==source&&/\d/.test(literal(c))&&!literal(c).endsWith('%')&&
      Math.abs(bounds(c).cy-v.cy)<.45*v.h&&bounds(c).l<v.r&&bounds(c).r>v.l))return null;
 const left=Math.max(0,Math.floor((named?bounds(energy.evidence.labelBox).l:p.l)-.25*v.h));
 const tasks=[.8,1].map((scale,i)=>{
   const x=marked||(named&&i)?v.l:left;
   if(named)scale=.8;
   return {type:'energy-replay',index:raw.indexOf(source),x,y:Math.round(v.cy-v.h*scale/2),w:v.r-x,h:Math.round(v.h*scale)};
 });
 if(tasks.some(b=>b.x<0||b.y<0||b.x+b.w>width||b.y+b.h>height))return null;
 return {source,marked,named,tasks};
}
function energyReplay(raw,t,lines){
 const plan=energyReplayPlan(raw,t);
 if(!plan)return null;
 const {source,marked,named,tasks}=plan;
 const matches=tasks.map(rect=>lines.filter(l=>Object.entries(rect).every(([k,v])=>l[k]===v)));
 if(matches.some(list=>list.length!==1))return null;
 const reads=matches.flat(),text=literal(source),digits=text.match(/^\d+/)[0];
 if(marked){
   if(!reads.every(l=>l.score>=.85&&literal(l)===text))return null;
 }else if(named){
   if(!reads.every((l,i)=>l.score>=.9&&literal(l)===(i?'':'能量')+digits+'千焦'))return null;
 }else if(!reads.every(l=>l.score>=.9&&literal(l)==='能量'+text))return null;
 const unit=marked||named?'千焦':text.slice(digits.length);
 const row=proposal(t.rows[0],digits,unit,'energy-before-region',reads,source);
 row.valueRaw=source.text;
 return {...t,rows:[row,...t.rows.slice(1)]};
}
// Only replay a single aligned value column. A missing basis unit needs
// two literal reads of the complete header, independent of nutrient units.
function denseColumn(raw,t,width=Infinity,height=Infinity){
 if(multiple(t)||t.evidence.invalidIndexes.length||t.evidence.titleBoxes.length>1)return;
 const headers=raw.filter(b=>/每|per100|serving/i.test(literal(b)));
 if(headers.length!==1||headers[0].score<.95)return;
 const head=headers[0],bare=literal(head)==='每100',col=bounds(head);
 if(bare?t.status!=='retake-uncertain-table'||t.evidence.basisBoxes.length:
    !candidate(t)||t.evidence.basisBoxes.length!==1||!/^每100(?:克|g|ml|毫升)$/i.test(literal(head)))return;
 const tasks=[],cells=[];
 function add(b,index,ratio,pad){
   const a=bounds(b),h=Math.round(a.h*ratio),y=Math.round(a.cy-h/2);
   const x=Math.round(a.l-a.h*pad),w=Math.round(a.r-a.l+2*a.h*pad);
   tasks.push({type:'dense-cell',index,sourceIndex:raw.indexOf(b),x,y,w,h});
 }
 if(bare){add(head,-1,.9,.35);add(head,-1,1,.55)}
 let last=col.cy,explicit=0;
 for(const [i,name] of ['项目','能量','蛋白质','脂肪','碳水化合物'].entries()){
   const labels=raw.filter(b=>literal(b)===name);
   if(labels.length!==1||labels[0].score<.95)return;
   const a=bounds(labels[0]);
   if(a.r>=col.cx||(i===0?Math.abs(a.cy-last)>.3*a.h:a.cy-last<.6*a.h))return;
   last=a.cy;
   const row=raw.filter(b=>bounds(b).cx>a.r&&bounds(b).h>.35*a.h&&Math.abs(bounds(b).cy-a.cy)<.45*a.h&&
     (/\d/.test(b.text)||literal(b)==='NRV%'));
   const nrv=row.find(b=>i?/^\d+%$/.test(literal(b)):literal(b)==='NRV%');
   const cell=row.find(b=>b!==nrv);
   if(row.length!==2||!nrv||nrv.score<.9||!cell||bounds(nrv).l<=bounds(cell).r||
      Math.abs(bounds(cell).cx-col.cx)>.6*col.h)return;
   if(!i){if(cell!==head)return;continue}
   cells.push(cell);
   if(i===1){if(!/^\d+(?:\.\d+)?(?:kJ|千焦)$/i.test(compact(cell.text)))return;continue}
   if(/^\d+\.\dg$/.test(literal(cell))&&cell.score>=.95){explicit++;continue}
   if(!/^\d+\.\d9$/.test(literal(cell))||cell.score<.85||bounds(cell).h<1.05*a.h)return;
   add(cell,i-1,.65,.15);add(cell,i-1,.72,.15);
 }
 if((bare?explicit!==2:explicit!==0)||tasks.some(b=>b.x<0||b.y<0||b.w<=0||b.h<=0||b.x+b.w>width||b.y+b.h>height))return;
 return {tasks,cells,head,bare};
}
function verifyDenseColumn(raw,t,lines){
 const plan=denseColumn(raw,parsePass(raw));
 if(!plan)return null;
 const {tasks,cells,head,bare}=plan;
 const reads=lines.filter(l=>l.type==='dense-cell');
 if(reads.length!==tasks.length||tasks.some((b,i)=>Object.keys(b).some(k=>reads[i][k]!==b[k])))return null;
 const trial=raw.map(b=>({...b})),changes=[];
 for(let j=0;j<reads.length;j+=2){
   const pair=reads.slice(j,j+2),{sourceIndex,index}=pair[0],source=raw[sourceIndex];
   const header=index===-1;
   const match=sameRead(pair,header?/^每100(?:g|克|ml|毫升)$/i:/^(\d+\.\d)g$/);
   if(!match||pair.some(l=>literal(l)!==match[0]||!(l.score>=.92))||!pair.some(l=>l.score>=.97))return null;
   if(!header&&(literal(source)!==match[1]+'9'||lines.some(l=>l.type==='unit'&&l.index===index&&
       ![literal(source),match[0]].includes(literal(l)))))return null;
   reviewCell(trial,changes,sourceIndex,match[0],header?'confirmed-basis-replay':'confirmed-gram-replay');
 }
 const checked=parsePass(trial);
 if(!candidate(checked)||checked.evidence.basisBoxes.length!==1||
    checked.evidence.basisBoxes[0].index!==raw.indexOf(head)||
    cells.some((b,i)=>!checked.rows[i].value||checked.rows[i].evidence.selectedValueBox?.index!==raw.indexOf(b))||
    t.rows.some((r,i)=>r.value!=null&&(r.value!==checked.rows[i].value||r.unit!==checked.rows[i].unit)))return null;
 for(const index of new Set(reads.map(l=>l.index))){
   if(index<0)continue;
   const pair=reads.filter(l=>l.index===index),row=checked.rows[index];
   checked.rows[index]=proposal(row,row.value,row.unit,'confirmed-gram-replay',pair,cells[index]);
 }
 if(bare){
   checked.evidence.basisReads=reads.filter(l=>l.index===-1);
   checked.basis.requiresConfirmation=true;
 }
 checked.evidence.changes.push(...changes);
 checked.policyVersion=t.policyVersion;
 return checked;
}
export function missingTasks(raw,t,width,height){
 const dense=denseColumn(raw,t,width,height);
 if(dense)return dense.tasks;
 const strips=mergedPlan(raw,t,width,height);
 if(strips)return [...strips.rects,...slantedStrips(raw,t,width,height)];
 if(!candidate(t))return sparseGrid(raw,t,width,height)?.tasks??stackedGrid(raw,t,width,height)?.tasks??columnTasks(raw,t,width,height);
 const contexts=energyContextTasks(raw,t,width,height);
 if(contexts.length)return contexts;
 const fast=energyReplayPlan(raw,t,width,height);
 if(fast)return fast.tasks;
 const amounts=valueGaps(raw,t,width,height);
 if(amounts.length)return amounts;
 const gaps=labelGaps(raw,t,width,height);
 const context=fatContextTasks(raw,t,gaps,width,height);
 if(gaps.length||context.length)return [...gaps,...context];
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
 if(lines.some(l=>l.type==='dense-cell'))return verifyDenseColumn(raw,t,lines);
 if(lines.some(l=>l.type==='energy-replay'))return energyReplay(raw,t,lines);
 if(lines.some(l=>l.type==='energy-context')&&candidate(t)&&t.rows.slice(0,4).every(r=>r.value!=null))return t;
 if(lines.some(l=>l.type==='stack-row'))return recoverStack(raw,t,lines);
 if(lines.some(l=>l.type==='grid-row'))return recoverGrid(raw,t,lines);
 if(lines.some(l=>l.type==='strip-value'))return recoverStrips(raw,t,lines);
 if(lines.some(l=>l.type==='basis-only'))return recoverHeader(raw,t,lines);
 if(!candidate(t))return recoverColumn(raw,t,lines);
 const amounts=lines.filter(l=>l.type==='gap-value');
 if(amounts.length){
   const rows=t.rows.slice(),names=['','蛋白质','脂肪','碳水化合物'];
   for(const v of amounts){
     const i=v.index,row=t.rows[i],source=raw[v.sourceIndex];
     const full=lines.filter(l=>l.type==='gap-row'&&l.index===i);
     if(!names[i]||row.value||!source||full.length!==1||amounts.some(b=>b!==v&&
        (b.index===i||b.sourceIndex===v.sourceIndex||Math.max(b.y,v.y)<Math.min(b.y+b.h,v.y+v.h))))continue;
     const f=full[0],label=literal(source),token=literal(v);
     const match=token.match(/^(0|\d+\.\d+)(g|克)$/);
     if(!match||!(v.score>=.8&&f.score>=.9)||f.sourceIndex!==v.sourceIndex||
        f.x>=v.x||f.x+f.w!==v.x+v.w||f.y!==v.y||f.h!==v.h||literal(f)!==label+token)continue;
     const zero=match[1]==='0';
     if(!zero&&Number(match[1])===0)continue;
     if(lines.some(l=>l.type==='unit'&&l.index===i&&literal(l)!==match[1]&&literal(l)!==token))continue;
     if(label!==names[i]){
       // The existing fat-label variant needs two distinct named zero rows.
       if(i!==2||label!=='脂防'||!zero||row.evidence.reason!=='missing-label'||
          rows[1].evidence.reason!=='projected-row-and-value'||rows[1].value!=='0'||rows[1].unit!==match[2])continue;
     }else if(row.evidence.labelBox?.index!==v.sourceIndex||row.evidence.reason!=='no-compatible-value')continue;
     if(zero&&source.score<.9)continue;
     rows[i]=proposal(row,match[1],match[2],'projected-row-and-value',[v,f],source);
     rows[i].labelRaw=source.text;
   }
   return rows.some((r,i)=>r!==t.rows[i])?{...t,rows}:null;
 }
 const labels=lines.filter(l=>l.type==='projected-label');
 if(labels.length||lines.some(l=>l.type==='fat-context')){
   const rows=t.rows.slice();
   for(const l of labels){
     const i=l.index,source=raw[l.sourceIndex];
     if(!source||rows[i]?.evidence.reason!=='missing-label'||l.score<.9||
        literal(l)!==['能量','蛋白质','脂肪'][i])continue;
     const m=literal(source).match(i===0?/^(\d+)(kJ)$/:/^(\d+\.\d)(g)$/);
     if(!m||source.score<.95)continue;
     rows[i]=proposal(rows[i],m[1],m[2],'projected-label-with-explicit-value',[l],source);
     rows[i].labelRaw=l.text;
     rows[i].valueRaw=source.text;
   }
   rows[2]=confirmFatContext(raw,{...t,rows},lines)??rows[2];
   if(!t.rows[0].value&&!rows.slice(0,3).every(r=>r.value))return null;
   if(rows.some((r,i)=>r!==t.rows[i]))return {...t,rows};
   return null;
 }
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
 const separate=extra.some(b=>['dense-cell','gap-value','strip-value','energy-context','energy-replay','fat-context','grid-row'].includes(b.type))||(extra.length&&tasks.every(b=>b.w*48<=320*b.h));
 const step=separate?1:6;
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
 const serving=missing&&servingRegion(raw,t,width,height);
 if(serving)crop={region:serving,limit:960,result:await predict(render(image,0,serving),960)};
 if(candidate(t)&&!t.rows[0].value){
   const rect=region(raw,t,width,height);
   if(rect){
     if(rotationDegrees===180&&initial&&!crop&&!lines.length){
       const angle=remainingTurn(raw,t);
       if(angle){
         const upright=render(bitmap,angle);
         const next=await predict(upright,960);
         const parsed=recover(next.items,[]);
         const usable=multiple(parsed)||candidate(parsed)&&parsed.basis.kind===t.basis.kind&&
           parsed.basis.amount===t.basis.amount&&parsed.basis.unit===t.basis.unit&&
           parsed.rows.slice(0,4).every(r=>r.value!=null);
         if(usable)return {initial,rotationDegrees:angle,source:{width:upright.width,height:upright.height},
           result:next,lines:[],crop:null,candidates:parsed,redirect:{rotationDegrees,result}};
         return {initial,rotationDegrees,source:{width,height},result,lines:[],crop:null,candidates:t,
           redirect:{rotationDegrees:angle,result:next}};
       }
     }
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

