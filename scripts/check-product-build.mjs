import { readFile, readdir, lstat } from 'node:fs/promises';
import { resolve, join } from 'node:path';

// Fail closed on missing metadata; filenames alone cannot establish module isolation.
async function audit(root) {
  const json = async name => JSON.parse(await readFile(join(root, name), 'utf8'));
  const manifest = await json('.vite/manifest.json');
  const modules = await json('.vite/chunk-modules.json');
  const entries = Object.keys(manifest).filter(key => manifest[key].isEntry);
  if (entries.length !== 1 || entries[0] !== 'index.html') throw Error('Expected only index.html entry');
  const visited = new Set();
  const resources = new Set();
  const safe = name => {
    if (typeof name !== 'string' || !name || name.startsWith('/') || name.includes('\\') || name.split('/').includes('..') || name.includes(':')) {
      throw Error(`Unsafe artifact path: ${name}`);
    }
    return name;
  };
  function visit(key) {
    if (visited.has(key)) return;
    if (!Object.hasOwn(manifest, key)) throw Error(`Missing manifest dependency: ${key}`);
    visited.add(key);
    const chunk = manifest[key];
    for (const name of [chunk.file, ...(chunk.css ?? []), ...(chunk.assets ?? [])]) resources.add(safe(name));
    for (const dependency of [...(chunk.imports ?? []), ...(chunk.dynamicImports ?? [])]) visit(dependency);
  }
  visit('index.html');
  for (const key of Object.keys(manifest)) {
    if (!visited.has(key) && /\.(?:[cm]?js|css|html)$/.test(manifest[key].file)) throw Error(`Outside manifest closure: ${key}`);
  }
  const files = [];
  async function walk(relative = '') {
    for (const name of await readdir(join(root, relative))) {
      const file = relative ? `${relative}/${name}` : name;
      const stat = await lstat(join(root, file));
      if (stat.isSymbolicLink()) throw Error(`Unsafe symlink artifact: ${file}`);
      if (stat.isDirectory()) await walk(file);
      else files.push(file);
    }
  }
  await walk();
  if (!files.includes('index.html')) throw Error('Missing artifact: index.html');
  for (const file of files) {
    if (/\.html$/.test(file) && file !== 'index.html') throw Error(`Unexpected HTML artifact: ${file}`);
    if (/\.(?:[cm]?js|css)$/.test(file) && !resources.has(file)) throw Error(`Outside manifest closure: ${file}`);
  }
  const sizes = [];
  for (const file of [...resources].sort()) {
    if (!files.includes(file)) throw Error(`Missing artifact: ${file}`);
    const data = await readFile(join(root, file));
    if (/\.[cm]?js$/.test(file)) {
      if (!Array.isArray(modules[file]) || !modules[file].length) throw Error(`Missing module metadata: ${file}`);
      for (const id of modules[file]) {
        // Inspect source module IDs, not public/copied asset names. Query suffixes
        // do not turn test helpers or fixture code into product dependencies.
        const source = id.replaceAll('\\', '/').split('?')[0];
        const fixtureCode = source.startsWith('src/') && /(?:^|\/)fixtures?\/.*\.(?:[cm]?[jt]sx?|json)$|(?:^|[\/._-])fixtures?\.(?:[cm]?[jt]sx?|json)$/i.test(source);
        if (/src\/design-system\/preview\/|^src\/test\/|(?:^|\/)(?:__mocks__|__fixtures__)\/|\.(?:test|node-test)\./i.test(source) || fixtureCode) {
          throw Error(`Experimental module in product: ${id}`);
        }
      }
      if (/(?:window|globalThis)\s*(?:\.\s*fetch|\[\s*["']fetch["']\s*\])\s*=|设计展示不连接网络服务|独立设计实验不连接网络服务/.test(data.toString())) {
        throw Error(`Network interceptor in product: ${file}`);
      }
    }
    if (/\.(?:[cm]?js|css)$/.test(file)) sizes.push({ file, bytes: data.byteLength });
  }
  return {
    entry: 'index.html', manifestClosure: [...visited].sort(), resources: sizes,
    jsBytes: sizes.filter(item => /\.[cm]?js$/.test(item.file)).reduce((sum, item) => sum + item.bytes, 0),
    cssBytes: sizes.filter(item => /\.css$/.test(item.file)).reduce((sum, item) => sum + item.bytes, 0),
    over500kB: sizes.filter(item => /\.[cm]?js$/.test(item.file) && item.bytes > 500000).map(item => item.file),
  };
}

try {
  console.log(JSON.stringify(await audit(resolve(process.argv[2] ?? 'dist')), null, 2));
} catch (error) {
  console.error(`Product build audit failed: ${error.message}`);
  process.exitCode = 1;
}
