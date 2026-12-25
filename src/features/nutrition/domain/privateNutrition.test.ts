import {afterEach,expect,it,vi} from "vitest";
import {resolvePersonalItems} from "../data/apiRepository";
import {newFoodItem,reviseFoodItem} from "./food";
import {newMealInput} from "./defaults";
import {collectPersonalNotices} from "./mainlandEvidence";
import {privatePreview,validPersonalPortion} from "./privateNutrition";
import {matchLocalFood} from "./foodMatcher";
import {copyMealForDate} from "./mealReuse";
import {setPersonalNutrition} from "./nutritionMode";

function synthetic(batch=false){
  const attributes={state:"raw" as const,skin:"notApplicable",method:"raw"};
  const name=batch?"虚构星粒":"虚构云翼尖";
  const quantity={unit:"g" as const,amount:200};
  const preview=privatePreview({
    mode:"synthetic",credit:"synthetic",info:{name,basis:batch?"edible":"shellOn",food:"cn:test-example",parent:null},
    ref:{...attributes,id:"cn:test-preview",notices:batch?[]:[{category:"蛋",source:"synthetic",status:"contains"}],
      sample:{basis:"per100g",energyUnit:"kJ",code:"000",source:"test",version:"1",conditions:"test",
        values:{energy:80,protein:2,fat:0,carbs:2,fiber:"trace",sodium:12}}},
    request:{term:name,selection:{...attributes,quantity,ref:"cn:test-preview",...(batch?
      {state:"cooked",method:"steamed",batch:{rawNet:100,cookedNet:250,waterOnly:true,source:"test",version:"1"}}:
      {edibleGrams:150})}}
  });
  if(preview.status!=="ready")throw Error("synthetic portion");
  return {...newFoodItem(name),quantity,label:preview.label};
}
afterEach(()=>{setPersonalNutrition(false);vi.unstubAllGlobals()});
it("checks frozen portions, preserves evidence in history and clears stale totals",()=>{
  const egg=synthetic();
  expect(validPersonalPortion(egg)).toBe(true);
  expect(validPersonalPortion({...egg,quantity:{amount:201,unit:"g"}})).toBe(false);
  const revised=reviseFoodItem(egg,{quantity:{unit:"g",amount:220}},"重称");
  expect(revised.label).toBeNull();
  expect(revised.history[0].label).toEqual(egg.label);
  const dish=newFoodItem("配方");
  dish.recipe={portion:{kind:"fraction",amount:1,total:1},ingredients:[egg,newFoodItem("自制酱")]};
  expect(collectPersonalNotices([dish]).map(r=>r.notice?.category)).toEqual(["蛋",undefined]);
});
it("does not copy a previous batch, edible weight or fall back on a miss",async()=>{
  const previous=[synthetic(),synthetic(true)];
  const old={...newMealInput("2026-12-24"),name:"测试",items:previous};
  const fetch=vi.fn();
  vi.stubGlobal("fetch",fetch);
  setPersonalNutrition(true);
  const copy=copyMealForDate(old,"2026-12-25");
  await resolvePersonalItems(copy.items!,window.localStorage,previous);
  expect(fetch).not.toHaveBeenCalled();
  expect(copy.items!.map(i=>i.label)).toEqual([null,null]);
  expect(previous[1].label.personal?.referenceQuantity.amount).toBe(80);
  expect(matchLocalFood("鸡蛋").candidates).toEqual([]);
  setPersonalNutrition(false);
  expect(copyMealForDate(old,"2026-12-25").items!.map(i=>i.label)).toEqual([null,null]);
  expect(matchLocalFood("鸡蛋").candidates).toEqual([]);
});
