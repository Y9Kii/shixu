import {readFile,mkdir,writeFile,stat} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {validate,schemas} from './schema.mjs';
import {validateDataset,validateColumns,evaluate} from './evaluate.mjs';
import {adaptPaddle} from './adapter.mjs';

const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const parse=bytes=>JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/,''));
async function bytes(file) {
  if((await stat(file)).size>32*1024*1024)throw Error('evaluation input exceeds 32MiB limit');
  return readFile(file);
}
async function verified(file,expected) {
  const body=await bytes(file);
  if(hash(body)!==expected)throw Error('input SHA256 hash mismatch');
  return body;
}
const relative=(manifest,file)=>path.resolve(path.dirname(path.resolve(manifest)),file);
const unique=(values,label)=>{if(new Set(values).size!==values.length)throw Error(`duplicate ${label}`);};

export async function runEvaluation(datasetPath,runsPath,outputDirectory) {
  const datasetBytes=await bytes(datasetPath),runsBytes=await bytes(runsPath);
  const dataset=parse(datasetBytes),manifest=parse(runsBytes);
  validateDataset(dataset);validate(schemas.run,manifest);
  if(new Set(manifest.runs.map(run=>run.inputKind)).size>1)throw Error('mixed real/synthetic evaluations are not allowed');
  unique(manifest.selection,'selection');unique(manifest.runs.map(run=>run.runId),'runId');unique(manifest.runs.map(run=>run.sampleId),'sample run; use one run per sample in each evaluation');
  if(manifest.runs.length!==manifest.selection.length)throw Error('selection requires exactly one run per sample');
  const selected=manifest.selection.map(id=>{
    const sample=dataset.samples.find(sample=>sample.sampleId===id);
    if(!sample)throw Error('selection refers to missing sample');
    if(sample.split==='holdout')throw Error('holdout is locked; this development runner must not read holdout data');
    if(!manifest.runs.some(run=>run.sampleId===id))throw Error('missing run for selected sample');
    return sample;
  });
  const samples=[];
  for(const sample of selected) {
    const run=manifest.runs.find(run=>run.sampleId===sample.sampleId);
    if(['imageSHA256','groupId','split'].some(key=>run[key]!==sample[key]))throw Error('run/sample identity mismatch');
    await verified(relative(datasetPath,sample.imagePath),sample.imageSHA256);
    const truth=parse(await verified(relative(datasetPath,sample.truthPath),sample.truthSHA256));
    validate(schemas.truth,truth);validateColumns(truth);
    if(['sampleId','imageSHA256','groupId'].some(key=>truth[key]!==sample[key]))throw Error('truth/sample identity mismatch');
    if(truth.annotation.reviewStatus!==sample.annotationStatus)throw Error('annotation status mismatch');
    const body=await verified(relative(runsPath,run.outputPath),run.outputSHA256);
    let adapted;
    if(run.status!=='success') adapted={output:{version:1,columns:truth.columns.map(column=>({columnId:column.columnId,basis:{kind:'unknown',amountRaw:null,unitRaw:null}})),fields:[]},metrics:null,rawLineCount:null,candidateSource:'failed-run'};
    else if(run.adapter==='paddle-v1') adapted=adaptPaddle(parse(body),run,truth);
    else {
      if(run.recordIndex!==0)throw Error('normalized output uses recordIndex 0');
      adapted={output:parse(body),metrics:null,rawLineCount:null,candidateSource:'provided-normalized-output'};
    }
    validate(schemas.output,adapted.output);validateColumns(adapted.output);
    const result=evaluate(truth,adapted.output);
    samples.push({sampleId:sample.sampleId,groupId:sample.groupId,split:sample.split,primaryCategory:sample.primaryCategory,tags:sample.tags,readability:sample.readability,annotationStatus:sample.annotationStatus,run,
      ...adapted,...result});
  }
  const sum=key=>samples.reduce((total,sample)=>total+sample.counts[key],0);
  const summary=Object.fromEntries(['denominator','correct','wrong','unfilled','extra'].map(key=>[key,sum(key)]));
  const aggregate=key=>Object.fromEntries(['denominator','correct','wrong','unfilled'].map(metric=>[metric,samples.reduce((sum,s)=>sum+s[key][metric],0)]));
  const strata=Object.fromEntries(['split','primaryCategory','environment','inputKind'].map(key=>{
    const keyOf=sample=>key==='environment'?sample.run.environment.id:key==='inputKind'?sample.run.inputKind:sample[key];
    return [key,Object.fromEntries([...new Set(samples.map(keyOf))].map(value=>{
      const group=samples.filter(sample=>keyOf(sample)===value);
      return [value,{sampleIds:group.map(sample=>sample.sampleId),counts:Object.fromEntries(['denominator','correct','wrong','unfilled','extra'].map(metric=>[metric,group.reduce((sum,sample)=>sum+sample.counts[metric],0)])),wholeTables:{correct:group.filter(s=>s.wholeTableCorrect).length,denominator:group.length}}];
    }))];
  }));
  const evaluatorFiles=['run.mjs','evaluate.mjs','adapter.mjs','schema.mjs','../table.mjs','../geometry.mjs','dataset.schema.json','truth.schema.json','run.schema.json','output.schema.json','thresholds.json'];
  const evaluator=Object.fromEntries(await Promise.all(evaluatorFiles.map(async name=>[name,hash(await readFile(new URL(name,import.meta.url)))])));
  const report={version:1,evaluationId:manifest.evaluationId,datasetId:dataset.datasetId,datasetSHA256:hash(datasetBytes),runsSHA256:hash(runsBytes),
    evaluatorSHA256:evaluator,createdAt:new Date().toISOString(),
    acceptance:'not-assessed',scope:selected.every(sample=>sample.split==='development')?'development-only':'mixed-development-validation-descriptive',
    layers:{L1:'raw-output-preserved; character/geometry scoring not implemented',L2:'field/basis replay scored',L3:'explicit rejection cases scored; full validator certification not assessed',L4:'measured per-run metrics only; no inferred latency or P95',L5:'not implemented'},
    summary,formalCore:aggregate('formalCore'),formalSupported:aggregate('formalSupported'),wholeTables:{correct:samples.filter(sample=>sample.wholeTableCorrect).length,denominator:samples.length},
    strata,samples};
  // Create a fresh directory only after all inputs have been validated; never overwrite evidence.
  await mkdir(outputDirectory);
  await writeFile(path.join(outputDirectory,'report.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});
  return report;
}

if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    const args=process.argv.slice(2);
    if(args.length!==6||args[0]!=='--dataset'||args[2]!=='--runs'||args[4]!=='--output')throw Error('Usage: node eval/run.mjs --dataset DATASET --runs RUNS --output NEW_DIRECTORY');
    const result=await runEvaluation(args[1],args[3],args[5]);
    console.log(JSON.stringify({evaluationId:result.evaluationId,scope:result.scope,summary:result.summary,acceptance:result.acceptance}));
  } catch(error) {console.error(error.message);process.exitCode=1;}
}
