import test from 'node:test';
import assert from 'node:assert/strict';
import {compareDesktop} from './compare-desktop.mjs';

const samples = ['a','b','c'].map(sampleId=>({sampleId,imageSHA256:'sha-'+sampleId}));
const runs = samples.map(({imageSHA256},i)=>({imageSHA:imageSHA256,elapsed:[200,20,40][i],
  record:{result:{items:[{text:'7.9g',poly:[[1,2]],score:.9}]},lines:[],
    candidates:{status:'single-table-candidate',basis:{kind:'per100g',amount:'100',unit:'g'},
      rows:[{fieldId:'fat',unit:'g',value:'7.9',requiresConfirmation:true,warning:'review'}]}}}));
const faster = () => structuredClone(runs).map(r=>({...r,elapsed:r.elapsed/2}));
const compare = r => compareDesktop(samples,runs,r);

test('nearest rank excludes the first timing only',()=>{
  const result=compare(faster());
  assert.deepEqual(result.before,{n:2,mean:30,p50:20,p95:40,max:40});
  assert.ok(result.improved && result.identical);
  assert.equal(result.faster,2);
  assert.equal(result.p95Reduction,.5);
});
test('cold image quality, raw precision, units, warnings and unknowns count',()=>{
  for (const change of [{value:'7.90'},{value:null},{unit:'mg'},{warning:null},{requiresConfirmation:false}]) {
    const r=faster();
    Object.assign(r[0].record.candidates.rows[0],change);
    assert.equal(compare(r).identical,false);
  }
});
test('raw OCR, local replay and safety decisions count even if values match',()=>{
  const r=faster();
  r[1].record.result.items[0].score=.95;
  r[2].record.lines.push({text:'7.99'});
  r[0].record.candidates.status='retake-multiple-tables';
  const {pairs}=compare(r);
  assert.ok(!pairs[0].sameOutput && !pairs[1].sameReadings && !pairs[2].sameReadings);
});
test('a faster mean cannot mask a slower P95',()=>{
  const r=faster();
  r[2].elapsed=41;
  assert.equal(compare(r).improved,false);
});
test('missing samples, wrong order, failures and invalid timings block comparisons',()=>{
  for (const r of [runs.slice(1),faster().reverse(),...['bad',0,Infinity,NaN].map(elapsed=>[{...runs[0],elapsed},...runs.slice(1)]),
                    [{...runs[0],error:'timeout'},...runs.slice(1)]]) assert.throws(()=>compare(r));
});
