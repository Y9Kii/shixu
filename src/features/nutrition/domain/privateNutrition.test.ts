import { coverageDetails, factNote } from "./nutrientCoverage";
import { calculateFoodItem, calculateFoodMeal } from "./foodCalculation";
import { summarizeWindow } from "./mealWindow";
import { normalizeIntake } from "./normalizeIntake";
import { newFact } from "./defaults";
import { dishReviewState } from "../components/DishCookbook";
import { itemDraft } from "../components/foodEditorDraft";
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

it("keeps frozen traces independent from unknowns, overrides and explicit zero", () => {
  const portion = synthetic();
  const unknown = newFoodItem("虚构未收录");
  unknown.quantity.amount = 5;
  const items = [portion, unknown];
  const preview = calculateFoodMeal(items);
  expect(preview.fat).toMatchObject({value:0, coverage:"partial"});
  expect(factNote(preview.fat)).toBe("已知小计 · 含估算");
  expect(preview.fiber.value).toBeNull();
  expect(coverageDetails({items},"fiber")).toEqual({traces:1,missing:1});
  unknown.manual.fiber = {...newFact("fiber"),value:2,source:"manual"};
  const dish = newFoodItem("虚构组合");
  dish.recipe = {portion:{kind:"fraction",amount:1,total:2},ingredients:items};
  const input = {...newMealInput("2026-12-24"),name:"测试",items:[dish]};
  const consumed = normalizeIntake(input);
  const record = {input,consumed,id:"r",createdAt:"",updatedAt:"",revision:1};
  const before = JSON.stringify(record);
  const range = summarizeWindow([record],{dailyEnergyTarget:null},input.date,7);
  expect(range.totals.fiber).toMatchObject({knownTotal:1,traces:1,average:null,completeDays:0});
  expect(factNote(consumed.fiber,1)).toBe("已知小计 · 另含微量");
  expect(JSON.stringify(record)).toBe(before);
  input.nutrients.fiber = {...newFact("fiber"), value:3,source:"manual"};
  expect(coverageDetails(input,"fiber").traces).toBe(0);
  dish.manual.fiber = {...newFact("fiber"), value:0,source:"manual"};
  expect(coverageDetails({items:[dish]},"fiber").traces).toBe(0);
});

it("keeps fiber-only ingredients in the dish preview without making missing data a task", () => {
  const item = newFoodItem("虚构原料");
  item.quantity.amount = 10;
  item.manual.fiber = {...newFact("fiber"),value:3,source:"manual"};
  const dish = newFoodItem("虚构组合");
  dish.recipe = {portion:{kind:"fraction",amount:1,total:1},ingredients:[item]};
  const review = dishReviewState(itemDraft(dish),0);
  expect(review.issues).toEqual([]);
  expect(review.nutrients.energy.value).toBeNull();
  expect(review.nutrients.fiber.value).toBe(3);
  expect(review.nutrients).toEqual(calculateFoodItem(dish).nutrients);
});

it("replaces a single estimate without double counting or obscuring unknowns", () => {
  const items = [30,4,3,null].map((value,index) => {
    const item = newFoodItem("虚构"+index);
    item.quantity.amount = 100;
    if (value !== null) item.manual.protein = {...newFact("protein"),value,source:"manual"};
    return item;
  });
  const result = () => calculateFoodMeal(items).protein;
  expect(result()).toMatchObject({value:37, coverage:"partial"});
  expect(coverageDetails({items},"protein").missing).toBe(1);
  items[3].label = {basis:{kind:"consumed"},nutrients:{protein:{...newFact("protein"),source:"estimate",value:4}}};
  expect(result()).toMatchObject({value:41,coverage:"complete",source:"estimate"});
  items[3].label.nutrients.protein = {...newFact("protein"),source:"label",value:5};
  expect(result()).toMatchObject({value:42,coverage:"complete",source:"manual"});
});
