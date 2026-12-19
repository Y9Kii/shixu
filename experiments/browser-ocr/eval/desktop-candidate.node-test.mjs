import test from 'node:test';
import assert from 'node:assert/strict';
import {parsePass,rotationFor,resolvePasses,recover,tasksFor,region} from './desktop-candidate.mjs';

const box=(text,x,y,w=100)=>({text,score:.97,poly:[[x,y],[x+w,y],[x+w,y+20],[x,y+20]]});
const table=()=>[box('营养成分表',90,0),box('项目',0,30),box('每100克',150,30),box('NRV%',310,30),
  box('能，量',0,60),box('999千焦',150,60),box('蛋白质',0,90),box('19.9克',150,90),
  box('脂肪',0,120),box('2.0克',150,120),box('碳水化合物',0,150),box('12.59',150,150)];
test('isolated name punctuation is auditable and never normalizes numbers',()=>{
  const raw=table(),t=parsePass(raw);
  assert.equal(t.rows[0].value,'999');assert.equal(t.rows[0].evidence.labelBox.text,'能，量');
  assert.equal(t.rows[3].value,null);assert.equal(raw[4].text,'能，量');
  raw[5].text='9,99千焦';assert.equal(parsePass(raw).rows[0].value,null);
});
test('second normalized label blocks the entire table, including hidden prefixes',()=>{
  for(const name of ['能量','-能.量','能量/Energy'])assert.equal(parsePass([...table(),box(name,0,350)]).status,'retake-multiple-tables');
});
test('bilingual names require agreement and preserve raw decimal precision',()=>{
  const raw=table();raw[6].text='蛋白质 / protein';raw[7].text='9.90克(g)';
  assert.equal(parsePass(raw).rows[1].value,'9.90');
  raw[6].text='蛋白质 / fat';assert.equal(parsePass(raw).rows[1].value,null);
  raw[6].text='反式脂肪 / fat';raw[8].text='饱和脂肪';
  assert.equal(parsePass(raw).rows[2].value,null);
});
test('empty or invalid inputs cannot trigger orientation retry',()=>{
  assert.equal(rotationFor([]),0);assert.equal(rotationFor([null]),0);
  assert.equal(rotationFor(table()),0);assert.equal(rotationFor([...table(),...table().map(b=>({...b,poly:b.poly.map(([x,y])=>[x,y+300])}))]),0);
});
test('a second pass cannot silently replace a digit, change basis or override a multiple-table decision',()=>{
  const a=table(),b=table();b[11].text='12.5g';
  assert.equal(resolvePasses(a,b).rows[3].value,null);
  b[11].text='12.59g';b[7].text='1.9克';
  assert.equal(resolvePasses(a,b).rows[1].value,null);
  b[2].text='每100毫升';assert.equal(resolvePasses(a,b).rows.length,0);
  assert.equal(resolvePasses([...a,box('每100克',0,500)],a).rows.length,0);
  assert.equal(resolvePasses(a,[...b,box('能量',0,500)]).rows.length,0);
});
const reread=(type,index,text,score=.99)=>[1,2].map(x=>({type,index,text,score,x,y:5,w:50,h:20}));
test('a bare 9, one re-read, the same crop twice or an isolated possible substitution stays unknown',()=>{
 const raw=table(),reads=reread('unit',3,'12.5g');
 for(const batch of [[],[reads[0]],[reads[0],reads[0]],reads]){
   assert.equal(recover(raw,batch).rows[3].value,null);
 }
 raw[11].text='9';assert.equal(recover(raw,reads).rows[3].value,null);
});
test('repeated reads can retain every digit when a missing unit becomes visible',()=>{
 const t=recover(table(),reread('unit',3,'12.59g'));
 assert.equal(t.rows[3].value,'12.59');assert.equal(t.rows[3].unit,'g');
 assert.equal(t.rows[3].evidence.source.text,'12.59');assert.equal(t.rows[3].evidence.status,'review');
});
test('unit evidence needs separate aligned rows, repeated pixel reads and consistent decimals',()=>{
 const raw=table();raw[9].text='9.99';
 const a=reread('unit',3,'12.5g'),b=reread('unit',2,'9.9g');
 const rows=recover(raw,[...a,...b]).rows;
 assert.equal(rows[2].value,'9.9');assert.equal(rows[3].value,'12.5');
 assert.equal(rows[2].evidence.source.text,'9.99');assert.equal(rows[3].evidence.source.text,'12.59');
 for(const bad of [[b[0],{...b[1],text:'9.99g'}],reread('unit',2,'99g'),reread('unit',2,'9.9g',.6),reread('unit',2,'9.9mg')]){
  assert.equal(recover(raw,[...a,...bad]).rows[3].value,null);
 }
 const ambiguous=[...raw,box('8.59',240,120)];
 assert.equal(recover(ambiguous,[...a,...b]).rows[3].value,null);
});
test('high confidence cannot displace an original unit, and invalid units cannot be invented',()=>{
 const raw=table();raw[11].text='12.59克';
 assert.equal(recover(raw,reread('unit',3,'12.5g')).rows[3].value,'12.59');
 raw[5].text='999干焦';assert.equal(parsePass(raw).rows[0].value,null);
 raw[5].text='999干焦（kJ）';assert.equal(parsePass(raw).rows[0].unit,'kJ');
});
test('only two matching complete named rows can propose a printed zero',()=>{
 const raw=table().filter((_,i)=>i!==7),a=reread('line',1,'蛋白质0克');
 for(const group of [[],[a[0]],reread('line',1,'0克'),reread('line',1,'蛋白质0毫克'),[a[0],{...a[1],text:'蛋白质9克'}]]){
  assert.equal(recover(raw,group).rows[1].value,null);
 }
 const t=recover(raw,a);assert.equal(t.rows[1].value,'0');assert.equal(t.rows[4].value,null);
});
test('multi-table and invalid scans never schedule a region or local recognition',()=>{
 for(const raw of [[...table(),box('每100克',130,400)],[null]]){
  const t=parsePass(raw);
  assert.deepEqual(tasksFor(raw,t,500,500),[]);assert.equal(region(raw,t,500,500),null);
  assert.deepEqual(recover(raw,reread('line',1,'蛋白质0克')).rows,[]);
 }
});
test('orientations are driven by box geometry and header position',()=>{
 const sideways=Array.from({length:8},(_,i)=>({...box('x',0,0),poly:[[i*30,0],[i*30+10,0],[i*30+10,90],[i*30,90]]}));
 assert.equal(rotationFor(sideways),90);
 sideways.at(-1).text='每100';assert.equal(rotationFor(sideways),270);
 assert.equal(rotationFor(sideways.map((_,i)=>box('x',2,i*30))),180);
});


