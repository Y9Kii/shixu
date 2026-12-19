// Standalone: serialized into the pinned desktop evaluation Worker.
// Require two vertically separated, independently labelled nutrition blocks.
// A missing witness means "keep decoding", never "single table".
export function stackedTables(boxes, decoded, threshold) {
  if (!Number.isFinite(threshold) || decoded.length < 12 || decoded.length >= boxes.length) return null;
  const items = [];
  const seen = new Set();
  for (const {inputIndex:i, text, score} of decoded) {
    if (!Number.isInteger(i) || seen.has(i) || !boxes[i]) return null;
    seen.add(i);
    if (!text || !Number.isFinite(score) || score < Math.max(.85, threshold) || score > 1) continue;
    const poly = boxes[i].poly;
    if (poly?.length !== 4 || !poly.every(p => Number.isFinite(p[0]) && Number.isFinite(p[1]))) return null;
    const xs=poly.map(p=>p[0]), ys=poly.map(p=>p[1]);
    const l=Math.min(...xs), r=Math.max(...xs), t=Math.min(...ys), b=Math.max(...ys);
    if (l>=r || t>=b) return null;
    items.push({i, text:text.normalize('NFKC').replace(/\s/g,''), x:(l+r)/2, y:(t+b)/2, h:b-t, l,r,t,b});
  }
  const headers=items.filter(a=>/^每100(?:克(?:\(g\))?|g|毫升(?:\(ml\))?|ml)$/i.test(a.text));
  if (headers.length < 2) return null;
  const blocks=[];
  for (const header of headers) {
    const {x,y,h}=header;
    const one=(re,match)=>{
      const hits=items.filter(a=>re.test(a.text) && a.h>=.4*h && a.h<=1.8*h && match(a));
      return hits.length===1 ? hits[0] : null;
    };
    const project=one(/^项目$/,a=>a.r<header.l && Math.abs(a.y-y)<.55*h);
    const nrv=one(/^(?:营养素参考值|NRV)%$/i,a=>a.x>header.r && Math.abs(a.y-y)<.55*h);
    if (!project || !nrv) continue;
    const below=a=>a.y-y>.55*h && a.y-y<1.8*h;
    const energy=one(/^能量$/,a=>below(a) && Math.abs(a.x-project.x)<h);
    if (!energy) continue;
    const value=one(/^[1-9]\d*千焦(?:\(kj\))?$/i,a=>below(a) && Math.abs(a.y-energy.y)<.5*h && Math.abs(a.x-x)<1.5*h);
    const protein=one(/^蛋白质$/,a=>Math.abs(a.x-project.x)<h && a.y-energy.y>.4*h && a.y-energy.y<1.6*h);
    if (!value || !protein) continue;
    const group=[project,header,nrv,energy,value,protein];
    blocks.push({header,project,value:value.text.match(/^\d+/)[0],indices:group.map(a=>a.i),
      top:Math.min(...group.map(a=>a.t)),bottom:Math.max(...group.map(a=>a.b))});
  }
  blocks.sort((a,b)=>a.top-b.top);
  for (const a of blocks) for (const b of blocks) {
    const gap=Math.max(a.header.h,b.header.h);
    if (b.top-a.bottom<gap || a.value===b.value || a.header.text.toLowerCase()!==b.header.text.toLowerCase() ||
        Math.abs(a.project.x-b.project.x)>2*gap || Math.abs(a.header.x-b.header.x)>2*gap) continue;
    return [a.indices,b.indices];
  }
  return null;
}
