import test from 'node:test';
import assert from 'node:assert/strict';
import {parsePass,rotationFor,resolvePasses,recover,tasksFor,region,missingTasks,missingRecovery} from './desktop-candidate.mjs';

const box=(text,x,y,w=100)=>({text,score:.97,poly:[[x,y],[x+w,y],[x+w,y+20],[x,y+20]]});
const table=()=>[box('营养成分表',90,0),box('项目',0,30),box('每100克',150,30),box('NRV%',310,30),
  box('能，量',0,60),box('999千焦',150,60),box('蛋白质',0,90),box('19.9克',150,90),
  box('脂肪',0,120),box('2.0克',150,120),box('碳水化合物',0,150),box('12.59',150,150)];
test('explicit gram needs aligned peer and NRV, retaining genuine digits and raw conflict',()=>{
 const raw=table();
 raw[7].text='19.9克(g)';
 raw[9].text='2.99克（9）';
 raw.push(box('5%',310,120));
 const r=parsePass(raw).rows[2];
 assert.equal(r.value,'2.99');
 assert.equal(r.valueRaw,'2.99克（9）');
 assert.equal(raw[9].text,r.valueRaw);
 assert.ok(r.warning);
 for(const items of [raw.slice(0,-1),[...raw,box('99',260,120)],
    raw.map((b,i)=>i===7?box(b.text,190,90):b)])
   assert.equal(parsePass(items).rows[2].value,null);
 for(const text of ['2.99','-2.99克(9)','2.99克(99)','2.99(9)']){
   raw[9].text=text;
   assert.equal(parsePass(raw).rows[2].value,null);
 }
});
test('sentence suffix belongs between aligned rows and needs a unique value with NRV',()=>{
 const raw=table();
 raw[4].text='能量';
 raw[6]=box('开袋后尽快食用。蛋白质',-200,90,300);
 raw[7].text='19.9克(g)';
 raw.push(box('33%',310,90));
 const r=parsePass(raw).rows[1];
 assert.equal(r.labelRaw,raw[6].text);
 assert.equal(r.value,'19.9');
 assert.ok(r.warning);
 for(const items of [raw.slice(0,-1),[...raw,box('3%',410,90)],
   raw.map((b,i)=>i===6?box(b.text,-250,90,300):b),
   raw.map((b,i)=>i===6?box('本品含有营养成分蛋白质',-200,90,300):b)])
   assert.equal(parsePass(items).rows[1].value,null);
});
test('only overlapping final radical with two aligned gram values can precede carbs',()=>{
 const raw=table();
 raw[11]=box('勿19.9克',90,150,160);
 const r=parsePass(raw).rows[3];
 assert.equal(r.value,'19.9');
 assert.equal(r.valueRaw,raw[11].text);
 assert.ok(r.warning);
 for(const replacement of [box('勿19.9克',101,150,149),box('勿19.9克',75,150,175),
   box('勿19.9克',90,150,180),...['勿-19.9克','勿19.9','物19.9克','勿19.9毫克','勿19.9克9'].map(t=>box(t,90,150,160))]){
   assert.equal(parsePass([...raw.slice(0,11),replacement]).rows[3].value,null);
 }
 assert.equal(parsePass([...raw,box('99',145,150)]).rows[3].value,null);
});
test('protein suffix requires a unique label and aligned energy, gram and carbohydrate rows',()=>{
 const raw=table();
 raw[4].text='能量';raw[5].text='999kJ';raw[6].text='百质';
 raw[7].text='4.9g';raw[9].text='2.0g';raw[11].text='12.59克';
 for(const text of ['百质','白质']){
   raw[6].text=text;
   const r=parsePass(raw).rows[1];
   assert.equal(r.labelRaw,text);
   assert.equal(r.value,'4.9');
   assert.ok(r.warning);
 }
 for(const [index,text] of [[5,'999'],[6,'质'],[7,'4.99'],[9,'2.0mg'],[11,'12.59']]){
   const input=raw.map((b,i)=>i===index?{...b,text}:b);
   assert.equal(parsePass(input).rows[1].value,null);
 }
 for(const extra of [box('白质',0,200),box('8.7g',260,90)])
   assert.equal(parsePass([...raw,extra]).rows[1].value,null);
});
test('ambiguous decimal needs two full local reads, NRV and a matching gram peer',()=>{
 const raw=table();
 raw[4].text='能量';raw[5].text='999kJ';raw[7]=box('8.9g',150,94);
 raw[9]={...raw[9],text:'2.28',score:.87};
 raw.push(box('4%',310,120));
 const reads=[2,4].map(p=>({index:2,type:'unit',x:150-p,y:122,w:100+2*p,h:16,text:'2.2g',score:.94}));
 const read=(items=raw,lines=reads)=>recover(items,lines).rows[2];
 const r=read();
 assert.equal(r.value,'2.2');
 assert.equal(r.unit,'g');
 assert.equal(r.evidence.source.text,'2.28');
 assert.equal(r.evidence.gramPeer.text,'8.9g');
 assert.equal(r.evidence.nrvBox.text,'4%');
 assert.equal(r.requiresConfirmation,true);
 for(const lines of [[reads[0]],[reads[0],reads[0]],...['2.28','2.29g','2.2mg','2.2','-2.2g'].map(text=>[reads[0],{...reads[1],text}]),
   reads.map(l=>({...l,y:90})),reads.map(l=>({...l,score:.89}))])
   assert.equal(read(raw,lines).value,null);
 for(const items of [raw.slice(0,-1),[...raw,box('1.23g',150,190)],raw.map((b,i)=>i===7?box('8.9g',75,90):b)])
   assert.equal(read(items).value,null);
 raw[9].text='9.99';
 assert.equal(read(raw,reads.map(l=>({...l,text:'9.9g'}))).value,'9.9');
 raw[9].text='12.59';
 assert.equal(read(raw,reads.map(l=>({...l,text:'12.5g'}))).value,null);
 raw[9].text='12.59g';
 assert.equal(read(raw,reads.map(l=>({...l,text:'12.5g'}))).value,'12.59');
});
test('projected names require explicit readings for each row and a regular value column',()=>{
 const raw=table().filter((_,i)=>![6,8].includes(i));
 raw[4].text='能量';raw[5]=box('900kJ',90,60,95);
 raw[6]=box('3.0g',110,90,75);raw[7]=box('3.8g',110,120,75);
 raw[8]=box('碳水化合物',10,150,90);raw[9]=box('5.0g',110,150,75);
 const tasks=x=>missingTasks(x,parsePass(x),450,200);
 const reads=tasks(raw).filter(b=>b.type==='projected-label').map(b=>({...b,text:b.index===1?'蛋白质':'脂坊',score:.99}));
 const contexts=tasks(raw).filter(b=>b.type==='fat-context').map(b=>({...b,text:'脂坊3.8g',score:.95}));
 assert.equal(contexts.length,2);
 assert.equal(missingRecovery(raw,parsePass(raw),[...reads,...contexts]).rows[2].value,'3.8');
 assert.equal(missingRecovery(raw,parsePass(raw),[...reads,contexts[0],{...contexts[1],text:'脂坊13.8g'}]).rows[2].value,null);
 assert.equal(reads.length,2);
 const r=missingRecovery(raw,parsePass(raw),reads);
 assert.equal(r.rows[1].value,'3.0');
 assert.equal(r.rows[1].valueRaw,'3.0g');
 assert.equal(r.rows[1].labelRaw,'蛋白质');
 assert.equal(r.rows[1].requiresConfirmation,true);
 assert.equal(r.rows[2].value,null);
 assert.equal(missingRecovery(raw,parsePass(raw),reads.reverse().map(b=>({...b,score:.6}))),null);
 assert.deepEqual(tasks([...raw,box('0.9g',105,105,70)]),[]);
 assert.deepEqual(tasks([...raw,box('每100克',150,190)]),[]);
});
test('projected zero rows require separate non-overlapping label and value evidence',()=>{
 const raw=table().filter((_,i)=>![7,9,11].includes(i));
 raw[4].text='能量';raw[5].text='129kJ';
 raw.push(box('钠',0,180),box('31mg',150,180));
 const t=parsePass(raw),labels=['','蛋白质','脂肪','碳水化合物'];
 const reads=missingTasks(raw,t,500,220).map(b=>({...b,score:.97,
    text:(b.type==='gap-row'?labels[b.index]:'')+(b.index===3?'7.9g':'0g')}));
 assert.equal(reads.length,6);
 const check=lines=>missingRecovery(raw,t,lines)?.rows.map(r=>r.value);
 assert.deepEqual(check(reads),['129','0','0','7.9',null]);
 for(const text of ['脂肪0g','蛋白质0','蛋白质0mg','蛋白质0.9g','蛋白质<0g'])
   assert.equal(check(reads.map((b,i)=>i===1?{...b,text}:b))[1],null);
 assert.equal(check(reads.slice(1))[1],null);
 assert.equal(check(reads.map((b,i)=>i===0?{...b,score:.2}:b))[1],null);
 const overlap=check(reads.map(b=>b.index===2?{...b,y:reads[0].y}:b));
 assert.deepEqual(overlap,['129',null,null,'7.9',null]);
 const conflict=[...raw,box('0.9g',150,90)];
 assert.ok(!missingTasks(conflict,parsePass(conflict),500,220).some(b=>b.type==='gap-value'&&b.index===1));
});
test('a merged token cannot independently support a fat zero',()=>{
 const raw=table().filter((_,i)=>![7,9].includes(i));
 raw[4].text='能量';raw[5].text='210kJ';raw[7].text='脂防';raw[9].text='12.9g';
 const merged={text:'98',score:.48,poly:[[170,85],[215,85],[215,145],[170,145]]};
 raw.push(merged);
 const t=parsePass(raw);
 const reads=missingTasks(raw,t,450,200).map(b=>({...b,score:.98,
   text:(b.type==='gap-row'?(b.index===1?'蛋白质':'脂防'):'')+'0g'}));
 assert.equal(reads.length,4);
 assert.equal(missingRecovery(raw,t,reads.slice(2)),null);
 assert.equal(missingRecovery(raw,t,reads).rows[2].value,'0');
 assert.equal(missingRecovery(raw,t,[...reads,{type:'unit',index:1,text:'0.9'}]),null);
 merged.score=.98;
 assert.equal(missingTasks(raw,parsePass(raw),450,200).length,0);
});
test('vertical basis requires unambiguous energy direction and must preserve multiple-table rejection',()=>{
 const tall=(text,x,y)=>({text,score:.99,poly:[[x,y],[x+20,y],[x+20,y+90],[x,y+90]]});
 const raw=[tall('营养成分表',190,100),tall('项目',160,0),tall('每100g',160,100),
   tall('能量',130,0),tall('999kJ',130,100),tall('蛋白质',100,0),tall('2.5g',100,100)];
 assert.equal(rotationFor(raw),270);
 assert.equal(rotationFor(raw.map(b=>({...b,poly:b.poly.map(([x,y])=>[300-x,y])}))),90);
 assert.equal(rotationFor([...raw,tall('能量',250,0)]),0);
 assert.equal(rotationFor([...raw,tall('每100g',45,100)]),0);
});
test('tilted column needs confirmed basis and distinct agreeing crops without borrowing adjacent values',()=>{
 const offset=15;
 const raw=table();
 raw[2].text='每1009';
 raw[4].text='能量';
 raw.push(box('钠',0,180),box('400mg',150,180));
 ['123kJ','1.29','69.9g','13.59','400mg'].forEach((text,i)=>raw[5+2*i]=box(text,150,60+30*i+offset));
 for(const cell of raw)for(const p of cell.poly.slice(2))p[1]+=19;
 const t=parsePass(raw),tasks=missingTasks(raw,t,500,300);
 assert.equal(tasks.length,6);
 const reads=tasks.map(b=>({...b,text:({2:'每100g',7:'1.2g',11:'13.59'})[b.index],score:.97}));
 reads[4].text='13.5g';
 const result=missingRecovery(raw,t,reads);
 assert.deepEqual(result.rows.slice(0,4).map(r=>r.value),['123','1.2','69.9',null]);
 assert.equal(result.rows[1].evidence.source.text,'1.29');
 assert.equal(result.rows[2].evidence.selectedValueBox.index,9);
 assert.equal(raw[2].text,'每1009');
 assert.equal(missingRecovery(raw,t,[reads[0],...reads.slice(2)]),null);
 assert.equal(missingRecovery(raw,t,[reads[0],reads[0],...reads.slice(2)]),null);
 assert.equal(missingRecovery(raw,t,reads.map(b=>b.index===7?{...b,text:'1.3g'}:b)).rows[1].value,null);
 for(const other of [box('每100g',140,0),box('0.9g',150,125),box('营养成分表',50,220)]){
   const duplicate=[...raw,other];
   assert.deepEqual(missingTasks(duplicate,parsePass(duplicate),500,300),[]);
 }
});
test('coincident top cells require compatible units, exact crop locations and both protein fragments',()=>{
 const raw=table();
 raw[4].text='残';raw[5].text='1999kJ';raw[6].text='缺';
 raw[7].text='9.9g';raw[9].text='3.9g';raw[11].text='42.9g';
 const local=[...raw.filter(v=>v.text!=='缺'),box('蛋',0,90,20),box('质',32,90,20)];
 const read=(other,delta=0)=>resolvePasses(raw,other,{x:delta,y:0}).rows.slice(0,4).map(r=>r.value);
 assert.deepEqual(read(local),['1999','9.9','3.9','42.9']);
 assert.deepEqual(read(local.slice(0,-1)),['1999',null,'3.9','42.9']);
 assert.deepEqual(read(local,40),[null,null,'3.9','42.9']);
 assert.deepEqual(read(local.map((v,i)=>i===5?{...v,text:'199kJ'}:v)),[null,null,'3.9','42.9']);
 assert.deepEqual(read([...local,box('12千卡',310,60)]),[null,null,'3.9','42.9']);
 assert.deepEqual(read([...local,box('9.9g',150,90)]),[null,null,'3.9','42.9']);
});
test('merged labels need observed values and independent confirmation of printed zero',()=>{
 const raw=[...table().slice(0,4),box('199kJ',150,60),box('碳水化合物',0,150)];
 const merged=box('缺',0,40);
 for(const p of merged.poly.slice(2))p[1]=139;
 raw.push(merged);
 const t=parsePass(raw),tasks=missingTasks(raw,t,500,300);
 assert.equal(tasks.length,0);
 raw[5]=box('碳水化合物',50,150);
 merged.poly.forEach(p=>p[0]+=50);
 const current=parsePass(raw),work=missingTasks(raw,current,500,300);
 const reads=work.map((l,i)=>({...l,score:.98,text:['能量','199kJ','蛋白质0g','0g','脂肪9.9g','9.9g','碳水化合物7.59','7.59','蛋白质0g'][i]}));
 assert.equal(reads.length,9);
 const values=()=>missingRecovery(raw,current,reads).rows.slice(0,4).map(r=>r.value);
 assert.deepEqual(values(),['199','0','9.9',null]);
 reads[3].text='g';
 assert.deepEqual(values(),['199',null,null,null]);
 reads[3].text='0g';reads[8].text='蛋白质0.9g';
 assert.deepEqual(values(),['199',null,null,null]);
 reads[1].text='19kJ';
 assert.equal(missingRecovery(raw,current,reads),null);
 raw[2].poly[1][1]+=6;raw[2].poly[2][1]+=6;
 const tilted=parsePass(raw);
 const lines=missingTasks(raw,tilted,500,300).map((b,i)=>({...b,score:.97,
   text:['能量','199kJ','蛋白质0g','0g','脂肪9.9g','9.9g','碳水化合物7.59','7.59','蛋白质0g','7.5g','7.5g'][i]}));
 assert.equal(lines.length,11);
 assert.equal(missingRecovery(raw,tilted,lines).rows[3].value,'7.5');
 lines[10].text='7.59g';
 assert.equal(missingRecovery(raw,tilted,lines).rows[3].value,null);
});
test('sideways majority survives isolated square glyphs but not competing horizontal lines',()=>{
 const tall=Array.from({length:5},(_,i)=>box('残',i*40,30,9));
 const squares=[box('口',20,60,20),box('口',20,90,20)];
 assert.equal(rotationFor([...tall,...squares,box('横',0,120),box('横',0,150)]),90);
 assert.equal(rotationFor([...tall,box('横',0,60),box('横',0,90),box('横',0,120),box('横',0,150)]),180);
});
test('energy row context preserves every digit and rejects conflicting units',()=>{
 const raw=table();
 raw[4].text='能量';raw[5].text='1999干集';raw[11].text='1.9克';raw.push(box('24%',310,60));
 const reads=missingTasks(raw,parsePass(raw),500,400).map(b=>({...b,text:'能量1999千焦',score:.95}));
 assert.equal(reads.length,2);
 assert.equal(recover(raw,reads).rows[0].value,'1999');
 assert.equal(recover(raw,[reads[0],reads[0]]).rows[0].value,null);
 for(const text of ['能量199千焦','能量1999千卡','能量1999干集']){
   assert.equal(recover(raw,[reads[0],{...reads[1],text}]).rows[0].value,null);
 }
});
test('merged fat row requires two full readings including decimal precision and unit',()=>{
 const raw=table();
 raw[4].text='能量';raw[11].text='19.9克';raw.splice(8,2,box('脂肪9.99',0,120,255));
 const t=parsePass(raw);
 const lines=missingTasks(raw,t,500,300).map(l=>({...l,text:'脂肪9.9g',score:.96}));
 assert.equal(lines.length,2);
 assert.equal(missingRecovery(raw,t,lines).rows[2].value,'9.9');
 for(const text of ['脂肪9.99','脂肪9.99g','脂肪99g','脂肪9.9mg']){
   assert.equal(missingRecovery(raw,t,[lines[0],{...lines[1],text}]),null);
 }
});
test('serving recovery needs one declaration, matched amounts and both label fragments',()=>{
 const raw=[box('营养成分表',90,0),box('每份20g，',150,25),box('每份',150,50),box('项目',0,50),
   box('199kJ',150,80),box('1.9g',150,110),box('2.9g',150,140),box('3.9g',150,170),
   box('90mg',150,200),box('4%',310,140)];
 const lead=box('能蛋',0,80,20);
 for(const p of lead.poly.slice(2))p[1]+=30;
 const local=[...raw,lead,box('量',20,80,20),box('百质',20,110,40),box('脂肪',0,140),box('碳水化合物',0,170)];
 const read=(x,y)=>resolvePasses(x,y,{x:0,y:0}).rows.map(r=>r.value);
 assert.deepEqual(read(raw,local),['199','1.9','2.9','3.9',null]);
 assert.deepEqual(read(raw,local.filter(c=>c!==lead)),[]);
 assert.deepEqual(read(raw,local.map(b=>b.text==='每份20g，'?{...b,text:'每份10g'}:b)),[]);
 assert.deepEqual(read(raw,local.map(b=>b.text==='1.9g'?{...b,text:'1.0g'}:b)),[]);
 assert.deepEqual(read([...raw,box('每100g',260,55)],local),[]);
});
test('sparse grid needs repeated printed amounts and label evidence, never interpolates fat or energy',()=>{
 const raw=[box('每100g',150,10),box('98721',150,40),box('1.9g',150,70),box('3.9g',150,100),
   box('9.9g',150,130),box('990mg',150,160),box('次水化合物',20,130)];
 const t=parsePass(raw),reads=missingTasks(raw,t,500,250).map(l=>{
   const name=l.index===1?'蛋白质':'次水化合物',value=raw[l.index+1].text;
   return {...l,score:.99,text:l.type==='grid-name'?name:l.type==='grid-value'?value:name+value};
 });
 assert.equal(reads.length,12);
 assert.deepEqual(missingRecovery(raw,t,reads).rows.slice(0,4).map(r=>r.value),[null,'1.9',null,'9.9']);
 assert.equal(missingRecovery(raw,t,reads.slice(1)),null);
 assert.equal(missingRecovery(raw,t,reads.map(l=>l.type==='grid-value'?{...l,text:'9.99g'}:l)),null);
 const extra=[...raw,box('每份25克',30,5)];
 assert.deepEqual(missingTasks(extra,parsePass(extra),500,250),[]);
});
test('cheap energy replay falls back on disagreement and preserves real nines',()=>{
 const raw=table().filter((_,i)=>i!==4);
 raw[4].text='199kJ';raw[10].text='1.0克';
 const t=parsePass(raw),reads=missingTasks(raw,t,500,300).map(b=>({...b,text:'能量199kJ',score:.98}));
 assert.equal(reads.length,2);
 assert.equal(missingRecovery(raw,t,reads).rows[0].value,'199');
 for(const text of ['能量19kJ','199kJ','能量199kcal']){
   assert.equal(missingRecovery(raw,t,[reads[0],{...reads[1],text}]),null);
 }
 assert.equal(missingRecovery(raw,t,[reads[0],reads[0]]),null);
});
test('energy glyph proposal needs two aligned named rows, identical digits and a percentage column',()=>{
  const raw=table();
  raw[4].text='能量';
  raw[5].text='999干焦';
  const local=[...raw,box('12%',310,60)];
  const read=(items,x=0)=>recover(raw,[],{result:{items},region:{x,y:0}}).rows[0];
  const row=read(local);
  assert.equal(row.value,'999');
  assert.equal(row.unit,'千焦');
  assert.equal(row.evidence.source.text,'999干焦');
  assert.equal(row.evidence.status,'review');
  assert.equal(row.requiresConfirmation,true);
  assert.equal(recover(raw).rows[0].value,null);
  assert.equal(read(raw).value,null);
  assert.equal(read(local,80).value,null);
  assert.equal(read([...local,box('998干焦',260,60)]).value,null);
  for(const text of ['999干焦(K)','998干焦','99.9干焦','-999干焦','999']){
    assert.equal(read(local.map((b,i)=>i===5?{...b,text}:b)).value,null);
  }
  raw.push(box('17%',310,60));
  assert.equal(read(local).value,null);
});
test('fat label variant needs two bracketing rows and a unique gram and percentage pair',()=>{
  const raw=table();
  raw[8].text='脂防';
  raw[9].text='9.9克(g)';
  raw[11].text='12.5克';
  raw.push(box('17%',310,120));
  const read=items=>recover(items).rows[2];
  const r=read(raw);
  assert.equal(r.value,'9.9');
  assert.equal(r.labelRaw,'脂防');
  assert.equal(r.evidence.labelBox.text,'脂防');
  assert.equal(r.evidence.status,'review');
  assert.equal(r.requiresConfirmation,true);
  for(const items of [raw.slice(0,-1),raw.filter((_,i)=>i!==6),raw.filter((_,i)=>i!==10),
    [...raw,box('脂防',400,240)],[...raw,box('5g',260,120)],
    ...['9.9','-9.9克','9.9毫克','9.9克17%'].map(text=>raw.map((b,i)=>i===9?{...b,text}:b))]){
    assert.equal(read(items).value,null);
  }
});
test('split energy label follows geometry and keeps both raw boxes in review evidence',()=>{
  const raw=table();
  raw[4]=box('量',22,60,20);
  raw.push(box('能',0,60,20));
  const energy=items=>parsePass(items).rows[0];
  const r=energy(raw);
  assert.equal(r.value,'999');
  assert.deepEqual(r.evidence.labelParts.map(b=>b.text),['能','量']);
  assert.equal(r.evidence.status,'review');
  assert.equal(raw.at(-1).text,'能');
  for(const items of [raw.slice(0,-1),[...raw,box('量',22,90,20)],
    [...raw,box('988kJ',260,60)],raw.map((b,i)=>i===5?{...b,text:'999g'}:b),
    ...[box('能',50,60,20),box('能',0,85,20),box('能',-80,60,20)].map(b=>[...raw.slice(0,-1),b])]){
    assert.equal(energy(items).value,null);
  }
  const main=raw.slice(0,-1);
  const read=items=>recover(items,[],{result:{items:raw},region:{x:0,y:0}}).rows[0];
  assert.equal(read(main).value,'999');
  assert.equal(read(main.map((b,i)=>i===5?{...b,text:'998千焦'}:b)).value,null);
});
test('NRV suffix stays separate from digits, including zero and a real trailing 9',()=>{
  const raw=table();
  raw[7].text='0克0%';
  raw[8].text='脂防';
  raw[9].text='1.9克3%';
  raw[10].text='碳水化合物12.59g4％';
  raw.pop();
  const t=recover(raw);
  assert.deepEqual(t.rows.slice(1,4).map(r=>r.value),['0','1.9','12.59']);
  assert.equal(t.rows[2].valueRaw,'1.9克3%');
  assert.equal(t.rows[3].valueRaw,raw[10].text);
  assert.deepEqual(t.evidence.changes.filter(c=>c.reason==='separate-nrv').map(c=>c.percent),['0%','3%','4%']);
  assert.equal(t.rows[2].evidence.labelBox.text,'脂防');
  for(const text of ['0克','0毫克0%','9.990%','-9g0%','9g0%1%','9g0','9g99%每份']){
    const r=parsePass(raw.map((b,i)=>i===7?{...b,text}:b));
    assert(!r.evidence.changes.some(c=>c.reason==='separate-nrv'&&c.index===7));
  }
  assert.equal(parsePass(raw.filter((_,i)=>i!==3)).rows[1].value,null);
  assert.equal(parsePass([...raw,box('7%',310,90)]).rows[1].value,null);
  assert.equal(parsePass([...raw,box('每100毫升',430,30)]).rows.length,0);
});
test('energy offset disambiguates a complete column without reusing a neighbour',()=>{
  const raw=table();
  for(const [i,text] of ['能量','990kJ','蛋白质','9.9克','脂肪','0克','碳水化合物','12.59克'].entries()){
    const y=70+Math.floor(i/2)*30+(i%2)*13;
    const b=box(text,i%2?150:0,y);
    b.poly[2][1]+=20;b.poly[3][1]+=20;
    raw[i+4]=b;
  }
  assert.equal(parsePass(raw).rows[2].value,null);
  const t=recover(raw);
  assert.deepEqual(t.rows.slice(0,4).map(r=>r.value),['990','9.9','0','12.59']);
  assert.equal(t.rows[2].evidence.selectedValueBox.index,9);
  assert.equal(t.rows[3].evidence.selectedValueBox.index,11);
  assert.equal(t.rows[3].evidence.status,'review');
  for(const items of [
    [...raw,box('7.8克',320,155)],
    raw.map((b,i)=>i===11?{...b,text:'12.59毫克'}:b),
    raw.map((b,i)=>i===11?box('12.59克',220,183):b),
    raw.filter((_,i)=>i!==5),
    raw.filter((_,i)=>i!==11)
  ]){
    assert(!recover(items).rows.some(r=>r.evidence.reason==='energy-anchored-column'));
  }
});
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

