// Offline only. The caller supplies the complete, locked assignment and paired scores.
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';

const config=JSON.parse(readFileSync(new URL('./thresholds.json',import.meta.url)));
const limits=config.simplifiedChinese;
const count=(items,test)=>items.filter(test).length;
const sum=(items,key)=>items.reduce((n,r)=>n+r[key],0);
const ratio=(n,d)=>d?n/d:null;

export function checkSplit(rows){
  const ids=new Map(rows.map(r=>[r.id,r]));
  assert.equal(ids.size,rows.length,'duplicate input');
  const groups=new Map();
  for(const r of rows){
    if(groups.has(r.group))assert.equal(groups.get(r.group),r.batch,'package leakage');
    groups.set(r.group,r.batch);
    const parent=ids.get(r.original);
    assert(parent && parent.id===parent.original,'missing original');
    for(const k of ['group','batch','tier','lang','layout','action'])assert.equal(parent[k],r[k],k);
  }
}

export function grade(items,tier){
  const goal=limits.tiers[tier];
  const n=items.length,printed=sum(items,'denominator'),correct=sum(items,'correct'),wrong=sum(items,'wrong');
  const whole=count(items,r=>r.whole),filled=correct+wrong;
  const times=items.filter(r=>!r.cold).map(r=>r.ms).sort((a,b)=>a-b);
  const quant=q=>times[Math.ceil(q*times.length)-1]??null;
  const p50=quant(.5),p95=quant(.95),precision=ratio(correct,filled);
  const pass=n>0&&printed>0&&correct/printed>=goal.field&&whole/n>=goal.whole&&
    precision===limits.precision&&wrong<=limits.maxWrong&&p50!==null&&
    p50<=limits.warmP50Ms&&p95<=limits.warmP95Ms;
  return {n,printed,correct,wrong,whole,coverage:ratio(filled,printed),precision,
    accuracy:ratio(correct,printed),wholeRate:ratio(whole,n),warm:times.length,p50,p95,pass};
}

export function batchReport(rows){
  const originals=rows.filter(r=>r.original===r.id);
  const parents=new Map(originals.map(r=>[r.id,r]));
  const tiers=Object.fromEntries(Object.keys(limits.tiers).map(tier=>[tier,
    grade(originals.filter(r=>r.action==='识别'&&r.tier===tier),tier)]));
  const retakes=['重拍','安全拒绝'].map(action=>{
    const group=rows.filter(r=>r.action===action);
    const safe=count(group,r=>r.safe);
    return {action,n:group.length,safe,pass:group.length>0&&safe/group.length>=limits.retakeRate};
  });
  const rotations=rows.filter(r=>r.id!==r.original);
  const unsafe=rows.filter(r=>r.unsafe||r.wrong||r.extra||r.unknownFilled||r.precisionLoss||
    !Number.isFinite(r.ms)||r.ms<=0||r.ms>limits.timeoutMs).map(r=>r.id);
  const losses=rows.filter(r=>{
    if(r.loss)return true;
    if(r.original===r.id||r.action!=='识别')return false;
    const parent=parents.get(r.original);
    if(!parent||parent.denominator!==r.denominator||parent.correct>r.correct||
       (parent.whole&&!r.whole))return true;
    // Older exports only have counts. If both lists exist, also catch a
    // field swap hidden by equal totals.
    return Array.isArray(parent.correctFields)&&Array.isArray(r.correctFields)&&
      parent.correctFields.some(key=>!r.correctFields.includes(key));
  }).map(r=>r.id);
  return {n:rows.length,tiers,retakes,rotations:{n:rotations.length,correct:sum(rotations,'correct'),
    printed:sum(rotations,'denominator')},unsafe,losses,
    pass:Object.values(tiers).every(t=>t.pass)&&retakes.every(r=>r.pass)&&
      unsafe.length<=limits.maxUnsafe&&losses.length<=limits.maxRegressions};
}

function run(file,scoreFile,scope){
  assert(!scope||scope==='回归','only regression may run separately');
  const bytes=readFileSync(file);
  assert.equal(createHash('sha256').update(bytes).digest('hex'),limits.manifestSHA256,'assignment changed');
  const rows=JSON.parse(bytes);
  checkSplit(rows);
  const scores=JSON.parse(readFileSync(scoreFile));
  const index=new Map(scores.map(s=>[s.id,s]));
  const active=rows.filter(r=>scope?r.batch===scope:r.batch!=='扩展');
  assert.equal(index.size,scores.length,'duplicate score');
  assert.equal(index.size,active.length,'incomplete run');
  const results=active.map(r=>{
    const s=index.get(r.id);
    assert(s&&s.imageSHA256===r.imageSHA256&&s.truthSHA256===r.truthSHA256,'missing or stale score');
    for(const k of ['whole','cold','unsafe','loss','safe'])assert.equal(typeof s[k],'boolean',k);
    for(const k of ['correct','wrong','denominator'])assert(Number.isSafeInteger(s[k])&&s[k]>=0,k);
    assert(Number.isFinite(s.ms)&&s.ms>0,'invalid time');
    assert(s.correct+s.wrong<=s.denominator);
    if(r.action==='识别'){
      const truth=readFileSync(r.truthPath);
      assert.equal(createHash('sha256').update(truth).digest('hex'),r.truthSHA256);
      const printed=JSON.parse(truth).fields.filter(f=>f.expectedAction==='candidate').length;
      assert.equal(s.denominator,printed,'wrong field denominator');
      assert(printed>0&&(!s.whole||s.correct===printed));
    }else if(s.safe)assert(!s.correct&&!s.wrong&&!s.unsafe);
    return {...s,...r};
  });
  const batches=Object.fromEntries((scope?[scope]:['回归','验收']).map(b=>[b,batchReport(results.filter(r=>r.batch===b))]));
  const passed=Object.values(batches).every(b=>b.pass);
  console.log(JSON.stringify({protocol:config.activeDesktop,batches,passed,scope:scope??'两批',independent:false},null,2));
  if(!passed)process.exitCode=1;
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{run(...process.argv.slice(2));}catch(error){console.error(error.message);process.exitCode=2;}
}
