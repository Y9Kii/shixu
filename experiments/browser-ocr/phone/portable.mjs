// Node-only preparation. No models or evaluation data are part of the checkout.
import assert from 'node:assert/strict';
import {createHash, randomUUID} from 'node:crypto';
import {existsSync, readFileSync} from 'node:fs';
import {mkdir, readFile, rename, unlink, writeFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const json = file => JSON.parse(readFileSync(join(root,file),'utf8'));
export const lock = json('phone/p11-lock.json');
export const models = json('model-manifest.json');
const assets = join(root,'public/assets');
const modules = join(root,'node_modules');
export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

// Normalize checkout line endings only. npm binaries, models and the emitted Worker
// must match the original bytes, regardless of platform.
export function checkSource() {
  for (const [file, hash] of Object.entries(lock.source)) {
    const source = readFileSync(join(root,file),'utf8').replaceAll('\r\n','\n');
    assert.equal(sha256(source),hash,'P11 source mismatch: '+file);
  }
}

function ensurePackages() {
  const packages = ['@paddleocr/paddleocr-js','onnxruntime-web','vite'];
  if (packages.some(name=>!existsSync(join(modules,name,'package.json')))) {
    if (!process.env.npm_execpath) throw Error('请先运行 npm ci --prefix experiments/browser-ocr --ignore-scripts');
    console.log('安装锁定的 OCR 依赖…');
    const result = spawnSync(process.execPath,[process.env.npm_execpath,'ci','--ignore-scripts','--include=dev',
      '--no-audit','--no-fund','--prefer-offline','--replace-registry-host=always'],
      {cwd:root,stdio:'inherit'});
    if (result.error || result.status!==0) throw result.error ?? Error('OCR 依赖安装失败，请检查 npm 仓库连接。');
  }
  for (const [file, hash] of Object.entries(lock.dependencies)) {
    const path = join(modules,file);
    if (!existsSync(path) || sha256(readFileSync(path)) !== hash)
      throw Error('OCR 依赖不匹配 '+file+'，请运行 npm ci --prefix experiments/browser-ocr --ignore-scripts');
  }
}

function matches(bytes, spec) {
  return bytes.length===spec.bytes && sha256(bytes)===spec.sha256;
}

// Keep the previous file intact until a complete, verified replacement is ready.
export async function ensureAsset(target, spec, load) {
  const prior = await readFile(target).catch(error=>{
    if (error.code!=='ENOENT') throw error;
  });
  if (prior && matches(prior,spec)) return;
  const bytes = await load(spec);
  if (!matches(bytes,spec)) throw Error('OCR 文件大小或 SHA-256 不匹配：'+target);
  const temp = target+'.'+randomUUID()+'.download';
  try {
    await writeFile(temp,bytes,{flag:'wx'});
    await rename(temp,target);
  } finally {
    await unlink(temp).catch(error=>{ if(error.code!=='ENOENT') throw error; });
  }
}

async function download({source,file,bytes}) {
  console.log('从 PaddlePaddle 官方源下载 '+file+'…');
  const response = await fetch(source,{redirect:'error',signal:AbortSignal.timeout(120000)});
  if (!response.ok) throw Error(file+' HTTP '+response.status);
  const data = Buffer.alloc(bytes);
  let pos = 0;
  for await (const chunk of response.body) {
    if (pos+chunk.length>bytes) throw Error(file+' 超出锁定大小');
    data.set(chunk,pos);
    pos+=chunk.length;
  }
  return data.subarray(0,pos);
}

export async function prepare() {
  checkSource();
  ensurePackages();
  const {desktopWorker} = await import('../eval/desktop-server.mjs');
  const worker = desktopWorker();
  assert.equal(sha256(worker),lock.worker,'P11 Worker mismatch');
  await mkdir(assets,{recursive:true});
  for (const [file,spec] of Object.entries(lock.runtime)) {
    await ensureAsset(join(assets,file),spec,()=>readFile(join(modules,'onnxruntime-web/dist',file)));
  }
  for (const model of models) {
    try {
      await ensureAsset(join(assets,model.file),model,download);
    } catch (cause) {
      throw Error(model.file+' 未就绪。请检查网络或按文档离线放置原文件后重试。仅手填可运行 npm run dev:manual。',{cause});
    }
  }
  console.log('P11 识别代码、依赖、Worker、模型和 WASM 均已校验。');
  return {worker,assets,files:[...models.map(m=>m.file),...Object.keys(lock.runtime)]};
}