test('paired bilingual names and units retain the source and exact decimals',()=>{
 const cells=['每100克','Protein 蛋白質','總脂肪/Total fat','Energy/能量','碳水化合物/Carbohydrate'];
 const raw=[box(cells[0],150,30)];
 for(const [i,value] of ['12.59g/克','9.9克/g','199kcal/千卡','9.0g克'].entries()){
   raw.push(box(cells[i+1],0,60+i*40),box(value,150,60+i*40));
 }
 const snapshot=structuredClone(raw),t=parsePass(raw);
 assert.deepEqual(raw,snapshot);
 assert.deepEqual(t.rows.slice(0,4).map(r=>r.value),['199','12.59','9.9','9.0']);
 assert.equal(t.rows[1].valueRaw,'12.59g/克');
 assert.equal(t.rows[1].labelRaw,'Protein 蛋白質');
 assert(t.evidence.changes.some(c=>c.reason==='paired-equivalent-unit'&&c.status==='review'));
 for(const bad of ['9.9mg/克','9.9g/千卡','9.99','9.9克/9','9.9g/克12%','9.9g/克9.9g/克']){
   raw[4].text=bad;
   assert.equal(parsePass(raw).rows[2].value,null,bad);
 }
 raw[4].text='9.9克/g';
 for(const bad of ['Saturated fat/飽和脂肪','Protein/脂肪','Total fat','-Total fat/脂肪']){
   raw[3].text=bad;
   assert.equal(parsePass(raw).rows[2].value,null,bad);
 }
 raw[3].text=cells[2];
 assert.equal(parsePass([...raw,box('每100毫升',150,300)]).status,'retake-multiple-tables');
 assert.equal(parsePass(raw.slice(1)).status,'retake-uncertain-table');
});

