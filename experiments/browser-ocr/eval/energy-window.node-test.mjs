import test from 'node:test';
import assert from 'node:assert/strict';
import {energyWindow, acceptsWindow} from './energy-window.mjs';
import {parsePass, recover, corroboratesEnergy} from './desktop-candidate.mjs';
import {energyWindowPlugin} from './energy-window-server.mjs';
import {readFileSync} from 'node:fs';

const box=(text,x,y,w=190)=>({text,score:.97,poly:[[x,y],[x+w,y],[x+w,y+80],[x,y+80]]});
const mock=()=>[box('营养成分表',400,20,500),box('项目',120,115),box('每100克',700,115),box('NRV%',1100,115),
  box('999千焦',700,220),box('蛋白质',120,320),box('19.0克',700,320),
  box('脂肪',120,460),box('9.9克',700,460),box('碳水化合物',120,600),box('5.9克',700,600)];
const reads=[80,86,92].map(h=>({h,type:'energy-label',text:'能量',score:.91}));
const band={x:0,y:0,w:1400,h:480};
const plan=(raw,lines=reads,b=band)=>energyWindow(raw,parsePass(raw),lines,b);
test('only narrow a large window with unambiguous original anchors',()=>{
 const raw=mock();
 assert.deepEqual(plan(raw),{x:80,y:0,w:860,h:480});
 for(const b of [{...band,w:800},{...band,h:300},{...band,x:110}])assert.equal(plan(raw,reads,b),null);
 for(const text of ['123千焦','12kcal','每100克','项目','营养成分表'])assert.equal(plan([...raw,box(text,120,810)]),null);
 for(const text of ['999干焦','99.9千焦','-999千焦','999'])assert.equal(plan(raw.map((b,i)=>i===4?{...b,text}:b)),null);
 for(const change of [{score:.6},{text:'量'},{h:86}])assert.equal(plan(raw,[{...reads[0],...change},...reads.slice(1)]),null);
 assert.equal(plan(raw,reads.slice(1)),null);
});
test('new crop must independently confirm the exact energy and neighbouring value',()=>{
 const raw=mock(),t=parsePass(raw),region=plan(raw);
 const check=(i,change)=>{
   const items=raw.slice(0,7).filter((_,j)=>j!==3).map(b=>({...b,poly:b.poly.map(([x,y])=>[x-region.x,y])}));
   Object.assign(items[i],change);
   const attempt={region,result:{items}};
   return acceptsWindow(raw,t,attempt,recover(raw,reads,attempt),corroboratesEnergy);
 };
 assert.equal(check(3,{}),true);
 for(const [i,change] of [[2,{text:'每100毫升'}],[3,{text:'99千焦'}],[3,{score:.7}],[5,{text:'19.9克'}],[3,{poly:box('',30,5).poly}]])assert.equal(check(i,change),false);
});
test('frozen modules remain untouched and the optional adapter fails on anchor drift',()=>{
 const plugin=energyWindowPlugin();
 for(const f of ['desktop-runtime','desktop-candidate']){
   const url=new URL('./'+f+'.mjs',import.meta.url),code=readFileSync(url,'utf8');
   assert.equal(plugin.transform(code,url.pathname),null);
   assert.ok(plugin.transform(code,url.pathname+'?energyWindow').code.includes('640')||f==='desktop-runtime');
   assert.throws(()=>plugin.transform('',url.pathname+'?energyWindow'));
 }
});
