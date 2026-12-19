import test from 'node:test';
import assert from 'node:assert/strict';
import {vote,lineProfile} from './sideways.mjs';
import {recognize} from './desktop-candidate.mjs';

const strong={text:'能量',score:.9}, weak={text:'9',score:.4};
test('need two consistent, unambiguous direction votes',()=>{
  assert.equal(vote([strong,weak,strong,weak]),90);
  assert.equal(vote([weak,strong,weak,strong]),270);
  for(const results of [[],[strong,weak],[strong,weak,weak,strong],
    [strong,weak,strong,{...weak,score:.75}],[strong,weak,{text:'9.9',score:.99},weak],
    [strong,weak,strong,{...weak,score:NaN}]])assert.equal(vote(results),0);
});

const w=320,h=180;
function texture(){
  const data=new Uint8Array(w*h);
  for(let y=50;y<130;y+=2)for(let x=32;x<w-32;x+=32)data.fill(230,y*w+x,y*w+x+10);
  return data;
}
test('flat previews give no signal, vertical structure survives a transpose',()=>{
  const flat=new Uint8Array(w*h);
  assert.equal(lineProfile(flat,w,h,true).score,0);
  const a=texture(),b=new Uint8Array(w*h);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++)b[x*h+y]=a[y*w+x];
  assert.deepEqual(lineProfile(a,w,h,true),lineProfile(b,h,w,false));
});

function canvas(t){
  const saved=globalThis.document;
  t.after(()=>{if(saved===undefined)delete globalThis.document;else globalThis.document=saved});
  globalThis.document={createElement:()=>({getContext:()=>({
    translate(){},rotate(){},drawImage(){},
    getImageData:()=>({data:Uint8ClampedArray.from(Array.from(texture()).flatMap(v=>[v,v,v,255]))})
  })})};
}
const replay=async crops=>{
  assert.equal(crops.length,4);
  return {results:[strong,weak,strong,weak]};
};
test('discard an inconclusive trial and run the original whole-image pass',async t=>{
  canvas(t);
  const calls=[],original={items:[]},trial={items:[]};
  const out=await recognize({width:w,height:h},async (image,limit,first)=>{
    calls.push([image.width,!!first]);return first?original:trial;
  },{replay,preflight:true});
  assert.deepEqual(calls,[[h,false],[w,true]]);
  assert.equal(out.discardedPreviewTrial.result,trial);
  assert.equal(out.result,original);
  assert.equal(out.rotationDegrees,0);
});
test('never retry away a multi-table rejection after preview rotation',async t=>{
  canvas(t);
  const title=y=>({text:'营养成分表',score:.99,poly:[[0,y],[100,y],[100,y+12],[0,y+12]]});
  let calls=0;
  const out=await recognize({width:w,height:h},async()=>{
    calls++;return {items:[title(10),title(100)]};
  },{replay,preflight:true});
  assert.equal(out.preview.angle,90);
  assert.equal(out.candidates.status,'retake-multiple-tables');
  assert.equal(calls,1);
});
