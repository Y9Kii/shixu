import { FoodMealEditor } from "./FoodMealEditor";
import { newMealInput } from "../domain/defaults";
import {afterEach, expect, it, vi} from "vitest";
import {fireEvent, render, screen} from "@testing-library/react";
import {useState} from "react";
import {newFoodItem} from "../domain/food";
import {calculateFoodMeal} from "../domain/foodCalculation";
import {setPersonalNutrition} from "../domain/nutritionMode";
import {privatePreview, type Candidate, type Selection} from "../domain/privateNutrition";
import {buildItem, itemDraft, patchItemDraft} from "./foodEditorDraft";
import {PersonalReference} from "./PersonalReference";

const quantity={unit:"g" as const,amount:200};
const info={food:"cn:test-tip",name:"虚构云翼尖",parent:"cn:test-wing",basis:"gross",
  ref:"cn:test-r",method:"raw",state:"raw",skin:"withSkin",conditions:"合成核对",unit:"per100g"} satisfies Candidate;
const candidates=[info,{...info,food:"cn:test-two",name:"虚构双翼",ref:"cn:test-other"}];

function mockLookup() {
  const mock=vi.fn(async (_url:string, init:RequestInit)=>{
    const request=JSON.parse(String(init.body)) as {term:string;selection?:Selection};
    const preview=request.selection ? privatePreview({
      request:{term:request.term,selection:request.selection},mode:"synthetic",info,credit:"测试",
      ref:{id:info.ref,method:info.method,state:"raw",skin:info.skin,notices:[],
        sample:{conditions:info.conditions,basis:"per100g",energyUnit:"kJ",code:"000",version:"test",source:"虚构",
          values:{energy:80,protein:2,fat:0,carbs:null,fiber:"trace",sodium:10}}}
    }):undefined;
    return new Response(JSON.stringify({mode:"synthetic",ambiguous:true,candidates,preview}),
      {headers:{"Content-Type":"application/json"}});
  });
  vi.stubGlobal("fetch",mock);
  return mock;
}

function Row(){
  const [row,setRow]=useState(()=>itemDraft({...newFoodItem("虚构双名"),quantity}));
  const built=buildItem(row,0);
  return <>
    <PersonalReference row={row} change={patch=>setRow(patchItemDraft(row,patch))}/>
    <button onClick={()=>setRow(patchItemDraft(row,{amount:"100"}))}>改量</button>
    <output data-testid="saved">{JSON.stringify(built)}</output>
  </>;
}

afterEach(()=>{setPersonalNutrition(false);vi.unstubAllGlobals()});

// One generic reference and two labels for the same food. Only the raw label
// can use a water-only cooked-to-raw measurement.
function grainLookup(withCookedSample=false) {
  setPersonalNutrition(true);
  const raw={state:"raw" as const,method:"raw",skin:"notApplicable"};
  const sample={basis:"per100g" as const,energyUnit:"kcal" as const,source:"虚构",version:"1",
    code:"G",conditions:"测试",values:{energy:100,protein:5,fat:0,carbs:10,fiber:null,sodium:0}};
  const base={...raw,id:"cn:test-grain",sample,notices:[]};
  const product={brand:"虚构",title:"虚构星粒原品",pack:"试验装",formula:"cn:test-f"};
  const label={...base,id:"cn:test-product",product,
    sample:{...sample,code:"P",values:{...sample.values,energy:150}}};
  const alternate={...label,id:"cn:test-grain-alt",product:{...product,title:"谷物星粒",formula:"cn:test-alt"},
    sample:{...sample,code:"A",values:{...sample.values,energy:170}}};
  const option={...raw,ref:label.id,unit:sample.basis,revision:"test",product};
  const group={...raw,food:"cn:test-0",name:"虚构星粒",basis:"edible",parent:null,
    ref:base.id,conditions:sample.conditions,unit:sample.basis,options:[
      option,{...option,ref:alternate.id,product:alternate.product},{...option,state:"cooked" as const,method:"fried",ref:"cn:test-fried",
        product:{...product,title:"虚构油炸星粒",formula:"cn:test-fried"}},
    ]};
  vi.stubGlobal("fetch",async (_url:string, init:RequestInit)=>{
    const request=JSON.parse(String(init.body));
    const preview=request.selection && privatePreview({mode:"synthetic",credit:"测试",info:group,
      request,ref:request.selection.ref===base.id?base:request.selection.ref===alternate.id?alternate:label});
    const cooked={...group,state:"cooked",method:"fried",ref:"cn:test-cooked"};
    return Response.json({mode:"synthetic",candidates:withCookedSample?[group,cooked]:[group],preview});
  });
}

