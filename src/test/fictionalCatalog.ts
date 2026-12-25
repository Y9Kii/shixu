// Opt-in Vitest module only. No ordinary application entry imports this module.
import {vi} from "vitest";
vi.mock("../features/nutrition/data/localFoodCatalog.generated",()=>{
  const entry=(id:string,name:string,aliases:string[],energy:number,protein:number,fat:number,carbs=0,fiber=0)=>({
    id:"test:"+id,name,aliases,basis:{unit:"g",amount:100},portions:[],
    attributes:{category:"vegetable",state:"raw",skin:"notApplicable",edibleBasis:"edible"},
    nutrients:{energy,protein,fat,carbs,fiber},source:{name:"虚构样本",version:"test",url:"https://example.invalid/"}
  });
  return {localFoodCatalogSnapshot:{version:"synthetic",sourceDigest:"synthetic",entries:[
    entry("a","虚构云片甲",["虚构云片"],71,3.2,1.1),
    entry("b","虚构云片乙",["虚构云片"],82,4,2.4),
    entry("c","虚构星粒",[],80,1.2,0.3,2.6,1.8),
  ]}};
});
