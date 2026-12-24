import type { CoreKey, NutrientKey, Unit } from '../domain/types';
import { calculateFoodItem } from '../domain/foodCalculation';
import { buildItem, factsDraft, type ItemDraft } from './foodEditorDraft';

export interface Reading { value: string; unit: Unit; source: string }
export interface ReviewCell {
  raw: string;
  reason: string;
  crop?: string;
  fill?: Reading;
  choices: Reading[];
}
export interface LabelColumn {
  kind: 'per100g' | 'per100ml' | 'perServing';
  size: string;
  sizeUnit: 'g' | 'ml';
  label: string;
  raw: string;
  fields: Record<CoreKey, ReviewCell>;
}
export interface LabelResult { image: string; error?: string; columns: LabelColumn[] }
type Origin = '预填' | '候选' | '手填';
type Pending = Record<string, {value:string; unit:Unit}>;
export interface ScanState {
  result?: LabelResult;
  column: LabelColumn | null;
  pending: Pending;
  origins: Record<string, Origin>;
  confirmed: boolean;
  loading?: boolean;
  manual?: boolean;
}
export type PackageRow = ItemDraft & {scan?: ScanState};
export const packageFieldsVisible = (row: PackageRow) =>
  !row.scan || !!row.scan.column || !!row.scan.manual;
export const readerAvailable = () => typeof document !== 'undefined' &&
  !!document.querySelector('meta[name="shixu-package-reader"][content="p11-v1"]');
export async function readPackage(file: File, signal: AbortSignal): Promise<LabelResult> {
  // Keep the prebuilt module on this origin. A root-relative dynamic import
  // makes the Vite dev client add ?import and reject public assets.
  const url = new URL('/assets/package-reader.mjs', window.location.origin).href;
  const engine = await import(/* @vite-ignore */ url);
  if (signal.aborted) throw new Error('已取消');
  return engine.readLabel(file, signal);
}

export function resetLabel(row: PackageRow, scan?: ScanState): PackageRow {
  return {...row, scan, basis:'unspecified', facts:factsDraft({},'label'), unit:'g', amount:'',
    size:'', sizeUnit:'g', packageSize:'', servingSize:'', packageSizeUnit:'g', servingSizeUnit:'g'};
}

export function beginScan(row: PackageRow): PackageRow {
  return resetLabel(row, {column:null,pending:{},origins:{},confirmed:false,loading:true});
}

export function selectColumn(row: PackageRow, column: LabelColumn | null, basis: ItemDraft['basis']='unspecified'): PackageRow {
  const next=resetLabel(row);
  const pending={...row.scan?.pending};
  const origins: ScanState['origins']={};
  next.basis=column?.kind ?? basis;
  next.size=column?.size ?? '';
  next.sizeUnit=column?.sizeUnit ?? 'g';
  next.unit=next.basis==='per100ml'?'ml':next.basis==='perServing'?'serving':next.basis==='perPackage'?'package':'g';
  for (const k of row.facts.keys) {
    if (row.facts.values[k]?.trim() && row.scan?.origins[k]!=='预填')
      pending[k]={value:row.facts.values[k],unit:row.facts.units[k]};
  }
  for(const key of Object.keys(pending) as NutrientKey[]) {
    if(!next.facts.keys.includes(key)) next.facts.keys.push(key);
    next.facts.units[key]=pending[key].unit;
  }
  if(column) for(const [key,cell] of Object.entries(column.fields)) {
    if(!cell.fill || pending[key]) continue;
    next.facts.values[key]=cell.fill.value;
    next.facts.units[key]=cell.fill.unit;
    next.facts.sources[key]='label';
    origins[key]='预填';
  }
  next.scan={result:row.scan?.result,column,origins,pending,confirmed:false,manual:!column};
  return next;
}

export function scanResult(row: PackageRow, result: LabelResult): PackageRow {
  const next=beginScan(row);
  const scan=next.scan!;
  scan.loading=false;
  scan.result=result;
  return !result.error && result.columns.length===1 ? selectColumn(next,result.columns[0]) : next;
}

export function applyReading(row: PackageRow, key: NutrientKey, value:string, unit: Unit, origin:Origin): Partial<PackageRow> {
  const scan=row.scan!, pending={...scan.pending};
  delete pending[key];
  return {scan:{...scan,pending,confirmed:false,origins:{...scan.origins,[key]:origin}},
    facts:{...row.facts,values:{...row.facts.values,[key]:value},units:{...row.facts.units,[key]:unit},
      sources:{...row.facts.sources,[key]:value?'label':'unknown'}}};
}

export function scanEdit(row: PackageRow, patch: Partial<ItemDraft>): Partial<PackageRow> {
  const scan=row.scan;
  if(!scan) return patch;
  if(patch.basis && patch.basis!==row.basis) return selectColumn(row,null,patch.basis);
  const pending={...scan.pending}, origins={...scan.origins};
  if(patch.facts) for(const k of patch.facts.keys){
    if(patch.facts.values[k]!==row.facts.values[k] || patch.facts.units[k]!==row.facts.units[k]){
      origins[k]='手填';
      if(patch.facts.values[k]?.trim()) delete pending[k];
    }
  }
  return {...patch,scan:{...scan,origins,pending,confirmed:false}};
}

export function scanIssue(row: PackageRow): string {
  const scan=row.scan;
  if(!scan) return '';
  if(scan.loading) return '请等识别完成，或改为手填。';
  if(!scan.column && !scan.manual) return scan.result?.error?'请重拍、换图或改为手填。':'请先选择包装上的一列。';
  if(Object.keys(scan.pending).length) return '请先核对上个基准的手填值。';
  if(row.basis==='unspecified') return '请选择包装标注基准。';
  if(!row.name.trim()) return '请填写包装食品名称。';
  for(const key of ['energy','protein','fat','carbs','fiber'] as const) {
    if(!row.facts.values[key]?.trim()){
      if(key!=='fiber') return '请补全能量、蛋白质、脂肪和碳水。';
    } else if(!(key==='energy'?['kJ','kcal']:['g']).includes(row.facts.units[key])) return '请核对营养值单位。';
  }
  if(!(Number(row.amount)>0)) return '请填写大于零的食用量。';
  try {
    const {nutrients}=calculateFoodItem(buildItem(row,0));
    if((['energy','protein','fat','carbs'] as const).some(k=>!Number.isFinite(nutrients[k].value)))
      return '食用量与包装单位无法换算，请核对单位或补充容量。';
  }catch(e){return e instanceof Error ? e.message : '请核对输入。';}
  return '';
}