test('paired units keep existing bilingual evidence for local label recovery',()=>{
 const raw=table();
 raw[6].text='蛋白质/Protein';
 raw[7].text='19.9克/g';
 raw[8].text='脂X防/Fat';
 raw[10].text='碳水化合物/Carbohydrates';
 const lines=[{index:8,type:'label',text:'脂防/Fat',score:.82},{index:8,type:'label',text:'残防/Fat',score:.72}];
 const result=recover(raw,lines);
 assert.equal(result.rows[2].value,'2.0');
 assert.equal(result.rows[2].evidence.reason,'corroborated-label');
 assert.equal(result.evidence.changes.filter(c=>c.reason==='bilingual-label').length,2);
 raw[10].text='碳水化合物';
 assert.equal(recover(raw,lines).rows[2].value,null);
});

test('one explicit pack requires an independent serving header in the same table',()=>{
 const raw=table();
 raw[2].text='每份';
 raw.push(box('每份食用量：1袋（32.5克）',0,15,240));
 const t=parsePass(raw);
 assert.equal(t.basis.kind,'perServing');
 assert.equal(t.basis.amount,'32.5');
 assert.equal(t.basis.raw,raw.at(-1).text);
 assert.equal(t.evidence.basisBoxes[0].text,t.basis.raw);
 assert(t.evidence.changes.some(c=>c.reason==='single-pack-serving'&&c.status==='review'));
 for(const text of ['每份食用量:1包(0.25g)','每份食用量:1袋(2克)']){
   raw.at(-1).text=text;
   assert.equal(parsePass(raw).basis.kind,'perServing');
 }
 for(const text of ['每份食用量:2袋(32克)','净含量:1袋(32克)','每份食用量:1袋(0克)','每份食用量:1袋(329)','每份食用量:1袋(3克)或半袋']){
   raw.at(-1).text=text;
   assert.equal(parsePass(raw).basis.kind,'unknown');
 }
 raw.at(-1).text='每份食用量:1袋(25g)';
 for(const extra of ['每份','每100公克','每份食用量:1袋(10g)','Serving Size 10g']){
   assert.equal(parsePass([...raw,box(extra,400,15)]).basis.kind,'unknown');
 }
 assert.equal(parsePass([...raw,box('营养成分表',0,200)]).status,'retake-multiple-tables');
 raw[2].text='项目';
 assert.equal(parsePass(raw).basis.kind,'unknown');
 raw[2].text='每份';
 raw[raw.length-1]=box('每份食用量:1袋(25g)',50,180);
 assert.equal(parsePass(raw).basis.kind,'unknown');
});

