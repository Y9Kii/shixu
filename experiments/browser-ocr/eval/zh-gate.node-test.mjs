import test from 'node:test';
import assert from 'node:assert/strict';
import {batchReport,grade,checkSplit} from './zh-gate.mjs';

const row={id:'a',original:'a',group:'p',batch:'回归',tier:'简单',action:'识别',
  correct:4,denominator:4,wrong:0,whole:true,ms:5000,cold:false,unsafe:false,loss:false,safe:false};
const batch=[row,{...row,id:'b',original:'b',tier:'普通'},
  ...['重拍','安全拒绝'].map(action=>({...row,id:action,original:action,action,safe:true,correct:0,denominator:0,whole:false}))];

test('package, duplicate and rotation leakage block scoring',()=>{
  checkSplit([row,{...row,id:'rot'}]);
  assert.throws(()=>checkSplit([row,row]),/duplicate/);
  assert.throws(()=>checkSplit([row,{...row,id:'b',original:'b',batch:'验收'}]),/leakage/);
  assert.throws(()=>checkSplit([row,{...row,id:'rot',group:'other'}]),/group/);
  assert.throws(()=>checkSplit([{...row,id:'rot'}]),/missing/);
});
test('per-tier boundaries include unfilled fields and rejected tables',()=>{
  const items=Array.from({length:10},()=>({...row,correct:10,denominator:10}));
  items[0]={...items[0],correct:5,whole:false};
  assert(grade(items,'简单').pass);
  items[1]={...items[1],correct:5,whole:false};
  assert(!grade(items,'简单').pass);
  assert(grade(items,'普通').pass);
  items[1].correct=4;
  assert(!grade(items,'普通').pass);
  assert(!grade([],'普通').pass);
  assert(!grade([{...row,cold:true}],'简单').pass);
});
test('safety, regressions and latency cannot be offset by easy cases',()=>{
  assert(batchReport(batch).pass);
  for(const change of [{wrong:1,correct:3},{loss:true},{unsafe:true},{ms:5001}]){
    assert(!batchReport([{...row,...change},...batch.slice(1)]).pass);
  }
  assert(!batchReport(batch.slice(0,3)).pass);
  for(const key of [2,3])assert(!batchReport(batch.map((r,i)=>i===key?{...r,safe:false}:r)).pass);
  assert(!batchReport([{...row,cold:true,ms:15001},...batch]).pass);
  assert(!grade([row,row,{...row,ms:10001}],'简单').pass);
});
test('rotations stay separate and cannot hide wrong values',()=>{
  const result=batchReport([...batch,{...row,id:'rot',wrong:1,correct:3,whole:false}]);
  assert.equal(result.tiers.简单.printed,4);
  assert.equal(result.rotations.n,1);
  assert(!result.pass);
});

test('a stale loss or safety flag cannot mask contradictory evidence',()=>{
  const rot={...row,id:'rot',whole:false,correct:3};
  assert.deepEqual(batchReport([...batch,rot]).losses,['rot']);
  const partial={...row,correct:3,whole:false,correctFields:['energy','fat','protein']};
  const changed={...rot,correctFields:['energy','fat','carbs']};
  assert.deepEqual(batchReport([partial,...batch.slice(1),changed]).losses,['rot']);
  for(const change of [{extra:1},{precisionLoss:1},{unknownFilled:1},{ms:NaN}]){
    assert(!batchReport([...batch,{...row,id:'rot',...change}]).pass);
  }
});
