import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {evaluateG9} from './g9.mjs';
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
try{
 const args=process.argv.slice(2);
 if(args.length!==4||args[0]!=='--cases'||args[2]!=='--report')throw Error('usage: node g9-run.mjs --cases cases.json --report new-report.json');
 const bytes=await readFile(args[1]),cases=JSON.parse(bytes),report=evaluateG9(cases),codeSHA256={};
 for(const name of ['g9-run.mjs','g9.mjs','../unit-review.mjs'])codeSHA256[name]=sha(await readFile(new URL(name,import.meta.url)));
 await writeFile(args[3],JSON.stringify({createdAt:new Date().toISOString(),scope:'token-diagnostic-not-field-accuracy',inputSHA256:sha(bytes),codeSHA256,provenance:'caller-supplied; image hashes must be verified by experiment runner',report},null,2),{flag:'wx'});
 console.log(JSON.stringify({inputKind:report.inputKind,cases:report.results.length,acceptance:report.acceptance}));
}catch(error){console.error(error.message);process.exitCode=1;}
