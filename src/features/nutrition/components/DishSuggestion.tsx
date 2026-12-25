import { useEffect, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { ConfirmDialog } from '../../../app/ConfirmDialog';
import { OverlaySurface } from '../../../shared/OverlaySurface';
import { getAiStatus, requestDishSuggestion, AiDishClientError, type AiDishResponse } from '../../../services/ai/dishClient';
import { applyDishSuggestion, weighingLabels } from '../domain/dishSuggestion';
import type { FoodItem, FoodPreparation } from '../domain/food';
import { buildItem, itemDraft, unitNames, type ItemDraft } from './foodEditorDraft';
import { parseFoodText } from '../domain/foodParser';
import { newRecipe } from '../domain/recipe';
import './dishSuggestion.css';
import { foodCatalog } from '../domain/foodCatalog';
import { numberText } from './DailySummary';
import { AiEnergyCaution } from './AiEnergyCaution';
import { buildDishRequestText, currentClarification, clarificationLabels, dishRequestContext } from '../domain/dishRequestContext';
import { dishPreparationPolicy, uncertainFishSuggestion, recordingClarification } from '../../../../shared/dishPreparation.ts';
import { dishIngredientFacts, reconcileDishRecordingFacts } from '../../../../shared/dishInputFacts.ts';
import { calculateFoodItem } from '../domain/foodCalculation';
import { NutritionAmounts } from './NutritionAmounts';
import { resolvePersonalItems } from '../data/apiRepository';
import { usingPersonalNutrition } from '../domain/nutritionMode';

function CandidateNutrition({ item }: { item?: FoodItem }) {
  const entry = foodCatalog.find(entry => entry.id === item?.reference?.catalogId);
  const fields = [['energy', '热量', 'kcal'], ['protein', '蛋白质', 'g'], ['fat', '脂肪', 'g'], ['carbs', '碳水', 'g'], ['fiber', '纤维', 'g']] as const;
  return <>
    <p className="helper">{item?.label?.personal ? '个人库 · 本次用量' : '每100g'} · {fields.map(([key, name, unit]) => {
      if (item?.label?.personal?.values[key] === "trace") return `${name} 微量`;
      const value = entry ? entry.per100g[key] : item?.label?.nutrients[key]?.value;
      return `${name} ${value == null ? '—' : `${numberText(value)} ${unit}`}`;
    }).join(' · ')}</p>
    {item && <AiEnergyCaution item={item} />}
  </>;
}

/** A per-dish, explicit request. Captured draft identity protects against late responses. */
export function DishSuggestion({ row, invalidationKey = 0, onApply, onPreparationChange, onManual, cookbook = false, onSaveWithoutSplit }: {
  row: ItemDraft;
  invalidationKey?: number;
  onApply: (candidate: FoodItem) => void;
  onPreparationChange: (preparation: FoodPreparation) => void;
  onManual: () => void;
  cookbook?: boolean;
  onSaveWithoutSplit?: () => void;
}) {
  const cancelButton = useRef<HTMLButtonElement>(null);
  const controller = useRef<AbortController | null>(null), generation = useRef(0);
  const signature = JSON.stringify([row, invalidationKey]);
  const current = useRef(signature); current.current = signature;
  const [open, setOpen] = useState(false), [loading, setLoading] = useState(false), [error, setError] = useState('');
  const [response, setResponse] = useState<AiDishResponse | null>(null), [replacement, setReplacement] = useState<FoodItem | null>(null);
  const [candidate, setCandidate] = useState<FoodItem | null>(null);
  const [candidateText, setCandidateText] = useState('');
  const [lookupFailed, setLookupFailed] = useState(false);
  const [clarifying, setClarifying] = useState(false), [other, setOther] = useState(false), [otherText, setOtherText] = useState('');
  const pendingAnswer = useRef(false);
  function close() { generation.current++; controller.current?.abort(); setOpen(false); setLoading(false); setResponse(null); setCandidate(null); setReplacement(null); setError(''); setClarifying(false); setOther(false); setOtherText(''); }
  useEffect(() => {
    close();
    if (pendingAnswer.current) { pendingAnswer.current = false; void start(); }
    return () => { generation.current++; controller.current?.abort(); };
  }, [signature]);
  useEffect(() => {
    if (!cookbook || !loading || open) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented && !document.body.classList.contains('overlay-open')) close();
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [cookbook, loading, open]);
  async function start() {
    if (loading) return;
    controller.current?.abort(); const abort = new AbortController(); controller.current = abort;
    const token = ++generation.current, captured = signature;
    const active = () => !abort.signal.aborted && token === generation.current && captured === current.current;
    setOpen(!cookbook); setLoading(true); setError(''); setResponse(null); setCandidate(null); setReplacement(null);
    try {
      const parent = buildItem(row, 0);
      const text = buildDishRequestText(parent);
      setCandidateText(text);
      setLookupFailed(false);
      if (text.length > 1000) throw new AiDishClientError('invalid_request');
      if (dishPreparationPolicy(text).needsClarification) { setOpen(true); setClarifying(true); return; }
      setClarifying(false);
      const local = recordingClarification(text) ?? uncertainFishSuggestion(text);
      let next: AiDishResponse;
      if (local) next = { suggestion: local, provider: 'local', model: 'local-clarification-v1' };
      else {
        const status = await getAiStatus({ signal: abort.signal });
        if (!active()) return;
        if (!status.configured) throw new AiDishClientError('not_configured');
        const result = await requestDishSuggestion({ text }, { signal: abort.signal });
        if (!active()) return;
        next = { ...result, suggestion: reconcileDishRecordingFacts(result.suggestion, text) };
      }
      // Resolve only the returned ingredients. The model never receives database records.
      const prepared = next.suggestion.ingredients.length ? applyDishSuggestion(parent, next) : null;
      if (prepared?.recipe && usingPersonalNutrition()) {
        const { ingredients } = prepared.recipe;
        const states = ingredients.map(({name}) => {
          const {weighing} = dishIngredientFacts(name, text);
          return weighing === 'default-raw' ? 'raw' : weighing;
        });
        try {
          await resolvePersonalItems(ingredients, window.localStorage, undefined, { states, signal: abort.signal });
        } catch {
          if (!active()) return;
          setLookupFailed(true);
          setCandidate(prepared);setResponse(next);setOpen(true);
          return;
        }
      }
      if (!active()) return;
      if (!local && cookbook && prepared && !next.suggestion.questions.length) onApply(prepared);
      else {
        setCandidate(prepared);
        setOpen(true);
        setResponse(next);
      }
    } catch (problem) {
      if (active()) {
        setOpen(true);
        setError(problem instanceof AiDishClientError ? problem.message : '请先核对当前菜品输入，再手动重试。');
      }
    } finally { if (active()) setLoading(false); }
  }
  function answer(style: NonNullable<FoodPreparation['clarification']>['style']) {
    if (style === 'other' && !otherText.trim()) return;
    cancelButton.current?.focus({ preventScroll: true });
    pendingAnswer.current = true;
    onPreparationChange({
      ...row.item.preparation,
      method: row.item.preparation?.method ?? '未说明', note: row.item.preparation?.note ?? '',
      clarification: { dishName: row.name, style, text: style === 'other' ? otherText.trim() : '' },
    });
  }
  function adopt() {
    if (!candidate) return;
    try {
      const meaningful = row.recipeDraft?.ingredients.some((ingredient, index) => {
        try { const value = buildItem(ingredient, index); return value.name !== '待命名原料' || value.quantity.amount !== null || !!value.label || !!value.reference || !!value.preparation || !!value.history.length || Object.keys(value.manual).length > 0; } catch { return true; }
      });
      if (meaningful) setReplacement(candidate);
      else { close(); onApply(candidate); }
    } catch { setError('当前输入尚未完整，请保留草稿并先核对。'); }
  }
  const suggestion = response?.suggestion;
  const nutrients = candidate ? calculateFoodItem(candidate).nutrients : undefined;
  const input = dishRequestContext({ ...row.item, name: row.name });
  const clarification = currentClarification({ ...row.item, name: row.name });
  return <div className="dish-suggestion">
    <button type="button" className={cookbook ? "primary-button ai-dish-trigger" : "text-button ai-dish-trigger"}
      disabled={loading || (cookbook && (!row.name.trim() || row.name === "待命名菜品"))}
      title="仅发送当前菜名、数量、做法与说明" aria-description="仅发送当前菜名、数量、做法与说明"
      onClick={() => void start()}>{cookbook ? loading ? '正在拆分…' : '拆分食材' : <><Sparkles aria-hidden="true" />AI 辅助拆菜</>}</button>
    {cookbook && loading && !open && <button type="button" className="text-button" onClick={close}>取消拆分</button>}
    {row.name.trim() !== row.original.name.trim() && !!row.recipeDraft?.ingredients.length && <p className="helper">菜名已改，原配料请核对。</p>}
    <OverlaySurface open={open && !replacement} title="核对整道菜" variant="sheet" onClose={close}
      initialFocusRef={cancelButton} dismissOnBackdrop={false}>
      <div className="dish-suggestion-content">
        <span className="eyebrow">{row.name}</span>
        {clarifying ? <div className="dish-clarification">
          <h3>这道鱼怎么做？</h3>
          <p className="helper">做法会影响配料和用油。</p>
          <div className="dish-style-options">{(['clear', 'spicy', 'unknown'] as const).map(style => <button key={style} type="button" className="secondary-button" onClick={() => answer(style)}>{style === 'unknown' ? '不确定' : clarificationLabels[style]}</button>)}
            <button type="button" className="secondary-button" aria-expanded={other} onClick={() => setOther(true)}>其他做法</button>
          </div>
          {other && <div className="dish-other-style"><label className="field"><span>补充做法</span><input autoFocus aria-label="补充做法" maxLength={300} placeholder="例如：番茄汤煮，不放辣椒" value={otherText} onChange={event => setOtherText(event.target.value)} onKeyDown={event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); answer('other'); } }} /></label><button type="button" className="primary-button" disabled={!otherText.trim()} onClick={() => answer('other')}>继续</button></div>}
        </div> : <>
        <p className="helper">{row.recipeDraft ? '整份配方候选 · 保留本人份额' : `本次 ${row.amount || '未知'} ${unitNames[row.unit]} · 食材候选`}</p>
        {(input.description || clarification) && <p className="dish-user-context"><span>本人输入</span>{[input.description, clarification ? `${clarificationLabels[clarification.style]}${clarification.text ? `：${clarification.text}` : ''}` : ''].filter(Boolean).join(' · ')}</p>}
        </>}
        {loading && <p role="status">正在生成候选，可随时取消…</p>}
        {error && <p role="alert" className="error-message">{error}。仍可手动记录。</p>}
        {suggestion && <>
          {lookupFailed && <p role="alert" className="error-message">个人库查询未完成，已保留拆菜结果。采用后可逐项查询。</p>}
          <NutritionAmounts title="本菜候选 · 本人份额" nutrients={nutrients} portions={candidate ? {items:[candidate]} : undefined} />
          <ul className="dish-candidate-list">{suggestion.ingredients.map((ingredient, index) => {
            const facts = dishIngredientFacts(ingredient.name, candidateText);
            return <li key={index}>
              <strong>{ingredient.name}</strong><span>{facts.quantity?.approximate ? '约 ' : ''}{ingredient.amount ?? '未知'} {unitNames[ingredient.unit]}{ingredient.amount === null ? ' · 份量待补' : ''} · {weighingLabels[facts.weighing]}</span>
              <details><summary>查看假设与依据</summary><p className="helper">{candidate?.recipe?.ingredients[index].label?.personal ? '个人库参考，采用后可核对来源' : candidate?.recipe?.ingredients[index].reference ? '数据库食物参考，品种和部位需核对' : '暂无营养依据'}</p><CandidateNutrition item={candidate?.recipe?.ingredients[index]} /><p>{ingredient.reason}</p></details>
            </li>;
          })}</ul>
          {!!suggestion.questions.length && <div className="dish-questions"><strong>还需核对</strong>{suggestion.questions.map(question => <p key={question}>{question}</p>)}</div>}
          <p className="helper">{suggestion.ingredients.length ? '采用后可修改用量和营养参考来源。' : '可补充说明后继续，也可手动记录。'}</p>
          <details className="dish-request-details"><summary>查看本次说明</summary><p>{suggestion.summary}</p><p className="helper">{response?.provider === 'local' ? '本地信息检查：未向模型发送本次描述' : `模型：${response?.model}`}。原料合重不是熟菜重量；已有标注优先。</p></details>
        </>}
      </div>
      <footer className="form-actions dish-suggestion-actions">
        <button type="button" className="secondary-button" ref={cancelButton} onClick={close}>取消</button>
        {error && <button type="button" className="secondary-button" onClick={() => void start()}>重试</button>}
        {error && onSaveWithoutSplit && <button type="button" className="secondary-button" onClick={() => { close(); onSaveWithoutSplit(); }}>先保存菜名和份量</button>}
        {(error || suggestion?.ingredients.length === 0) &&
          <button type="button" className="primary-button" onClick={() => { close(); onManual(); }}>手动录入配料</button>}
        {suggestion && <button type="button" className="primary-button" disabled={!suggestion.ingredients.length} onClick={adopt}>采用食材候选</button>}
      </footer>
    </OverlaySurface>
    {replacement && <ConfirmDialog title="替换当前配料？" description="当前配料、用量和食材标注将替换为 AI 候选；本菜原文、实际数量、营养标注与本人份额保留。"
      confirm="替换配料" onConfirm={() => { close(); onApply(replacement); }} onCancel={() => setReplacement(null)} />}
  </div>;
}

