// Opt-in desktop benchmark. Keep the normal experiment page and product untouched.
import {recognize} from './desktop-candidate.mjs';

// Changes only the detector input. The SDK still crops recognition from the original.
export const desktopDetectionCap = 2176;
function validateCap(value) {
  if (![desktopDetectionCap,2560,4000].includes(value)) throw Error('Unsupported detection cap');
}

export async function createDesktopSession({threads = 4, detectionCap = desktopDetectionCap} = {}) {
  validateCap(detectionCap);
  if (![1, 4, 6].includes(threads)) throw Error('Unsupported benchmark thread count');
  if (threads > 1 && (!globalThis.crossOriginIsolated || typeof SharedArrayBuffer === 'undefined')) {
    throw Error('Parallel WASM requires the isolated desktop evaluation server');
  }
  const {PaddleOCR} = await import('@paddleocr/paddleocr-js');
  const assets = location.origin + '/assets/';
  const engine = await PaddleOCR.create({
    worker: {createWorker: () => new Worker(assets + 'desktop-worker.js', {type: 'module'})},
    textDetectionModelName: 'PP-OCRv5_mobile_det',
    textRecognitionModelName: 'PP-OCRv5_mobile_rec',
    textDetectionModelAsset: {url: assets + 'det.tar'},
    textRecognitionModelAsset: {url: assets + 'rec.tar'},
    ortOptions: {backend: 'wasm', wasmPaths: assets, numThreads: threads, simd: true}
  });

  async function predict(canvas, limit, orientationProbe = false, sliceSize = 6, cap = detectionCap) {
    const [result] = await engine.predict(canvas, {textDetLimitSideLen: limit, textDetMaxSideLimit: cap, orientationProbe, sliceSize});
    if (result.metrics.trace?.params?.maxSideLimit !== cap) throw Error('Unexpected detection cap');
    if (result.metrics.trace?.threads !== threads) throw Error('Unexpected WASM thread count');
    return result;
  }
  const replay = crops => engine.transportClient.request('e01-rec-replay', {action: 'replay', crops});
  return {
    recognize: (bitmap, {probe = true, band = true, sliceSize = 1, cap = detectionCap, preflight = true, missing = true} = {}) => {
      if (![1,2,3,6].includes(sliceSize)) throw Error('Unsupported recognition slice size');
      validateCap(cap);
      return recognize(bitmap, (image, limit, first) => predict(image, limit, probe && first, sliceSize, cap), {replay,band,preflight,missing});
    },
    dispose: () => engine.dispose()
  };
}
