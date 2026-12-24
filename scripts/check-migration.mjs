// Isolated bidirectional compatibility test. Only synthetic records and temporary SQLite.
import assert from "node:assert/strict";
import {registerHooks} from "node:module";
import {once} from "node:events";
import {existsSync, mkdtempSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {spawn,execFileSync} from "node:child_process";
import {createInterface} from "node:readline";
registerHooks({resolve(s,ctx,next) {
  if(s.startsWith(".") && ctx.parentURL?.startsWith("file:") && existsSync(new URL(s+".ts",ctx.parentURL))) {
    return next(s+".ts",ctx);
  }
  return next(s,ctx);
}});
const root="../src/features/nutrition/";
const previous=process.argv.includes("--baseline")?"../.qa/previous/src/features/nutrition/":root;
const {createLocalRepository}=await import(previous+"data/localRepository.ts");
const {createLocalPersonalFoodRepository}=await import(previous+"data/localPersonalFoodRepository.ts");
const {createApiRepositories}=await import(root+"data/apiRepository.ts");
const {createLocalBackup}=await import(previous+"data/localBackup.ts");
const {newFoodItem}=await import(root+"domain/food.ts");
const {newMealInput,newFact}=await import(root+"domain/defaults.ts");
const {sumDay}=await import(root+"domain/sumDay.ts");
function legacy() {
  const values=new Map();
  const storage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)};
  return {repository:createLocalRepository(storage),personalRepository:createLocalPersonalFoodRepository(storage),
    backup:createLocalBackup(storage)};
}
async function recover(target,text) {
  const preview=await target.backup.preview(text);
  for(const domain of ["meals","personalFoods"]) {
    assert.equal(preview[domain].error,undefined);
    if(preview[domain].canRestore)await target.backup.restore(preview,domain);
  }
}
async function compare(a,b) {
  const [left,right]=await Promise.all([a.repository.load(),b.repository.load()]);
  assert.deepEqual(left.records,right.records);
  assert.deepEqual(left.settings,right.settings);
  assert.deepEqual(await a.personalRepository.list(),await b.personalRepository.list());
  for(const date of new Set(left.records.map(r=>r.input.date)))assert.deepEqual(sumDay(left.records,date),sumDay(right.records,date));
  const exports=await Promise.all([a,b].map(async r=>JSON.parse(await r.backup.exportFile())));
  for(const domain of ["meals","personalFoods"])assert.deepEqual(JSON.parse(exports[0][domain]),JSON.parse(exports[1][domain]));
}
const python=process.platform==="win32"?".venv/Scripts/python.exe":".venv/bin/python";
const dir=mkdtempSync(join(tmpdir(),"shixu-check-")),db=join(dir,"test.sqlite");
function start(db) { return spawn(python,["-m","backend","--port","0"],{windowsHide:true,stdio:["ignore","pipe","inherit"],
  env:{...process.env,SHIXU_DB:db,BIGMODEL_API_KEY:"",PYTHON_DOTENV_DISABLED:"1"}}); }
let server=start(db);
const fetchReal=globalThis.fetch;
try {
  const lines=createInterface({input:server.stdout});
  let {value:origin}=await lines[Symbol.asyncIterator]().next();
  assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/);
  let writes=0;
  globalThis.fetch=(path,options)=>{
    if(options.method==="POST")writes++;
    return fetchReal(origin+path,options);
  };
  const date="2026-12-24",before=legacy(), live=createApiRepositories(()=>date);
  const pkg=newFoodItem("测试包装","package");
  pkg.quantity={amount:35.123456789,unit:"g"};
  const facts=newMealInput(date).nutrients;
  facts.energy={...facts.energy,unit:"kJ",value:1000.123456789,source:"label"};
  facts.protein={...facts.protein,value:0,source:"label"};
  facts["vitamin:d"]={...newFact("vitamin:d"),value:3.123456789,source:"label"};
  pkg.label={entryMode:"package",basis:{kind:"per100g"},nutrients:facts,packageSize:{amount:125.123456789,unit:"g"}};
  const input={...newMealInput(date),name:"测试包装",items:[pkg]};
  const a=await before.repository.create(input,"package");
  const ingredient=newFoodItem("待补鸡胸肉","chicken");ingredient.quantity.amount=120;
  const recipe=newFoodItem("待补菜","recipe");
  recipe.recipe={ingredients:[ingredient],portion:{kind:"fraction",amount:1,total:2}};
  const pending={...newMealInput(date),name:"虚构待补菜",items:[recipe]};
  await before.repository.create(pending,"portion");
  const removed=await before.repository.create({...input,name:"删除测试"},"removed");
  await before.personalRepository.create("模板",input);
  await before.repository.savePersonalSettings({profile:{ageYears:30,heightCm:170.25},
    versions:[{effectiveDate:date,origin:"manual",manualOverrides:{energy:2100.12345}}]},date);
  const file=await before.backup.exportFile();
  await live.backup.preview(file);
  assert.equal(writes,0);
  await recover(live,file);
  await recover(live,file);
  assert.equal(writes,2);
  await compare(before,live);
  assert.equal((await live.repository.create(input,"package")).id,a.id);
  const next=await live.repository.create({...pending,date:"2026-12-25"},"added");
  await live.repository.update(a.id,{...input,name:"修改包装"},1);
  await live.repository.remove(removed.id,1);
  await live.repository.setTarget(1800);
  const conflict=await live.backup.preview(file);
  assert.ok(conflict.meals.error);
  await assert.rejects(live.backup.restore(conflict,"meals"));
  execFileSync(python,["-m","backend.maintenance",db,"freeze",join(dir,"copy.sqlite")],{windowsHide:true});
  await assert.rejects(live.repository.remove(next.id,1),/暂停写入/);
  const clean=legacy();
  await recover(clean,await live.backup.exportFile());
  await compare(clean,live);
  const restored=await clean.repository.load();
  assert.equal(restored.records.length,3);
  assert.equal(restored.settings.personal.versions.length,2);
  assert.equal(restored.records[0].revision,2);
  assert.equal(restored.records[2].id,next.id);
  assert.ok(!restored.records.some(r=>r.id===removed.id));
  console.log("v1 → SQLite → clean v1: snapshots, source, portion, precision, zero, null, daily sums and mutation history OK");
  async function restart(name) {
    if(server.exitCode===null){server.kill();await once(server,"exit")}
    server=start(join(dir,name));
    const lines=createInterface({input:server.stdout});
    origin=(await lines[Symbol.asyncIterator]().next()).value;
    assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/);
  }
  await restart("history.sqlite");
  const {checkHistory}=await import("./check-meal-history.mjs");
  await checkHistory({live,restart,writes:()=>writes,legacy,recover,compare,
    freeze:name=>execFileSync(python,["-m","backend.maintenance",join(dir,name),"freeze",join(dir,"history-copy.sqlite")],
      {windowsHide:true})});
}finally{
  globalThis.fetch=fetchReal;
  if(server.exitCode===null){server.kill();await once(server,"exit")}
}
