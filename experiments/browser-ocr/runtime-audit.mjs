import {readFile, readdir, stat} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root=fileURLToPath(new URL('.',import.meta.url));
const read=async p=>readFile(path.join(root,p),'utf8');
const sdk=JSON.parse(await read('node_modules/@paddleocr/paddleocr-js/package.json'));
const ort=JSON.parse(await read('node_modules/onnxruntime-web/package.json'));
const entry=await read('node_modules/@paddleocr/paddleocr-js/dist/index.mjs');
const workerPath=entry.match(/new URL\("(\.\/assets\/worker-entry-[^"]+\.js)"/ )?.[1];
if(!workerPath)throw Error('无法定位锁定 SDK 的 Worker；必须人工复核，不能跳过');
const worker=await read('node_modules/@paddleocr/paddleocr-js/dist/'+workerPath);
const embedded=worker.match(/ONNX Runtime Web v(\d+\.\d+\.\d+)/)?.[1];
if(!embedded)throw Error('无法读取 Worker 内嵌 ORT 版本');
const expected=JSON.parse((await read('runtime-manifest.json')).replace(/^\uFEFF/,''));
const runtimeDir=path.join(root,'node_modules/onnxruntime-web/dist');
const copied=[];
for(const name of (await readdir(runtimeDir)).sort()){
 if(expected.files.includes(name))copied.push({name,bytes:(await stat(path.join(runtimeDir,name))).size});
}
const report={kind:'static-only',sdk:sdk.version,installedOrt:ort.version,workerOrt:embedded,
 versionMatch:ort.version===embedded && ort.version===expected.ortVersion,
 workerRequestsJsep:worker.includes('ort-wasm-simd-threaded.jsep.mjs'),
 prepareCopyFiles:copied,prepareCopyBytes:copied.reduce((sum,x)=>sum+x.bytes,0),
 warning:'静态清单不是网络传输量；Worker 实际请求、缓存、断网与手机尚需实测'};
if(copied.length!==expected.files.length)throw Error('配套运行时资源缺失');
console.log(JSON.stringify(report,null,2));
if(!report.versionMatch){console.error('阻断：Worker 内嵌 ORT 与准备脚本复制来源版本不同。不要据此宣称运行时一致或安全裁剪。');process.exitCode=1;}
