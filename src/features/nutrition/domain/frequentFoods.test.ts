import { describe,it,expect } from "vitest";
import { frequentFoods } from "./frequentFoods";
import { newFoodItem } from "./food";
import { newMealInput,newFact } from "./defaults";
import { copyMealForDate } from "./mealReuse";
import type { MealInput,MealRecord,MealType } from "./types";
import type { PersonalFoodTemplate } from "../data/PersonalFoodRepository";
import { weighFood } from "./foodWeight";

const end="2027-01-03";
function input(id="usda:173424",name="鸡蛋",amount=80):MealInput {
  return {...newMealInput(end),mealType:"breakfast",name:"早餐",items:[{...newFoodItem(name,"original"),
    quantity:{amount,unit:"g"},reference:{catalogId:id,preparationConfirmed:true,portionConfirmed:true,gramsPerUnit:null}}]};
}
function row(i:number,food=input(),date=end,mealType:MealType="breakfast"):MealRecord{
  return {id:String(i),revision:1,createdAt:date+"T10:00:00Z",updatedAt:date+"T11:00:00Z",
    input:{...copyMealForDate(food,date),mealType},consumed:food.nutrients};
}
function three(food:MealInput) { return [1,2,3].map(i=>row(i,food)); }
describe("confirmed meal frequency",()=>{
  it("uses each meal once, picks the latest tied portion and observes inclusive boundaries",()=>{
    const double=input();
    double.items!.push({...double.items![0],id:"second"});
    const records=[row(0,double,"2026-12-04"),row(1,double,"2026-12-05"),
      row(2,double,"2027-01-01"),row(3,input(),"2027-01-02"),row(4),row(5,input(),"2027-01-04"),
      row(6,input(),end,"dinner")];
    expect(frequentFoods(records,[],end)).toMatchObject([{count:4,lastDate:end,portion:{amount:80,unit:"g"},example:{id:"4"}}]);
    records.pop();records.splice(3,2);
    expect(frequentFoods(records,[],end)).toEqual([]);
  });
  it("orders the top five independently per meal, then by recency and stable ID",()=>{
    const ids=["usda:170457","usda:171411","usda:171413","usda:171688","usda:171474","usda:171287"];
    const rows=ids.flatMap((id,n)=>[0,1,2].map(i=>row(n*10+i,input(id,"合成"+id),n===3?end:"2027-01-01")));
    rows.push(row(100,input(ids[5],"合成"+ids[5]),"2026-12-31"));
    rows.push(...three(input()).map(r=>({...r,id:"other"+r.id,input:{...r.input,mealType:"snack" as const}})));
    const list=frequentFoods(rows,[],end);
    expect(list.filter(s=>s.mealType==="breakfast").map(s=>s.catalogId)).toEqual([ids[5],ids[3],ids[0],ids[1],ids[2]]);
    expect(list.filter(s=>s.mealType==="snack")).toHaveLength(1);
  });
  it("does not pool incompatible conditions, cuts, preparations, units or anonymous input",()=>{
    const base=three(input()).slice(0,2);
    for(const variant of [input("usda:171287"),input("tfda:I0406102","二节翅"),input("usda:173424","不同规格")])
      expect(frequentFoods([...base,row(4,variant)],[],end)).toEqual([]);
    const changed=input();
    changed.items![0].quantity.unit="piece";
    changed.items![0].reference!.gramsPerUnit=50;
    expect(frequentFoods([...base,row(4,changed)],[],end)).toEqual([]);
    changed.items![0].reference=null;
    expect(frequentFoods(three(changed),[],end)).toEqual([]);
    const weighted=(basis:"gross"|"edible")=>{
      const meal=input("srlegacy:05100","鸡翅",200);
      const measured=weighFood(meal.items![0],"srlegacy:05100",{basis,state:"raw",skin:"withSkin",method:"raw"});
      if(measured.status!=="ready") throw Error();
      meal.items=[measured.item];
      return meal;
    };
    expect(frequentFoods([row(1,weighted("edible")),row(2,weighted("gross")),row(3,weighted("gross"))],[],end)).toEqual([]);
  });
  it("matches an unambiguous template without losing label size or accepting brand substitutions",()=>{
    const pkg=input("usda:173424","品牌甲 低脂");
    pkg.items![0].reference=null;
    pkg.items![0].label={entryMode:"package",basis:{kind:"per100g"},packageSize:{amount:250,unit:"g"},
      nutrients:{energy:{...newFact("energy"),source:"label",value:49}}};
    const t:PersonalFoodTemplate={id:"stable",name:"常吃甲",input:pkg,revision:1,createdAt:end,updatedAt:end};
    const rows=three(pkg);
    rows[0].input.items![0].quantity.amount=10;
    expect(frequentFoods(rows,[t],end)).toMatchObject([{templateId:"stable",basis:"per100g",portion:{amount:80}}]);
    expect(frequentFoods(rows,[t,{...t,id:"other"}],end)).toEqual([]);
    const item=rows[1].input.items![0];
    item.name="品牌乙 低脂";
    expect(frequentFoods(rows,[t],end)).toEqual([]);
    item.name=pkg.items![0].name;
    item.label!.packageSize!.amount=500;
    expect(frequentFoods(rows,[t],end)).toEqual([]);
    const manual={...newMealInput(end),name:"我的手填",basis:{kind:"per100g" as const,amount:75}};
    manual.nutrients.energy={...newFact("energy"),source:"manual",value:75};
    expect(frequentFoods(three(manual),[{...t,input:manual}],end)).toMatchObject([{templateId:"stable",portion:{amount:75,unit:"g"}}]);
  });
});