test('trailing separator requires the corresponding English name directly below',()=>{
 const raw=table();
 raw[6].text='蛋白质/';
 const check=(text,x=0,y=106)=>parsePass([...raw,box(text,x,y)]).rows[1];
 const ok=check('Protein');
 assert.equal(ok.value,'19.9');
 assert.equal(ok.labelRaw,'蛋白质/');
 assert.equal(check('Fat').value,null);
 assert.equal(check('Protein',170).value,null);
 assert.equal(check('Protein',0,150).value,null);
 assert.equal(parsePass(raw).rows[1].value,null);
 assert.equal(parsePass([...raw,box('Protein',0,106),box('Fat',0,105)]).rows[1].value,null);
 raw[7].text='19.9克/';
 assert.equal(check('Protein').value,null);
});

test('an explicit serving does not bind values from a second or unreadable column',()=>{
 const raw=table();
 raw[2].text='每份';
 raw.push(box('每份食用量：1包（26克）',0,15,240));
 for(const text of ['每100克','100克','每百克','每100毫升','100','每份']){
   const t=parsePass([...raw,box(text,300,30)]);
   assert.equal(t.status,'retake-uncertain-table',text);
   assert.equal(t.basis.kind,'unknown');
   assert.equal(t.rows.length,0);
 }
 raw[7]=box('18.7g',320,90);
 const t=recover(raw,[]);
 assert.equal(t.status,'retake-uncertain-table');
 assert.equal(t.rows.length,0);
});

