import {afterEach, expect, it, vi} from "vitest";
import {fireEvent, render, screen} from "@testing-library/react";
import {useState} from "react";
import {newFoodItem} from "../domain/food";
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
