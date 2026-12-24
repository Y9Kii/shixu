import assert from "node:assert/strict";
const base = "http://127.0.0.1:5173/api/";
const facts = Object.fromEntries(Object.entries({energy:"热量",protein:"蛋白质",fat:"脂肪",carbs:"碳水",fiber:"膳食纤维"})
  .map(([key,label])=>[key,{label,unit:key==="energy"?"kcal":"g",value:key==="protein"?0:null,
    source:key==="protein"?"manual":"unknown",note:"",history:[]}]));
const input = {name:"合成重建验收",date:"2026-12-24",mealType:"lunch",basis:{kind:"consumed"},nutrients:facts};
const write = origin => fetch(base+"write",{method:"POST",headers:{"Content-Type":"application/json",Origin:origin},
  body:JSON.stringify({action:"create",domain:"meals",requestId:"smoke",input})});
if(process.argv[2]==="create"){
  assert.equal((await write("https://invalid.example")).status,403);
  const a=await write("http://127.0.0.1:5173");
  assert.equal(a.status,200);
  assert.deepEqual(await a.json(),await (await write("http://127.0.0.1:5173")).json());
}
const {records}=await (await fetch(base+"meals")).json();
assert.equal(records.length,1);
assert.deepEqual(records[0].input,input);
assert.equal(records[0].consumed.protein.value,0);
assert.equal(records[0].consumed.fat.value,null);
const query=async params=>fetch(base+"meals?"+params);
assert.deepEqual((await (await query("start=2026-12-24&end=2026-12-24")).json()).records,records);
assert.equal((await query("start=2026-12-24")).status,400);
assert.deepEqual(await (await query("frequentOn=2026-12-24")).json(),[]);
console.log("one synthetic record, zero and unknown preserved");