test('orientation uses distinct overlapping bilingual rows, never standalone English or duplicated rows',()=>{
 const none=Array.from({length:6},(_,i)=>box('???',0,i*40));
 const a=box('Protein 蛋白質',0,0),b=box('總脂肪/Total fat',0,40);
 assert.equal(rotationFor([...none,a,b]),0);
 assert.equal(rotationFor([...none,a,box(a.text,0,35)]),180);
 assert.equal(rotationFor([...none,a,box(b.text,250,35)]),180);
 assert.equal(rotationFor([...none,a,box(b.text,0,0)]),180);
 assert.equal(rotationFor([...none,box('Protein',0,0),box('Total fat',0,35)]),180);
 assert.equal(parsePass([...none,a,b]).rows.length,0);
});
test('bilingual serving needs a single matching column with two values and consistent units',()=>{
 const raw=[box('Serving Size/食用分量：100mL/毫升',0,0,250),box('Per Serving /每食用分量',140,30),
  box('Energy /能量',0,60),box('30 kcal/千卡',150,60),box('Protein /蛋白質',0,90),box('1.9g/克',150,90)];
 assert.equal(rotationFor(raw),0);
 const t=parsePass(raw);
 assert.equal(t.basis.kind,'perServing');
 assert.equal(t.basis.amount,'100');
 assert.equal(t.basis.unit,'ml');
 assert.equal(t.basis.raw,raw[0].text);
 assert.equal(t.rows[1].value,'1.9');
 assert.equal(t.rows[1].valueRaw,'1.9g/克');
 for(const extra of ['每100克','每100毫升','每100公克','Per 100g','每份','每食用分量','Serving Size/食用分量:1克/g']){
   assert.equal(parsePass([...raw,box(extra,280,30)]).rows.length,0);
 }
 for(const text of ['食用份量/Serving:0克/g','Serving Size/食用分量:25g/毫升','Serving Size/食用分量:25g','Serving Size:25g']){
   assert.equal(parsePass([box(text,0,0),...raw.slice(1)]).rows.length,0);
 }
 raw[0].text='食用份量/Serving:35克/g';
 assert.equal(parsePass(raw).basis.unit,'g');
 assert.equal(parsePass([raw[0],...raw.slice(2)]).rows.length,0);
 assert.equal(parsePass(raw.map((v,i)=>i===1?box('每食用份量/PerHundred',140,30):v)).rows.length,0);
 raw[3]=box('30 kcal/千卡',400,60);
 assert.equal(parsePass(raw).rows.length,0);
});

