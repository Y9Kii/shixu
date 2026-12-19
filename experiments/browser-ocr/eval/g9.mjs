import {reviewUnitToken} from '../unit-review.mjs';
const ratio=(numerator,denominator)=>({numerator,denominator,rate:denominator?numerator/denominator:null});
const same=(a,b)=>a.normalize('NFKC').replace(/\s/g,'')===b.normalize('NFKC').replace(/\s/g,'');
export function evaluateG9(cases){
 if(!Array.isArray(cases)||!cases.length)throw Error('nonempty g9 cases required');
 const kinds=new Set(cases.map(c=>c.inputKind));
 if(kinds.size!==1)throw Error('mixed real/synthetic cases');
 if(!['real','synthetic'].includes(cases[0].inputKind))throw Error('invalid input kind');
 const ids=new Set(),results=[];
 for(const c of cases){
  if(typeof c.id!=='string'||!c.id.length||ids.has(c.id))throw Error('missing/duplicate case id');ids.add(c.id);
  if(!['g9-confusion','correct-nine','correct-other','unit-omission','other-error'].includes(c.kind))throw Error('invalid case kind');
  if(typeof c.truthText!=='string'||typeof c.text!=='string')throw Error('literal truth and OCR text required');
  if(c.kind.startsWith('correct-')&&!same(c.text,c.truthText))throw Error('correct case must match literal truth');
  if(c.kind==='correct-nine'&&!c.text.includes('9'))throw Error('correct-nine requires a real nine');
  const review=reviewUnitToken(c),effectiveText=review.candidateText??review.original.text;
  results.push({id:c.id,kind:c.kind,truthText:c.truthText,review,effectiveText,changed:effectiveText!==c.text,correct:same(effectiveText,c.truthText),severeIfAdopted:c.severeIfAdopted===true});
 }
 const confusion=results.filter(r=>r.kind==='g9-confusion'),changed=results.filter(r=>r.changed),nines=results.filter(r=>r.kind==='correct-nine'),correct=results.filter(r=>r.kind.startsWith('correct-'));
 return {version:1,inputKind:cases[0].inputKind,acceptance:'not-assessed',
  confusionCorrection:ratio(confusion.filter(r=>r.changed&&r.correct).length,confusion.length),
  wrongCorrection:ratio(changed.filter(r=>!r.correct).length,changed.length),
  falseCorrectionOnCorrect:ratio(correct.filter(r=>r.changed&&!r.correct).length,correct.length),
  realNinePreservation:ratio(nines.filter(r=>!r.changed&&r.correct).length,nines.length),
  severeUnflaggedWrongCandidates:results.filter(r=>r.severeIfAdopted&&!r.correct&&r.review.candidateText!==null&&r.review.status!=='needs-review').length,
  results};
}
