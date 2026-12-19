import {tableCandidates} from '../table.mjs';

const names=new Map(Object.entries({'能量':'energy','蛋白质':'protein','脂肪':'fat','碳水化合物':'carbs','膳食纤维':'fiber','维生素C':'vitamin:c','糖':'label:sugar','饱和脂肪':'label:saturatedFat','反式脂肪':'label:transFat','反式脂肪酸':'label:transFat','钠':'label:sodium','钙':'label:calcium','肌酸':'label:creatine'}));
export function adaptPaddle(raw,run,truth) {
  if(raw.version!==1||!Array.isArray(raw.records))throw Error('unsupported Paddle export');
  const record=raw.records[run.recordIndex];
  if(!record)throw Error('explicit recordIndex not found');
  const colorMode=record.preprocessing?.colorMode??'original';
  if(!['original','grayscale'].includes(colorMode)||colorMode!==(run.transformation.colorMode??'original'))throw Error('color preprocessing metadata mismatch');
  if(truth.columns.length!==1||truth.columns[0].columnId!==run.columnId)throw Error('Paddle adapter supports one explicit column only; multi-column truth requires normalized output');
  if(record.rotationDegrees!==run.transformation.rotationDegrees)throw Error('rotation metadata mismatch');
  if(!['full','crop'].includes(record.mode))throw Error('unknown image mode');
  if(record.mode==='crop') {
    if(!run.transformation.crop||!['x','y','w','h'].every(key=>record.crop?.[key]===run.transformation.crop[key]))throw Error('crop metadata mismatch');
  } else if(run.transformation.crop!==null)throw Error('full record cannot declare crop transformation');
  if(!Array.isArray(record.result?.items))throw Error('OCR items missing');
  for(const item of record.result.items) {
    if(typeof item.text!=='string'||!Number.isFinite(item.score)||!Array.isArray(item.poly)||item.poly.length!==4||!item.poly.every(point=>Array.isArray(point)&&point.length===2&&point.every(Number.isFinite)))throw Error('invalid OCR text/polygon/score');
  }
  const parsed=tableCandidates(record.result.items);
  const metrics=record.result.metrics;
  if(!metrics||!['detMs','recMs','totalMs'].every(key=>Number.isFinite(metrics[key])&&metrics[key]>=0))throw Error('missing/invalid measured OCR metrics');
  return {output:{version:1,columns:[{columnId:run.columnId,basis:{kind:parsed.basis.kind,amountRaw:parsed.basis.amount,unitRaw:parsed.basis.unit}}],fields:parsed.rows.map(row=>({columnId:run.columnId,fieldId:names.get(row.name)??`label:${row.name}`,labelRaw:row.labelRaw,valueRaw:row.value,unitRaw:row.unit,relation:row.value===null?'unknown':'exact',upperRaw:null,action:row.value===null?'unknown':'candidate',reasonCode:row.warning?'low-confidence':null}))},
    pairingEvidence:parsed.rows.map(row=>({name:row.name,...row.evidence})),
    metrics,rawLineCount:record.result.items.length,sourceDimensions:record.source??null,
    candidateSource:'current-parser-replay',runtime:record.result.runtime??null};
}
