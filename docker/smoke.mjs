// Run from the CI runner against a freshly loaded, read-only container.
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';

const origin = process.argv[2];
const json = name => JSON.parse(readFileSync('experiments/browser-ocr/' + name));
const lock = json('phone/p11-lock.json');
const models = json('model-manifest.json');
for (const [file, hash] of [
  ...models.map(m => [m.file, m.sha256]),
  ...Object.entries(lock.runtime).map(([name, value]) => [name, value.sha256]),
  ['desktop-worker.js', lock.worker],
]) {
  const res = await fetch(origin + '/assets/' + file);
  assert.equal(res.status, 200, file);
  if (file.endsWith('.wasm')) assert.match(res.headers.get('content-type'), /^application\/wasm/);
  assert.equal(createHash('sha256').update(new Uint8Array(await res.arrayBuffer())).digest('hex'), hash, file);
}
for (const path of ['/ocr-licenses.txt','/software-licenses.txt','/geist-OFL.txt','/food-sources.md']) {
  assert.equal((await fetch(origin + path)).status, 200, path);
}
for (const path of ['/.env','/.git/config','/package.json','/assets/','/api/','/design-system.html','/assets/missing.js']) {
  assert.equal((await fetch(origin + path)).status, 404, path);
}
assert.equal((await fetch(origin + '/', {method:'POST'})).status, 405);

// Exercise the stock image through Nginx, without a knowledge pack or model key.
const capabilities = await fetch(origin + '/api/xiaoxu/capabilities');
assert.equal(capabilities.status, 200);
assert.deepEqual(await capabilities.json(), {cloud: false});
const help = await fetch(origin + '/api/xiaoxu', {
  method: 'POST',
  headers: {'Content-Type': 'application/json', Origin: origin},
  body: JSON.stringify({question: '缺项为什么不能算零？'}),
});
assert.equal(help.status, 200);
const answer = await help.json();
assert.equal(answer.kind, 'answer');
assert.match(answer.text, /只有确认数值为零才填 0/);
assert.equal(answer.sources[0].title, '食序使用说明');
assert.equal(answer.sources[0].excerpt, answer.text);

const browser = await chromium.launch({channel:'chrome', headless:true});
try {
  const page = await browser.newPage({serviceWorkers:'block'});
  const errors = [], requests = new Set();
  page.on('pageerror', err => errors.push(err.message));
  page.on('response', r => {
    if (r.url().startsWith(origin + '/') && r.status() >= 400) errors.push(r.url());
  });
  await page.context().route('**/*', route => {
    const {origin: host, pathname} = new URL(route.request().url());
    if (host !== origin || route.request().method() !== 'GET') {
      errors.push('Unexpected request: ' + pathname);
      return route.abort();
    }
    requests.add(pathname);
    return route.continue();
  });
  const doc = await page.goto(origin);
  assert.match(doc.headers()['content-security-policy'], /frame-ancestors 'none'/);
  await page.waitForSelector('#root > *');
  assert.equal(await page.locator('meta[name=shixu-package-reader]').getAttribute('content'), 'p11-v1');
  assert.ok(![...requests].some(p => /\.tar$|\.wasm$|package-reader|desktop-worker/.test(p)));
  // A local synthetic image exercises the real model path without uploading fixtures.
  const result = await page.evaluate(async () => {
    const {readLabel} = await import('/assets/package-reader.mjs');
    const canvas = document.createElement('canvas');
    canvas.width = 920;
    canvas.height = 620;
    const c = canvas.getContext('2d');
    c.fillStyle = 'white';
    c.fillRect(0,0,920,620);
    c.fillStyle = 'black';
    c.font = '44px sans-serif';
    ['100 g', '1234 kJ', '12.3 g', '45.6 g', '17.2 g'].forEach((value,i) => {
      c.fillText(['Nutrition','Energy','Protein','Fat','Carbs'][i],60,90+i*105);
      c.fillText(value,490,90+i*105);
    });
    const blob = await new Promise(resolve => canvas.toBlob(resolve));
    const r = await readLabel(blob, new AbortController().signal);
    return {error:r.error, count:r.columns.length, preview:r.image.startsWith('data:image/jpeg')};
  });
  assert.ok(result.preview && result.error && result.count === 0, JSON.stringify(result));
  assert.deepEqual(errors, []);
  for (const name of ['desktop-worker.js','det.tar','rec.tar','ort-wasm-simd-threaded.jsep.wasm']) {
    assert.ok(requests.has('/assets/'+name), name);
  }
  console.log('Chrome', browser.version(), 'local OCR and safe rejection passed');
} finally {
  await browser.close();
}
