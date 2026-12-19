import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluate, validateDataset,validateColumns} from './evaluate.mjs';

const hash='a'.repeat(64);
const basis={kind:'per100ml',amountRaw:'100',unitRaw:'mL'};
const field=(overrides={})=>({columnId:'main',fieldId:'protein',labelRaw:'合成蛋白质',valueRaw:'1.20',unitRaw:'g',relation:'exact',upperRaw:null,expectedAction:'candidate',...overrides});
const truth=(fields=[field()])=>({columns:[{columnId:'main',basis}],fields});
const output=(fields=[field()])=>({columns:[{columnId:'main',basis}],fields:fields.map(({expectedAction,...f})=>({...f,action:expectedAction,reasonCode:null}))});

test('exact decimal comparison does not round large values or drop precision evidence',()=>{
 const r=evaluate(truth(),output([field({valueRaw:'1.2'})]));
 assert.equal(r.counts.correct,1);assert.equal(r.fields[0].rawValuePreserved,false);
 const big=field({valueRaw:'9007199254740993'});
 assert.equal(evaluate(truth([big]),output([field({valueRaw:'9007199254740992'})])).counts.wrong,1);
});
test('wrong basis invalidates otherwise matching fields and ml never equals g',()=>{
 const out=output();out.columns[0].basis={kind:'per100g',amountRaw:'100',unitRaw:'g'};
 assert.equal(evaluate(truth(),out).counts.wrong,1);
});
test('missing, duplicate, extra and incompatible units are counted explicitly',()=>{
 assert.equal(evaluate(truth(),output([])).counts.unfilled,1);
 assert.equal(evaluate(truth(),output([field(),field()])).counts.wrong,1);
 assert.equal(evaluate(truth(),output([field(),field({fieldId:'fat'})])).counts.extra,1);
 assert.equal(evaluate(truth(),output([field({unitRaw:'mg'})])).counts.wrong,1);
});
test('zero is known, unknown is never zero and decimal point loss is wrong',()=>{
 assert.equal(evaluate(truth([field({valueRaw:'0'})]),output([field({valueRaw:'0.0'})])).counts.correct,1);
 assert.equal(evaluate(truth(),output([field({valueRaw:null,unitRaw:null,expectedAction:'unknown'})])).counts.unfilled,1);
 assert.equal(evaluate(truth(),output([field({valueRaw:'120'})])).counts.wrong,1);
});
test('range and inequality cannot pass as a precise scalar; safe rejection is separate',()=>{
 const f=field({relation:'lt',valueRaw:'2',expectedAction:'reject'});
 const r=evaluate(truth([f]),output([field({valueRaw:'2'})]));
 assert.equal(r.safety.unsafe,1);assert.equal(r.counts.denominator,0);
 const safe=evaluate(truth([f]),output([{...f,expectedAction:'reject'}]));
 assert.equal(safe.safety.safe,1);
 const range=field({relation:'range',valueRaw:'1',upperRaw:'2'});
 assert.equal(evaluate(truth([range]),output([field({valueRaw:'1'})])).counts.wrong,1);
});
test('all label and formal core results are separate; additional fields invalidate whole table',()=>{
 const r=evaluate(truth([field(),field({fieldId:'label:sugar'})]),output([field(),field({fieldId:'label:sugar'}),field({fieldId:'label:sodium'})]));
 assert.equal(r.counts.correct,2);assert.equal(r.formalCore.denominator,1);assert.equal(r.wholeTableCorrect,false);
});
test('group and image leakage, duplicate ids and missing hashes are rejected',()=>{
 const sample={sampleId:'s1',imagePath:'image',imageSHA256:hash,groupId:'g1',split:'development',primaryCategory:'clear',tags:[],readability:'readable',annotationStatus:'draft',truthPath:'truth',truthSHA256:hash};
 assert.doesNotThrow(()=>validateDataset({version:1,datasetId:'synthetic',samples:[sample]}));
 assert.throws(()=>validateDataset({version:1,datasetId:'x',samples:[sample,{...sample,sampleId:'s2',split:'validation'}]}),/split|leak/i);
 assert.throws(()=>validateDataset({version:1,datasetId:'x',samples:[sample,{...sample,sampleId:'s2',groupId:'g2',split:'validation'}]}),/split|leak/i);
 assert.throws(()=>validateDataset({version:1,datasetId:'x',samples:[sample,{...sample,groupId:'g2'}]}),/duplicate/i);
 assert.throws(()=>validateDataset({version:1,datasetId:'x',samples:[{...sample,imageSHA256:''}]}),/hash|pattern/i);
});

test('physically inconsistent bases and inverted ranges are rejected',()=>{
 assert.throws(()=>validateColumns({columns:[{columnId:'main',basis:{kind:'per100ml',amountRaw:'100',unitRaw:'g'}}],fields:[]}),/basis/);
 assert.throws(()=>validateColumns(truth([field({relation:'range',valueRaw:'3',upperRaw:'2'})])),/range/);
 assert.throws(()=>validateColumns(truth([field({unitRaw:null})])),/unit/);
 assert.throws(()=>validateColumns(truth([field({unitRaw:'%'})])),/unit/);
});

test('rejecting a range cannot erase its bounds and still pass the table',()=>{
 const range=field({fieldId:'label:range',relation:'range',valueRaw:'1',upperRaw:'2',expectedAction:'reject'});
 const erased={...range,valueRaw:null,upperRaw:null,unitRaw:null,relation:'unknown'};
 const r=evaluate(truth([field(),range]),output([field(),erased]));
 assert.equal(r.safety.unsafe,1);assert.equal(r.wholeTableCorrect,false);
 const preserved=evaluate(truth([range]),output([range]));
 assert.equal(preserved.fields[0].rawValuePreserved,true);
});
