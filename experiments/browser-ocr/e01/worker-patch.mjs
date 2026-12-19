import {createHash} from 'node:crypto';
export const workerSHA256='477db3f009c118823a5f9ebe15f1e96c1c464165715ba28a9884290f61addf52';
// Development-only copy. Original inference, interpolation and CTC stay intact.
export function patchWorker(source){
 if(createHash('sha256').update(source).digest('hex')!==workerSHA256)throw Error('SDK 0.4.2 worker SHA256 mismatch');
 const replace=(before,after)=>{
  if(source.split(before).length!==2)throw Error('E01 patch anchor is not unique');
  source=source.replace(before,after);
 };
 replace('  return { inputIndex, width: recW, chw };',`  (self.__e01Meta ??= []).push({inputIndex,srcW,srcH,targetH,baseW,recW,resizedW,
    scaleX:resizedW/srcW,scaleY:targetH/srcH,paddingRight:recW-resizedW,
    interpolation:'INTER_LINEAR',colorOrder:'BGR',layout:'CHW',paddingValue:0,
    normalize:{mean:[...REC_NORMALIZE.mean],std:[...REC_NORMALIZE.std],scale:REC_NORMALIZE.scale}});
  return { inputIndex, width: recW, chw };`);
 replace('        const inputTensor = packRecBatchTensor(ort, batch, targetH);',`        const inputTensor = packRecBatchTensor(ort, batch, targetH);
        (self.__e01Tensors ??= []).push({inputIndices:batch.map(sample=>sample.inputIndex),dims:[...inputTensor.dims],bytes:new Uint8Array(inputTensor.data.buffer,inputTensor.data.byteOffset,inputTensor.data.byteLength).slice()});`);
 replace('            const recResults = cropMats.length ? await recModel.predict(cv, cropMats) : [];',`            self.__e01Crops=cropMats.map(mat=>({width:mat.cols,height:mat.rows,channels:mat.channels(),rgba:mat.data.slice()}));
            const recResults = cropMats.length ? await recModel.predict(cv, cropMats) : [];
            self.__e01Recognition=recResults.map((rec,index)=>({index,poly:detBoxes[index].poly,...rec}));`);
 replace('  async function handleDispose() {',`  async function handleE01(payload) {
    if(!ocr?.recModel||!ocr.cv)throw Error('E01 requires an initialized existing worker session');
    if(payload.action==='capture')return {crops:self.__e01Crops,recognition:self.__e01Recognition,metadata:self.__e01Meta,tensors:self.__e01Tensors,recBatchSize:ocr.pipelineConfig.textRecognitionBatchSize,modelConfig:ocr.getModelConfig().rec.imageShape};
    const crops=payload.crops;
    if(!Array.isArray(crops)||!crops.length||crops.length>ocr.pipelineConfig.textRecognitionBatchSize)throw Error('invalid E01 original batch');
    for(const c of crops)if(!c||!Number.isInteger(c.width)||!Number.isInteger(c.height)||c.width<1||c.height<1||c.width*c.height>24000000||c.rgba?.length!==c.width*c.height*4)throw Error('invalid E01 RGBA crop');
    const mats=[];
    self.__e01Meta=[];self.__e01Tensors=[];
    try {for(const c of crops)mats.push(imageDataToMat(ocr.cv,{width:c.width,height:c.height,data:c.rgba}));const start=performance.now();const results=await ocr.recModel.predict(ocr.cv,mats);return {results,recMs:performance.now()-start,metadata:self.__e01Meta,tensors:self.__e01Tensors,recBatchSize:ocr.pipelineConfig.textRecognitionBatchSize};}
    finally {for(const mat of mats)mat.delete();}
  }
  async function handleDispose() {`);
 replace('      case "predict":\n        return handlePredict(payload);',`      case "predict":
        self.__e01Meta=[];self.__e01Tensors=[];
        return handlePredict(payload);
      case 'e01-rec-replay':
        return handleE01(payload);`);
 return source;
}
