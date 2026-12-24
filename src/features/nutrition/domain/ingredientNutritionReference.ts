import { reviseFoodItem, type FoodItem, type FoodItemChanges } from './food';
import { newFact } from './defaults';
import { dishIngredientReferences, srLegacyUrl } from './dishIngredientReferences';
import type { CoreKey, Nutrients } from './types';

export interface IngredientReferenceOptions {
  wingKind?: 'mid'|'whole'|'unknown';
  colaType?: 'regular'|'zero'|'unknown';
}
const prefix = '通用营养参考：';
const colaUnknown = '可乐参考情景待核对';
const wholeUrl = 'https://food-nutrition.canada.ca/cnf-fce/serving-portion?id=626';
const colaUrl = 'https://www.coca-cola.com/gb/en/brands/coca-cola-original-taste';
const zeroUrl = 'https://www.coca-cola.com/cn/zh/brands/coca-cola';
const spoonUrl = 'https://www.ecfr.gov/current/title-21/chapter-I/subchapter-B/part-101/section-101.9';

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
    if (category(item)==='soy') return '普通酱油近似参考'+(item.quantity.unit==='ml'?' · 体积按16g/15ml估算':'');
    if (category(item)==='ginger') return 'USDA生姜可食部参考';
    if (category(item)==='wing' && item.reference?.gramsPerUnitUnit==='piece' && item.reference.gramsPerUnit!==null)
      return `参考假设：${/翅中/.test(note)?'翅中':'完整鸡翅'}可食部${item.reference.gramsPerUnit}g/个（非实测，可修改）`;
    if (category(item)==='wing' && item.quantity.unit==='g') return 'USDA生含皮鸡翅可食部参考';
  }
  if (category(item)==='wing') return '鸡翅可食部待换算，请核对规格与每个可食部克重。';
  return null;
}
function protectedLabel(item: FoodItem) {
  return item.label?.entryMode==='package' || !hasLocalIngredientReference(item) && Object.values(item.label?.nutrients ?? {}).some(f=>f && (f.source==='label'||f.source==='manual'||(f.source==='estimate' && f.value!==null && !f.note.startsWith(prefix) && !f.note.includes('AI候选'))));
}
function retainedLabel(item:FoodItem) {
  if (!item.label) return null;
  const nutrients=Object.fromEntries(Object.entries(item.label.nutrients).filter(([,f])=>f && (f.source==='manual'||f.source==='label'||f.value!==null && !f.note.startsWith(prefix) && !f.note.includes('AI候选'))));
  return Object.keys(nutrients).length?{...item.label,nutrients}:null;
}
function clearLocal(item:FoodItem) {
  if (!hasLocalIngredientReference(item)) return item;
  const previousNote=(item.preparation?.note??'').split('\n').filter(line=>!line.startsWith(prefix)).join('\n');
  const marker=category(item)==='cola'?`${prefix}名称=${JSON.stringify(item.name)}；单位=${item.quantity.unit}；${colaUnknown}；已移除本地营养估算，保留本人标注。`:'';
  return revise(item,{label:retainedLabel(item),reference:null,preparation:{...item.preparation!,note:[previousNote,marker].filter(Boolean).join('\n')}});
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
function revise(item:FoodItem, changes:FoodItemChanges) {
  if (Object.entries(changes).every(([k,v])=>JSON.stringify(item[k as keyof FoodItem])===JSON.stringify(v))) return item;
  return reviseFoodItem(item,changes,'补全通用营养参考情景；保留原始输入与此前依据。');
}
export function completeIngredientReference(item:FoodItem, options:IngredientReferenceOptions={}):FoodItem {
  if (item.kind!=='food'||item.recipe||item.reference?.weight||protectedLabel(item)) return item;
  const kind = category(item);
  if (!kind) return item;
  if (kind==='wing' && options.wingKind==='unknown') return clearLocal(item);
  const unit = item.quantity.unit;
  const userText = item.preparation?.userDescription?.dishName===item.name ? item.preparation.userDescription.text : '';
  const context = `${item.name} ${item.rawText} ${userText}`;
  const binding = `名称=${JSON.stringify(item.name)}；单位=${unit}；`;
  let hint = '', values:Partial<Record<CoreKey,number>>|null=null;
  let basis:'per100g'|'per100ml'='per100g';
  let reference:FoodItem['reference']=null;
  if (kind==='cola') {
    if (unit!=='ml') return item;
    const explicitZero = /无糖|零糖|zero|不含糖/i.test(`${item.name} ${userText}`);
    const type = explicitZero ? 'zero' : options.colaType ?? (hasLocalIngredientReference(item)?deriveRecipeReferenceOptions(item).colaType:'regular');
    if (type==='unknown') return clearLocal(item);
    basis='per100ml';
    values=type==='zero' ? {energy:0,fat:0,carbs:0} : {energy:42,protein:0,fat:0,carbs:10.6};
    hint=type==='zero' ? `无糖参考情景（非本人品牌）；蛋白质/纤维未知；${zeroUrl}` : `普通含糖参考假设，糖类型待核对（非本人品牌）；纤维未知；${colaUrl}`;
  } else {
    const entry=dishIngredientReferences.find(e=>e.id=== (kind==='wing'?'srlegacy:05100':kind==='ginger'?'srlegacy:11216':'srlegacy:16123'))!;
    if (kind==='wing') {
      if (/熟重|熟制|煮熟|烤熟|去皮|无皮|二节翅|翅根|翅尖/.test(context)) return clearLocal(item);
      if (unit==='g' && /翅中|中翅|完整鸡翅|整翅|全翅/.test(item.name)) return clearLocal(item);
      if (unit==='g' && (!/可食部|去骨/.test(context)||/带骨/.test(context))) return item;
      if (unit!=='g' && unit!=='piece') return item;
      const mid=/翅中/.test(`${item.name} ${userText}`);
      const whole=/完整鸡翅|全翅/.test(`${item.name} ${userText}`);
      if (/翅根|翅尖/.test(`${item.name} ${userText}`)) return item;
      if ((mid && options.wingKind==='whole') || (whole && options.wingKind==='mid')) return item;
      const wingKind=options.wingKind ?? (whole?'whole':mid?'mid':'unknown');
      if (unit==='piece' && wingKind==='unknown') return item;
      const previousLocal = hasLocalIngredientReference(item) && item.reference?.catalogId===entry.id;
      const sameScenario=previousLocal && (options.wingKind===undefined || options.wingKind===deriveRecipeReferenceOptions(item).wingKind);
      const grams=unit==='piece' ? sameScenario ? item.reference!.gramsPerUnit
        : wingKind==='whole'?49:options.wingKind==='mid'?25:null : null;
      reference={catalogId:entry.id,preparationConfirmed:true,portionConfirmed:unit==='g'||grams!==null,gramsPerUnit:grams,...(unit==='piece'?{gramsPerUnitUnit:'piece' as const}:{})};
      const wingName=wingKind==='whole'?'完整鸡翅':'翅中';
      hint=`生含皮可食部营养；${unit==='g'?'按明确可食部克重':grams===null?`${wingName}每个可食部克重待填（无可用换算）`:`${wingName}${grams}g可食部/个：产品估算情景，非实测、非来源统计值，可修改`}${wingKind==='whole'?`；完整鸡翅初始49g参考来源${wholeUrl}`:''}；${srLegacyUrl}`;
    } else {
      if (unit!=='g' && !(kind==='soy' && unit==='ml')) return item;
      if (unit==='g') reference={catalogId:entry.id,preparationConfirmed:true,portionConfirmed:true,gramsPerUnit:null};
      else { basis='per100ml'; values=Object.fromEntries(Object.entries(entry.per100g).map(([k,v])=>[k,v*16/15])); }
      hint=kind==='soy'?`普通酱油近似；生抽/老抽配方不同，非品牌实测；${unit==='ml'?`体积换算假设USDA 16g/tbsp、FDA 15ml/tbsp（非实际密度）；${spoonUrl}；`:''}${srLegacyUrl}`:`USDA生姜可食部每100g参考；${srLegacyUrl}`;
    }
  }
  const note=prefix+binding+hint;
  const nutrients:Partial<Nutrients>={};
  if (values) for (const [key,value] of Object.entries(values)) {
    const old=item.label?.nutrients[key as CoreKey];
    nutrients[key as CoreKey]={...newFact(key as CoreKey),value,source:'estimate',note,history:old && old.value!==value?[...old.history,{value:old.value,unit:old.unit,source:old.source}]:old?.history??[]};
  }
  const retained=retainedLabel(item);
  const compatible=!retained||retained.basis.kind===basis;
  const label=values && compatible?{basis:{kind:basis},nutrients:{...nutrients,...retained?.nutrients}}:retained;
  const oldNote=item.preparation?.note??'';
  const previousNote=oldNote.split('\n').filter(line=>!line.startsWith(prefix)).join('\n');
  return revise(item,{
    reference,
    label,
    preparation:{...item.preparation,method:item.preparation?.method??'未说明',referenceSelection:'explicit',note:(previousNote?previousNote+'\n':'')+note},
  });
}
export function completeRecipeReferences(parent:FoodItem,options:IngredientReferenceOptions={}):FoodItem {
  if (!parent.recipe) return completeIngredientReference(parent,options);
  const ingredients=parent.recipe.ingredients.map(item=>completeIngredientReference(item,options));
  return revise(parent,{recipe:{...parent.recipe,ingredients}});
}
export function isReferenceCandidate(item:FoodItem):boolean {
  if (item.recipe) return item.recipe.ingredients.some(isReferenceCandidate);
  if (category(item)==='wing' && item.quantity.unit==='piece' && !item.reference?.portionConfirmed)
    return JSON.stringify(completeIngredientReference(item,{wingKind:/完整鸡翅|全翅/.test(item.name)?'whole':'mid'}))!==JSON.stringify(item);
  return JSON.stringify(completeIngredientReference(item))!==JSON.stringify(item);
}