/** Preserve the complete parent draft (including unsaved annotations) on adoption. */
export function dishSuggestionPatch(row: ItemDraft, candidate: FoodItem): Partial<ItemDraft> {
  return { item: { ...row.item, preparation: candidate.preparation }, recipeDraft: itemDraft(candidate).recipeDraft };
}

export function manualDishEntryPatch(row: ItemDraft): Partial<ItemDraft> {
  const { description } = dishRequestContext({ ...row.item, name: row.name });
  // Prefill editable quantities only. Preparation notes and exclusions stay in
  // the original description instead of becoming food rows.
  const portions = description.split(/[，、,；;。\n]/).map(clause => clause.trim()).filter(clause => {
    if (/不放|不加|不要|没|未|用油|少于|多于|约|大概|大致|差不多|左右|上下|生重|熟重|生称|熟称|称重|标签|包装|合计|总重|整份|整锅|全部|蛋白质|脂肪|碳水/.test(clause)) return false;
    const parsed = parseFoodText(clause);
    const [item] = parsed.items;
    return parsed.items.length === 1 && !parsed.unrecognized.length &&
      !Object.keys(parsed.mealOverrides).length && item.kind === 'food' && !item.label &&
      dishIngredientFacts(item.name, clause).quantity !== null;
  });
  return {
    recipeDraft: row.recipeDraft ?? itemDraft({ ...row.item, recipe: newRecipe() }).recipeDraft,
    recipeBulkText: row.recipeBulkText ?? portions.join('、'),
  };
}