it("preserves cooked weight and measured yield through product preview, cancel and confirmation",async()=>{
  grainLookup();
  render(<Row/>);
  const saved=()=>JSON.parse(screen.getByTestId("saved").textContent!);
  const click=async(name:string)=>fireEvent.click(await screen.findByRole("button",{name}));
  await click("查询个人库");
  fireEvent.click(await screen.findByLabelText(/本次称熟重/));
  fireEvent.change(screen.getByLabelText("同批生净重（克）"),{target:{value:"100"}});
  fireEvent.change(screen.getByLabelText("同批熟净重（克）"),{target:{value:"250"}});
  await click("核对本次份量");
  await click("采用本次份量");
  const before=saved();
  expect(calculateFoodMeal([before]).energy.value).toBe(80);
  async function pick(){
    await click("改选具体商品");
    fireEvent.click(await screen.findByRole("combobox",{name:"选择具体商品"}));
    fireEvent.click(screen.getByRole("option",{name:/虚构星粒原品/}));
    await screen.findByText(/待确认商品/);
  }
  await pick();
  expect(saved()).toEqual(before);
  await click("取消选择");
  expect(saved()).toEqual(before);
  await pick();
  await click("确认使用此商品");
  const after=saved();
  expect(screen.getByText(/熟重 200 克 · 同批折算生重 80 克/)).toBeInTheDocument();
  expect(after.quantity).toEqual(quantity);
  expect(after.label.personal.referenceQuantity).toEqual({amount:80,unit:"g"});
  expect(after.label.personal.request.selection).toEqual({
    ...before.label.personal.request.selection,ref:"cn:test-product",revision:"test",
  });
  expect(calculateFoodMeal([after]).energy.value).toBe(120);
});

it("only offers compatible labels when the user explicitly picks a prepared sample", async()=>{
  grainLookup(true);
  render(<Row/>);
  fireEvent.click(screen.getByText("查询个人库"));
  fireEvent.click(await screen.findByRole("combobox",{name:"选择个人库样品"}));
  fireEvent.click(screen.getByRole("option",{name:/虚构星粒 · 熟/}));
  fireEvent.click(screen.getByRole("combobox",{name:"选择具体商品"}));
  expect(screen.getByRole("option",{name:/虚构油炸星粒/})).toBeInTheDocument();
  expect(screen.queryByRole("option",{name:/虚构星粒原品/})).toBeNull();
});

it("does not offer a shortcut around measured weight or reuse a portion for a different preparation",async()=>{
  grainLookup();
  render(<Row/>);
  fireEvent.click(screen.getByText("查询个人库"));
  const batch=await screen.findByLabelText(/本次称熟重/);
  fireEvent.click(batch);
  expect(screen.queryByRole("combobox",{name:"选择具体商品"})).toBeNull();
  fireEvent.click(batch);
  fireEvent.click(screen.getByText("核对本次份量"));
  fireEvent.click(await screen.findByText("采用本次份量"));
  fireEvent.click(screen.getByText("改选具体商品"));
  fireEvent.click(await screen.findByRole("combobox",{name:"选择具体商品"}));
  expect(screen.getByRole("option",{name:/虚构星粒原品/})).toBeInTheDocument();
  expect(screen.queryByRole("option",{name:/虚构油炸星粒/})).toBeNull();
});

