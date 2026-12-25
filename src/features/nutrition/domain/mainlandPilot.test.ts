import {describe,expect,it} from "vitest";
import {createLocalNames,pilot,pilotNames} from "./mainlandPilot";
import {collectNotices,previewSample,subtotal,type Sample} from "./mainlandEvidence";
import {newFoodItem} from "./food";
import {newMealInput} from "./defaults";
import {identifyFood} from "./foodIdentity";
import {convertNet} from "./foodWeight";
import {prepareReuse} from "./mainlandReuse";

function device(){
  const data=new Map<string,string>();
  return {getItem:(k:string)=>data.get(k)??null,setItem:(k:string,v:string)=>{data.set(k,v)}};
}
describe("isolated mainland acceptance vocabulary (no admitted values)",()=>{
  it("keeps the original phrase, matches complete words and separates ambiguous gourds",()=>{
    const names=createLocalNames(device());
    for(const word of ["西葫芦","绿栉瓜","綠櫛瓜","云南小瓜","角瓜","zucchini","COURGETTE","  Ｚｕｃｃｈｉｎｉ  "]){
      const input=word+" 200g";
      expect(names.lookup(input)).toMatchObject({input,quantity:{amount:200,unit:"g"},preferred:"cn:zucchini",reference:null});
    }
    expect(pilotNames("葫")).toEqual([]);
    expect(pilotNames("栉瓜")).toEqual([]);
    for(const [name,other] of [["绿节瓜 200g","cn:fuzzy-melon"],["绿葫芦","cn:bottle-gourd"]]){
      const r=names.lookup(name);
      expect(r.candidates.map(c=>c.id)).toEqual(["cn:zucchini",other]);
      expect(r.preferred).toBeNull();
    }
    expect(pilotNames("毛瓜")).toEqual(["cn:fuzzy-melon"]);
    expect(pilotNames("节瓜")).toEqual(["cn:fuzzy-melon"]);
    expect(pilotNames("葫芦瓜")).toEqual(["cn:bottle-gourd"]);
    expect(pilotNames("土豆")).toEqual(["cn:potato"]);
    expect(pilotNames("花生仁")).toEqual(["cn:peanut"]);
  });
  it("persists only on the chosen device, reverses and protects bad input",()=>{
    const local=device(),names=createLocalNames(local);
    names.change("绿葫芦","cn:zucchini");
    expect(createLocalNames(local).lookup("COURGETTE").candidates[0].personal).toEqual(["绿葫芦"]);
    expect(names.lookup("绿葫芦").preferred).toBe("cn:zucchini");
    expect(createLocalNames(device()).lookup("绿葫芦").preferred).toBeNull();
    expect(()=>names.change("绿葫芦","invalid-source")).toThrow();
    names.change("绿葫芦",null);
    expect(names.lookup("绿葫芦").preferred).toBeNull();
    expect(names.lookup("zucchini").candidates[0].personal).toEqual([]);
    expect(()=>createLocalNames({getItem:()=>"invalid",setItem:()=>{throw Error("write")}}).change("a",null)).toThrow(SyntaxError);
  });
  it("keeps independent identities, cut and preparation constraints",()=>{
    const names=createLocalNames(device());
    expect(new Set(pilot.map(r=>r.id)).size).toBe(pilot.length);
    for(const r of pilot) expect(pilotNames(r.name)).toEqual([r.id]);
    expect(pilotNames("鸡翅中")).toEqual(pilotNames("鸡中翅"));
    expect(pilotNames("二节翅")).toEqual(["cn:two-wing"]);
    const r=names.lookup("鸡翅");
    expect(r.preferred).toBeNull();
    expect(r.candidates[0].children).toEqual(["cn:whole-wing","cn:wing-root","cn:mid-wing","cn:wing-tip","cn:two-wing"]);
    expect(pilotNames("生菜")).toEqual(["cn:lettuce"]);
    expect(identifyFood("去骨去皮水煮鸡翅中")).toMatchObject({edible:true,skinless:true,cooked:true,method:"boiledSteamed"});
    for(const item of ["鸡翅","鸡整翅","鸡腿"])expect(names.lookup(item).candidates[0].basis).toBe("gross");
  });
  it("preserves historical templates and never copies a catalog reference into a new candidate",()=>{
    const item=newFoodItem("带骨鸡翅"); item.quantity.amount=200;
    const catalogId="srlegacy:"+"00000";
    item.reference={catalogId,catalogSnapshot:"test",preparationConfirmed:true,portionConfirmed:true,gramsPerUnit:null,
      weight:{version:1,name:item.name,original:{unit:"g",amount:200},input:{method:"raw",state:"raw",skin:"withSkin",
        leftovers:{bone:52,other:8,state:"raw"}},basis:"gross",method:"difference",edibleGrams:140,referenceGrams:140,estimated:false}};
    item.quantity.amount=140;
    const ready={item};
    const pkg=newFoodItem("本人包装");
    pkg.quantity.amount=50;
    pkg.label={entryMode:"package",basis:{kind:"per100g"},nutrients:{energy:{...newMealInput("").nutrients.energy,value:12,source:"label"}}};
    const input={...newMealInput("2026-12-01"),name:"测试菜",items:[ready.item,pkg]};
    const before=structuredClone(input);
    const {draft,pending}=prepareReuse(input,"2026-12-02",createLocalNames(device()));
    expect(input).toEqual(before);
    expect(ready.item.quantity.amount).toBe(140);
    expect(draft.items![0]).toMatchObject({quantity:{amount:200,unit:"g"},reference:null});
    expect(draft.items![1].label).toEqual(pkg.label);
    expect(pending).toHaveLength(1);
    expect(pending[0].matches.candidates[0].id).toBe("cn:wing");
    const nested=newFoodItem("餐盘");
    nested.recipe={ingredients:[ready.item],portion:{kind:"fraction",amount:1,total:2}};
    const reused=prepareReuse({...input,items:[nested]},"2026-12-03",createLocalNames(device()));
    expect(reused.draft.items![0].recipe?.ingredients[0].reference).toBeNull();
    expect(nested.recipe.ingredients[0].reference?.catalogId).toBe(catalogId);
    const batch={catalogId:"trial",rawNet:100,cookedNet:250,waterOnly:true as const,version:"test",source:"trial",method:"water"};
    expect(convertNet(200,"cooked","raw",batch)).toBe(80);
    expect(convertNet(200,"cooked","cooked",batch)).toBe(200);
  });
});
const example:Sample={code:"001",source:"合成",version:"test",conditions:"测试原料",basis:"per100g",energyUnit:"kJ",
  values:{energy:80,protein:1,fat:0,carbs:2,fiber:"trace",sodium:12}};
