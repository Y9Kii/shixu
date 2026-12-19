// Diagnostic only. Hypotheses never replace source text or enter save flows.
const canonical=unit=>({克:'g',毫克:'mg',微克:'ug','μg':'ug','µg':'ug',千焦:'kj',千卡:'kcal'}[unit]??unit.toLowerCase());
const normalized=text=>text.normalize('NFKC').replace(/\s/g,'');
const scalar=/^(\d+(?:\.\d+)?)(千焦|千卡|毫克|微克|克|kcal|kJ|mg|ug|μg|g)(?:\([a-zA-Z]+\))?$/i;
export function reviewUnitToken({text,allowedUnits=[],source=null,peerUnits=[],secondary=[]}){
 if(typeof text!=='string'||!Array.isArray(allowedUnits)||!allowedUnits.every(u=>typeof u==='string'))throw Error('text and explicit unit policy required');
 const allowed=[...new Set(allowedUnits.map(canonical))].filter(u=>['g','mg','ug','kj','kcal'].includes(u));
 const token=normalized(text),parsed=token.match(scalar);
 const result={original:{text,source:structuredClone(source)},status:'not-applicable',candidateText:null,changed:false,requiresConfirmation:true,hypotheses:[],reasons:[],
  evidence:{allowedUnits:allowed,matchingPeerUnitCount:peerUnits.filter(u=>typeof u==='string'&&allowed.includes(canonical(u))).length,secondary:structuredClone(secondary),scoreMeaning:'line-average-not-character-probability'}};
 if(!allowed.length){result.reasons.push('unknown-unit-policy');return result;}
 if(parsed){
  if(!allowed.includes(canonical(parsed[2]))){result.status='needs-review';result.reasons.push('incompatible-unit');return result;}
  // Neither secondary confidence nor row consensus can rewrite a real digit.
  if(secondary.some(item=>typeof item.text==='string'&&normalized(item.text)!==token)){
   result.status='needs-review';result.reasons.push('secondary-disagreement');return result;
  }
  result.status='unchanged';result.candidateText=text;return result;
 }
 if(/^\d+(?:\.\d+)?$/.test(token)){
  result.status='needs-review';result.reasons.push('unit-missing');
  for(const unit of allowed)result.hypotheses.push({text:token+unit,reason:'unit-omitted',adopted:false});
  const prefix=token.slice(0,-1);
  if(token.endsWith('9')&&/^\d+(?:\.\d+)?$/.test(prefix)&&allowed.includes('g')){
   result.reasons.push('g9-ambiguous');result.hypotheses.push({text:prefix+'g',reason:'g-read-as-9',adopted:false});
  }
 }else if(!token.includes('%')){result.status='needs-review';result.reasons.push('unsupported-token');}
 return result;
}
