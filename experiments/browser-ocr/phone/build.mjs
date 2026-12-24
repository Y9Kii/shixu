// Isolated personal preview. Only expose the compiled application and model assets.
import { build } from 'vite';
import { fileURLToPath } from 'node:url';
import { readFileSync, writeFileSync, copyFileSync, cpSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const root = fileURLToPath(new URL('.', import.meta.url));
const trial = join(root, '../../../.qa/web50/trial-P11/browser-ocr');
const product = process.argv[2] === '--product';
const outDir = join(root, product ? '../../../.qa/package-app/dist' : '../../../.qa/ocr012/dist');
const lockFile = process.argv[product ? 3 : 2] ?? process.env.SHIXU_OCR_LOCK;
if (!lockFile) throw Error('请提供本机冻结 P11 回归环境锁 environment.json 的路径。');
const lock = JSON.parse(readFileSync(lockFile, 'utf8'));
const digest = data => createHash('sha256').update(data).digest('hex');
assert.equal(lock.candidate, '3ad19f8c70374661e7700cfebc4e6d1956187b199464e1661c91dddb32d14ed4');
for (const [file, hash] of Object.entries(lock.files)) {
  assert.equal(digest(readFileSync(join(trial, file))), hash, file);
}
assert.equal(lock.files['eval/desktop-candidate.mjs'], lock.candidate);
for (const file of ['eval/desktop-server.mjs','eval/desktop-runtime.mjs','eval/orientation-hint.mjs','e01/worker-patch.mjs']) {
  assert.ok(lock.files[file], 'Missing P11 runtime lock for ' + file);
}
const {desktopWorker} = await import('../../../.qa/web50/trial-P11/browser-ocr/eval/desktop-server.mjs');
const worker = desktopWorker();
assert.equal(digest(worker), lock.env.worker);
await build({
  configFile: false, root, publicDir: false, envDir: false,
  build: {outDir, emptyOutDir: true, sourcemap: false, target: 'es2022',
    ...(product ? {rolldownOptions:{
      input:join(root,'reader.mjs'),preserveEntrySignatures:'strict',
      output:{entryFileNames:'assets/package-reader.mjs'}
    }} : {})
  }
});
for (const file of ['det.tar', 'rec.tar', 'ort-wasm-simd-threaded.jsep.mjs', 'ort-wasm-simd-threaded.jsep.wasm']) {
  copyFileSync(join(trial, 'public/assets', file), join(outDir, 'assets', file));
}
writeFileSync(join(outDir, 'assets/desktop-worker.js'), worker);
if (product) {
  // Overlay the separately audited product, never the demo HTML, storage or UI.
  const dist = join(root, '../../../dist');
  cpSync(join(dist,'assets'),join(outDir,'assets'),{recursive:true,force:false,errorOnExist:true});
  for (const name of ['food-sources.md','geist-OFL.txt','software-licenses.txt']) {
    copyFileSync(join(dist,name),join(outDir,name));
  }
  const html = readFileSync(join(dist,'index.html'),'utf8');
  assert(html.includes('</head>'));
  writeFileSync(join(outDir,'index.html'),html.replace('</head>','<meta name="shixu-package-reader" content="p11-v1"></head>'));
}
