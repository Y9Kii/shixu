// Eval-only Vite adapter. Load desktop-runtime.mjs?energyWindow for the
// candidate and the unmodified desktop-runtime.mjs for the frozen reference.
export function energyWindowPlugin() {
  return {
    name: 'desktop-energy-window',
    enforce: 'pre',
    transform(code, id) {
      const once = (from, to) => {
        if (code.split(from).length !== 2) throw Error('Frozen desktop OCR source changed');
        code = code.replace(from, to);
      };
      if (id.endsWith('/eval/desktop-runtime.mjs?energyWindow')) {
        once("'./desktop-candidate.mjs'", "'./desktop-candidate.mjs?energyWindow'");
        once('(image, limit, first) => predict(image, limit, probe && first, sliceSize, cap)',
          '(image, limit, first, localCap) => predict(image, limit, probe && first, sliceSize, localCap ?? cap)');
      } else if (id.endsWith('/eval/desktop-candidate.mjs?energyWindow')) {
        code = "import {energyWindow, acceptsWindow} from './energy-window.mjs';\n" + code;
        once('if(top){', `if(top){
       const small=energyWindow(raw,t,lines,top);
       if(small){
         const trial={region:small,limit:320,result:await predict(render(image,0,small),320,false,640)};
         const verified=recover(raw,lines,trial);
         if(multiple(verified)||acceptsWindow(raw,t,trial,verified,corroboratesEnergy)){
           return {initial:rotationDegrees?initial:null,rotationDegrees,source:{width,height},result,lines,crop:trial,candidates:verified};
         }
         crop={windowTrial:trial};
       }`);
        once('crop:attempt,candidates:check','crop:{...crop,...attempt},candidates:check');
        once('crop={attempt};','crop={...crop,attempt};');
      } else return null;
      return {code,map:null};
    }
  };
}