it("previews the complete high-energy label and replaces only on confirmation",async()=>{
  setPersonalNutrition(true);
  const samples=[200,280,320].map((energy,index)=>({
    id:"cn:test-p"+index,state:"raw" as const,skin:"notApplicable",method:"raw",notices:[],
    product:{brand:"虚构",title:"模拟商品"+index,pack:"试验装",formula:"cn:test-f"+index},
    sample:{source:"虚构",version:"test",conditions:"合成核对",code:"D"+index,
      basis:"per100ml" as const,energyUnit:"kJ" as const,
      values:{energy,protein:3-index,carbs:0,fat:1,sodium:null,fiber:null}},
  }));
  const common={state:"raw" as const,method:"raw",skin:"notApplicable",unit:"per100ml" as const,revision:"test"};
  const group={food:"cn:test-0",name:"模拟酱汁",basis:"edible",parent:null,options:[
    ...samples.map(r=>({...common,product:r.product,ref:r.id})),
    {...common,ref:"cn:range-test",count:3},
  ]};
  vi.stubGlobal("fetch",async (_url:string, init:RequestInit)=>{
    const request=JSON.parse(String(init.body));
    const selected=samples.find(r=>r.id===request.selection?.ref);
    const preview=request.selection ? privatePreview({mode:"synthetic",info:group,credit:"测试",request,
      ref:selected??samples[0],samples:selected?undefined:samples}):undefined;
    return new Response(JSON.stringify({mode:"synthetic",candidates:[group],preview}),
      {headers:{"Content-Type":"application/json"}});
  });
  function TestRow(){
    const [row,setRow]=useState(()=>itemDraft({...newFoodItem(group.name),quantity:{amount:10,unit:"ml"}}));
    return <>
      <PersonalReference row={row} change={patch=>setRow(patchItemDraft(row,patch))}/>
      <output data-testid="item">{JSON.stringify(buildItem(row,0))}</output>
    </>;
  }
  render(<TestRow/>);
  const saved=()=>JSON.parse(screen.getByTestId("item").textContent!);
  const click=async (name:string|RegExp)=>fireEvent.click(await screen.findByRole("button",{name}));
  await click("查询个人库");
  await click(/查看同类商品估算/);
  expect(await screen.findByText(/20–32 kJ/)).toBeInTheDocument();
  expect(screen.getByText(/拟记入 32 kJ/)).toBeInTheDocument();
  expect(saved().label).toBeNull();
  await click("确认按估算记入");
  const old=saved();
  expect(old.label.personal.values.protein).toBeCloseTo(.1);
  const pick=async()=>{
    await click("改选具体商品");
    fireEvent.click(await screen.findByRole("combobox",{name:"选择具体商品"}));
    fireEvent.click(await screen.findByRole("option",{name:/模拟商品1/}));
    await screen.findByText(/待确认商品/);
  };
  await pick();
  await click("取消选择");
  expect(saved()).toEqual(old);
  await pick();
  await click("确认使用此商品");
  const current=saved();
  expect(current.id).toBe(old.id);
  expect(current.quantity).toEqual(old.quantity);
  expect(current.label.personal.productChoice.kind).toBe("confirmed");
  expect(current.label.personal.values.energy*4.184).toBeCloseTo(28);
  expect(current.label.personal.values.protein).toBeCloseTo(.2);
});
it("keeps the normal empty-catalog editor unchanged",()=>{
  const mock=mockLookup();
  render(<Row/>);
  expect(screen.queryByText("查询个人库")).toBeNull();
  expect(mock).not.toHaveBeenCalled();
});
it("requires a sample, a measurement and confirmation, invalidating stale portions",async()=>{
  setPersonalNutrition(true);
  const mock=mockLookup();
  render(<Row/>);
  const saved=()=>JSON.parse(screen.getByTestId("saved").textContent!);
  fireEvent.click(screen.getByText("查询个人库"));
  fireEvent.click(await screen.findByRole("combobox",{name:"选择个人库样品"}));
  expect(screen.getAllByRole("option")).toHaveLength(3);
  expect(mock).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("option",{name:/虚构云翼尖/}));
  fireEvent.click(screen.getByText("核对本次份量"));
  expect(saved().label).toBeNull();
  expect(mock).toHaveBeenCalledTimes(1);
  const fill=(name:string,value:string)=>fireEvent.change(screen.getByLabelText(name),{target:{value}});
  fill("同状态骨重（克）","52");
  fill("其他未吃部分（克）","8");
  fireEvent.click(screen.getByText("核对本次份量"));
  await screen.findByText(/核算量 140/);
  expect(saved().label).toBeNull();
  fill("其他未吃部分（克）","7");
  expect(screen.queryByText("采用本次份量")).toBeNull();
  fireEvent.click(screen.getByText("核对本次份量"));
  fireEvent.click(await screen.findByText("采用本次份量"));
  expect(saved().name).toBe(info.name);
  expect(saved().rawText).toBe("虚构双名");
  expect(saved().label.personal.referenceQuantity.amount).toBe(141);
  expect(saved().label.personal.values).toMatchObject({fiber:"trace",fat:0,carbs:null});
  fireEvent.click(screen.getByText("改量"));
  expect(saved().label).toBeNull();
  expect(saved().quantity.amount).toBe(100);
});

