const names=['反式脂肪酸','反式脂肪','饱和脂肪','碳水化合物','膳食纤维','维生素C','蛋白质','能量','脂肪','肌酸','糖','钠','钙'];
const clean=t=>String(t).normalize('NFKC').replace(/\s/g,'').replace(/^[一—\-]+/,'');
function info(item){const xs=item.poly.map(p=>p[0]),ys=item.poly.map(p=>p[1]);return {...item,left:Math.min(...xs),right:Math.max(...xs),top:Math.min(...ys),bottom:Math.max(...ys),cx:xs.reduce((a,b)=>a+b)/4,cy:ys.reduce((a,b)=>a+b)/4,h:Math.max(...ys)-Math.min(...ys),text:clean(item.text)};}
function label(text){return names.find(n=>{if(!text.startsWith(n))return false;const rest=text.slice(n.length);return rest===''||/^\((乳糖|一水肌酸)\)$/.test(rest)||magnitude(rest);});}
function magnitude(text){const m=text.match(/^(\d+(?:\.\d+)?)(千焦|千卡|毫克|微克|克|kcal|kJ|mg|μg|g)(?:\([a-zA-Z]+\))?$/i);return m?{value:m[1],unit:m[2]}:null;}
function compatible(name,value){return name==='能量'?/^(千焦|千卡|kJ|kcal)$/i.test(value.unit):['钠','钙','维生素C'].includes(name)?/^(毫克|mg)$/i.test(value.unit):/^(克|g)$/i.test(value.unit);}
// NFKC maps both colon forms to ":". Require the entire declaration, including
// an optional package count, so a sentence or a second amount cannot qualify.
export const servingDeclaration=/^每份:((?:[1-9]\d*(?:\.\d+)?|0\.\d*[1-9]\d*))(毫升|mL|ml|克|g)(?:\([1-9]\d*(?:盒|袋|包|瓶|片|杯)\))?$/;
function basisOf(items){
 const found=[];
 for(const {text} of items){
  const hundred=text.match(/每100(毫升|mL|ml|克|g)/);
  if(hundred){
   found.push({kind:/^(毫升|ml)$/i.test(hundred[1])?'per100ml':'per100g',amount:'100',unit:hundred[1],raw:text});
   continue;
  }
  const serving=text.match(/每份\(?(\d+(?:\.\d+)?)(毫升|mL|ml|克|g)/)??text.match(servingDeclaration);
  if(serving)found.push({kind:'perServing',amount:serving[1],unit:serving[2],raw:text});
 }
 return found.length===1?found[0]:{kind:'unknown',amount:null,unit:null,raw:null};
}
// Polygon ordering follows the OCR adapter contract: TL, TR, BR, BL.
const boxEvidence=i=>({index:i.index,text:i.originalText,poly:i.poly,score:i.score});
function direction(i){
 const dx=(i.poly[1][0]-i.poly[0][0])+(i.poly[2][0]-i.poly[3][0]);
 return dx>0?((i.poly[1][1]-i.poly[0][1])+(i.poly[2][1]-i.poly[3][1]))/dx:null;
}
function consensus(items){
 const angles=items.filter(i=>(label(i.text)||magnitude(i.text))&&(i.right-i.left)>=2*i.h).map(direction).filter(x=>x!==null&&Math.abs(x)<=.25).sort((a,b)=>a-b);
 if(angles.length<3)return null;
 const median=values=>values.length%2?values[(values.length-1)/2]:(values[values.length/2-1]+values[values.length/2])/2;
 const slope=median(angles),spread=median(angles.map(x=>Math.abs(x-slope)).sort((a,b)=>a-b));
 return spread<=.08?slope:null;
}
function alignment(i,v,common){
 const a=direction(i),b=direction(v);
 const reliable=a!==null&&b!==null&&Math.abs(a)<=.25&&Math.abs(b)<=.25&&Math.abs(a-b)<=.12;
 const short=(i.right-i.left)<1.5*i.h||(v.right-v.left)<1.5*v.h;
 const compatibleDirection=box=>{
  if((box.right-box.left)<1.5*box.h)return true;
  const slope=direction(box);
  return slope!==null&&Math.abs(slope-common)<=.12;
 };
 const useCommon=short&&common!==null&&compatibleDirection(i)&&compatibleDirection(v);
 // If consensus conflicts with a measurable box, do not average in the
 // unreliable short-box direction either. Retain the old horizontal gate.
 const usePair=reliable&&!(short&&common!==null&&!useCommon);
 const slope=useCommon?common:usePair?(a+b)/2:0;
 const ys=box=>box.poly.map(([x,y])=>(y-slope*x)/Math.hypot(1,slope));
 const height=box=>{const values=ys(box);return Math.max(...values)-Math.min(...values);};
 const residual=Math.abs((v.cy-i.cy)-slope*(v.cx-i.cx))/Math.hypot(1,slope);
 const tolerance=Math.max(height(i),height(v))*.45;
 return {slope,method:useCommon?'text-direction-consensus':usePair?'pair-direction':'horizontal-fallback',residual,tolerance,
  reason:residual<=tolerance?'aligned':usePair||useCommon?'outside-row':'direction-conflict'};
}
export function tableCandidates(raw){
 const items=raw.map((item,index)=>({...info(item),index,originalText:item.text}));
 const common=consensus(items);
 const provisional=[];
 for(const i of items){
  const n=label(i.text);if(!n)continue;
  const own=magnitude(i.text.slice(n.length));
  const candidates=items.filter(v=>v!==i&&v.cx>i.cx&&/^\d/.test(v.text)).map(v=>{
   const geometry=alignment(i,v,common);
   const value=magnitude(v.text);
   return {item:v,...geometry,reason:!value?'invalid-magnitude':!compatible(n,value)?'incompatible-unit':geometry.reason};
  });
  const possible=candidates.filter(v=>v.reason==='aligned');
  const selected=own&&compatible(n,own)?i:possible.length===1?possible[0].item:null;
  provisional.push({i,n,own,selected,candidates,reason:selected?'unique-value':possible.length>1?'ambiguous-values':'no-compatible-value'});
 }
 // Local alignment alone is insufficient: never reuse one value for two labels.
 const owners=new Map();
 for(const row of provisional)if(row.selected){const id=row.selected.index;owners.set(id,(owners.get(id)??0)+1);}
 const rows=provisional.map(row=>{
  const {i,n,own,candidates}=row;
  const shared=row.selected&&owners.get(row.selected.index)>1;
  const selected=shared?null:row.selected;
  const picked=selected?(selected===i?own:magnitude(selected.text)):null;
  return {name:n,value:picked?.value??null,unit:picked?.unit??null,labelRaw:i.text,valueRaw:selected?.text??null,requiresConfirmation:true,
   warning:!picked?'未找到唯一对应数值，请人工核对':Math.min(i.score,selected.score)<.95?'识别分数偏低，请核对':null,
   evidence:{labelBox:boxEvidence(i),selectedValueBox:selected?boxEvidence(selected):null,reason:shared?'shared-value':row.reason,
    candidates:candidates.map(({item,...geometry})=>({valueBox:boxEvidence(item),...geometry}))}};
 });
 return {basis:basisOf(items),rows,consumedAmount:null,netContent:null,requiresConfirmation:true};
}
export function suggestRegion(raw,width,height){const items=raw.map(info);const title=items.find(i=>i.text.includes('营养成分表'));const anchors=items.filter(i=>label(i.text)&&(!title||i.cy>title.cy));if(!title||anchors.length<3)return null;const bottom=Math.max(...anchors.map(a=>a.bottom));const band=items.filter(i=>i.cy>=title.top-title.h&&i.cy<=bottom+title.h);const left=Math.max(0,Math.min(...band.map(i=>i.left))-width*.02),top=Math.max(0,title.top-height*.02),right=Math.min(width,Math.max(...band.map(i=>i.right))+width*.02),end=Math.min(height,bottom+title.h*1.5);return {x:left/width*100,y:top/height*100,w:(right-left)/width*100,h:(end-top)/height*100};}
