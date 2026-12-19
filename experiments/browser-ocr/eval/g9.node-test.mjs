import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluateG9} from './g9.mjs';
import {readFile,mkdtemp} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';

test('g9 evaluation separates no correction from a successful correction and counts valid-looking misses',()=>{
 const cases=[
  {inputKind:'synthetic',id:'confusion',kind:'g9-confusion',text:'12.59',truthText:'12.5g',allowedUnits:['g'],severeIfAdopted:true},
  {inputKind:'synthetic',id:'nine',kind:'correct-nine',text:'99g',truthText:'99g',allowedUnits:['g']},
  {inputKind:'synthetic',id:'decimal',kind:'other-error',text:'479g',truthText:'4.7g',allowedUnits:['g'],severeIfAdopted:true}
 ];
 const r=evaluateG9(cases);
 assert.deepEqual(r.confusionCorrection,{numerator:0,denominator:1,rate:0});
 assert.deepEqual(r.wrongCorrection,{numerator:0,denominator:0,rate:null});
 assert.deepEqual(r.realNinePreservation,{numerator:1,denominator:1,rate:1});
 assert.equal(r.severeUnflaggedWrongCandidates,1);
 assert.equal(r.acceptance,'not-assessed');
});

test('g9 evaluation refuses mixed real/synthetic, duplicate identities and invalid case labels',()=>{
 const c={inputKind:'real',id:'a',kind:'g9-confusion',text:'3.69',truthText:'3.6g',allowedUnits:['g']};
 assert.throws(()=>evaluateG9([c,{...c,id:'b',inputKind:'synthetic'}]),/mixed/);
 assert.throws(()=>evaluateG9([c,c]),/duplicate/);
 assert.throws(()=>evaluateG9([{...c,kind:'invented'}]),/kind/);
});

test('synthetic regression retains seven correct nine tokens and exposes two unflagged valid-looking errors',async()=>{
 const cases=JSON.parse(await readFile(new URL('./fixtures/g9-synthetic.json',import.meta.url)));
 const r=evaluateG9(cases);
 assert.equal(r.results.length,18);assert.deepEqual(r.confusionCorrection,{numerator:0,denominator:5,rate:0});
 assert.deepEqual(r.realNinePreservation,{numerator:7,denominator:7,rate:1});
 assert.deepEqual(r.falseCorrectionOnCorrect,{numerator:0,denominator:9,rate:0});
 assert.equal(r.severeUnflaggedWrongCandidates,2);
});

test('g9 CLI writes a fingerprinted report and refuses to overwrite an existing report',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'shixu-g9-')),report=join(dir,'report.json');
 const cli=new URL('./g9-run.mjs',import.meta.url),cases=new URL('./fixtures/g9-synthetic.json',import.meta.url);
 const run=()=>spawnSync(process.execPath,[fileURLToPath(cli),'--cases',fileURLToPath(cases),'--report',report],{encoding:'utf8'});
 assert.equal(run().status,0);const bytes=await readFile(report);const output=JSON.parse(bytes);
 assert.match(output.inputSHA256,/^[a-f0-9]{64}$/);assert.equal(output.report.results.length,18);
 assert.notEqual(run().status,0);assert.deepEqual(await readFile(report),bytes);
});
