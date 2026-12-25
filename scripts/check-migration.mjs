// Isolated bidirectional compatibility test. Only synthetic records and temporary SQLite.
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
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
function start(db,nutrition='') { return spawn(python,["-m","backend","--port","0"],{windowsHide:true,stdio:["ignore","pipe","inherit"],
  env:{...process.env,SHIXU_DB:db,SHIXU_NUTRITION_DB:nutrition,BIGMODEL_API_KEY:"",PYTHON_DOTENV_DISABLED:"1"}}); }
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
  facts.energy={...facts.energy,unit:"kJ",value:1000.123456789,source:"label",note:"模拟识别后人工核对"};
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
  async function restart(name,nutrition) {
    if(server.exitCode===null){server.kill();await once(server,"exit")}
    server=start(join(dir,name),nutrition);
    const lines=createInterface({input:server.stdout});
    origin=(await lines[Symbol.asyncIterator]().next()).value;
    assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/);
  }
  // Exercise an actual reopen of the paused, consistent snapshot, not an old v1 overwrite.
  async function verifyFrozenCopy(source,copy,end) {
    const read=file=>{
      const db=new DatabaseSync(join(dir,file),{readOnly:true});
      try{
        assert.equal(db.prepare("PRAGMA integrity_check").get().integrity_check,"ok");
        return Object.fromEntries(["state","meals","personalFoods","requests","template_requests"]
          .map(table=>[table,db.prepare("SELECT * FROM "+table+" ORDER BY rowid").all()]));
      }finally{db.close()}
    };
    const tables=read(source);
    assert.equal(tables.state[0].paused,1);
    assert.deepEqual(read(copy),tables);
    const summaries=()=>Promise.all([7,30].map(days=>live.repository.summary(end,days)));
    const windows=await summaries();
    await restart(copy);
    await assert.rejects(live.repository.create(input,"paused-test"),/暂停写入/);
    execFileSync(python,["-m","backend.maintenance",join(dir,copy),"resume"],{windowsHide:true});
    assert.deepEqual(await summaries(),windows);
    tables.state[0].paused=0;
    assert.deepEqual(read(copy),tables);
    console.log("Snapshot reopened:",source,"meals/templates/requests/template requests",
      tables.meals.length,tables.personalFoods.length,tables.requests.length,tables.template_requests.length,
      "7/30 days unchanged");
    return tables;
  }
  await verifyFrozenCopy("test.sqlite","copy.sqlite","2026-12-25");
  await compare(clean,live);
  await restart("roundtrip.sqlite");
  await recover(live,await clean.backup.exportFile());
  await compare(clean,live);
  assert.equal((await live.lookupNutrition("虚构星粒")).mode,"builtin");
  // A v1 reader must preserve the latest data, including a confirmed private portion.
  const isolated=join(dir,"nutrition.sqlite");
  execFileSync(python,["-c",[
    "from pathlib import Path",
    "import json,sys",
    "from backend.test_private_food import synthetic,pf",
    "p=Path(sys.argv[1])",
    "raw=p.with_suffix('.json')",
    "raw.write_text(json.dumps(synthetic('synthetic')),encoding='utf8')",
    "pf.import_file(raw,p,p.parent/'roundtrip.sqlite',synthetic=True)",
  ].join("\n"),isolated],{windowsHide:true});
  const end="2027-01-03", repo=live.repository;
  const beforeSwitch=(await repo.load()).records;
  const archived=await live.personalRepository.list();
  const summaries=()=>Promise.all([7,30].map(days=>repo.summary(end,days)));
  const prior=await summaries();
  await restart("roundtrip.sqlite",isolated);
  assert.equal((await repo.load()).privateNutrition,true);
  assert.deepEqual(await summaries(),prior);
  assert.deepEqual((await repo.load()).records,beforeSwitch);
  assert.deepEqual(await live.personalRepository.list(),archived);
  assert.ok((await repo.frequent(end)).every(item=>!item.catalogId));
  const ingredients=[];
  for(const [term,extra] of [
    ["虚构云翼尖",{leftovers:{state:"raw",bone:52,other:8}}],
    ["虚构星粒",{state:"cooked",method:"steamed",batch:{rawNet:100,cookedNet:250,waterOnly:true,source:"test",version:"1"}}],
  ]){
    const [{ref,skin,method,state}]=(await live.lookupNutrition(term)).candidates;
    const quantity={unit:"g",amount:200};
    const {preview}=await live.lookupNutrition(term,{ref,state,method,skin,quantity,...extra});
    assert.equal(preview.status,"ready");
    ingredients.push({...newFoodItem(preview.name),quantity,label:preview.label});
  }
  assert.deepEqual(ingredients.map(i=>i.label.personal.referenceQuantity.amount),[140,80]);
  const fresh={...newMealInput(end),name:"合成试验",items:ingredients};
  const added=await repo.create(fresh,"trial");
  const changed=await repo.update(added.id,{...fresh,name:"合成修改"},added.revision);
  const discarded=await repo.create(fresh,"discard");
  await repo.remove(discarded.id,discarded.revision);
  const latest=[...beforeSwitch,changed];
  await restart("roundtrip.sqlite",isolated);
  assert.deepEqual((await repo.load()).records,latest);
  const oldReader=legacy();
  await recover(oldReader,await live.backup.exportFile());
  await compare(oldReader,live);
  execFileSync(python,["-m","backend.maintenance",join(dir,"roundtrip.sqlite"),"freeze",join(dir,"latest.sqlite")],
    {windowsHide:true});
  await verifyFrozenCopy("roundtrip.sqlite","latest.sqlite",end);
  assert.ok(!(await repo.load()).privateNutrition);
  await compare(oldReader,live);
  await restart("fresh.sqlite");
  await recover(live,await oldReader.backup.exportFile());
  await compare(oldReader,live);
  console.log("Synthetic private switch: latest edit and deletion, v1 reader, rollback and import OK");
}finally{
  globalThis.fetch=fetchReal;
  if(server.exitCode===null){server.kill();await once(server,"exit")}
}
