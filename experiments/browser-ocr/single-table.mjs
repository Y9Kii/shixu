import {tableCandidates,servingDeclaration} from './table.mjs';

export const coreFields=Object.freeze([
  ['energy','能量'],['protein','蛋白质'],['fat','脂肪'],['carbs','碳水化合物'],['fiber','膳食纤维']
].map(([fieldId,name])=>Object.freeze({fieldId,name})));
export const singlePhotoHint='每次上传一张照片，照片中请只保留一张营养成分表。';
export const acceptPhotoSelection=files=>files?.length===1;
const clean=text=>text.normalize('NFKC').replace(/\s/g,'').replace(/^[一—\-]+/,'');
const valid=item=>typeof item?.text==='string'&&Number.isFinite(item.score)&&Array.isArray(item.poly)&&item.poly.length===4&&item.poly.every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite))&&Math.abs(item.poly.reduce((sum,p,i)=>{const next=item.poly[(i+1)%4];return sum+p[0]*next[1]-next[0]*p[1];},0))>0;
function bounds(item){const xs=item.poly.map(p=>p[0]),ys=item.poly.map(p=>p[1]);return {l:Math.min(...xs),r:Math.max(...xs),t:Math.min(...ys),b:Math.max(...ys)};}
function overlap(a,b){
  const x=bounds(a),y=bounds(b),area=q=>(q.r-q.l)*(q.b-q.t);
  const intersection=Math.max(0,Math.min(x.r,y.r)-Math.max(x.l,y.l))*Math.max(0,Math.min(x.b,y.b)-Math.max(x.t,y.t));
  return intersection>0&&intersection/(area(x)+area(y)-intersection)>=.6;
}
// Cover every core-label form the legacy parser accepts, including its
// qualifiers; conservatively include malformed numeric suffixes as anchors.
const coreName=text=>coreFields.find(f=>text===f.name||text.startsWith(f.name)&&/^(?:\d|\((?:乳糖|一水肌酸)\)$)/.test(text.slice(f.name.length)))?.name??null;
const basisText=text=>/每100(?:毫升|ml|克|g)|每份\(?\d+(?:\.\d+)?(?:毫升|ml|克|g)/i.test(text)||servingDeclaration.test(text);
const boxEvidence=(item,index)=>({index,text:item.text,poly:item.poly,score:item.score});

// A serving size alone can be a second column. Only discount a separate
// package-count sentence below the entire table, never another bare header.
function packageFootnote(items,evidence,counts){
  const {basisBoxes,titleBoxes,coreLabelBoxes}=evidence;
  if(basisBoxes.length!==2||titleBoxes.length!==1||
     !coreFields.slice(0,4).every(f=>counts.get(f.name)===1))return null;
  const header=basisBoxes.find(b=>/^每100(?:克|g|毫升|ml)(?:\((?:g|ml)\))?$/i.test(clean(b.text)));
  if(!header)return null;
  const headerBottom=bounds(header).b;
  if(bounds(titleBoxes[0]).b>headerBottom||coreLabelBoxes.some(b=>bounds(b).t<headerBottom))return null;
  const note=basisBoxes.find(b=>b!==header);
  if(!/^每份\d+(?:\.\d+)?(?:克|g|毫升|ml)[,。](?:约?\d+[\u4e00-\u9fff]{1,8},)?本包装约?含[1-9]\d*份。?(?:NRV=营养素参考值)?$/i.test(clean(note.text)))return null;
  const top=bounds(note).t;
  return items.every(({item,index})=>index===note.index||bounds(item).b<=top)?note:null;
}

// Conservative evidence guard, not a dedicated table detector. It cannot certify
// an unseen second table when OCR misses every anchor belonging to that table.
export function singleTableCandidates(raw){
  const evidence={basisBoxes:[],titleBoxes:[],coreLabelBoxes:[],duplicateIndexes:[],invalidIndexes:[]};
  const items=[];
  if(!Array.isArray(raw))raw=[];
  raw.forEach((item,index)=>{
    if(!valid(item)){evidence.invalidIndexes.push(index);return;}
    if(items.some(other=>clean(other.item.text)===clean(item.text)&&overlap(other.item,item))){evidence.duplicateIndexes.push(index);return;}
    items.push({item,index,text:clean(item.text)});
  });
  for(const {item,index,text} of items){
    if(basisText(text))evidence.basisBoxes.push(boxEvidence(item,index));
    if(text.includes('营养成分表'))evidence.titleBoxes.push(boxEvidence(item,index));
    const name=coreName(text);if(name)evidence.coreLabelBoxes.push({...boxEvidence(item,index),name});
  }
  const counts=new Map();for(const box of evidence.coreLabelBoxes)counts.set(box.name,(counts.get(box.name)??0)+1);
  const note=packageFootnote(items,evidence,counts);
  if(note){
    evidence.packageFootnote=note;
    evidence.basisBoxes=evidence.basisBoxes.filter(b=>b!==note);
    items.splice(items.findIndex(x=>x.index===note.index),1);
  }
  const multiple=evidence.basisBoxes.length>1||evidence.titleBoxes.length>1||[...counts.values()].some(n=>n>1);
  const rejected=(status,message)=>({policyVersion:'core-single-table-v1',status,message,evidence,basis:{kind:'unknown',amount:null,unit:null,raw:null},rows:[],requiresConfirmation:true,consumedAmount:null,netContent:null});
  if(multiple)return rejected('retake-multiple-tables','检测到多张表或重复营养列，请裁剪至一张完整营养成分表后重新识别。');
  const enoughAnchors=counts.size>=2||(counts.size>=1&&evidence.titleBoxes.length===1);
  if(evidence.invalidIndexes.length||evidence.basisBoxes.length!==1||!enoughAnchors)return rejected('retake-uncertain-table','无法确认唯一营养表，请保留表头、计量基准和数值，裁剪或重新拍照。');
  const parsed=tableCandidates(items.map(x=>x.item));
  if(parsed.basis.kind==='unknown')return rejected('retake-uncertain-table','计量基准不明确，请拍清每100克、每100毫升或每份标注后重新识别。');
  // Keep the legacy parser untouched; restore its local indexes to raw OCR indexes.
  const restore=box=>box?{...box,index:items[box.index].index}:null;
  const rows=coreFields.map(({fieldId,name})=>{
    const row=parsed.rows.find(r=>r.name===name);
    if(!row)return {fieldId,name,value:null,unit:null,labelRaw:null,valueRaw:null,requiresConfirmation:true,warning:'标签未识别或未标注，保留未知，请核对原图',evidence:{reason:'missing-label',labelBox:null,selectedValueBox:null,candidates:[]}};
    return {...row,fieldId,evidence:{...row.evidence,labelBox:restore(row.evidence.labelBox),selectedValueBox:restore(row.evidence.selectedValueBox),candidates:row.evidence.candidates.map(c=>({...c,valueBox:restore(c.valueBox)}))}};
  });
  return {...parsed,policyVersion:'core-single-table-v1',status:'single-table-candidate',message:'仅显示五项核心候选，请对照原图核对；缺项保持未知。',evidence,rows};
}
