// Regional vocabulary shared by import, runtime lookup and migration checks. No numeric samples.
// No numeric references, generated catalog imports, fallback matcher or UI registration.
interface Identity {
  id: string;
  name: string;
  terms: string[];
  parent: string | null;
  basis: "gross" | "edible" | "shellOn";
}
function identity(code: string, names: string, basis: Identity["basis"]="edible",parent: string|null=null): Identity {
  const [name,...terms]=names.split("|");
  return {id:"cn:"+code,name,terms,basis,parent};
}
export const pilot: readonly Identity[]=[
  identity("zucchini","西葫芦|西葫蘆|绿栉瓜|綠櫛瓜|云南小瓜|雲南小瓜|角瓜|zucchini|courgette|绿节瓜|绿葫芦"),
  identity("fuzzy-melon","节瓜|節瓜|毛瓜|绿节瓜"),
  identity("bottle-gourd","瓠瓜|葫芦瓜|葫蘆瓜|绿葫芦"),
  identity("potato","马铃薯|馬鈴薯|土豆"),
  identity("peanut","花生|花生仁"),
  identity("rice","大米|稻米|白米"),
  identity("egg","鸡蛋|雞蛋","shellOn"),
  identity("leg","鸡腿|雞腿","gross"),
  identity("whole-wing","鸡整翅|整翅|三节翅","gross","cn:wing"),
  identity("wing-root","鸡翅根|翅根","gross","cn:wing"),
  identity("mid-wing","鸡中翅|鸡翅中|中翅|翅中|雞翅中","gross","cn:wing"),
  identity("wing-tip","鸡翅尖|翅尖","gross","cn:wing"),
  identity("wing","鸡翅|雞翅","gross"),
  identity("two-wing","二节翅|二節翅|两节翅","gross","cn:wing"),
  identity("lettuce","生菜"),
];

export function termKey(s:string){
  return s.normalize("NFKC").trim().toLowerCase()
    .replace(/[\s]+/gu," ").replace(/(?<=\p{Script=Han}) (?=\p{Script=Han})/gu,"")
    .replace(/綠/g,"绿").replace(/櫛/g,"栉").replace(/節/g,"节").replace(/蘆/g,"芦");
}
export function pilotNames(term:string) {
  const key=termKey(term);
  return pilot.filter(row=>[row.name,...row.terms].some(t=>termKey(t)===key)).map(r=>r.id);
}

// Inject a device-local storage area. No backup export, request or global singleton.
type Local = Pick<Storage,"getItem"|"setItem">;
const key="shixu:cn-pilot:aliases:v1";
type Alias = {name:string;id:string};
const exists=(id:string)=>pilot.some(row=>row.id===id);
export function createLocalNames(storage:Local) {
  function read(): Alias[] {
    const rows:unknown=JSON.parse(storage.getItem(key)??"[]");
    if (!Array.isArray(rows) || !rows.every(r=>r && typeof r.name==="string" &&
      termKey(r.name) && exists(r.id)) || new Set(rows.map(r=>termKey(r.name))).size!==rows.length)
      throw Error("个人叫法格式异常，请保留原始记录");
    return rows;
  }
  function change(name:string,id:string|null) {
    const term=termKey(name);
    if (!term || term.length>80 || (id!==null && !exists(id))) throw Error("叫法或食材无效");
    const rows=read().filter(r=>termKey(r.name)!==term);
    if(id!==null)rows.push({name:name.trim(),id});
    storage.setItem(key,JSON.stringify(rows));
  }
  function lookup(input:string){
    const normalized=input.normalize("NFKC").trim();
    const weight=/(\d+(?:\.\d+)?)\s*(克|g|ml|毫升|份)$/i.exec(normalized);
    const name=weight?normalized.slice(0,weight.index).trim():normalized;
    const aliases=read();
    const personal=aliases.find(a=>termKey(a.name)===termKey(name));
    const ids=[...new Set([...(personal?[personal.id]:[]),...pilotNames(name)])];
    const candidates=ids.map(id=>{
      const row=pilot.find(r=>r.id===id)!;
      return {...row,personal:aliases.filter(a=>a.id===id).map(a=>a.name),
        children:pilot.filter(r=>r.parent===id).map(r=>r.id)};
    });
    const quantity=weight && Number.isFinite(Number(weight[1]))?{amount:Number(weight[1]),unit:/克|^g$/i.test(weight[2])?"g":
      weight[2]==="份"?"serving":"ml"}:null;
    const preferred=personal?.id??(ids.length===1 && !candidates[0].children.length?ids[0]:null);
    return {input,name,quantity,candidates,preferred,reference:null};
  }
  return {lookup,change};
}
