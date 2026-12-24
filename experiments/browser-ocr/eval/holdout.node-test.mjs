import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {digest,checkIndependence,recordStart,reserve,priorPass,closeEvent} from './holdout.mjs';

const config=digest(readFileSync(new URL('./thresholds.json',import.meta.url)));
const candidate=digest('build'),protocol=digest('procedure');
const sample=(id,tier='普通',action='识别')=>({id,original:id,group:id,tier,action,batch:'验收',
 imageSHA256:digest(id),truthSHA256:digest(id+'-label')});
const rows=[sample('s','简单'),sample('m'),sample('d','困难','重拍'),sample('n','其他','安全拒绝')];
const manifest=JSON.stringify(rows),plan={manifest,batch:'验收',candidate,protocol,audit:digest('review')};
test('source, image, package and packaging design leakage block a holdout',()=>{
 checkIndependence(rows,[]);
 const url='https://example.test/label';
 assert.throws(()=>checkIndependence([{...rows[0],source:url}],[{sourceURL:url}]),/leakage/);
 assert.throws(()=>checkIndependence([{...rows[0],sourceURL:url},{...rows[1],source:url}],[]),/duplicate/);
 checkIndependence(rows.map(r=>({...r,source:'web'})),[]);
 for(const key of ['group','imageSHA256','sourceURL','design','barcode']){
   const value=rows[0][key]??'same';
   assert.throws(()=>checkIndependence([{...rows[0],[key]:value}],[{[key]:value}]),/leakage/);
 }
 assert.throws(()=>reserve('',plan,[],[]));
 assert.throws(()=>reserve('',{...plan,batch:'盲测'},[],[]));
});
test('recompute a frozen export and reject score or candidate drift and unsafe controls',()=>{
 const values=rows.map((r,i)=>({...r,denominator:i<2?4:0,correct:i<2?4:0,wrong:0,ms:1200,
  whole:i<2,cold:i===2,loss:false,unsafe:false,safe:i>=2}));
 function verify(data,override={}){
   const scores=JSON.stringify(data);
   return priorPass({scores,manifest,candidate,config},{candidate,manifest:digest(manifest),scores:digest(scores),batch:'验收',...override});
 }
 assert.equal(verify(values).length,4);
 assert.throws(()=>verify(values.slice(1)));
 assert.throws(()=>verify(values,{candidate:digest('new')}));
 assert.throws(()=>verify(values,{scores:digest('old')}));
 for(const change of [{ms:15001},{loss:true},{unsafe:true},{whole:false},{correct:3,wrong:1}])
   assert.throws(()=>verify([{...values[0],...change},...values.slice(1)]));
 values[3].safe=false;
 assert.throws(()=>verify(values));
});
test('an interrupted run consumes its slot and reuse is capped across builds',t=>{
 const dir=mkdtempSync(join(tmpdir(),'ocr-ledger-'));
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 for(const [batch,max] of [['验收',3],['盲测',1]]){
   const start=(n)=>recordStart(dir,{...plan,groups:[batch],batch,prior:[],inputs:4,candidate:digest(String(n))});
   for(let i=1;i<=max;i++){
     const event=start(i);
     assert.equal(event.n,i);
     assert.throws(()=>start(i+1),/unfinished/);
   const closure={report:JSON.stringify({pass:false,manifest:event.manifest,candidate:event.candidate}),
      exposure:'partial',incident:'interrupted'};
   assert.throws(()=>closeEvent(dir,{...event,candidate:digest('drift')},closure));
   assert.equal(closeEvent(dir,event,closure).pass,false);
   assert.throws(()=>closeEvent(dir,event,closure));
   }
   assert.throws(()=>start(4),/retired/);
 }
});
test('new identifiers cannot multiply original products or duplicate pixels',()=>{
 for(const key of ['group','imageSHA256','sourceURL','design','barcode']){
   const value=rows[0][key]??'same';
   assert.throws(()=>checkIndependence([{...rows[0],[key]:value},{...rows[1],[key]:value}],[]),/duplicate/);
 }
 const child={...rows[0],id:'rotate',imageSHA256:digest('rotated')};
 checkIndependence([...rows,child],[]);
 assert.throws(()=>checkIndependence([...rows,{...child,imageSHA256:rows[0].imageSHA256}],[]));
});
test('recorded exposure retires a batch before the third use and invalidates a pass',t=>{
 const dir=mkdtempSync(join(tmpdir(),'ocr-leak-'));
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const start=()=>recordStart(dir,{...plan,groups:['pkg'],prior:[],inputs:4});
 const event=start();
 const report=JSON.stringify({candidate:event.candidate,manifest:event.manifest,pass:true});
 assert.equal(closeEvent(dir,event,{report,exposure:'all',leaked:true}).pass,false);
 assert.throws(start,/retired/);
 // Simulate interruption after the closing record was persisted.
 rmSync(join(dir,event.key,'retired.json'));
 assert.throws(start,/retired/);
});
