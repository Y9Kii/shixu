import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {sha} from './fixture.mjs';
import {fixture} from './fixture.mjs';
import {runEvaluation} from './run.mjs';

test('runner evaluates explicit selections, marks draft truth and refuses overwrite',async t=>{
 const f=await fixture(t);const output=path.join(f.root,'report');
 const r=await runEvaluation(path.join(f.root,'dataset.json'),path.join(f.root,'runs.json'),output);
 assert.equal(r.summary.correct,1);assert.equal(r.acceptance,'not-assessed');assert.equal(r.samples[0].annotationStatus,'draft');
 assert.equal(r.evaluatorSHA256['../table.mjs'],sha(await readFile(new URL('../table.mjs',import.meta.url))));
 const original=await readFile(path.join(output,'report.json'),'utf8');
 await assert.rejects(runEvaluation(path.join(f.root,'dataset.json'),path.join(f.root,'runs.json'),output),/exist/i);
 assert.equal(await readFile(path.join(output,'report.json'),'utf8'),original);
});

test('runner refuses mixed synthetic and real evaluations instead of pooling accuracy',async t=>{
 const f=await fixture(t);
 const truthSHA256=await f.save('truth2.json',{...f.truth,sampleId:'s2'});
 f.dataset.samples.push({...f.dataset.samples[0],sampleId:'s2',truthPath:'truth2.json',truthSHA256});await f.save('dataset.json',f.dataset);
 f.runs.selection.push('s2');f.runs.runs.push({...f.runs.runs[0],runId:'r2',sampleId:'s2',inputKind:'real'});await f.save('runs.json',f.runs);
 await assert.rejects(runEvaluation(path.join(f.root,'dataset.json'),path.join(f.root,'runs.json'),path.join(f.root,'report')),/mixed|synthetic/i);
});
test('runner rejects missing runs, duplicate runs and mismatched identity',async t=>{
 const f=await fixture(t);const go=()=>runEvaluation(path.join(f.root,'dataset.json'),path.join(f.root,'runs.json'),path.join(f.root,'report'));
 f.runs.selection.push('missing');await f.save('runs.json',f.runs);await assert.rejects(go(),/sample|selection/i);
 f.runs.selection.pop();f.runs.runs.push({...f.runs.runs[0],runId:'r2'});await f.save('runs.json',f.runs);await assert.rejects(go(),/duplicate|one run/i);
 f.runs.runs.pop();f.runs.runs[0].groupId='other';await f.save('runs.json',f.runs);await assert.rejects(go(),/identity|group/i);
});
test('runner detects image/truth/output tampering and does not read holdout',async t=>{
 const f=await fixture(t);const go=()=>runEvaluation(path.join(f.root,'dataset.json'),path.join(f.root,'runs.json'),path.join(f.root,'report'));
 for(const name of ['image.synthetic','truth.json','output.json']) {
   const original=await readFile(path.join(f.root,name),'utf8');await f.save(name,'tampered');await assert.rejects(go(),/hash/i);await f.save(name,original);
 }
 f.dataset.samples[0].split='holdout';f.dataset.samples[0].truthPath='does-not-exist';await f.save('dataset.json',f.dataset);
 await assert.rejects(go(),/holdout/i);
});
test('a failed model run remains in the denominator, with no invented latency',async t=>{
 const f=await fixture(t);f.runs.runs[0].status='error';await f.save('runs.json',f.runs);
 const r=await runEvaluation(path.join(f.root,'dataset.json'),path.join(f.root,'runs.json'),path.join(f.root,'report'));
 assert.equal(r.summary.denominator,1);assert.equal(r.summary.unfilled,1);assert.equal(r.samples[0].metrics,null);
});

test('CLI requires explicit arguments, writes new report and exits nonzero on bad inputs',async t=>{
 const f=await fixture(t);const script=fileURLToPath(new URL('run.mjs',import.meta.url));
 const missing=spawnSync(process.execPath,[script],{encoding:'utf8'});assert.equal(missing.status,1);assert.match(missing.stderr,/Usage/);
 const args=[script,'--dataset',path.join(f.root,'dataset.json'),'--runs',path.join(f.root,'runs.json'),'--output',path.join(f.root,'cli-report')];
 const success=spawnSync(process.execPath,args,{encoding:'utf8'});assert.equal(success.status,0,success.stderr);assert.equal(JSON.parse(success.stdout).summary.correct,1);
 const twice=spawnSync(process.execPath,args,{encoding:'utf8'});assert.equal(twice.status,1);
});
