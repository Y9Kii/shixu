// Rectangles are supplied after visual annotation, never inferred from pixels.
export function applyManualMask({width,height,rgba,rects,protectedRects,fillRGB}){
 if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||!(rgba instanceof Uint8Array)||rgba.length!==width*height*4)throw Error('invalid RGBA shape');
 if(!Array.isArray(rects)||!Array.isArray(protectedRects)||!protectedRects.length||!Array.isArray(fillRGB)||fillRGB.length!==3||!fillRGB.every(v=>Number.isInteger(v)&&v>=0&&v<=255))throw Error('explicit masks, target protection and RGB required');
 const valid=r=>['x','y','w','h'].every(k=>Number.isInteger(r[k]))&&r.x>=0&&r.y>=0&&r.w>0&&r.h>0&&r.x+r.w<=width&&r.y+r.h<=height;
 if(![...rects,...protectedRects].every(valid))throw Error('rectangle outside image');
 const inside=(x,y,r)=>x>=r.x&&x<r.x+r.w&&y>=r.y&&y<r.y+r.h;
 const result=rgba.slice(),mask=new Uint8Array(width*height),selected=new Uint8Array(width*height);
 for(const r of rects){
  if((r.w===width&&(r.y===0||r.y+r.h===height))||(r.h===height&&(r.x===0||r.x+r.w===width)))throw Error('whole-edge masking forbidden');
  for(let y=r.y;y<r.y+r.h;y++)for(let x=r.x;x<r.x+r.w;x++){
   if(protectedRects.some(p=>inside(x,y,p)))throw Error('mask overlaps protected target');
   const offset=(y*width+x)*4;
   selected[y*width+x]=1;
   for(let c=0;c<3;c++)result[offset+c]=fillRGB[c];
  }
 }
 if(Array.from({length:width},(_,x)=>selected[x]).every(Boolean)||Array.from({length:width},(_,x)=>selected[(height-1)*width+x]).every(Boolean)||Array.from({length:height},(_,y)=>selected[y*width]).every(Boolean)||Array.from({length:height},(_,y)=>selected[y*width+width-1]).every(Boolean))throw Error('whole-edge masking forbidden by rectangle union');
 let changedPixels=0;
 for(let i=0;i<mask.length;i++)if([0,1,2].some(c=>result[i*4+c]!==rgba[i*4+c])){mask[i]=255;changedPixels++;}
 return {rgba:result,mask,changedPixels};
}
