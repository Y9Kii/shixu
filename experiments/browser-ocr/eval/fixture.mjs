// Synthetic file fixtures only. No real packaging text or private files.
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
export const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
export async function fixture(t) {
  const root=await mkdtemp(path.join(tmpdir(),'shixu-eval-'));
  t.after(async()=>{if(path.dirname(root)!==path.resolve(tmpdir()))throw Error('unsafe fixture cleanup');await rm(root,{recursive:true,force:true});});
  const save=async(name,data)=>{const body=typeof data==='string'?data:JSON.stringify(data);await writeFile(path.join(root,name),body);return sha(body);};
  const basis={kind:'per100g',amountRaw:'100',unitRaw:'g'};
  const field={columnId:'main',fieldId:'protein',labelRaw:'合成蛋白质',valueRaw:'0.50',unitRaw:'g',relation:'exact',upperRaw:null};
  const imageSHA256=await save('image.synthetic','synthetic image bytes, not a photograph');
  const truth={version:1,sampleId:'s1',imageSHA256,groupId:'g1',annotation:{method:'manual',reviewStatus:'draft',reviewer:'synthetic-fixture'},columns:[{columnId:'main',basis}],fields:[{...field,expectedAction:'candidate'}]};
  const truthSHA256=await save('truth.json',truth);
  const output={version:1,columns:truth.columns,fields:[{...field,action:'candidate',reasonCode:null}]};
  const outputSHA256=await save('output.json',output);
  const sample={sampleId:'s1',imagePath:'image.synthetic',imageSHA256,groupId:'g1',split:'development',primaryCategory:'clear',tags:['synthetic'],readability:'readable',annotationStatus:'draft',truthPath:'truth.json',truthSHA256};
  const dataset={version:1,datasetId:'synthetic',samples:[sample]};
  const runs={version:1,evaluationId:'synthetic-1',selection:['s1'],runs:[{runId:'r1',sampleId:'s1',imageSHA256,groupId:'g1',split:'development',outputPath:'output.json',outputSHA256,adapter:'normalized-v1',recordIndex:0,columnId:'main',transformation:{rotationDegrees:0,crop:null},model:{id:'synthetic',sdk:'none',ort:'none',weightsSHA256:[sha('synthetic')]},code:{commit:'a'.repeat(40),dirty:false,diffSHA256:sha('')},environment:{id:'fixture',kind:'synthetic',browser:'none',system:'none'},cacheState:'unknown',status:'success',inputKind:'synthetic'}]};
  await save('dataset.json',dataset);await save('runs.json',runs);
  return {root,save,dataset,runs,truth,output};
}
