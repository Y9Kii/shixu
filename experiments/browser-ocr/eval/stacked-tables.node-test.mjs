import test from 'node:test';
import assert from 'node:assert/strict';
import {stackedTables} from './stacked-tables.mjs';
import {singleTableCandidates} from '../single-table.mjs';
import {stackedPlugin} from './stacked-server.mjs';
import {readFileSync} from 'node:fs';

const box=(x,y,text,w=70)=>({poly:[[x,y],[x+w,y],[x+w,y+26],[x,y+26]],text,score:.97});
const block=(y,v)=>[box(10,y,'项目'),box(120,y,'每100克（g）',105),box(270,y,'NRV%'),
  box(10,y+34,'能量'),box(120,y+34,v+'千焦(kJ)',110),box(10,y+64,'蛋白质')];
const pair=()=>[...block(20,1390),...block(240,1980)];
const evaluate=(a,threshold=0)=>stackedTables([...a,box(0,440,'钠')],a.map(({text,score},inputIndex)=>({text,score,inputIndex})).reverse(),threshold);

test('two separated blocks imply an existing rejection even in permuted inference order',()=>{
 const a=pair();
 assert.deepEqual(evaluate(a),[[0,1,2,3,4,5],[6,7,8,9,10,11]]);
 const t=singleTableCandidates(a);
 assert.equal(t.status,'retake-multiple-tables');
 assert.deepEqual(t.rows,[]);
 assert.equal(singleTableCandidates([...a,box(10,422,'脂肪')]).status,t.status);
});
test('single table, repeated boxes, repeated headings, and side-by-side columns keep decoding',()=>{
 const first=block(20,1390);
 assert.equal(evaluate([...first,...first]),null);
 assert.equal(evaluate([...first,...block(20,1980)]),null);
 assert.equal(evaluate([...first,...block(240,1390)]),null);
 const right=block(20,1980).map(b=>({...b,poly:b.poly.map(([x,y])=>[x+400,y])}));
 assert.equal(evaluate([...first,...right]),null);
 assert.equal(evaluate([...first,...block(240,1980).slice(0,3),...first.slice(3)]),null);
});
test('ambiguous, weak, or missing witnesses cannot authorize an early exit',()=>{
 for(let i=0;i<12;i++){
   const a=pair();
   a[i].score=.84;
   assert.equal(evaluate(a),null);
   a[i].score=.97;
   a[i].text='其他';
   assert.equal(evaluate(a),null);
 }
 const a=pair();
 assert.equal(evaluate(a,.98),null);
 assert.equal(evaluate(a,NaN),null);
 assert.equal(evaluate([...a,a[10]]),null);
 a[3].poly[0][1]=NaN;
 assert.equal(evaluate(a),null);
});
test('if the partial result is not rejected by the frozen parser, retry with the probe disabled',async()=>{
 const code=readFileSync(new URL('./desktop-runtime.mjs',import.meta.url),'utf8');
 const plugin=stackedPlugin(),id='/eval/desktop-runtime.mjs';
 assert.equal(plugin.transform(code,id),null);
 const patched=plugin.transform(code,id+'?stacked').code;
 const guard=patched.slice(patched.indexOf('if (result.metrics.trace.multiStop'),patched.indexOf('return result;')+'return result;'.length);
 const check=new Function('singleTableCandidates','predict','result','orientationProbe','canvas','limit','sliceSize','cap',
   'return (async()=>{'+guard+'})()');
 const calls=[],full={items:[],metrics:{trace:{}}};
 const run=(items,probe=true)=>check(singleTableCandidates,(...args)=>{calls.push(args);return full},
   {items,metrics:{trace:{multiStop:{}}}},probe,'canvas',960,1,2176);
 assert.equal((await run(pair())).items.length,12);
 assert.equal(calls.length,0);
 assert.equal(await run(block(20,1390)),full);
 assert.deepEqual(calls,[['canvas',960,false,1,2176]]);
 await assert.rejects(run([],false),/Unexpected partial/);
});