describe("synthetic evidence only",()=>{
  it("scales one energy, distinguishes trace, zero, sodium and gaps",()=>{
    const q={amount:200,unit:"g" as const};
    const r=previewSample(example,q)!;
    expect(r.values.energy).toBeCloseTo(160/4.184,10);
    expect(r.values).toMatchObject({protein:2,fat:0,carbs:4,fiber:"trace",sodium:24});
    const partial=previewSample({...example,values:{...example.values,energy:null,fiber:null,sodium:null}},q)!;
    expect(partial.values.energy).toBeNull();
    expect(subtotal([r,partial],"sodium")).toEqual({knownTotal:24,traces:0,missing:1,complete:false});
    expect(subtotal([r,partial],"fiber")).toEqual({knownTotal:null,traces:1,missing:1,complete:false});
    expect(subtotal([r,partial],"fat")).toEqual({knownTotal:0,traces:0,missing:0,complete:true});
    expect(()=>previewSample({...example,version:""},q)).toThrow();
    expect(()=>previewSample({...example,values:{...example.values,sodium:-1}},q)).toThrow();
  });
  it("requires compatible dimensions for liquids and servings",()=>{
    expect(previewSample(example,{unit:"g",amount:-1})).toBeNull();
    expect(previewSample(example,{unit:"ml",amount:200})).toBeNull();
    expect(previewSample({...example,basis:"per100ml"},{unit:"g",amount:200})).toBeNull();
    expect(previewSample({...example,basis:"per100ml"},{unit:"ml",amount:50})?.values.sodium).toBe(6);
    expect(previewSample({...example,basis:"perServing"},{unit:"serving",amount:3})?.values.protein).toBe(3);
  });
  it("keeps distinct ingredient evidence, possible traces and unknowns, with no transfer across versions",()=>{
    const dish=newFoodItem("西葫芦炒蛋");
    dish.recipe={portion:{kind:"fraction",amount:1,total:1},ingredients:["西葫芦","鸡蛋","调味包","自制酱"].map(n=>newFoodItem(n,n))};
    const collect=(version:string)=>collectNotices([dish],item=>{
      const evidence={source:"合成",version:"1",conditions:"单一原料",code:"egg"};
      if(item.id==="鸡蛋")return {code:"egg",version:"1",notices:[{...evidence,status:"contains",category:"蛋"}]};
      if(item.id==="调味包")return {code:"p",version,notices:[{...evidence,code:"p",conditions:"该包装",status:"possible",category:"大豆"}]};
    });
    expect(collect("1").map(r=>[r.itemId,r.notice?.status,r.notice?.category])).toEqual([
      ["西葫芦",undefined,undefined],["鸡蛋","contains","蛋"],["调味包","possible","大豆"],["自制酱",undefined,undefined]]);
    expect(collect("2").find(r=>r.itemId==="调味包")?.notice).toBeNull();
    expect(collectNotices([newFoodItem("花生味")],()=>undefined)[0].notice).toBeNull();
  });
});
