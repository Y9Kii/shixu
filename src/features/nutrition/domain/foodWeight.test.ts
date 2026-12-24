import { describe,it,expect } from "vitest";
import { newFoodItem, type FoodItem } from "./food";
import { weighFood,type Weighing } from "./foodWeight";
import { calculateFoodItem,calculateFoodMeal } from "./foodCalculation";
import { buildLocalFoodMatchPresentation } from "./localFoodMatchPresentation";
import { parseFoodText } from "./foodParser";
import { newFact } from "./defaults";

const raw: Weighing={state:"raw",skin:"withSkin",method:"raw"};
const wing="srlegacy:05100";
const ratio={...raw,catalogId:wing,value:0.7,source:"合成本批称重",version:"test-1"} as const;
function item(name:string, amount=200,unit:FoodItem["quantity"]["unit"]="g"):FoodItem {
  return {...newFoodItem(name,"test"),quantity:{unit,amount}};
}
function ready(food:FoodItem,id:string,input:Weighing){
  const result=weighFood(food,id,input);
  if(result.status!=="ready") throw Error(result.reason);
  return result.item;
}
const kcal=(food:FoodItem)=>calculateFoodItem(food).nutrients.energy.value;
describe("same-basis bone-in weights",()=>{
  it("uses a single edible weight across preview, recipe and snapshot",()=>{
    const draft=ready(item("鸡翅"),wing,{...raw,ratio});
    const net=ready(item("去骨鸡翅",140),wing,{...raw,ratio});
    expect(kcal(draft)).toBeCloseTo(191*1.4);
    expect(kcal(draft)).toBe(kcal(net));
    expect(draft.reference?.weight?.original.amount).toBe(200);
    expect(net.reference?.weight?.method).toBe("net");
    const view=buildLocalFoodMatchPresentation(draft,[]);
    expect(view.status==="ready" && view.range.energy.min).toBe(kcal(draft));
    const dish={...item("配方"),recipe:{ingredients:[draft],portion:{kind:"fraction" as const,amount:1,total:2}}};
    expect(kcal(dish)).toBe(kcal(draft)!/2);
    expect(calculateFoodMeal([draft]).energy.value).toBe(kcal(draft));
    const altered=structuredClone(draft);
    altered.reference!.weight!.input.ratio!.value=0.6;
    expect(()=>kcal(altered)).toThrow();
  });
  it("gives measured edible mass priority, otherwise uses matching actual waste before ratios",()=>{
    const leftovers={bone:50,other:5,state:"raw" as const};
    expect(ready(item("鸡翅"),wing,{...raw,ratio,leftovers,edibleGrams:123.75}).quantity.amount).toBe(123.75);
    expect(ready(item("鸡翅"),wing,{...raw,ratio,leftovers}).quantity.amount).toBe(145);
    expect(ready(item("鸡翅"),wing,raw).quantity.amount).toBe(124);
    expect(ready(item("鸡翅",4,"piece"),wing,{...raw,ediblePerPiece:35,ratio}).quantity.amount).toBe(140);
    expect(ready(item("水煮鸡蛋",2,"piece"),"usda:173424",{state:"cooked",method:"boiledSteamed",skin:"notApplicable"}).quantity.amount).toBe(100);
    expect(ready(item("鸡腿"),"tfda:I0404501",{...raw,skin:"skinless",leftovers}).quantity.amount).toBe(145);
    expect(ready(item("猪小排"),"tfda:I0304301",{...raw,skin:"unknown",leftovers}).quantity.amount).toBe(145);
  });
  it("does not apply the generic ratio to a cut, incompatible skin, recipe or method",()=>{
    for (const name of ["鸡翅中","鸡翅根","鸡翅尖","二节翅","鸡整翅","去皮鸡翅","熟鸡翅","鸡翅饭"])
      expect(weighFood(item(name),wing,raw).status).toBe("pending");
    for (const name of ["鸡翅","鸡腿","排骨","中翅","鸡翅中","鸡整翅","二节翅","带骨鸡翅"]) {
      const row=parseFoodText(name+"200g").items[0];
      expect(kcal(row)).toBeNull();
      expect(buildLocalFoodMatchPresentation(row,[]).status).not.toBe("ready");
    }
    for (const value of [-1,0,1.01,NaN,Infinity])
      expect(weighFood(item("鸡翅"),wing,{...raw,ratio:{...ratio,value}}).status).toBe("pending");
    expect(weighFood(item("鸡整翅"),"tfda:I0406203",{...raw,ratio}).status).toBe("pending");
    expect(weighFood(item("鸡整翅"),"tfda:I0406203",raw).status).toBe("pending");
    expect(weighFood(item("鸡翅"),wing,{...raw,leftovers:{bone:20,other:0,state:"cooked"}}).status).toBe("pending");
    expect(weighFood(item("鸡腿"),"tfda:I0404501",raw).status).toBe("pending");
    expect(weighFood(item("鸡翅",2,"piece"),wing,raw).status).toBe("pending");
    expect(weighFood(item("鸡翅",200,"ml"),wing,raw).status).toBe("pending");
  });
  it("retains pre-migration interpretation and protects manual intake",()=>{
    const old={...item("鸡翅"),reference:{catalogId:wing,preparationConfirmed:true,portionConfirmed:true,gramsPerUnit:null}};
    expect(kcal(old)).toBe(382);
    const draft=ready({...item("鸡翅"),manual:{energy:{...newFact("energy"),source:"manual",value:123}}},wing,raw);
    expect(kcal(draft)).toBe(123);
  });
});
