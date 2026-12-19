import {orientationHint} from './orientation-hint.mjs';
// Node only. Isolate this local benchmark without changing other Vite servers.
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {patchWorker} from '../e01/worker-patch.mjs';

export function desktopWorker() {
  const file = new URL('../node_modules/@paddleocr/paddleocr-js/dist/assets/worker-entry-C9UNuyOJ.js', import.meta.url);
  let source = patchWorker(readFileSync(file, 'utf8'));
  function replaceOnce(anchor, replacement) {
    if (source.split(anchor).length !== 2) throw Error('Unexpected detector trace anchor');
    source = source.replace(anchor, replacement);
  }
  const run = 'const fullOutput = await runInference(sessionState.session, inputTensor);';
  replaceOnce(run, 'const begin=performance.now(); '+run+
    ' self.__detTrace={dims:inputTensor.dims,params,threads:ort.env.wasm.numThreads,isolated:self.crossOriginIsolated,ms:performance.now()-begin};');
  replaceOnce('detMs: sumDetMs,', 'trace:self.__detTrace,detMs: sumDetMs,');

  // Only interrupt the first whole image. Keep the SDK batch composition,
  // CHW tensors and input indices, including when it sorts crops by width.
  replaceOnce('await recModel.predict(cv, cropMats)',
    'await recModel.predict(cv, cropMats, {sliceSize:params.sliceSize,orientationBoxes:params.orientationProbe && sources.length === 1 ? detBoxes : undefined})');
  replaceOnce('        const output = await runInference(sessionState.session, inputTensor);\n        const batchResults = postprocess(output, charDict);', `
        const batchResults = [];
        const size = overrides?.sliceSize || batch.length;
        const stride = inputTensor.data.length / batch.length;
        for(let i=0;i<batch.length;i+=size){
          const n=Math.min(size,batch.length-i);
          const part=n===batch.length?inputTensor:new ort.Tensor("float32",
            inputTensor.data.subarray(i*stride,(i+n)*stride),[n,...inputTensor.dims.slice(1)]);
          const t=performance.now();
          const output=await runInference(sessionState.session,part);
          const ms=performance.now()-t;
          batchResults.push(...postprocess(output,charDict));
          if(overrides?.sliceSize)(self.__detTrace.rec??=[]).push({dims:part.dims,ms,decode:performance.now()-t-ms,outputDims:output.dims});
        }`);
  const endBatch = '        }\n      }\n      decoded.sort((a, b) => a.inputIndex - b.inputIndex);';
  replaceOnce(endBatch, `        }
        if (overrides?.orientationBoxes && decoded.length === 12) {
          const boxes = overrides.orientationBoxes;
          const angle = (${orientationHint.toString()})(boxes, decoded);
          self.__detTrace.probe = {angle, decoded:decoded.map(r=>({...r})), total:boxes.length};
          if (angle) {
            self.__detTrace.probe.polys = boxes.map(b=>b.poly);
            const partial = boxes.map(()=>({text:'',score:0}));
            for (const {inputIndex,text,score} of decoded) partial[inputIndex]={text,score};
            return partial;
          }
        }
      }
      decoded.sort((a, b) => a.inputIndex - b.inputIndex);`);
  return source;
}

export function desktopServerOptions(port = 5236) {
  const source = desktopWorker();
  const headers = {
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Cross-Origin-Embedder-Policy': 'require-corp'
  };
  return {
    root: fileURLToPath(new URL('../', import.meta.url)),
    server: {host: '127.0.0.1', port, strictPort: true, headers, hmr: false},
    plugins: [{
      name: 'desktop-ocr-eval',
      configureServer(server) {
        server.middlewares.use('/assets/desktop-worker.js', (req, res) => {
          res.writeHead(200, {...headers, 'Content-Type':'text/javascript', 'Cache-Control':'no-store'});
          res.end(source);
        });
      }
    }]
  };
}
