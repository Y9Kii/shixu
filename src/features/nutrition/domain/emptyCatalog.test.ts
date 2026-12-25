import {afterEach,expect,it,vi} from "vitest";
import {foodCatalog,findFoodCandidates} from "./foodCatalog";
import {parseFoodText} from "./foodParser";
import {calculateFoodItem} from "./foodCalculation";
import {recipeTemplate} from "./recipeTemplates";
import {matchLocalFood} from "./foodMatcher";
import {setPersonalNutrition} from "./nutritionMode";
import {completeIngredientReference} from "./ingredientNutritionReference";
import {resolvePersonalItems} from "../data/apiRepository";

afterEach(()=>{setPersonalNutrition(false);vi.unstubAllGlobals()});
it.each(["水煮鸡蛋","米饭","鸡翅","红薯","生姜","酱油","可乐","西葫芦","虚构星粒","虚构云翼尖"])(
  "never assigns a bundled sample to %s", name=>{
    expect(foodCatalog).toEqual([]);
    expect(findFoodCandidates(name)).toEqual([]);
    expect(matchLocalFood(name).candidates).toEqual([]);
    const [item]=parseFoodText(name+" 100g").items;
    expect(item.reference).toBeNull();
    expect(item.label).toBeNull();
    expect(calculateFoodItem(completeIngredientReference(item)).nutrients.energy.value).toBeNull();
  });
it("retains recipe identity and quantities without assigning reference values",()=>{
  const dish=recipeTemplate("番茄炒蛋","番茄100g，鸡蛋50g");
  expect(dish?.ingredients.slice(0,2).map(i=>i.quantity.amount)).toEqual([100,50]);
  expect(dish?.ingredients.every(i=>!i.reference && !i.label)).toBe(true);
});
it("never auto-fills a normal draft from a synthetic database",async()=>{
  setPersonalNutrition(true);
  const fetch=vi.fn(async()=>new Response(JSON.stringify({mode:"synthetic",candidates:[
    {ref:"cn:test-r0",state:"raw",skin:"notApplicable",basis:"edible",method:"raw"}
  ]}),{headers:{"Content-Type":"application/json"}}));
  vi.stubGlobal("fetch",fetch);
  const {items}=parseFoodText("虚构星粒 100g");
  await resolvePersonalItems(items,window.localStorage);
  expect(fetch).toHaveBeenCalledOnce();
  expect(items[0].label).toBeNull();
});
