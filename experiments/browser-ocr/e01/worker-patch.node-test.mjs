import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {patchWorker} from './worker-patch.mjs';
test('E01 hook rejects every unrecognized worker rather than patching a floating version',()=>{
 assert.throws(()=>patchWorker('unrecognized SDK worker'),/SHA256/);
});
test('E01 hook accepts the installed locked worker; browser inference verifies its behavior',async t=>{
 let source;try{source=await readFile(new URL('../node_modules/@paddleocr/paddleocr-js/dist/assets/worker-entry-C9UNuyOJ.js',import.meta.url),'utf8');}catch(e){if(e.code==='ENOENT'){t.skip('SDK not installed; no model required in offline CI');return;}throw e;}
 assert.doesNotThrow(()=>patchWorker(source));
 assert.throws(()=>patchWorker(source+'\n'),/SHA256/);
});
test('E01 replay frees earlier native Mats when a later allocation fails',async t=>{
 let source;try{source=await readFile(new URL('../node_modules/@paddleocr/paddleocr-js/dist/assets/worker-entry-C9UNuyOJ.js',import.meta.url),'utf8');}catch(e){if(e.code==='ENOENT'){t.skip('SDK not installed');return;}throw e;}
 const patched=patchWorker(source),start=patched.indexOf('async function handleE01('),end=patched.indexOf('  async function handleDispose()',start);
 const execute=new Function('ocr','imageDataToMat','self','payload','return ('+patched.slice(start,end)+')(payload);');
 let allocated=0,deleted=0;
 const allocate=()=>{if(++allocated===2)throw Error('allocation failure');return {delete(){deleted++;}};};
 const crop={width:1,height:1,rgba:new Uint8Array(4)},ocr={cv:{},recModel:{},pipelineConfig:{textRecognitionBatchSize:6}};
 await assert.rejects(execute(ocr,allocate,{}, {crops:[crop,crop]}),/allocation failure/);
 assert.equal(deleted,1);
});
test('capture retains empty recognition results so box indices cannot silently shift',async t=>{
 let source;try{source=await readFile(new URL('../node_modules/@paddleocr/paddleocr-js/dist/assets/worker-entry-C9UNuyOJ.js',import.meta.url),'utf8');}catch(e){if(e.code==='ENOENT'){t.skip('SDK not installed');return;}throw e;}
 const patched=patchWorker(source),start=patched.indexOf('async function handleE01('),end=patched.indexOf('  async function handleDispose()',start);
 const execute=new Function('ocr','self','payload','return ('+patched.slice(start,end)+')(payload);');
 const recognition=[{index:0,text:'',score:0},{index:1,text:'19g',score:.99}],ocr={cv:{},recModel:{},pipelineConfig:{textRecognitionBatchSize:6},getModelConfig:()=>({rec:{imageShape:[3,48,320]}})};
 const result=await execute(ocr,{__e01Recognition:recognition,__e01Crops:[{},{}],__e01Meta:[],__e01Tensors:[]},{action:'capture'});
 assert.deepEqual(result.recognition,recognition);
});