const bareServing=()=>[box('营养成分表',100,0),box('项目',0,30),box('每份',150,30),box('营养素参考值%',320,30),
 ...['能量','蛋白质','脂肪','碳水化合物'].flatMap((name,i)=>[box(name,0,60+i*30),
 box(['809千焦','2.9克','0.0克','19.9克'][i],150,60+i*30),box('9%',320,60+i*30)])];
test('a single serving column preserves unknown size and literal numbers',()=>{
 const t=parsePass(bareServing());
 assert.deepEqual(t.basis,{kind:'perServing',amount:null,unit:null,raw:'每份'});
 assert.deepEqual(t.rows.map(r=>r.value),['809','2.9','0.0','19.9',null]);
 assert.equal(t.evidence.changes[0].status,'review');
 assert.equal(t.requiresConfirmation,true);
 assert.equal(t.consumedAmount,null);
});
test('bare serving requires a unique aligned numeric column without another basis',()=>{
 for(const b of [box('每份',265,30),box('每100公克',270,30),box('per 100g',265,30),
   box('25g',250,30),box('9.9克',265,90),box('每袋2份',20,190),box('营养成分表',30,190)]){
   assert.notEqual(parsePass([...bareServing(),b]).status,'single-table-candidate',b.text);
 }
 const raw=bareServing();raw[2]=box('每份',270,30,40);
 assert.notEqual(parsePass(raw).status,'single-table-candidate');
});
function gramColumn(){
 const raw=table();
 raw[4].text='能量';
 raw[7].text='9.19克（g）';
 raw[9].text='2.99克（9）';
 raw[11].text='0.17克(9)';
 return raw;
}
test('three aligned gram units with repeated damaged parentheses preserve digits without NRV',()=>{
 const raw=gramColumn(),t=parsePass(raw);
 assert.deepEqual(t.rows.slice(1,4).map(r=>r.value),['9.19','2.99','0.17']);
 assert.equal(t.rows[2].valueRaw,'2.99克（9）');
 assert.equal(t.evidence.changes.filter(c=>c.reason==='repeated-explicit-gram-column'&&c.status==='review').length,2);
 raw[7].text='9.19克(9)';
 assert.equal(parsePass(raw).rows[1].value,'9.19');
});
test('incomplete, ambiguous, conflicting or misaligned units do not establish a gram column',()=>{
 for(const text of ['0.179','0.17毫克(9)','0.17克(99)','0.17克(mg)','-0.17克(9)','0.17克(9g)']){
   const raw=gramColumn();raw[11].text=text;
   assert.equal(parsePass(raw).rows[2].value,null,text);
 }
 for(const raw of [[...gramColumn(),box('2.4克',270,120)],[...gramColumn(),box('2.4克(9)',270,120)],[...gramColumn(),box('每份',240,30)],
   gramColumn().map((b,i)=>i===9?box(b.text,210,120):b)]){
   assert.equal(parsePass(raw).rows[2].value,null);
 }
});
function englishRows(){
 return ['Nutrition Information','Energy','Protein','Total Fat','Carbohydrates','Sodium']
  .map((text,i)=>box(text,20,30*i));
}
test('upright English table needs no inversion and yields no Chinese values',()=>{
 for(const title of ['Nutrition Information','Nutrition facts']){
  const raw=englishRows();
  raw[0].text=title;
  if(title.endsWith('facts')){
    raw[1].text='Calories';raw[2].text='Protein 9g';raw[3].text='Total Fat 0g';
  }
  assert.equal(rotationFor(raw),0);
  assert.equal(parsePass(raw).rows.length,0);
  assert.equal(rotationFor([...raw,box('产地说明',450,90)]),0);
 }
});
test('a fragment, Chinese nutrition evidence or competing geometry preserves direction fallback',()=>{
 const raw=englishRows();
 for(const input of [raw.slice(1).concat(box('0g',220,60)),
    raw.map((b,i)=>i===0?{...b,score:.3}:b),
    raw.map((b,i)=>i===2?box('ingredients',20,60):b),
    raw.map((b,i)=>box(b.text,20+40*i,30*i)),
    raw.map((b,i)=>box(b.text,20,210-30*i)),
    [...raw,box('每瓶',210,15)], [...raw,box('19.0克',210,95)],
    [...raw,box('Nutrition Facts',390,10)]]){
    assert.equal(rotationFor(input),180,input.map(b=>b.text).join(' '));
 }
});
// Damaged title: redundant printed units still need a full header, exact
// row labels and a separate, independently established reference column.
function untitledGram(){
 const raw=gramColumn();
 raw[0].text='营养成分';
 raw[2].text='每100克（9）';
 raw[7].text='9.19克(9)';
 raw.push(box('12%',310,60),box('5%',310,90),box('8%',310,120),box('1270',310,150));
 return raw;
}
test('untitled table can corroborate an explicit gram column without changing digits',()=>{
 const raw=untitledGram(),before=structuredClone(raw);
 const t=parsePass(raw);
 assert.deepEqual(t.rows.map(r=>r.value),['999','9.19','2.99','0.17',null]);
 assert.deepEqual(raw,before);
 for(const [i,r] of t.rows.slice(1,4).entries()){
   assert.equal(r.valueRaw,raw[7+i*2].text);
   assert.ok(r.warning);
   assert.equal(r.evidence.selectedValueBox.index,7+i*2);
 }
 assert.equal(parsePass(raw.slice(1,-1)).rows[3].value,'0.17');
});
test('untitled gram corroboration fails closed on uncertain headers, labels and competing values',()=>{
 const replace=(i,x)=>untitledGram().map((b,j)=>i===j?typeof x==='string'?{...b,text:x}:x:b);
 const add=b=>[...untitledGram(),b];
 for(const raw of [replace(1,'内容'),replace(2,'每1009'),replace(2,'每份'),replace(3,'每罐'),
    replace(4,'能，量'),replace(7,'9.199'),replace(7,'9.19毫克(9)'),replace(7,'勿9.19克(9)'),
    replace(7,'9.19克(mg)'),replace(9,box('2.99克(9)',211,120)),
    replace(13,'5'),replace(14,box('8%',310,90)),replace(15,'1.2克'),replace(15,box('1270',254,150)),
    add(box('每份',210,30)),add(box('项目',20,31)),add(box('16%',310,150)),add(box('8克',220,90))]){
   const t=parsePass(raw);
   assert.ok(!t.evidence.changes?.some(c=>c.reason==='repeated-explicit-gram-column'),raw.map(b=>b.text).join(' '));
 }
});
function conflictingProtein(){
 const raw=table();
 raw[2].text='每100克（g）';raw[4].text='能量';
 raw[6].text='蛋百质';raw[7].text='9.09克(3)';
 raw[9].text='2.0克(g)';raw[11].text='19.9克(g)';
 raw.push(box('15%',310,90));
 return raw;
}
test('protein glyph and damaged annotation require intact peer units, NRV and a unique match',()=>{
 const raw=conflictingProtein(),t=parsePass(raw),r=t.rows[1];
 assert.equal(r.value,'9.09');
 assert.equal(r.labelRaw,'蛋百质');
 assert.equal(r.valueRaw,'9.09克(3)');
 assert.ok(r.warning);
 assert.equal(t.evidence.changes.length,2);
 for(const b of [box('1.1克',260,90),box('每份',240,30),box('蛋百质',0,190)]){
   assert.equal(parsePass([...raw,b]).rows[1].value,null);
 }
 for(const [i,text] of [[6,'白质'],[7,'9.093'],[7,'9.09毫克(3)'],[7,'9.09克(3g)'],[7,'9.09克(39)'],[9,'2克'],[12,'15']]){
   const bad=conflictingProtein();bad[i].text=text;
   assert.equal(parsePass(bad).rows[1].value,null,text);
 }
});
function replayGrid(bare){
 const raw=table();
 if(bare)raw[0]=box('图案',0,0);
 raw[2].text=bare?'每100':'每100mL';
 raw[4].text='能量';
 for(const [i,v] of ['9.9','2.1','0.9'].entries()){
   const c=box(v+(bare&&i<2?'g':'9'),150,87+30*i);
   c.poly[2][1]+=6;c.poly[3][1]+=6;
   raw[7+i*2]=c;
 }
 for(let i=0;i<4;i++)raw.push(box('9%',310,60+30*i));
 return raw;
}
test('aligned unit and truncated basis replays require explicit matching reads',()=>{
 for(const bare of [true,false]){
   const raw=replayGrid(bare),t=parsePass(raw);
   const lines=missingTasks(raw,t,500,240).filter(l=>l.type==='dense-cell')
     .map(l=>({...l,text:l.index<0?'每100g':['','9.9g','2.1g','0.9g'][l.index],score:.99}));
   assert.equal(lines.length,bare?4:6);
   const check=reads=>missingRecovery(raw,t,reads);
   const out=check(lines);
   assert.deepEqual(out.rows.slice(1,4).map(r=>r.value),['9.9','2.1','0.9']);
   assert.equal(out.basis.kind,bare?'per100g':'per100ml');
   assert.equal(out.rows[3].evidence.source.text,'0.99');
   assert.ok(out.rows[3].requiresConfirmation);
   for(const change of [{score:.6},{x:1},{text:bare?'每100mL':'9.99g'},{text:bare?'每100':'9.99'}]){
     assert.ok(!check([{...lines[0],...change},...lines.slice(1)]));
   }
   assert.ok(!check(lines.slice(1)));
   for(const b of [box('每份',100,30),box('1.2g',250,150,50)]){
     const bad=[...raw,b];
     assert.ok(!missingTasks(bad,parsePass(bad),500,240).some(l=>l.type==='dense-cell'));
   }
 }
});
import {checkVisibility} from './desktop-candidate.mjs';
test('retake needs corroborating image damage and preserves raw OCR',()=>{
 const items=['1.1g','9.9g','1.9g'].map((s,i)=>box(s,120,i*30));
 const record={result:{items},candidates:{status:'single-table-candidate',rows:[{value:'9.9'}]}};
 const simulate=mode=>checkVisibility(record,{width:300,height:140,read(x,y,w,h){
   const data=new Uint8ClampedArray(w*h*4);
   for(let i=0;i<w*h;i++){
     const clipped=i%w<10&&(y===30||mode==='streak'&&y===0&&i<w*5);
     data.fill(mode==='dark'?110:mode==='white'||clipped?255:185,i*4,i*4+4);
   }
   return data;
 }});
 for(const mode of ['white','single'])assert.equal(simulate(mode).candidates,record.candidates);
 for(const mode of ['dark','streak']){
   const out=simulate(mode);
   assert.equal(out.candidates.status,'retake-uncertain-table');
   assert.equal(out.candidates.basis.kind,'unknown');
   assert.deepEqual(out.candidates.rows,[]);
   assert.equal(out.result,record.result);
 }
 items.push(...['蛋白质','脂肪','碳水化合物'].map((s,i)=>box(s,0,i*30)));
 assert.equal(simulate('dark').candidates,record.candidates);
 record.candidates.status='retake-multiple-tables';
 assert.equal(simulate('streak'),record);
});
test('signed replay cannot corroborate an unsigned quantity',()=>{
 const raw=replayGrid(false),t=parsePass(raw);
 const lines=missingTasks(raw,t,500,240).map(l=>({...l,text:['','-9.9g','2.1g','0.9g'][l.index],score:.99}));
 assert.equal(missingRecovery(raw,t,lines),null);
});

