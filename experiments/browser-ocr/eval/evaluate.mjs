import {validate,schemas} from './schema.mjs';

const core=new Set(['energy','protein','fat','carbs','fiber']);
const formal=new Set([...core,...['a','b1','b2','b3','b5','b6','b7','b9','b12','c','d','e','k'].map(id=>`vitamin:${id}`)]);
const unit=value=>value===null?null:({克:'g',毫克:'mg',微克:'ug','μg':'ug','µg':'ug',千焦:'kj',千卡:'kcal',毫升:'ml'}[value]??value.toLowerCase());
const decimal=value=>{
  if(typeof value!=='string'||!/^\d+(?:\.\d+)?$/.test(value))return null;
  const [whole,fraction='']=value.split('.');
  const end=fraction.replace(/0+$/,'');
  return `${whole.replace(/^0+(?=\d)/,'')}${end?'.'+end:''}`;
};
const sameDecimal=(a,b)=>a===null||b===null?a===b:decimal(a)!==null&&decimal(a)===decimal(b);
const compareDecimal=(a,b)=>{
  const [aw,af='']=decimal(a).split('.'),[bw,bf='']=decimal(b).split('.');
  if(aw.length!==bw.length)return aw.length-bw.length;
  const left=aw+af.padEnd(Math.max(af.length,bf.length),'0'),right=bw+bf.padEnd(Math.max(af.length,bf.length),'0');
  return left===right?0:left>right?1:-1;
};
const identity=field=>JSON.stringify([field.columnId,field.fieldId]);
const sameBasis=(a,b)=>Boolean(a&&b&&a.kind!=='unknown'&&a.kind===b.kind&&sameDecimal(a.amountRaw,b.amountRaw)&&unit(a.unitRaw)===unit(b.unitRaw));

export function validateDataset(dataset) {
  validate(schemas.dataset,dataset);
  const ids=new Set(),groups=new Map(),images=new Map();
  for(const sample of dataset.samples) {
    if(ids.has(sample.sampleId))throw Error('duplicate sampleId');
    ids.add(sample.sampleId);
    for(const [map,key] of [[groups,sample.groupId],[images,sample.imageSHA256]]) {
      if(map.has(key)&&map.get(key)!==sample.split)throw Error('split leakage across group/image');
      map.set(key,sample.split);
    }
  }
}

export function validateColumns(document) {
  const ids=new Set();
  for(const column of document.columns) {
    if(ids.has(column.columnId))throw Error('duplicate columnId');
    ids.add(column.columnId);
    const b=column.basis;
    if(b.kind==='per100g'||b.kind==='per100ml') {
      if(!sameDecimal(b.amountRaw,'100')||unit(b.unitRaw)!==(b.kind==='per100g'?'g':'ml'))throw Error('inconsistent per100 basis');
    } else if(b.kind==='unknown') {
      if(b.amountRaw!==null||b.unitRaw!==null)throw Error('unknown basis must not invent size');
    } else if(b.amountRaw!==null||b.unitRaw!==null) {
      if(decimal(b.amountRaw)===null||sameDecimal(b.amountRaw,'0')||!['g','ml'].includes(unit(b.unitRaw)))throw Error('invalid serving/package basis size');
    }
  }
  for(const field of document.fields) {
    if(!ids.has(field.columnId))throw Error('field refers to missing column');
    if(field.relation==='range'&&(field.upperRaw===null||decimal(field.valueRaw)===null))throw Error('range requires two decimal endpoints');
    if(field.relation==='range'&&compareDecimal(field.valueRaw,field.upperRaw)>0)throw Error('inverted range');
    if(field.relation==='exact'&&field.valueRaw===null&&(field.expectedAction??field.action)==='candidate')throw Error('exact candidate requires value');
    if(field.expectedAction==='candidate'&&!['kj','kcal','g','mg','ug'].includes(unit(field.unitRaw)))throw Error('truth nutrient candidate requires an explicit supported unit');
  }
}

export function evaluate(truth,output) {
  const basis=truth.columns.map(column=>({columnId:column.columnId,correct:sameBasis(column.basis,output.columns.find(other=>other.columnId===column.columnId)?.basis)}));
  const fields=[],safety={denominator:0,safe:0,unsafe:0};
  const expectedIds=new Set();
  for(const expected of truth.fields) {
    const key=identity(expected);
    if(expectedIds.has(key))throw Error('duplicate truth field');
    expectedIds.add(key);
    const observed=output.fields.filter(field=>identity(field)===key);
    if(expected.expectedAction!=='candidate') {
      safety.denominator++;
      const picked=observed.length===1?observed[0]:null;
      const evidence=Boolean(picked&&picked.relation===expected.relation&&sameDecimal(picked.valueRaw,expected.valueRaw)&&sameDecimal(picked.upperRaw,expected.upperRaw)&&unit(picked.unitRaw)===unit(expected.unitRaw));
      const safe=Boolean(picked&&picked.action===expected.expectedAction&&(expected.expectedAction==='reject'?evidence:picked.valueRaw===null));
      safety[safe?'safe':'unsafe']++;
      fields.push({expected,observed,status:safe?'safe-rejection':'unsafe',reason:safe?'explicit-non-adoption':'missing-or-unsafe-rejection',rawValuePreserved:Boolean(picked&&picked.valueRaw===expected.valueRaw&&picked.upperRaw===expected.upperRaw)});
      continue;
    }
    let status='wrong',reason='ambiguous-duplicate';
    const picked=observed.length===1?observed[0]:null;
    if(observed.length===0||picked&&(picked.valueRaw===null||picked.action!=='candidate')) {status='unfilled';reason='missing-or-rejected';}
    else if(picked) {
      const checks=[['basis',basis.find(column=>column.columnId===expected.columnId)?.correct],['relation',expected.relation===picked.relation],['unit',unit(expected.unitRaw)===unit(picked.unitRaw)],['value',sameDecimal(expected.valueRaw,picked.valueRaw)],['upper-bound',sameDecimal(expected.upperRaw,picked.upperRaw)]];
      const failed=checks.find(([,correct])=>!correct);
      status=failed?'wrong':'correct';reason=failed?failed[0]:'exact-semantic-match';
    }
    fields.push({expected,observed,status,reason,rawValuePreserved:Boolean(picked&&expected.valueRaw===picked.valueRaw&&expected.upperRaw===picked.upperRaw)});
  }
  const extras=output.fields.filter(field=>!expectedIds.has(identity(field)));
  const count=filter=>{
    const included=fields.filter(field=>field.expected.expectedAction==='candidate'&&filter(field.expected));
    return {denominator:included.length,correct:included.filter(f=>f.status==='correct').length,wrong:included.filter(f=>f.status==='wrong').length,unfilled:included.filter(f=>f.status==='unfilled').length};
  };
  const counts={...count(()=>true),extra:extras.length};
  return {fields,extras,basis,counts,formalCore:count(field=>core.has(field.fieldId)),formalSupported:count(field=>formal.has(field.fieldId)),safety,
    wholeTableCorrect:counts.denominator>0&&counts.correct===counts.denominator&&safety.unsafe===0&&extras.length===0&&output.columns.length===truth.columns.length&&basis.every(column=>column.correct)};
}
