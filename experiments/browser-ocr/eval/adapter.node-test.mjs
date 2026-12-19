import test from 'node:test';
import assert from 'node:assert/strict';
import {adaptPaddle} from './adapter.mjs';
const box=(text,x,y)=>({text,score:.99,poly:[[x,y],[x+60,y],[x+60,y+20],[x,y+20]]});
const raw=()=>({version:1,records:[{mode:'full',rotationDegrees:0,crop:{x:0,y:0,w:300,h:200},source:{width:300,height:200},result:{items:[box('每100克',10,0),box('蛋白质',10,40),box('6.29',120,40),box('脂肪',10,80),box('1.5g',120,80)],metrics:{detMs:2,recMs:4,totalMs:7}}}]});
const run={recordIndex:0,columnId:'main',transformation:{rotationDegrees:0,crop:null}};
const truth={columns:[{columnId:'main'}]};
test('Paddle replay preserves ambiguous digits as unknown and keeps measured timings',()=>{
 const r=adaptPaddle(raw(),run,truth);
 assert.equal(r.output.fields[0].valueRaw,null);assert.equal(r.output.fields[0].action,'unknown');
 assert.equal(r.output.fields[1].valueRaw,'1.5');assert.equal(r.metrics.totalMs,7);
});
test('Paddle adapter rejects missing index, changed rotation, crop or multicolumn assumptions',()=>{
 assert.throws(()=>adaptPaddle(raw(),{...run,recordIndex:1},truth),/recordIndex/);
 assert.throws(()=>adaptPaddle(raw(),{...run,transformation:{rotationDegrees:90,crop:null}},truth),/rotation/);
 const r=raw();r.records[0].mode='crop';assert.throws(()=>adaptPaddle(r,run,truth),/crop/);
 assert.throws(()=>adaptPaddle(raw(),run,{columns:[{columnId:'main'},{columnId:'second'}]}),/one explicit column/);
});
test('Paddle adapter rejects malformed polygons or missing metrics rather than inventing them',()=>{
 const r=raw();r.records[0].result.items[0].poly[0][0]=NaN;assert.throws(()=>adaptPaddle(r,run,truth),/polygon/);
 const m=raw();delete m.records[0].result.metrics;assert.throws(()=>adaptPaddle(m,run,truth),/metrics/);
});
test('Paddle adapter rejects mislabeled color preprocessing and accepts explicitly recorded grayscale',()=>{
 const r=raw();r.records[0].preprocessing={colorMode:'grayscale'};
 assert.throws(()=>adaptPaddle(r,run,truth),/color|preprocessing/);
 assert.doesNotThrow(()=>adaptPaddle(r,{...run,transformation:{...run.transformation,colorMode:'grayscale'}},truth));
});
