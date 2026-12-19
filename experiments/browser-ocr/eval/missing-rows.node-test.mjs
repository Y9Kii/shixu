import test from 'node:test';
import assert from 'node:assert/strict';
import {parsePass,missingTasks,missingRecovery} from './desktop-candidate.mjs';

const box=(text,x,y,w=100)=>({text,score:.97,poly:[[x,y],[x+w,y],[x+w,y+20],[x,y+20]]});
const header=()=>[box('营养成分表',90,0),box('项目',10,30),box('每100克',150,30),box('NRV%',310,30)];
const read=(tasks,strings)=>tasks.map((task,i)=>({...task,text:strings[i],score:.96}));
const plan=raw=>missingTasks(raw,parsePass(raw),400,400);
test('require explicit decimal and matching unit in both reads of the missing value',()=>{
 const raw=[...header(),box('能量',10,60),box('100千焦',140,60),box('碳水化合物',10,120),box('42毫克',80,180)];
 const tasks=plan(raw),t=parsePass(raw);
 assert.equal(tasks.length,2);
 const apply=(a,b)=>missingRecovery(raw,t,read(tasks,[a,b]));
 const recovered=apply('碳水化合物19.9克','19.9克');
 assert.equal(recovered.rows[3].value,'19.9');
 assert.equal(recovered.rows[3].requiresConfirmation,true);
 assert.equal(t.rows[3].value,null);
 const low=read(tasks,['碳水化合物19.9克','19.9克']);
 low[1].score=.79;
 assert.equal(missingRecovery(raw,t,low),null);
 assert.deepEqual(plan(raw.filter(b=>b.text!=='100千焦')),[]);
 assert.deepEqual(plan(raw.slice(0,-1)),[]);
 assert.deepEqual(plan([...raw,box('19.99',140,120)]),[]);
 for(const s of ['199克','19.9','19.99克','19.9毫克','-19.9克'])assert.equal(apply('碳水化合物19.9克',s),null);
 assert.equal(apply('碳水化合物199克','199克'),null);
 assert.equal(apply('糖19.9克','19.9克'),null);
 assert.deepEqual(plan([...raw,box('能量',10,240)]),[]);
 assert.deepEqual(plan([...raw,box('19.9克',140,120)]),[]);
});
test('require named rows, aligned source values and explicit fat reads',()=>{
 const raw=[...header(),box('420千焦',140,60),box('4.2克',140,80),box('防',10,100),box('0.克',140,100),
   box('饱和脂肪',10,120),box('碳水化合物',10,150),box('19.0克',140,150)];
 const tasks=plan(raw),t=parsePass(raw);
 assert.equal(tasks.length,5);
 const lines=read(tasks,['能量420千焦','蛋白质4.2克','脂防0克','脂防0克','0克']);
 const apply=l=>missingRecovery(raw,t,l);
 assert.deepEqual(apply(lines).rows.map(r=>r.value),['420','4.2','0','19.0',null]);
 assert.equal(apply(lines.slice(0,4)),null);
 const weak=structuredClone(lines);
 weak[3].score=.89;
 assert.equal(apply(weak),null);
 assert.deepEqual(plan(raw.filter(b=>b.text!=='饱和脂肪')),[]);
 assert.deepEqual(plan([...raw,box('能量',10,60),box('能量',10,210)]),[]);
 assert.equal(apply(lines.map(l=>({...l,h:20}))),null);
 for(const [i,text] of ['能量42千焦','蛋白质42克','饱和脂肪0克','脂防0.9克','0'].entries()){
   const copy=structuredClone(lines);
   copy[i].text=text;
   assert.equal(apply(copy),null);
 }
 assert.deepEqual(plan(raw.filter(b=>b.text!=='防')),[]);
 assert.deepEqual(plan([...raw,box('9克',140,103)]),[]);
 raw[7].text='9.9克';
 const nine=lines.map(l=>({...l,text:l.text.replace('0克','9.9克')}));
 assert.equal(apply(nine).rows[2].value,'9.9');
 raw[7].text='0.9克';
 assert.equal(apply(lines),null);
});
