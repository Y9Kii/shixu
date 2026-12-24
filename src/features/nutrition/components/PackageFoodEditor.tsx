import { useChineseNutrition, nutritionUnit } from "./NutritionPresentation";
import { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { SelectField } from '../../../shared/SelectField';
import { calculateFoodItem } from '../domain/foodCalculation';
import { nutrientSpecs, nutrientKeys, displayUnit } from '../domain/nutrientSpecs';
import { newFact } from '../domain/defaults';
import type { FoodUnit } from '../domain/food';
import type { NutrientKey, Unit } from '../domain/types';
import { buildItem, type ItemDraft } from './foodEditorDraft';
import { packageFieldsVisible, scanEdit, type PackageRow } from './packageScanDraft';
import { PackageScan, ScanConfirmation } from './PackageScan';
import { FactsFields } from './FactsFields';
import { numberText } from './DailySummary';
import './packageFood.css';

export function hasPackageInput(row: ItemDraft) {
  return Boolean(row.name.trim() || row.amount.trim() || row.size.trim() ||
    Object.values(row.facts.values).some(value => value.trim()) ||
    Object.values(row.manualFacts?.values ?? {}).some(value => value.trim()));
}

export function PackageFoodEditor({ row, index, changeRow, errorId, onRemove, enableScan=false }: {
  row: PackageRow; index: number; changeRow: (index: number, patch: Partial<PackageRow>) => void;
  enableScan?: boolean;
  errorId: string; onRemove: () => void;
}) {
  const chinese=useChineseNutrition();
  const prefix = `${row.item.id}-`;
  const [extra, setExtra] = useState(false);
  const [manual, setManual] = useState(false);
  const [newNutrient, setNewNutrient] = useState('');
  const main = ['energy', 'protein', 'fat', 'carbs'] as const;
  const extras = row.facts.keys.filter(key => !main.includes(key as typeof main[number]));
  useEffect(() => {
    if (errorId.startsWith(`${prefix}manual-`)) setManual(true);
    if (extras.some(key => errorId === `${prefix}nutrient-${key}`)) setExtra(true);
  }, [errorId, prefix, extras.join(',')]);
  function update(values: Partial<PackageRow>) { changeRow(index,values); }
  function patch(values: Partial<ItemDraft>) { update(scanEdit(row, values)); }
  const ready=packageFieldsVisible(row);
  function factValue(key: NutrientKey, value: string) {
    patch({ facts: { ...row.facts, values: { ...row.facts.values, [key]: value }, sources: { ...row.facts.sources, [key]: value === '' ? 'unknown' : 'label' } } });
  }
  function factUnit(key: NutrientKey, value: string) {
    patch({ facts: { ...row.facts, units: { ...row.facts.units, [key]: value as Unit }, sources: { ...row.facts.sources, [key]: row.facts.values[key] === '' ? 'unknown' : 'label' } } });
  }
  const showPreview = hasPackageInput(row);
  let energy: number | null = null;
  if (showPreview) {
    try { energy = calculateFoodItem(buildItem(row, index)).nutrients.energy.value; } catch { /* Keep incomplete text editable. */ }
  }
  const countBasis = row.basis === 'perServing' || row.basis === 'perPackage';
  const matchingCount = row.basis === 'perServing' ? 'serving' : 'package';
  const needsSize = countBasis && (row.unit !== matchingCount || errorId === `${prefix}size`);
  const needsPackageSize = row.basis !== 'perPackage' && (row.unit === 'package' || errorId === `${prefix}package-size`);
  const needsServingSize = row.basis !== 'perServing' && (row.unit === 'serving' || errorId === `${prefix}serving-size`);
  function nutrientField(key: NutrientKey) {
    const label = key === 'energy' ? '包装能量' : `包装${key === 'carbs' ? '碳水' : nutrientSpecs[key].label}`;
    return <div className={`field package-nutrient${key === 'energy' ? ' package-energy' : ''}`} key={key}>
      <label htmlFor={`${prefix}nutrient-${key}`}>{key === 'energy' ? '能量' : nutrientSpecs[key].label}
        {row.scan && row.facts.values[key] && <small className="scan-origin">{row.scan.origins[key]==='候选'?'已确认':row.scan.origins[key]}</small>}
      </label>
      <div className={`package-input-unit${key === 'energy' ? '' : ' package-fixed-unit'}`}>
        <input id={`${prefix}nutrient-${key}`} aria-label={label} aria-invalid={errorId === `${prefix}nutrient-${key}` || undefined}
          value={row.facts.values[key] ?? ''} inputMode="decimal" placeholder="留空" onChange={e => factValue(key, e.target.value)} />
        {key === 'energy' ? <SelectField label="包装能量单位" value={row.facts.units[key]}
          options={['kcal', 'kJ'].map(value => ({ value, label: value }))}
          onChange={value => factUnit(key, value)} /> : <span className="package-unit">{displayUnit(row.facts.units[key])}</span>}
      </div>
    </div>;
  }
  return <fieldset className="package-food-editor" aria-label={`包装食品 ${index + 1}`}>
    <div className="package-heading"><span className="eyebrow">包装标注</span><button type="button" className="delete-button" aria-label={`移除包装食品 ${index + 1}`} onClick={onRemove}><Trash2 aria-hidden="true" /></button></div>
    {enableScan && <PackageScan row={row} update={update}/>}
    {ready && <>
    <label className="field"><span>包装食品名称</span><input id={`${prefix}name`} value={row.name} placeholder="例如：酸奶" aria-invalid={errorId === `${prefix}name` || undefined} onChange={e => patch({ name: e.target.value })} /></label>
    <div className="field package-basis"><span>包装按什么写？</span><SelectField id={`${prefix}basis`} label="包装标注基准" value={row.basis}
      options={[{ value: 'unspecified', label: '请选择包装基准' }, { value: 'per100g', label: '每 100 g' }, { value: 'per100ml', label: '每 100 ml' }, { value: 'perServing', label: '每份' }, { value: 'perPackage', label: '整包' }]}
      onChange={value => patch({ basis: value as ItemDraft['basis'], size: value === row.basis ? row.size : '', sizeUnit: value === row.basis ? row.sizeUnit : 'g' })} /></div>
    <div className="package-nutrients">{main.map(nutrientField)}</div>
    <details className="package-extra" open={extra} onToggle={e => setExtra(e.currentTarget.open)}><summary>更多营养</summary><div className="package-nutrients">{extras.map(nutrientField)}</div>
      <div className="package-add-nutrient"><SelectField label="添加包装营养" value={newNutrient} onChange={setNewNutrient}
        options={[{ value: '', label: '选择营养项' }, ...nutrientKeys.filter(key => !row.facts.keys.includes(key)).map(key => ({ value: key, label: nutrientSpecs[key].label }))]} />
        <button type="button" className="text-button" disabled={!newNutrient} onClick={() => {
          const key = newNutrient as NutrientKey;
          patch({ facts: { ...row.facts, keys: [...row.facts.keys, key], values: { ...row.facts.values, [key]: '' }, units: { ...row.facts.units, [key]: newFact(key).unit } } });
          setNewNutrient('');
        }}>添加营养</button></div>
    </details>
    <div className="package-intake"><span className="package-section-label">这次吃了多少？</span>
      <div className="package-amount"><label className="field"><span>数量</span><input id={`${prefix}amount`} aria-label="本次食用数量" value={row.amount} inputMode="decimal" placeholder={row.scan?'实际食用量':'不知道可留空'} aria-invalid={errorId === `${prefix}amount` || undefined} onChange={e => patch({ amount: e.target.value })} /></label>
      <div className="field"><span>单位</span><SelectField label="本次食用单位" value={row.unit} options={[{ value: 'g', label: nutritionUnit('g',chinese) }, { value: 'ml', label: nutritionUnit('ml',chinese) }, { value: 'serving', label: '份' }, { value: 'package', label: '包' }, ...(row.unit === 'piece' ? [{ value: 'piece', label: '个' }] : [])]} onChange={value => patch({ unit: value as FoodUnit })} /></div></div>
      {row.unit === 'package' && <div className="package-presets">{[{ name: '整包', amount: '1' }, { name: '半包', amount: '0.5' }].map(preset => <button key={preset.name} type="button" className="secondary-button" onClick={() => patch({ amount: preset.amount })}>{preset.name}</button>)}<span>也可填包数或比例</span></div>}
      {needsSize && <div className="package-amount"><label className="field"><span>每{row.basis === 'perServing' ? '份' : '包'}容量</span><input id={`${prefix}size`} aria-label="每份或包容量" value={row.size} inputMode="decimal" onChange={e => patch({ size: e.target.value })} /></label><div className="field"><span>单位</span><SelectField label="份包容量单位" value={row.sizeUnit} options={['g', 'ml'].map(value => ({ value, label: value }))} onChange={value => patch({ sizeUnit: value as 'g' | 'ml' })} /></div></div>}
      {needsServingSize && <div className="package-amount"><label className="field"><span>每份容量</span><input id={`${prefix}serving-size`} aria-label="每份容量" value={row.servingSize ?? ''} inputMode="decimal" onChange={e => patch({ servingSize: e.target.value })} /></label><div className="field"><span>单位</span><SelectField label="每份容量单位" value={row.servingSizeUnit ?? 'g'} options={['g', 'ml'].map(value => ({ value, label: value }))} onChange={value => patch({ servingSizeUnit: value as 'g' | 'ml' })} /></div></div>}
      {needsPackageSize && <div className="package-amount"><label className="field"><span>净含量</span><input id={`${prefix}package-size`} aria-label="净含量" value={row.packageSize ?? ''} inputMode="decimal" onChange={e => patch({ packageSize: e.target.value })} /></label><div className="field"><span>单位</span><SelectField label="净含量单位" value={row.packageSizeUnit ?? 'g'} options={['g', 'ml'].map(value => ({ value, label: value }))} onChange={value => patch({ packageSizeUnit: value as 'g' | 'ml' })} /></div></div>}
    </div>
    {showPreview && <div className="package-preview" role="status"><span>本次摄入{row.manualFacts?.values.energy ? ' · 手动覆盖优先' : ''}</span><strong>{energy === null ? '本次摄入待补' : `${numberText(energy)} ${nutritionUnit("kcal",chinese)}`}</strong></div>}
    {row.manualFacts && <details open={manual} onToggle={e => setManual(e.currentTarget.open)} className="package-extra"><summary>本次手动覆盖</summary><p className="helper">已填覆盖值优先，不随食用量缩放。</p><FactsFields prefix={`${prefix}manual-`} draft={row.manualFacts} errorId={errorId} onChange={manualFacts => patch({ manualFacts })} /></details>}
    {row.scan && <ScanConfirmation row={row} update={update}/>}
    </>}
  </fieldset>;
}