function renderSingle() {
  const seed={...newMealInput("2026-12-25"),items:[{...newFoodItem("虚构星粒"),quantity}]};
  const save=vi.fn();
  render(<FoodMealEditor seed={seed} date={seed.date} editorial onCancel={vi.fn()} onDirty={vi.fn()} onSave={save}/>);
  return save;
}

it("keeps lookup out of the single result without a library",()=>{
  setPersonalNutrition(false);
  renderSingle();
  expect(screen.queryByRole("button",{name:"查营养"})).toBeNull();
});

it("prioritizes an adopted generic estimate and switches products from the result without editing weight",async()=>{
  grainLookup();
  const save=renderSingle();
  const click=async (name:string)=>fireEvent.click(await screen.findByRole("button",{name}));
  await click("查营养");
  fireEvent.click(await screen.findByLabelText(/本次称熟重/));
  fireEvent.change(screen.getByLabelText("同批生净重（克）"),{target:{value:"100"}});
  fireEvent.change(screen.getByLabelText("同批熟净重（克）"),{target:{value:"250"}});
  await click("核对本次份量");
  await click("采用本次份量");
  expect(screen.queryByText("暂时没有可核对的本地食材参考")).toBeNull();
  expect(screen.getByTestId("meal-preview")).toHaveTextContent("80 千卡");
  expect(screen.getByText(/熟重 200 克 · 同批折算生重 80 克/)).toBeVisible();
  const choose=async()=>{
    await click("改选商品");
    fireEvent.click(await screen.findByRole("combobox",{name:"选择具体商品"}));
    fireEvent.click(screen.getByRole("option",{name:/虚构星粒原品/}));
    await screen.findByText(/待确认 ·/);
    const dialog=screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("当前 · 通用参考 · 含估算");
    expect(dialog).toHaveTextContent("120 千卡");
    expect(dialog.textContent?.match(/同批折算生重/g)).toHaveLength(1);
    expect(dialog.textContent?.match(/致敏信息未知/g)).toHaveLength(2);
  };
  await choose();
  await click("取消");
  expect(screen.getByTestId("meal-preview")).toHaveTextContent("80 千卡");
  await choose();
  await click("确认使用");
  expect(screen.getByTestId("meal-preview")).toHaveTextContent("120 千卡");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.getByText("蛋白质")).toBeVisible();
  expect(screen.getByText("脂肪")).toBeVisible();
  expect(screen.getByText("碳水")).toBeVisible();
  const compare=async()=>{
    await click("改选商品");
    fireEvent.click(await screen.findByRole("combobox",{name:"选择具体商品"}));
    fireEvent.click(screen.getByRole("option",{name:/谷物星粒/}));
    await screen.findByText(/待确认 ·/);
    const dialog=screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("当前 · 虚构星粒原品120 千卡");
    expect(dialog).toHaveTextContent("谷物星粒136 千卡");
    expect(screen.getByTestId("meal-preview")).toHaveTextContent("120 千卡");
  };
  await compare();
  await click("取消");
  expect(screen.getByTestId("meal-preview")).toHaveTextContent("120 千卡");
  await compare();
  await click("确认使用");
  expect(screen.getByTestId("meal-preview")).toHaveTextContent("136 千卡");
  expect(save).not.toHaveBeenCalled();
  await click("保存记录");
  expect(save).toHaveBeenCalledOnce();
  expect(save.mock.calls[0][0].items[0].label.personal.referenceQuantity.amount).toBe(80);
});
