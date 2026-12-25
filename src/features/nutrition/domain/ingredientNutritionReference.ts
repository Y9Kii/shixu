import { type FoodItem } from './food';
export interface IngredientReferenceOptions {
  wingKind?: 'mid'|'whole'|'unknown';
  colaType?: 'regular'|'zero'|'unknown';
}
const prefix = '通用营养参考：';
const colaUnknown = '可乐参考情景待核对';
function category(item: FoodItem) {
  const name = item.name.trim().replace(/\s/g,'');
  if (/^(无糖|零糖|普通|含糖)?(可口可乐|百事可乐|可乐)$/.test(name)) return 'cola';
  if (/^(生姜|姜)$/.test(name)) return 'ginger';
  if (/^(生抽|老抽|酱油)$/.test(name)) return 'soy';
  if (/^(生|带骨|可食部|完整)?(鸡翅|鸡翅中|翅中|翅根|鸡翅根|翅尖|鸡翅尖|全翅|完整鸡翅)(可食部)?$/.test(name)) return 'wing';
  return null;
}
function localNote(item: FoodItem): string|null {
  const applies=(note:string)=>note.startsWith(prefix) && (!note.includes(colaUnknown)||note.startsWith(`${prefix}名称=${JSON.stringify(item.name)}；单位=${item.quantity.unit}；`));
  return Object.values(item.label?.nutrients ?? {}).find(f=>f?.source==='estimate' && applies(f.note))?.note
    ?? (item.preparation?.note.split('\n').find(applies) ?? null);
}
/** Internal local provenance, used by draft invalidation as well as the hint UI. */
export function hasLocalIngredientReference(item: FoodItem): boolean { return localNote(item)!==null; }
export function ingredientReferenceHint(item: FoodItem): string|null {
  const note = localNote(item);
  if (note) {
    if (category(item)==='cola') return note.includes(colaUnknown)?'可乐参考类型待核对 · 本地估算已移除':/无糖参考情景/.test(note)?'无糖可乐参考情景（非本人品牌）':'普通含糖可乐参考 · 糖类型待核对';
    if (category(item)==='soy') return '普通酱油近似参考';
    if (category(item)==='ginger') return 'USDA生姜可食部参考';
    if (category(item)==='wing' && item.reference?.gramsPerUnitUnit==='piece' && item.reference.gramsPerUnit!==null)
      return `参考假设：${/翅中/.test(note)?'翅中':'完整鸡翅'}可食部${item.reference.gramsPerUnit}g/个（非实测，可修改）`;
    if (category(item)==='wing' && item.quantity.unit==='g') return 'USDA生含皮鸡翅可食部参考';
  }
  if (category(item)==='wing') return '鸡翅可食部待换算，请核对规格与每个可食部克重。';
  return null;
}
/** The generated marker is provenance, never a user selection or a measured weight. */
export function deriveRecipeReferenceOptions(item:FoodItem):IngredientReferenceOptions {
  const options:IngredientReferenceOptions={wingKind:'unknown',colaType:'unknown'};
  for (const child of item.recipe?.ingredients??[item]) {
    const note=localNote(child);
    if (!note) continue;
    if (category(child)==='wing') options.wingKind=/翅中/.test(note)?'mid':'whole';
    if (category(child)==='cola') options.colaType=note.includes(colaUnknown)?'unknown':/无糖参考情景/.test(note)?'zero':'regular';
  }
  return options;
}
/** Refresh only our generated line, preserving all user-authored and AI evidence. */
export function syncLocalIngredientPreparation(item:FoodItem):FoodItem['preparation'] {
  if (category(item)!=='wing'||!item.preparation||!hasLocalIngredientReference(item)||item.reference?.gramsPerUnitUnit!=='piece') return item.preparation;
  const kind=deriveRecipeReferenceOptions(item).wingKind==='mid'?'翅中':'完整鸡翅';
  const grams=item.reference.gramsPerUnit;
  const portion=grams===null?`${kind}每个可食部克重待填（无可用换算）`:`${kind}${grams}g可食部/个：产品估算情景，非实测、非来源统计值，可修改`;
  return {...item.preparation,note:item.preparation.note.split('\n').map(line=>line.startsWith(prefix)?line.replace(/(?:翅中|完整鸡翅)(?:[\d.]+g可食部\/个[^；]*|每个可食部克重待填[^；]*)/,portion):line).join('\n')};
}
// A saved note can be displayed. No packaged scenario supplies a new estimate.
export function completeIngredientReference(item:FoodItem,_options:IngredientReferenceOptions={}):FoodItem {
  return item;
}
export function completeRecipeReferences(parent:FoodItem,_options:IngredientReferenceOptions={}):FoodItem {
  return parent;
}
export function isReferenceCandidate(_item:FoodItem){ return false }
