// Offline preflight. Keep the directory and all manifests in the private evidence store.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {batchReport,checkSplit} from './zh-gate.mjs';

const thresholds=readFileSync(new URL('./thresholds.json',import.meta.url));
const limits=JSON.parse(thresholds).simplifiedChinese;
export const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const hash=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const positive=n=>Number.isSafeInteger(n)&&n>0;

// Recompute the decision from the paired export, not a caller-provided pass flag.
export function priorPass({manifest,scores,candidate,config},lock){
 assert.equal(candidate,lock.candidate,'candidate changed');
 assert.equal(config,digest(thresholds),'thresholds changed');
 assert.equal(digest(manifest),lock.manifest,'dataset changed');
 assert.equal(digest(scores),lock.scores,'scores changed');
 const all=JSON.parse(manifest),values=JSON.parse(scores);
 checkSplit(all);
 const rows=all.filter(r=>r.batch===lock.batch);
 const byId=new Map(values.map(r=>[r.id,r]));
 assert.equal(rows.length,byId.size);
 assert.equal(rows.length,values.length);
 const verified=rows.map(r=>{
   const s=byId.get(r.id);
   assert(s&&s.imageSHA256===r.imageSHA256&&s.truthSHA256===r.truthSHA256,'incomplete inputs');
   for(const k of ['cold','unsafe','loss','safe','whole'])assert.equal(typeof s[k],'boolean');
   for(const k of ['denominator','correct','wrong'])assert(Number.isSafeInteger(s[k])&&s[k]>=0);
   assert(s.correct+s.wrong<=s.denominator&&Number.isFinite(s.ms)&&s.ms>0);
   if(r.action==='识别')assert(positive(s.denominator)&&(!s.whole||s.correct===s.denominator));
   else assert(['安全拒绝','重拍'].includes(r.action)&&s.safe&&!s.correct&&!s.wrong);
   return {...s,...r};
 });
 assert.equal(verified.filter(s=>s.cold).length,1);
 assert(batchReport(verified).pass,'batch failed');
 return verified;
}

export function checkIndependence(target,history){
 checkSplit(target);
 // Development manifests use source, earlier exports use sourceURL.
 const identities=r=>[r.group,r.barcode,r.sourceURL,/^https?:\/\//i.test(r.source)?r.source:null,r.design].filter(Boolean);
 const prior=new Set(history.flatMap(b=>[b.imageSHA256,...identities(b)].filter(Boolean)));
 const images=new Set(),origins=new Set();
 for(const r of target){
   assert(hash(r.imageSHA256)&&hash(r.truthSHA256)&&r.group&&r.id);
   assert(!images.has(r.imageSHA256),'duplicate input image');
   images.add(r.imageSHA256);
   for(const key of [r.imageSHA256,...identities(r)]){
     if(key)assert(!prior.has(key),'source leakage');
   }
   if(r.original===r.id){
     for(const key of new Set(identities(r))){
       assert(!origins.has(key),'duplicate original source');
       origins.add(key);
     }
   }
 }
}

// Use an atomic, permanent slot before opening any image. An interruption
// consumes the slot. Never skip a pending event by changing the display name.
export function reserve(directory,plan,prior,history){
 const {batch,manifest,candidate,protocol,audit}=plan;
 assert(['验收','盲测'].includes(batch));
 assert([candidate,protocol,audit].every(hash),'missing freeze or review');
 const rows=JSON.parse(manifest);
 assert(rows.length&&rows.every(r=>r.batch===batch));
 checkIndependence(rows,history);
 const originals=rows.filter(s=>s.id===s.original);
 for(const tier of Object.keys(limits.tiers))assert(originals.some(r=>r.tier===tier&&r.action==='识别'),'missing tier');
 assert(originals.some(r=>r.tier==='困难'&&r.action==='重拍'),'missing retake');
 assert(rows.some(r=>r.id!==r.original&&r.action==='识别'),'missing rotation');
 for(const layout of ['多表或多产品','无目标表','外语单表'])
   assert(originals.some(r=>r.action==='安全拒绝'&&r.layout===layout),'missing safety control');
 const needed=batch==='盲测'?['回归','验收']:['回归'];
 assert.deepEqual(prior.map(p=>p.lock.batch),needed);
 for(const p of prior){
   assert.equal(candidate,p.lock.candidate);
   assert.equal(protocol,p.lock.protocol);
   if(p.lock.batch==='回归')assert.equal(p.lock.manifest,limits.manifestSHA256);
   const verified=priorPass(p,p.lock);
   checkIndependence(rows,verified);
 }
 const groups=rows.filter(s=>s.id===s.original).map(s=>s.group).sort();
 if(batch==='盲测')assert(originals.filter(r=>r.action!=='安全拒绝').length>=limits.blindMinOriginals,'blind pool too small');
 return recordStart(directory,{groups,batch,manifest,candidate,protocol,audit,prior,inputs:rows.length});
}

export function recordStart(directory,{groups,batch,manifest,candidate,protocol,audit,prior,inputs}){
 assert(['验收','盲测'].includes(batch));
 const key=digest(JSON.stringify([...groups].sort())),base=join(directory,key);
 mkdirSync(base,{recursive:true});
 assert(!existsSync(join(base,'retired.json')),'retired');
 const frozen=digest(manifest);
 for(let n=1;n<=(batch==='盲测'?1:3);n++){
   const file=join(base,n+'.json');
   if(existsSync(file)){
     const past=JSON.parse(readFileSync(file));
     assert(past.key===key&&past.n===n&&past.batch===batch&&past.manifest===frozen,'dataset changed');
     const closed=join(base,n+'.closed.json');
     assert(existsSync(closed),'unfinished event');
     const result=JSON.parse(readFileSync(closed));
     assert(result.key===key&&result.n===n&&hash(result.evidence),'invalid closing record');
     // A crash between writing the closure and the retirement marker must
     // never grant another attempt on an exposed batch.
     assert.equal(result.leaked,false,'retired or missing exposure status');
     continue;
   }
   const entry={key,n,batch,manifest:frozen,candidate,protocol,audit,started:new Date().toISOString(),
     config:digest(thresholds),inputs,prior:prior.map(p=>p.lock)};
   writeFileSync(file,JSON.stringify(entry,null,2),{flag:'wx'});
   return entry;
 }
 throw Error('usage exhausted');
}

// Closing an interrupted run never restores its consumed slot.
export function closeEvent(directory,entry,{report,exposure,incident=null,leaked=false}){
 assert(hash(entry.key)&&positive(entry.n));
 const base=join(directory,entry.key);
 assert.deepEqual(JSON.parse(readFileSync(join(base,entry.n+'.json'))),entry,'start record mismatch');
 assert(typeof exposure==='string'&&exposure.trim());
 assert(typeof report==='string'&&report.length>0);
 const result=JSON.parse(report);
 assert(typeof result.pass==='boolean'&&result.candidate===entry.candidate&&result.manifest===entry.manifest);
 assert(!incident||typeof incident==='string');
 const record={key:entry.key,n:entry.n,ended:new Date().toISOString(),exposure,incident,leaked,
   evidence:digest(report),pass:result.pass&&!incident&&!leaked};
 const file=join(base,entry.n+'.closed.json');
 writeFileSync(file,JSON.stringify(record,null,2),{flag:'wx'});
 if(entry.batch==='盲测'||entry.n>=3||leaked)
   writeFileSync(join(base,'retired.json'),JSON.stringify(record,null,2),{flag:'wx'});
 return record;
}
