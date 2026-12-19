// Pair a frozen desktop set by image, never by score. This is a regression
// check against a reference, not a certification of the reference itself.
import {isDeepStrictEqual as equal} from 'node:util';

function stats(values) {
  const sorted = [...values].sort((a,b) => a-b);
  const rank = q => sorted[Math.ceil(sorted.length*q)-1];
  return {n: sorted.length, mean: sorted.reduce((a,b) => a+b,0)/sorted.length,
    p50: rank(.5), p95: rank(.95), max: sorted.at(-1)};
}

function output(record) {
  const {basis, rows, status} = record.candidates;
  return {status, basis: [basis.kind,basis.amount,basis.unit],
    rows: rows.map(r => [r.fieldId,r.value,r.unit,r.requiresConfirmation,r.warning])};
}

function readings(record) {
  // Include rotated, replay and local retry evidence. Timings are intentionally excluded.
  return [record.initial?.items, record.result.items, record.lines, record.crop?.result.items,
    record.crop?.region, record.rotationDegrees];
}

function checkedRun(samples, runs) {
  if (runs.length !== samples.length) throw Error('Incomplete desktop run');
  for (const [i, sample] of samples.entries()) {
    const run = runs[i];
    if (!run?.record || run.error || run.imageSHA !== sample.imageSHA256)
      throw Error('Missing, failed or out-of-order image: '+sample.sampleId);
    if (!Number.isFinite(run.elapsed) || run.elapsed <= 0)
      throw Error('Invalid elapsed time: '+sample.sampleId);
  }
  return stats(runs.slice(1).map(x => x.elapsed));
}

export function compareDesktop(samples, control, candidate) {
  if (samples.length < 2 || new Set(samples.map(s=>s.sampleId)).size !== samples.length ||
      samples.some(s=>!s.sampleId || !s.imageSHA256)) throw Error('Invalid fixed set');
  const before = checkedRun(samples,control), after = checkedRun(samples,candidate);
  const pairs = samples.map(({sampleId},i) => {
    const a=control[i], b=candidate[i];
    return {sampleId, warm:i>0, beforeMs:a.elapsed, afterMs:b.elapsed,
      sameOutput:equal(output(a.record),output(b.record)),
      sameReadings:equal(readings(a.record),readings(b.record)),
      sameEvidence:equal(a.record.candidates,b.record.candidates)};
  });
  const hot = pairs.slice(1);
  return {before,after,pairs, faster:hot.filter(p=>p.afterMs<p.beforeMs).length,
    identical:pairs.every(p=>p.sameOutput && p.sameReadings && p.sameEvidence),
    improved:after.mean<before.mean && after.p95<before.p95,
    meanReduction:1-after.mean/before.mean, p95Reduction:1-after.p95/before.p95};
}
