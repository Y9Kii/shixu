import {newPackageDraft} from '../../../src/features/nutrition/components/packageFoodDraft';
import {buildItem, patchItemDraft} from '../../../src/features/nutrition/components/foodEditorDraft';
import {newMealInput} from '../../../src/features/nutrition/domain/defaults';
import {normalizeIntake} from '../../../src/features/nutrition/domain/normalizeIntake';
import {keys, required, names} from './review.mjs';

export function empty() {
  const row=newPackageDraft();
  row.amount='';
  row.unit='g';
  return {row, origins:{}, pending:{}, column:null};
}
export function write(draft,key,value,unit,origin) {
  const row=draft.row, facts=row.facts;
  const pending={...draft.pending};
  delete pending[key];
  return {...draft,pending,origins:{...draft.origins,[key]:origin},row:{...row,facts:{
    ...facts,values:{...facts.values,[key]:value},units:{...facts.units,[key]:unit},
    sources:{...facts.sources,[key]:value?'label':'unknown'}
  }}};
}
// Stage human edits separately when the old basis no longer applies.
export function bind(draft,column,manualBasis='unspecified') {
  const next=empty(), old=draft.row;
  next.row.name=old.name;
  next.row.basis=column?.kind ?? manualBasis;
  next.row.size=column?.size ?? '';
  next.row.sizeUnit=column?.sizeUnit ?? 'g';
  next.row.unit=next.row.basis==='per100ml'?'ml':next.row.basis==='perServing'?'serving':next.row.basis==='perPackage'?'package':'g';
  next.pending={...draft.pending};
  for(const key of old.facts.keys){
    if(old.facts.values[key] && draft.origins[key]!=='预填'){
      next.pending[key]={value:old.facts.values[key],unit:old.facts.units[key]};
    }
  }
  // Pending extras must remain editable through multiple basis changes.
  for (const [key, fact] of Object.entries(next.pending)) {
    if(!next.row.facts.keys.includes(key)) next.row.facts.keys.push(key);
    next.row.facts.units[key]=fact.unit;
  }
  next.column=column;
  return keys.reduce((state,k)=>{
    const fill=column?.fields[k].fill;
    return fill && !next.pending[k] ? write(state,k,fill.value,fill.unit,'预填') : state;
  },next);
}
export function edit(draft,patch) {
  if (patch.basis && patch.basis!==draft.row.basis) return bind(draft,null,patch.basis);
  const row=patchItemDraft(draft.row,patch);
  const origins={...draft.origins},pending={...draft.pending};
  if(patch.facts) for(const k of row.facts.keys) {
    if(row.facts.values[k]!==draft.row.facts.values[k] || row.facts.units[k]!==draft.row.facts.units[k]){
      origins[k]='手填';
      if(row.facts.values[k]?.trim()) delete pending[k];
    }
  }
  return {...draft,row,origins,pending};
}
export function prepare(draft,mealType) {
  const {row,pending}=draft;
  if(Object.keys(pending).length) throw Error('请核对或放弃上一个基准下的手填值。');
  if(!['per100g','per100ml','perServing','perPackage'].includes(row.basis)) throw Error('请先选择包装标注基准。');
  if(!row.name.trim()) throw Error('请填写包装食品名称。');
  for(const k of required) if(!row.facts.values[k]?.trim()) throw Error('请核对或填写'+names[k]+'。');
  for(const k of keys) if(row.facts.values[k] && !(k==='energy'?['kcal','kJ']:['g']).includes(row.facts.units[k])) throw Error('请核对'+names[k]+'单位。');
  if(!(Number(row.amount)>0)) throw Error('请填写大于零的实际食用量。');
  const date=new Date(), now=new Date(+date-date.getTimezoneOffset()*60000);
  const input={...newMealInput(now.toISOString().slice(0,10)),mealType,name:row.name.trim(),items:[buildItem(row,0)]};
  const consumed=normalizeIntake(input);
  if(required.some(k=>!Number.isFinite(consumed[k].value))) throw Error('食用量和包装单位无法换算，请核对单位或补充容量。');
  return {input,consumed};
}
