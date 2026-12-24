// Isolated personal preview. Only expose the compiled application and model assets.
import { build } from 'vite';
import { fileURLToPath } from 'node:url';
import { readFileSync, writeFileSync, copyFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const root = fileURLToPath(new URL('.', import.meta.url));
const trial = join(root, '../../../.qa/web50/trial-P11/browser-ocr');
const outDir = join(root, '../../../.qa/ocr012/dist');
if (!process.argv[2]) throw Error('请提供本机冻结 P11 回归环境锁 environment.json 的路径。');
const lock = JSON.parse(readFileSync(process.argv[2], 'utf8'));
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
  build: {outDir, emptyOutDir: true, sourcemap: false, target: 'es2022'}
});
for (const file of ['det.tar', 'rec.tar', 'ort-wasm-simd-threaded.jsep.mjs', 'ort-wasm-simd-threaded.jsep.wasm']) {
  copyFileSync(join(trial, 'public/assets', file), join(outDir, 'assets', file));
}
writeFileSync(join(outDir, 'assets/desktop-worker.js'), worker);
