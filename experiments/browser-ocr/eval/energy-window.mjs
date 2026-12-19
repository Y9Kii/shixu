// Opt-in desktop experiment. All coordinates here are in original image pixels.
const edges = item => item.poly.map(point => point[0]);
const exact = item => item.text.normalize('NFKC').replace(/\s/g, '');

export function energyWindow(raw, table, lines, band) {
  if (table.status !== 'single-table-candidate' || !band || band.w < 1280 ||
      table.rows[0].evidence.reason !== 'missing-label' ||
      !table.rows.slice(1,4).every(row => row.value != null && row.evidence.reason === 'unique-value')) return null;
  const {titleBoxes, basisBoxes} = table.evidence;
  const headers = raw.filter(item => exact(item) === '项目');
  const values = raw.filter(item => /^\d+(?:\.\d+)?(?:[干千]焦|千卡|kcal|kj)$/i.test(exact(item)));
  const labels = lines.filter(l => l.type === 'energy-label');
  const protein = table.rows[1].evidence;
  if (![titleBoxes, basisBoxes, headers, values].every(a => a.length === 1) ||
      !protein.selectedValueBox || !protein.labelBox ||
      !/^\d+千焦$/.test(exact(values[0])) || !(values[0].score >= .9) ||
      labels.length !== 3 || new Set(labels.map(l => l.h)).size !== 3 ||
      !labels.every(l => exact(l) === '能量' && l.score >= .7)) return null;

  const ys = values[0].poly.map(p => p[1]);
  const margin = Math.ceil((Math.max(...ys) - Math.min(...ys)) / 2);
  const x = Math.min(...edges(headers[0])) - margin;
  const anchors = [...titleBoxes, ...basisBoxes, ...headers, ...values, protein.labelBox, protein.selectedValueBox];
  const right = Math.max(...anchors.flatMap(edges)) + margin;
  if (x < band.x || right > band.x + band.w || right-x < 640 ||
      right-x > .85*band.w || band.h*640 < 320*(right-x) ||
      anchors.some(item => item.poly.some(([u,v]) => u < x || u > right || v < band.y || v > band.y+band.h))) return null;
  return {...band,x,w:right-x};
}

export function acceptsWindow(raw, table, attempt, check, corroboratesEnergy) {
  const tokens = attempt.result.items.filter(item => /^\d+千焦$/.test(exact(item)));
  return tokens.length === 1 && tokens[0].score >= .9 &&
    check.rows[0]?.evidence.reason === 'recovered-label-and-unit' &&
    corroboratesEnergy(raw, table, attempt.result.items, check);
}
