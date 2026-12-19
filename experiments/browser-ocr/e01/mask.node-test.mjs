import test from 'node:test';
import assert from 'node:assert/strict';
import {applyManualMask} from './mask.mjs';
test('manual masking preserves shape, alpha, protected target and all pixels outside its rectangles',()=>{
 const rgba=new Uint8Array(5*5*4).fill(200);const before=rgba.slice();
 const result=applyManualMask({width:5,height:5,rgba,rects:[{x:0,y:0,w:1,h:1}],protectedRects:[{x:1,y:1,w:3,h:3}],fillRGB:[10,20,30]});
 assert.deepEqual(Array.from(result.rgba.slice(0,4)),[10,20,30,200]);
 assert.deepEqual(result.rgba.slice(4),before.slice(4));assert.deepEqual(rgba,before);
 assert.equal(result.changedPixels,1);assert.equal(result.mask[0],255);assert.equal(result.mask.filter(v=>v!==0).length,1);
});
test('manual masking refuses target overlap, out-of-bounds masks and whole-edge deletion',()=>{
 const input={width:5,height:5,rgba:new Uint8Array(100),protectedRects:[{x:2,y:2,w:1,h:1}],fillRGB:[1,2,3]};
 for(const rect of [{x:2,y:2,w:1,h:1},{x:4,y:4,w:2,h:1},{x:0,y:0,w:5,h:1}])assert.throws(()=>applyManualMask({...input,rects:[rect]}));
});
test('uncertain fragments remain untouched with an empty actual change mask',()=>{
 const rgba=new Uint8Array(100).fill(100),r=applyManualMask({width:5,height:5,rgba,rects:[],protectedRects:[{x:1,y:1,w:3,h:3}],fillRGB:[100,100,100]});
 assert.deepEqual(r.rgba,rgba);assert.equal(r.changedPixels,0);assert.ok(r.mask.every(v=>v===0));
});
test('several small rectangles cannot collectively erase an entire edge',()=>{
 assert.throws(()=>applyManualMask({width:6,height:5,rgba:new Uint8Array(120),rects:[{x:0,y:0,w:3,h:1},{x:3,y:0,w:3,h:1}],protectedRects:[{x:2,y:2,w:2,h:1}],fillRGB:[1,2,3]}),/whole-edge/);
});
