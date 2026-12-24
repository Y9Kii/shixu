import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,readdir,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {checkSource,ensureAsset,lock,models,sha256} from './portable.mjs';
import {desktopWorker} from '../eval/desktop-server.mjs';

test('P11 checkout and generated Worker match the frozen runtime without downloading models',()=>{
  checkSource();
  assert.equal(sha256(desktopWorker()),lock.worker);
  assert.deepEqual(models.map(m=>m.file),['det.tar','rec.tar']);
  for (const model of models) {
    assert.equal(new URL(model.source).origin,'https://paddle-model-ecology.bj.bcebos.com');
    assert.match(model.sha256,/^[a-f0-9]{64}$/);
    assert.ok(model.bytes>0);
  }
  assert.deepEqual(Object.keys(lock.runtime),['ort-wasm-simd-threaded.jsep.mjs','ort-wasm-simd-threaded.jsep.wasm']);
});

test('same-size corrupt files are repaired, then an offline warm start needs no download',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'shixu-ocr-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const target=join(dir,'fixture.tar');
  const bytes=Buffer.from('abc');
  const spec={bytes:bytes.length,sha256:sha256(bytes)};
  await ensureAsset(target,spec,()=>bytes);
  await writeFile(target,'xyz');
  let calls=0;
  const load=()=>{calls++;return bytes;};
  await ensureAsset(target,spec,load);
  await ensureAsset(target,spec,load);
  assert.equal(calls,1);
  assert.deepEqual(await readFile(target),bytes);
  assert.deepEqual(await readdir(dir),['fixture.tar']);
});

test('bad downloads or a disconnected network never overwrite the existing cache',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'shixu-ocr-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const target=join(dir,'fixture.tar');
  await writeFile(target,'old');
  const spec={bytes:3,sha256:sha256('abc')};
  for (const value of ['ab','xyz','abcd']) {
    await assert.rejects(ensureAsset(target,spec,()=>Buffer.from(value)),/SHA-256/);
  }
  await assert.rejects(ensureAsset(target,spec,()=>{throw Error('offline');}),/offline/);
  assert.equal(await readFile(target,'utf8'),'old');
  assert.deepEqual(await readdir(dir),['fixture.tar']);
});
