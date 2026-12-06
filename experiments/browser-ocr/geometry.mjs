export function cropRect(r,width,height){
 const n=Object.fromEntries(Object.entries(r).map(([k,v])=>[k,Number(v)]));
 if(!Object.values(n).every(Number.isFinite)||n.w<=0||n.h<=0)throw Error('裁剪范围不能为空');
 const x=Math.max(0,Math.min(width-1,Math.round(n.x*width/100))),y=Math.max(0,Math.min(height-1,Math.round(n.y*height/100)));
 return {x,y,w:Math.max(1,Math.min(width-x,Math.round(n.w*width/100))),h:Math.max(1,Math.min(height-y,Math.round(n.h*height/100)))};
}
export function readValue(text){const m=text.trim().match(/^(\d+(?:\.\d+)?)\s*(千焦|千卡|毫克|微克|克|kJ|kcal|mg|μg|g)$/i);return m?{value:m[1],unit:m[2]}:null;}
