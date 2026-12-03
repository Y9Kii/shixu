import { newFoodItem } from '../domain/food';
import { factsDraft, itemDraft, type ItemDraft } from './foodEditorDraft';

/** Entering the package task must never reinterpret a consumed manual value. */
export function beginPackageDraft(row: ItemDraft): ItemDraft {
  const copy = structuredClone(row);
  // The current editor is authoritative, including annotations not saved yet.
  const dimensional = copy.basis !== 'consumed';
  if (!dimensional) {
    const overlay = copy.manualFacts;
    // Empty fields are deliberate clears too: never fall back to old snapshots.
    copy.manualFacts = Object.keys(copy.facts.baseline).length || Object.values(copy.facts.values).some(value => value.trim() !== '')
      ? { ...copy.facts, source: 'manual' }
      : null;
    // The consumed label and its independent overlay are separate editors.
    // Keep unsaved overlay edits authoritative, while retaining other label facts.
    if (overlay) {
      if (!copy.manualFacts) copy.manualFacts = factsDraft({}, 'manual');
      for (const key of overlay.keys) {
        if (!overlay.values[key]?.trim()) continue;
        if (!copy.manualFacts.keys.includes(key)) copy.manualFacts.keys.push(key);
        copy.manualFacts.values[key] = overlay.values[key];
        copy.manualFacts.units[key] = overlay.units[key];
        copy.manualFacts.sources[key] = overlay.sources[key];
        if (overlay.baseline[key]) copy.manualFacts.baseline[key] = overlay.baseline[key];
      }
    }
    copy.facts = factsDraft({}, 'label');
    copy.basis = 'unspecified';
    copy.item.label = { basis: { kind: 'unspecified' }, nutrients: {}, entryMode: 'package' };
  } else copy.item.label = {
    ...copy.item.label,
    basis: { kind: copy.basis },
    nutrients: copy.item.label?.nutrients ?? {},
    entryMode: 'package',
  };
  copy.packageEditing = true;
  return copy;
}

export function newPackageDraft(): ItemDraft {
  const row = beginPackageDraft(itemDraft(newFoodItem('包装食品')));
  row.name = '';
  return row;
}
