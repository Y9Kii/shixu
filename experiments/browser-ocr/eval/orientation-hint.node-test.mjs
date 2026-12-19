import test from 'node:test';
import assert from 'node:assert/strict';
import {orientationHint} from './orientation-hint.mjs';
import {recognize} from './desktop-candidate.mjs';

const boxes=(w,h)=>Array.from({length:18},()=>({poly:[[0,0],[w,0],[w,h],[0,h]]}));
const weak=Array.from({length:12},()=>({text:'?',score:.4}));
const strong=weak.map((r,i)=>({...r,text:['每100克','能量','9.9g'][i]??'?',score:.9}));
test('choose a direction only with coherent geometry and text',()=>{
  assert.equal(orientationHint(boxes(10,25),weak),90);
  assert.equal(orientationHint(boxes(25,10),weak),180);
  assert.equal(orientationHint(boxes(10,25),strong),270);
  assert.equal(orientationHint(boxes(25,10),strong),0);
});
test('preserve the original pass on mixed, sparse or ambiguous evidence',()=>{
  const flat=boxes(25,10);
  for(const [b,r] of [[flat.slice(1),weak],[flat,weak.slice(1)],[flat,weak.map(()=>({text:''}))],
    [boxes(10,10),weak],[flat.concat(boxes(10,25)[0]),weak],[flat,[strong[0],...weak.slice(1)]],
    [flat,weak.map(r=>({...r,score:.7}))],[boxes(0,10),weak]])assert.equal(orientationHint(b,r),0);
});
function mockCanvas(t){
  const original=globalThis.document;
  t.after(()=>{if(original===undefined)delete globalThis.document;else globalThis.document=original});
  globalThis.document={createElement:()=>({getContext:()=>({translate(){},rotate(){},drawImage(){}})})};
}

test('a failed rotation discards incomplete results and disables probing on retry',async t=>{
  mockCanvas(t);
  const partial={items:[],metrics:{trace:{probe:{angle:90}}}},trial={items:[]},full={items:[]};
  const calls=[],queue=[partial,trial,full];
  const result=await recognize({width:100,height:80},async (canvas,limit,probe=false)=>{
    calls.push([canvas.width,limit,probe]);return queue.shift();
  },{});
  assert.deepEqual(calls,[[100,960,true],[80,960,false],[100,960,false]]);
  assert.equal(result.rotationDegrees,0);
  assert.equal(result.result,full);
  assert.equal(result.orientationFallback.partial,partial);
  assert.equal(result.orientationFallback.discarded.result,trial);
});

test('if full evidence agrees, reuse the attempted angle instead of a fourth pass',async t=>{
  mockCanvas(t);
  const partial={items:[],metrics:{trace:{probe:{angle:90}}}},trial={items:[]};
  const full={items:boxes(10,25).map(b=>({...b,text:'?',score:.35}))};
  const queue=[partial,trial,full];
  const result=await recognize({width:100,height:80},async()=>queue.shift(),{});
  assert.equal(result.rotationDegrees,90);
  assert.equal(result.initial,full);
  assert.equal(result.result,trial);
  assert.equal(result.orientationFallback.discarded,null);
});

test('an undecided probe finishes in place without another prediction',async t=>{
  mockCanvas(t);
  let calls=0;
  const first={items:[],metrics:{trace:{probe:{angle:0}}}};
  const result=await recognize({width:100,height:80},async()=>{calls++;return first},{});
  assert.equal(calls,1);
  assert.equal(result.result,first);
});
