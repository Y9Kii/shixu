import { bounds } from './review.mjs';

// The frozen runtime already supports single-thread WASM on LAN HTTP.
export async function scan(bitmap, signal) {
  const {createDesktopSession} = await import('../../../.qa/web50/trial-P11/browser-ocr/eval/desktop-runtime.mjs');
  if (signal.aborted) return;
  const session = await createDesktopSession({threads:1});
  let disposed = false;
  function release() {
    if (!disposed) {
      disposed = true;
      Promise.resolve(session.dispose()).catch(()=>{});
    }
  }
  signal.addEventListener('abort',release,{once:true});
  try {
    if (!signal.aborted) return await session.recognize(bitmap);
  } finally {
    signal.removeEventListener('abort',release);
    release();
  }
}

// Match P11's quarter turns, without keeping a second full-resolution bitmap.
export function preview({bitmap, angle, source}, cell) {
  const w = angle%180 ? bitmap.height : bitmap.width;
  const h = angle%180 ? bitmap.width : bitmap.height;
  const box = bounds(cell?.box);
  const label = bounds(cell?.label);
  let x=0,y=0,right=w,bottom=h;
  if(cell) {
    if(!box || !label || source?.width!==w || source?.height!==h ||
       Math.abs(label.cy-box.cy)>Math.max(box.b-box.t,label.b-label.t) ||
       Math.min(box.l,label.l,box.t,label.t)<0 || Math.max(box.r,label.r)>w || Math.max(box.b,label.b)>h) return '';
    const pad=Math.max(8,box.b-box.t)*0.45;
    x=Math.max(0, Math.min(box.l,label.l)-pad); y=Math.max(0,Math.min(box.t,label.t)-pad);
    right=Math.min(w,Math.max(box.r,label.r)+pad); bottom=Math.min(h,Math.max(box.b,label.b)+pad);
  }
  const c=document.createElement('canvas'), k=Math.min(1,1500/Math.max(right-x,bottom-y));
  c.width=Math.ceil((right-x)*k); c.height=Math.ceil((bottom-y)*k);
  const ctx=c.getContext('2d');
  ctx.scale(k,k);
  ctx.translate(([90,180].includes(angle)?w:0)-x,([180,270].includes(angle)?h:0)-y);
  ctx.rotate(angle*Math.PI/180);
  ctx.drawImage(bitmap,0,0);
  return c.toDataURL('image/jpeg',.92);
}