test('a correct kJ token still requires an actual label and corroborating crop',()=>{
 const raw=table().filter((_,i)=>i!==4);
 const t=parsePass(raw);
 assert.equal(t.rows[0].value,null);
 const tasks=tasksFor(raw,t,600,300).filter(v=>v.type==='energy-label');
 assert.equal(tasks.length,3);
 const labels=tasks.map((v,i)=>({...v,text:i===0?'能量':'能',score:.93}));
 const crop={region:{x:0,y:0},result:{items:structuredClone(raw)}};
 const a=recover(raw,labels,crop).rows[0];
 assert.equal(a.value,'999');
 assert.equal(a.unit,'千焦');
 assert.equal(a.requiresConfirmation,true);
 assert.equal(a.evidence.source.text,'999千焦');
 assert.ok(a.warning);
 const check=(lines,area)=>assert.equal(recover(raw,lines,area).rows[0].value,null);
 check([],crop);
 check(labels,null);
 check(labels.slice(1),crop);
 check([...labels,{type:'energy-label',text:'钠'}],crop);
 for(const token of ['999干焦','99千焦','999毫克','999']){
   const copy=structuredClone(crop);
   copy.result.items[4].text=token;
   check(labels,copy);
 }
 check(labels,{...crop,region:{x:100,y:0}});
 const other=structuredClone(crop);
 other.result.items[2].text='每100mL';
 assert.equal(recover(raw,labels,other).status,parsePass([]).status);
 const duplicate=[...raw,box('998干焦',155,70)];
 assert.equal(tasksFor(duplicate,parsePass(duplicate),600,300).some(v=>v.type==='energy-label'),false);
 raw[4].text='999干焦';
 assert.equal(recover(raw,labels,crop).rows[0].value,'999');
});
