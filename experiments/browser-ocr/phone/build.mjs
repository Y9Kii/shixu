// Bundle the same frozen reader for development, LAN and the isolated demo.
import { fileURLToPath } from 'node:url';
import { readFileSync, writeFileSync, copyFileSync, cpSync } from 'node:fs';
import { prepare } from './portable.mjs';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const root = fileURLToPath(new URL('.', import.meta.url));
const product = process.argv[2] === '--product';
const dev = process.argv[2] === '--dev';
const outDir = join(root,'../../../.qa',product?'package-app':dev?'ocr-reader':'ocr012','dist');
const {worker,assets,files} = await prepare();
// On a clean checkout the nested Vite only exists after prepare(). Resolve
// it here so the first build and cached builds use the same locked bundler.
const {build} = await import('vite');
await build({
  configFile: false, root, publicDir: false, envDir: false,
  build: {outDir, emptyOutDir: true, sourcemap: false, target: 'es2022',
    ...(product || dev ? {rolldownOptions:{
      input:join(root,'reader.mjs'),preserveEntrySignatures:'strict',
      output:{entryFileNames:'assets/package-reader.mjs'}
    }} : {})
  }
});
for (const file of files) {
  copyFileSync(join(assets,file), join(outDir, 'assets', file));
}
writeFileSync(join(outDir, 'assets/desktop-worker.js'), worker);
copyFileSync(join(root,'ocr-licenses.txt'),join(outDir,'ocr-licenses.txt'));
if (dev) cpSync(join(root,'../../../public'),outDir,{recursive:true,force:false,errorOnExist:true});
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
