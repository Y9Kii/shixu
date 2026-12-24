import { describe,it,expect } from "vitest";
import { newFoodItem, reviseFoodItem, type FoodItem } from "./food";
import { weighFood,estimateUpper,convertNet,type Weighing } from "./foodWeight";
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
const rice="usda:169756";
const batch={rawNet:100,cookedNet:250,catalogId:rice,method:"boiledSteamed",source:"同一锅实测",version:"test",waterOnly:true} as const;
const cooked:Weighing={state:"cooked",method:"boiledSteamed",skin:"notApplicable",batch};
describe("edible yield and conservative estimates",()=>{
  it("uses the same batch in either direction and preserves energy, including a yield below one",()=>{
    expect(convertNet(100,"raw","cooked",batch)).toBe(250);
    expect(convertNet(200,"cooked","raw",batch)).toBe(80);
    expect(convertNet(70,"cooked","raw",{...batch,cookedNet:70})).toBe(100);
    const portion=ready(item("米饭"),rice,cooked);
    expect(portion.reference?.weight).toMatchObject({yieldRatio:2.5,referenceGrams:80,edibleGrams:200});
    const direct=ready(item("大米",80),rice,{state:"raw",skin:"notApplicable",method:"raw"});
    expect(kcal(portion)).toBe(292);
    expect(kcal(direct)).toBe(kcal(portion));
    const reverse=ready(item("大米",80),"tfda:A0550601",{...cooked,state:"raw",skin:"unknown",
      batch:{...batch,catalogId:"tfda:A0550601"}});
    expect(reverse.quantity.amount).toBe(200);
    const cookedDirect=ready(item("米饭"),"tfda:A0550601",{...cooked,skin:"unknown"});
    expect(kcal(cookedDirect)).toBe(kcal(reverse));
    expect(cookedDirect.reference?.weight?.yieldRatio).toBeUndefined();
    expect(kcal(cookedDirect)).toBe(366);
  });
  it("rejects invalid batches and unsupported dimensions",()=>{
    for(const bad of [{rawNet:0},{cookedNet:-1},{rawNet:Infinity},{waterOnly:false},{source:""},
        {catalogId:wing},{method:"deepFried"}])
      expect(weighFood(item("米饭"),rice,{...cooked,batch:{...batch,...bad} as typeof batch}).status).toBe("pending");
    expect(weighFood(item("米饭"),rice,{...cooked,batch:undefined}).status).toBe("pending");
    expect(weighFood(item("米饭",200,"ml"),rice,cooked).status).toBe("pending");
    expect(weighFood(item("米饭",280),rice,cooked).status).toBe("pending");
    const unknown=calculateFoodItem(item("米饭")).nutrients;
    expect(unknown.energy.value).toBeNull();
    expect(unknown.fiber.value).toBeNull();
  });
  it("uses actual recipe ingredients and finished weight once, leaves label and overrides authoritative",()=>{
    const base=ready(item("大米",100),rice,{state:"raw",skin:"notApplicable",method:"raw"});
    const oil={...item("大豆油",10),id:"oil",reference:{catalogId:"usda:171411",preparationConfirmed:true,
      portionConfirmed:true,gramsPerUnit:null}};
    const dish={...item("油饭"),recipe:{ingredients:[base,oil],portion:{kind:"cookedWeight" as const,amount:130,total:260}}};
    expect(kcal(dish)).toBeCloseTo((365+88.4)/2);
    expect(weighFood(dish,rice,cooked).status).toBe("pending");
    const energy={...newFact("energy"),source:"label" as const,value:120};
    const labeled={...item("米饭"),label:{entryMode:"package" as const,basis:{kind:"per100g" as const},nutrients:{energy}}};
    expect(weighFood(labeled,rice,cooked).status).toBe("pending");
    expect(kcal(labeled)).toBe(240);
    expect(kcal({...labeled,manual:{energy:{...energy,value:11,source:"manual"}}})).toBe(11);
  });
  it("persists one high-energy row, not independent maxima",()=>{
    const ids=["tfda:A0500205","tfda:A0500103"];
    const opts:Weighing={state:"raw",method:"raw",skin:"unknown"};
    const result=estimateUpper(item("大米",100),ids,opts);
    if(result.status!=="ready") throw Error(result.reason);
    const {item:row}=result;
    expect(row.reference?.weight).toMatchObject({estimated:true,range:{energy:{min:353,max:357}}});
    const facts=calculateFoodItem(row).nutrients;
    expect(facts.energy.value).toBe(357);
    expect(facts.protein.value).toBe(6.1);
    expect(facts.energy.source).toBe("estimate");
    for(const other of [wing,"tfda:A0550601",ids[0],"missing"])
      expect(estimateUpper(item("大米",100),[ids[0],other],opts).status).toBe("pending");
    row.reference!.weight!.range!.energy.max=900;
    expect(()=>kcal(row)).toThrow();
  });
});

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
    const renamed=reviseFoodItem(draft,{name:"其他食材"},"重新核对");
    expect(renamed.reference).toBeNull();
    expect(renamed.history.at(-1)?.reference?.weight).toEqual(draft.reference?.weight);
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
