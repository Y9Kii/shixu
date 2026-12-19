import {desktopWorker} from './desktop-server.mjs';
import {stackedTables} from './stacked-tables.mjs';

// The frozen Worker and entry point are not replaced. Inject only into the
// opt-in variant, after the existing orientation decision and a complete batch.
function patch(source, anchor, replacement) {
  if (source.split(anchor).length!==2) throw Error('Unexpected frozen OCR source');
  return source.replace(anchor,replacement);
}

export function stackedWorker() {
  const source=patch(desktopWorker(), 'orientationBoxes:params.orientationProbe',
    'multiThreshold:resolved.pipeline.scoreThresh,orientationBoxes:params.orientationProbe');
  const end='      }\n      decoded.sort((a, b) => a.inputIndex - b.inputIndex);';
  return patch(source,end,`        if (overrides?.orientationBoxes && decoded.length>12 && decoded.length<samples.length) {
          const boxes=overrides.orientationBoxes;
          const witnesses=(${stackedTables.toString()})(boxes,decoded,overrides.multiThreshold);
          if (witnesses) {
            self.__detTrace.multiStop={witnesses,total:boxes.length,decoded:decoded.map(a=>({...a}))};
            const partial=boxes.map(()=>({text:'',score:0}));
            for (const {inputIndex,text,score} of decoded) partial[inputIndex]={text,score};
            return partial;
          }
        }
`+end);
}

export function stackedPlugin() {
  const worker=stackedWorker();
  return {
    name:'desktop-stacked-tables', enforce:'pre',
    configureServer(server) {
      server.middlewares.use('/assets/stacked-worker.js',(_req,res)=>{
        res.writeHead(200,{'Content-Type':'text/javascript','Cache-Control':'no-store',
          'Cross-Origin-Embedder-Policy':'require-corp','Cross-Origin-Opener-Policy':'same-origin'});
        res.end(worker);
      });
    },
    transform(code,id) {
      if (!id.endsWith('/eval/desktop-runtime.mjs?stacked')) return null;
      const original=patch(code,"'desktop-worker.js'","'stacked-worker.js'");
      // Never pass a truncated single-table result to the recovery logic.
      const guarded=patch(original,'    return result;',`    if (result.metrics.trace.multiStop &&
        singleTableCandidates(result.items).status!=='retake-multiple-tables') {
        if (!orientationProbe) throw Error('Unexpected partial recognition');
        const full=await predict(canvas,limit,false,sliceSize,cap);
        full.metrics.trace.discardedMulti=result.metrics;
        return full;
      }
      return result;`);
      return {code:"import {singleTableCandidates} from '../single-table.mjs';\n"+guarded,map:null};
    }
  };
}
