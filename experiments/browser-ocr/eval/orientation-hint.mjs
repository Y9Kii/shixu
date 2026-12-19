// Serialized into the pinned evaluation Worker. Keep this function self-contained.
export function orientationHint(boxes, decoded) {
  if (boxes.length < 18 || decoded.length !== 12) return 0;
  let vertical = 0, horizontal = 0;
  for (const {poly} of boxes) {
    const length = (a,b) => Math.hypot(poly[a][0]-poly[b][0],poly[a][1]-poly[b][1]);
    const width = length(0,1), height = length(0,3);
    if (!(width > 0 && height > 0)) return 0;
    if (height >= 1.5*width) vertical++;
    if (width >= 1.5*height) horizontal++;
  }
  const sideways = vertical >= boxes.length * .6;
  const flat = horizontal >= boxes.length * .5 && !vertical;
  if (!sideways && !flat) return 0;
  const words = decoded.filter(r => r.text && Number.isFinite(r.score));
  if (words.length < 4) return 0;
  const markers = words.filter(r => /营养成分|每(?:100|份)|能量|蛋白|脂肪|碳水|千焦|NRV/i.test(r.text));
  const strong = words.filter(r => r.score >= .85).length;
  // The SDK turns tall crops counterclockwise before recognition.
  if (sideways && strong >= 3 && markers.length >= 2) return 270;
  if (markers.length || strong > 1) return 0;
  const scores = words.map(r=>r.score).sort((a,b)=>a-b);
  if (scores[Math.floor(scores.length/2)] > .60) return 0;
  return sideways ? 90 : 180;
}
