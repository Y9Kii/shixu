// The only boundary between the local engine and the meal editor.
import {scan, preview} from './photo.mjs';
import {inspect} from './review.mjs';

export async function readLabel(file, signal) {
  const bitmap=await createImageBitmap(file,{imageOrientation:'from-image'});
  try {
    if(signal.aborted) throw new DOMException('Cancelled','AbortError');
    const record=await scan(bitmap,signal);
    if(signal.aborted) throw new DOMException('Cancelled','AbortError');
    const view={bitmap,angle:record.rotationDegrees||0,source:record.source};
    const result=inspect(record);
    const image=preview(view);
    if(result.error) return {image,error:result.error,columns:[]};
    const columns=result.columns.map(column=>({
      ...column,
      fields:Object.fromEntries(Object.entries(column.fields).map(([key,cell])=>{
        const {fill,choices,reason,raw}=cell;
        return [key,{fill,choices,reason,raw,crop:preview(view,cell)}];
      }))
    }));
    return {image,columns};
  } finally {
    bitmap.close();
  }
}