import {reviewNrv} from './desktop-candidate.mjs';
function nrvGrid(){
 const raw=table();
 raw[4].text='能量';raw[7].text='1.2克';raw[11].text='30.0克';
 for(const [i,p] of ['12%','12%','3%','10%'].entries())raw.push(box(p,310,60+30*i));
 return raw;
}
async function runAlarm(raw,texts){
 const record={result:{items:raw},lines:[],candidates:parsePass(raw)};
 return reviewNrv(record,{width:500,height:220,read:()=>null},async crops=>{
   assert.equal(crops.length,4);
   return {results:texts.map(text=>({text,score:.99}))};
 });
}
test('NRV cannot select a replacement even if local digits fit the percentage',async()=>{
 const raw=nrvGrid();
 const out=await runAlarm(raw,['7.2克','7.2克','12%','12%']);
 const row=out.candidates.rows[1];
 assert.equal(row.value,null);
 assert.equal(row.unit,null);
 assert.equal(row.evidence.nrvCheck.source.text,'1.2克');
 assert.equal(row.evidence.nrvCheck.reads.length,4);
 assert.equal(raw[7].text,'1.2克');
 assert.equal(out.candidates.rows[2].value,'2.0');
 const explicit=await runAlarm(raw,['1.2克','1.2克','12%','12%']);
 assert.equal(explicit.candidates.rows[1].value,'1.2');
 assert.ok(explicit.candidates.rows[1].warning);
 for(const texts of [['1.2克','7.2克','12%','12%'],['','','12%','12%']]){
   assert.equal((await runAlarm(raw,texts)).candidates.rows[1].value,null);
 }
 assert.equal((await runAlarm(raw,['1.2克','1.2克','2%','12%'])).candidates.rows[1].value,'1.2');
});
test('NRV ignores missing, competing, weak, displaced or rounded percentage evidence',async()=>{
 for(const change of [r=>r.splice(13,1),r=>r.push(box('7%',420,90)),r=>r[13].score=.6,
    r=>r[13]=box('12%',450,90),r=>r[3].text='比例',r=>r[13].text='2%',
    r=>{r[7].text='1.5克';r[13].text='3%'},r=>r[14].text='40%']){
   const raw=nrvGrid();change(raw);
   const out=await runAlarm(raw,[]);
   assert.equal(out.lines.length,0);
   assert.ok(out.candidates.rows[1].value);
 }
});

