import test from 'node:test';
import assert from 'node:assert/strict';
import {desktopWorker} from './desktop-server.mjs';

// Exercise the exact injected loop, including the last partial batch.
// Synthetic data includes leading and trailing zero padding and a nonzero byte offset.
for (const [size,expected] of [[1,[1,1,1,1,1]],[2,[2,2,1]],[3,[3,2]],[6,[5]],[undefined,[5]]]) {
  test('recognition preserves CHW data and order for slice size '+(size??'replay'),async t=>{
    let source;
    try {source=desktopWorker()}
    catch(e){if(e.code==='ENOENT')return t.skip('Browser SDK dependencies missing');throw e}
    const start=source.indexOf('const batchResults = [];',source.indexOf('const inputTensor = packRecBatchTensor('));
    const end=source.indexOf('for (let index = 0; index < batchResults.length;',start);
    assert.ok(start>0&&end>start);
    const run=new Function('inputTensor','batch','overrides','ort','runInference','self',
      'return (async()=>{const sessionState={},charDict=[],postprocess=x=>x;'+source.slice(start,end)+'return batchResults})()');
    class Tensor {
      constructor(type,data,dims){this.data=data;this.dims=dims}
    }
    const n=5,stride=3*48*320;
    const data=new Float32Array(n*stride+8).subarray(4,-4);
    for(let i=0;i<n;i++)data[i*stride+5]=i+1;
    const input=new Tensor('float32',data,[n,3,48,320]);
    const sizes=[],trace={__detTrace:{}};
    const result=await run(input,Array(n),size?{sliceSize:size}:undefined,{Tensor},async(_,part)=>{
      const count=part.dims[0],offset=sizes.reduce((a,b)=>a+b,0)*stride;
      assert.deepEqual(part.dims.slice(1),[3,48,320]);
      assert.equal(part.data.buffer,data.buffer);
      assert.equal(part.data.byteOffset,data.byteOffset+offset*4);
      assert.equal(part.data.length,count*stride);
      sizes.push(count);
      return Array.from({length:count},(_,j)=>part.data[j*stride+5]);
    },trace);
    assert.deepEqual(sizes,expected);
    assert.deepEqual(result,[1,2,3,4,5]);
    assert.equal(trace.__detTrace.rec?.length,size?expected.length:undefined);
  });
}
