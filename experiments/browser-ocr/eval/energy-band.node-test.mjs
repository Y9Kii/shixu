import test from 'node:test';
import assert from 'node:assert/strict';
import {parsePass,energyBand,corroboratesEnergy,recognize,recover} from './desktop-candidate.mjs';

const box=(text,x,y)=>({text,score:.99,poly:[[x,y],[x+80,y],[x+80,y+20],[x,y+20]]});
const original=()=>[
  box('营养成分表',140,40),box('项目',40,80),box('每100克',200,80),
  box('299kJ',200,120),box('蛋白质',40,160),box('9.9g',200,160),
  box('脂肪',40,200),box('0g',200,200),box('碳水化合物',40,240),box('12.59g',200,240),
  box('钠',40,320),box('190mg',200,320)
];
const local=()=>[...original().slice(0,6),box('能量',40,120)];
test('limit only the retry with a reliable lower boundary',()=>{
  const rect={x:20,y:28,w:280,h:332};
  const t=parsePass(original());
  assert.deepEqual(energyBand(t,rect),{...rect,h:162});
  assert.equal(energyBand(t,{...rect,h:180}),null);
  assert.equal(energyBand(parsePass(original().filter(b=>b.text!=='脂肪')),rect),null);
  assert.equal(energyBand(parsePass([...original(),box('营养成分表',40,370)]),rect),null);
  assert.equal(energyBand(parsePass([...original(),box('能量',40,120)]),rect),null);
});

test('keep exact energy, units, precision, neighbouring value and single-table evidence',()=>{
  const raw=original(),t=parsePass(raw);
  function accepts(items){
    return corroboratesEnergy(raw,t,items,recover(raw,[],{region:{x:0,y:0},result:{items}}));
  }
  assert.ok(accepts(local()));
  for(const text of ['29kJ','299千焦','299.0kJ','299','2999']){
    const items=local();items[3].text=text;
    assert.equal(accepts(items),false,text);
  }
  assert.equal(accepts([...local(),box('299kJ',200,270)]),false);
  assert.equal(accepts(local().slice(1)),false);
  assert.equal(accepts(local().filter(i=>i.text!=='9.9g')),false);
  const changed=local();changed[5].text='9.8g';
  assert.equal(accepts(changed),false);
});

function mockCanvas(t){
  const previous=globalThis.document;
  t.after(()=>{if(previous===undefined)delete globalThis.document;else globalThis.document=previous});
  globalThis.document={createElement:()=>({getContext:()=>({
    translate(){},rotate(){},drawImage(){},
    getImageData:(x,y,w,h)=>({data:new Uint8ClampedArray(w*h*4)})
  })})};
}

// Exercise the band fallback when the preceding recognition replay is inconclusive.
const replay=async crops=>({results:crops.map(()=>({text:'',score:0}))});

test('a rejected small pass preserves the attempt and retries the original region',async t=>{
  mockCanvas(t);
  const calls=[],bad=local();bad[3].text='29kJ';
  const queue=[original(),bad,local()];
  const out=await recognize({width:500,height:400},async (canvas,limit)=>{
    calls.push([canvas.height,limit]);return {items:queue.shift()};
  },{replay});
  assert.deepEqual(calls,[[400,960],[162,320],[332,960]]);
  assert.equal(out.crop.attempt.result.items,bad);
  assert.equal(out.candidates.rows[0].value,'299');
  assert.equal(out.candidates.rows[3].value,'12.59');
  assert.ok(out.candidates.rows[0].requiresConfirmation);
});

test('do not retry away a multi-table warning in the small pass',async t=>{
  mockCanvas(t);
  const queue=[original(),[...local(),box('每份',220,210),box('营养成分表',40,240)]];
  const out=await recognize({width:500,height:400},async()=>{
    assert.ok(queue.length);
    return {items:queue.shift()};
  },{replay});
  assert.equal(out.candidates.status,'retake-multiple-tables');
  assert.deepEqual(out.candidates.rows,[]);
});

test('the full region remains available as a control',async t=>{
  mockCanvas(t);
  for(const band of [false,true]){
    const heights=[],queue=[original(),local()];
    const out=await recognize({width:500,height:400},async canvas=>{
      heights.push(canvas.height);
      return {items:queue.shift()};
    },{band,replay});
    assert.deepEqual(heights,[400,band?162:332]);
    assert.deepEqual(out.candidates.rows.map(r=>r.value),['299','9.9','0','12.59',null]);
  }
});
