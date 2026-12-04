import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

async function fixture(t, change = () => {}) {
  const dir = await mkdtemp(join(tmpdir(), 'shixu-build-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const files = {
    'index.html': '<script type="module" src="/assets/app.js"></script>',
    'assets/app.js': 'import "./shared.js";import("./lazy.js");',
    'assets/shared.js': 'export const value=1;',
    'assets/lazy.js': 'export const lazy=2;',
    'assets/app.css': 'body{color:red}',
  };
  const manifest = {
    'index.html': { isEntry: true, file: 'assets/app.js', imports: ['_shared'], dynamicImports: ['_lazy'], css: ['assets/app.css'] },
    _shared: { file: 'assets/shared.js' },
    _lazy: { file: 'assets/lazy.js', isDynamicEntry: true },
  };
  const modules = {
    'assets/app.js': ['src/main.tsx'],
    'assets/shared.js': ['node_modules/react/index.js'],
    'assets/lazy.js': ['src/app/Lazy.tsx'],
  };
  change({ files, manifest, modules });
  files['.vite/manifest.json'] = JSON.stringify(manifest);
  files['.vite/chunk-modules.json'] = JSON.stringify(modules);
  for (const [name, data] of Object.entries(files)) {
    await mkdir(join(dir, name, '..'), { recursive: true });
    await writeFile(join(dir, name), data);
  }
  return spawnSync(process.execPath, ['scripts/check-product-build.mjs', dir], { encoding: 'utf8' });
}

test('audits static and dynamic dependency closure and reports actual JS/CSS bytes', async t => {
  const result = await fixture(t);
  assert.equal(result.status, 0, result.stderr);
  const report = JSON.parse(result.stdout);
  assert.equal(report.jsBytes, 82); // 41 + 21 + 20 ASCII bytes.
  assert.equal(report.cssBytes, 15);
  assert.deepEqual(report.over500kB, []);
});

for (const [name, change, reason] of [
  ['extra experimental entry', ({ manifest }) => { manifest['representatives.html'] = { file: 'assets/lazy.js', isEntry: true }; }, /entry/i],
  ['dynamic preview dependency', ({ modules }) => { modules['assets/lazy.js'] = ['src/design-system/preview/previewRepositories.ts']; }, /experimental module/i],
  ['actual test fixtures module', ({ modules }) => { modules['assets/lazy.js'] = ['src/test/fixtures.ts']; }, /experimental module/i],
  ['test setup module', ({ modules }) => { modules['assets/lazy.js'] = ['src/test/setup.ts']; }, /experimental module/i],
  ['ordinary fixture module', ({ modules }) => { modules['assets/lazy.js'] = ['src/features/nutrition/fixtures.ts']; }, /experimental module/i],
  ['singular fixture module', ({ modules }) => { modules['assets/lazy.js'] = ['src/features/nutrition/fixture.tsx']; }, /experimental module/i],
  ['fixture directory module', ({ modules }) => { modules['assets/lazy.js'] = ['src/features/nutrition/fixtures/meals.ts']; }, /experimental module/i],
  ['network interceptor payload', ({ files }) => { files['assets/app.js'] += 'window.fetch=async()=>{}'; }, /network interceptor/i],
  ['copied experimental HTML', ({ files }) => { files['design-system.html'] = '<html></html>'; }, /html/i],
  ['untracked emitted JS', ({ files }) => { files['assets/seed.js'] = 'export const seed=1'; }, /outside manifest/i],
  ['broken import reference', ({ manifest }) => { manifest['index.html'].imports = ['missing']; }, /missing manifest/i],
  ['missing chunk metadata', ({ modules }) => { delete modules['assets/lazy.js']; }, /module metadata/i],
  ['unsafe artifact path', ({ manifest }) => { manifest._lazy.file = '../outside.js'; }, /unsafe/i],
  ['missing actual resource', ({ files }) => { delete files['assets/shared.js']; }, /missing artifact/i],
]) {
  test(`rejects ${name}`, async t => {
    const result = await fixture(t, change);
    assert.equal(result.status, 1);
    assert.match(result.stderr, reason);
  });
}

test('allows public resources and non-code assets whose name contains fixture', async t => {
  const result = await fixture(t, ({ files, manifest, modules }) => {
    files['food-sources.md'] = '# Food sources';
    files['assets/fixture.png'] = 'synthetic image bytes';
    manifest['index.html'].assets = ['assets/fixture.png'];
    modules['assets/app.js'].push('src/assets/fixture.png');
  });
  assert.equal(result.status, 0, result.stderr);
});

test('reports rather than hides the default 500kB warning boundary', async t => {
  const result = await fixture(t, ({ files }) => { files['assets/app.js'] = 'x'.repeat(500001); });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout).over500kB, ['assets/app.js']);
});
