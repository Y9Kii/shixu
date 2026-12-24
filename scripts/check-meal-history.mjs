// Imported after the TS resolver in check-migration.mjs. Never use a live instance.
import assert from "node:assert/strict";
import {weighFood} from "../src/features/nutrition/domain/foodWeight.ts";
import {newFoodItem} from "../src/features/nutrition/domain/food.ts";
import {newMealInput} from "../src/features/nutrition/domain/defaults.ts";
import {calculateFoodItem} from "../src/features/nutrition/domain/foodCalculation.ts";
import {copyMealForDate} from "../src/features/nutrition/domain/mealReuse.ts";

export async function checkHistory({live,restart,writes,legacy,recover,compare,freeze}) {
  const end="2027-01-03", repository=live.repository;
  function weigh(name,amount,id,measurement) {
    const item=newFoodItem(name);
    item.rawText=name+amount+"g";
    item.quantity.amount=amount;
    const result=weighFood(item,id,measurement);
    assert.equal(result.status,"ready");
    return result.item;
  }
  const wing=weigh("带骨鸡翅",200,"srlegacy:05100",{state:"raw",skin:"withSkin",method:"raw",
    leftovers:{state:"raw",bone:52,other:8}});
  const rice=weigh("米饭",200,"usda:169756",{state:"cooked",method:"boiledSteamed",skin:"notApplicable",
    batch:{rawNet:100,cookedNet:250,catalogId:"usda:169756",method:"boiledSteamed",source:"合成实测",version:"test",waterOnly:true}});
  const input={...newMealInput(end),mealType:"breakfast",name:"合成早餐",items:[wing,rice]};
  const energy=calculateFoodItem(wing).nutrients.energy.value+calculateFoodItem(rice).nutrients.energy.value;
  assert.ok(Math.abs(energy-(191*1.4+292))<1e-8);
  const a=await repository.create(input,"test-1");
  assert.equal(a.consumed.energy.value,energy);
  await repository.create(copyMealForDate(input,"2027-01-01"),"test-2");
  const third=copyMealForDate(input,"2026-12-30");
  const c=await repository.create(third,"test-3");
  assert.deepEqual(await repository.create(third,"test-3"),c);
  await restart("history.sqlite");
  assert.equal((await repository.loadRange("2026-12-30",end)).records.length,3);
  assert.deepEqual((await repository.loadDay(end)).records,[a]);
  const week=await repository.summary(end,7);
  assert.equal(week.totals.energy.knownTotal,3*energy);
  assert.equal(week.totals.energy.completeDays,3);
  assert.equal((await repository.summary(end,30)).totals.protein.hasEstimate,true);
  const before=writes();
  const candidates=await repository.frequent(end);
  assert.equal(candidates.length,2);
  const picked=candidates.find(r=>r.catalogId==="srlegacy:05100");
  assert.equal(picked.reference.code,"05100");
  assert.equal(picked.reference.cut,"wing");
  assert.equal(picked.portion.amount,200);
  assert.equal(picked.count,3);
  assert.equal(picked.lastDate,end);
  const draft=await repository.draftFor(picked,end);
  assert.notEqual(draft.items[0].id,wing.id);
  draft.items[0]=weigh("带骨鸡翅",175,"srlegacy:05100",{state:"raw",skin:"withSkin",method:"raw",edibleGrams:115});
  assert.equal(writes(),before);
  assert.deepEqual((await repository.loadDay(end)).records,[a]);
  assert.deepEqual(await live.personalRepository.list(),[]);
  await repository.remove(c.id,c.revision);
  assert.deepEqual(await repository.frequent(end),[]);
  const confirmed=await repository.create(draft,"test-4");
  assert.equal((await repository.create(draft,"test-4")).id,confirmed.id);
  assert.equal((await repository.load()).records.length,3);
  assert.equal((await repository.frequent(end))[0].count,3);
  const out=await repository.update(a.id,{...a.input,date:"2026-12-04"},a.revision);
  assert.deepEqual(await repository.frequent(end),[]);
  await assert.rejects(repository.draftFor(picked,end),/变更/);
  const edited=await repository.update(out.id,draft,out.revision);
  assert.equal(edited.revision,3);
  assert.equal((await repository.frequent(end)).find(x=>x.catalogId===picked.catalogId).portion.amount,175);
  const corrupted=structuredClone(draft);
  corrupted.items[0].reference.weight.edibleGrams=999;
  await assert.rejects(repository.create(corrupted,"invalid"));
  assert.equal((await repository.load()).records.length,3);

  const pkg=newFoodItem("测试品牌 250ml");
  pkg.quantity={amount:0.5,unit:"package"};
  pkg.label={entryMode:"package",basis:{kind:"per100ml"},packageSize:{amount:250,unit:"ml"},
    nutrients:{energy:{...newMealInput(end).nutrients.energy,source:"label",value:37}}};
  const packaged={...newMealInput(end),name:"包装样例",items:[pkg]};
  const template=await live.personalRepository.create("合成包装",packaged);
  for (const day of ["2026-12-29","2027-01-01",end])
    await repository.create(copyMealForDate(template.input,day),"pkg-"+day);
  const choice=(await repository.frequent(end)).find(x=>x.templateId===template.id);
  assert.equal(choice.portion.amount,0.5);
  const again=await repository.draftFor(choice,end);
  assert.deepEqual(again.items[0].quantity,pkg.quantity);
  assert.deepEqual(again.items[0].label,pkg.label);
  assert.deepEqual(await live.personalRepository.list(),[template]);
  freeze("history.sqlite");
  const text=await live.backup.exportFile();
  const clean=legacy();
  await recover(clean,text);
  await compare(clean,live);
  await restart("roundtrip.sqlite");
  await recover(live,await clean.backup.exportFile());
  const after=writes();
  await recover(live,text);
  assert.equal(writes(),after);
  await compare(clean,live);
  assert.equal((await repository.frequent(end)).length,3);
  console.log("Bone + rice: confirm, retry, restart, indexed range, summaries, joined suggestions, draft, change, delete, rollback OK");
}