test('value column checks merged grams and zero, excluding adjacent percentages and displaced light',()=>{
 const items=[box('蛋白质0克（g）',30,0,170),box('0克0%',150,30,85),box('碳水化合物9.9克',0,60,200)];
 const rows=items.map((b,index)=>({evidence:{selectedValueBox:{...b,index}}}));
 const record={result:{items},candidates:{status:'single-table-candidate',rows}};
 function inspect(light){
   return checkVisibility(record,{width:300,height:100,read(x,y,w,h){
     const data=new Uint8ClampedArray(w*h*4);
     for(let i=0;i<w*h;i++){
       const col=x+i%w;
       data.set(col>=light&&col<light+6?[255,255,255,255]:[221,168,45,255],4*i);
     }
     return data;
   }});
 }
 for(const light of [null,220]){
   const out=inspect(light??300);
   assert.equal(out.visibility.status,'checked');
   assert.equal(out.visibility.regions.length,3);
   assert.equal(out.candidates,record.candidates);
 }
 const glare=inspect(185);
 assert.equal(glare.visibility.reason,'glare');
 assert.equal(glare.candidates.status,'retake-uncertain-table');
 assert.equal(glare.result,record.result);
});
test('unlocated values are explicitly unverified',()=>{
 const out=checkVisibility({result:{items:[box('19%',200,30)]},candidates:{status:'single-table-candidate',rows:[]}},{});
 assert.equal(out.visibility.status,'insufficient-regions');
 assert.equal(out.candidates.requiresConfirmation,true);
});

test('isolated basis replay does not infer a missing label from row order',()=>{
 const raw=table();
 raw[2].text='每1009';
 raw[3].text='营养素参考值%';
 raw[4].text='残';raw[6].text='蛋白质';raw[7].text='1.9g';
 raw[8].text='缺';raw[10].text='模糊';raw[11].text='12.5g';
 const t=parsePass(raw),tasks=missingTasks(raw,t,500,300);
 assert.deepEqual(tasks.map(x=>x.type),['basis-only','basis-only']);
 const reads=tasks.map(b=>({...b,text:'每100g',score:.97}));
 const ok=missingRecovery(raw,t,reads);
 assert.deepEqual(ok?.rows.map(r=>r.value),[null,'1.9',null,null,null]);
 assert.equal(ok.basis.raw,'每1009');
 assert.equal(ok.evidence.changes[0].reads.length,2);
 assert.equal(raw[2].text,'每1009');
 for(const bad of [{score:.8},{text:'每1009'},{text:'每100ml'},{x:0},reads[0]]){
   assert.equal(missingRecovery(raw,t,[reads[0],{...reads[1],...bad}]),null);
 }
 for(const other of [box('每份',0,200),box('1.2g',300,90),box('营养成分表',50,220),box('NRV%',320,30)]){
   const many=[...raw,other];
   assert.deepEqual(missingTasks(many,parsePass(many),500,300),[]);
 }
});

test('vertical numeric stacks require matching label, value and complete line',()=>{
 const raw=[box('营养成分表',90,0),box('每100毫升',145,30,110),box('NRV%',310,30),
   box('1',158,53,70),box('1123',320,55,50),box('暖水化合物',20,150,115),box('21mg',155,210)];
 for(const i of [3,4])for(const point of raw[i].poly.slice(2))point[1]+=100;
 const t=parsePass(raw),tasks=missingTasks(raw,t,500,270);
 assert.equal(tasks.length,12);
 const names=['能量','蛋白质','脂肪','碳水化合物'],values=['198kJ','0g','0.9g','7.9g'];
 const lines=tasks.map(b=>({...b,score:.97,text:(b.type!=='stack-value'?names[b.index]:'')+
   (b.type!=='stack-label'?values[b.index]:'')}));
 const confirmed=missingRecovery(raw,t,lines);
 assert.deepEqual(confirmed.rows.map(r=>r.value),['198','0','0.9','7.9',null]);
 assert.equal(confirmed.evidence.stackRegions.length,3);
 assert.equal(raw[5].text,'暖水化合物');
 assert.equal(missingRecovery(raw,t,lines.map((l,i)=>i===8?{...l,text:'脂肪09g'}:l)).rows[2].value,null);
 for(const bad of [{x:0},{text:'蛋白质9g'},{score:.5}]){
   assert.equal(missingRecovery(raw,t,lines.map((l,i)=>i===5?{...l,...bad}:l)),null);
 }
 for(const other of [box('每份',0,230),box('2g',160,120),box('营养成分表',150,240)]){
   const many=[...raw,other];
   assert.deepEqual(missingTasks(many,parsePass(many),500,300),[]);
 }
 assert.deepEqual(missingTasks(raw,t,170,270),[]);
});
