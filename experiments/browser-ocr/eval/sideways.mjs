// Projection of local luminance changes along potential text lines.
// Geometry only selects strips. Require independent text evidence before rotating.
export function lineProfile(data,w,h,vertical){
 const width=vertical?w:h,height=vertical?h:w;
 const dx=vertical?1:w,dy=vertical?w:1;
 const edges=new Uint8Array(w*h);
 for(let y=1;y<height;y++)for(let x=0;x<width;x++){
   const i=y*dy+x*dx;
   edges[y*width+x]=Math.min(60,Math.max(0,Math.abs(data[i]-data[i-dy])-8));
 }
 let best={score:0};
 for(let k=-10;k<=10;k+=2){
   const profile=new Float64Array(width),slope=k/50;
   for(let y=1;y<height;y++){
     const shift=Math.round((y-height/2)*slope);
     const end=Math.min(width,width-shift);
     for(let x=Math.max(0,-shift);x<end;x++)profile[x]+=edges[y*width+x+shift];
   }
   let total=0;
   for(const v of profile)total+=v;
   if(!total)continue;
   for(const lag of [8,16,24]){
     let sum=0;
     for(let x=lag;x<width;x++)sum+=Math.abs(profile[x]-profile[x-lag]);
     const score=sum/total;
     if(score>best.score)best={score,slope,lag};
   }
 }
 return best;
}
export function preview(bitmap){
 const scale=Math.min(1,640/Math.max(bitmap.width,bitmap.height));
 const c=document.createElement('canvas'),w=c.width=Math.max(1,Math.round(bitmap.width*scale)),h=c.height=Math.max(1,Math.round(bitmap.height*scale));
 const ctx=c.getContext('2d');
 ctx.drawImage(bitmap,0,0,w,h);
 const pixels=ctx.getImageData(0,0,w,h).data,gray=new Uint8Array(w*h);
 for(let i=0;i<gray.length;i++)gray[i]=(pixels[4*i]+2*pixels[4*i+1]+pixels[4*i+2])>>2;
 const v=lineProfile(gray,w,h,true); const horizontal=lineProfile(gray,w,h,false);
 const samples=v.score>.5&&v.score>horizontal.score*1.3?strips(gray,w,h,v.slope):[];
 return {v,h:horizontal,samples,w,height:h};
}
// Estimate line centres in the deskewed profile, then read a short
// high-contrast portion of each in both directions.
function strips(gray,w,h,slope){
 const p=new Float64Array(w),grid=new Uint8Array(w*h);
 for(let y=1;y<h;y++){
   const off=Math.round((y-h/2)*slope);
   for(let x=Math.max(0,-off);x<Math.min(w,w-off);x++){
     const i=w*y+x+off;
     const g=Math.min(60,Math.max(0,Math.abs(gray[i]-gray[i-w])-8));
     grid[y*w+x]=g;p[x]+=g;
   }
 }
 const out=[];
 for(let x=4;x<w-4;x++){
   if(p[x]<p[x-1]||p[x]<=p[x+1]||p[x]<h*2)continue;
   let a=x,b=x;
   while(a>0&&p[a-1]>p[x]*.3)a--;
   while(b<w-1&&p[b+1]>p[x]*.3)b++;
   if(b-a<5||b-a>36)continue;
   const width=b-a+1;
   const span=width*6;
   let score=0,peak=0,end=0;
   for(let y=0;y<h;y++){
     for(let j=a;j<=b;j++)score+=grid[w*y+j]-(y>=span?grid[(y-span)*w+j]:0);
     if(score>peak){peak=score;end=y;}
   }
   out.push({x:(a+b)/2,y:end-span/2,size:width,score:peak/(width*span)});
 }
 const top=[];
 for(const v of out.sort((a,b)=>b.score-a.score)){
   if(v.x>=2*v.size&&v.x<=w-2*v.size&&v.y>=4*v.size&&v.y<=h-4*v.size&&top.every(r=>Math.abs(r.x-v.x)>Math.max(v.size,r.size)))top.push(v);
   if(top.length===2)break;
 }
 return top;
}
export async function direction(bitmap,replay){
 const start=performance.now(),meta=preview(bitmap),crops=[];
 if(meta.samples.length===2)for(const row of meta.samples){
   const x=(row.x+meta.v.slope*(row.y-meta.height/2))*bitmap.width/meta.w;
   const y=row.y*bitmap.height/meta.height;
   const size=row.size*bitmap.width/meta.w;
   for(const angle of [90,270]){
     const c=document.createElement('canvas');
     const width=c.width=Math.round(size*7),height=c.height=Math.round(size*1.5),ctx=c.getContext('2d');
     ctx.translate(width/2,height/2);
     ctx.rotate(angle*Math.PI/180+Math.atan(meta.v.slope));
     ctx.drawImage(bitmap,-x,-y);
     crops.push({width,height,rgba:ctx.getImageData(0,0,width,height).data});
   }
 }
 const results=crops.length?(await replay(crops)).results:[];
 return {...meta,results,angle:vote(results),ms:performance.now()-start};
}
export function vote(results){
 if(results.length!==4)return 0;
 const strong=(a,b)=>Number.isFinite(a.score)&&Number.isFinite(b.score)&&
   /[a-z\u4e00-\u9fff]{2}/i.test(a.text)&&a.score>=.8&&a.score-b.score>=.3;
 const [a,b,c,d]=results;
 if(strong(a,b)&&strong(c,d))return 90;
 if(strong(b,a)&&strong(d,c))return 270;
 return 0;
}
