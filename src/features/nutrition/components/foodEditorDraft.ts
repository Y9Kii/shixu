import {
  inferPreparation,
  preparationReference,
  selectedPreparationEntry,
} from "../domain/preparation";
import type { NutrientKey, Nutrients, Unit, Source } from "../domain/types";
import { newFact } from "../domain/defaults";
import { editFact, parseOptionalNumber } from "../domain/validation";
import {
  reviseFoodItem,
  type FoodItem,
  type FoodLabel,
  type FoodUnit,
} from "../domain/food";
import { coreKeys, nutrientSpecs } from "../domain/nutrientSpecs";
import { hasLocalIngredientReference, syncLocalIngredientPreparation } from '../domain/ingredientNutritionReference';
import type { LocalFoodMatchAnswer } from "../domain/localFoodMatchEvidence";
import { buildLocalFoodMatchPresentation } from "../domain/localFoodMatchPresentation";

export const unitNames: Record<FoodUnit, string> = {
  g: "g",
  ml: "ml",
  piece: "个",
  serving: "份",
  package: "包",
};
export const basisNames = {
  unspecified: '基准待选',
  consumed: "本次吃下的量",
  per100g: "每 100 g",
  per100ml: "每 100 ml",
  perServing: "每份",
  perPackage: "每包",
};
export interface FactsDraft {
  keys: NutrientKey[];
  values: Record<string, string>;
  units: Record<string, Unit>;
  sources: Record<string, Source>;
  source: "manual" | "label";
  baseline: Partial<Nutrients>;
}
export function factsDraft(
  nutrients: Partial<Nutrients>,
  source: "manual" | "label",
): FactsDraft {
  const keys = [
    ...new Set([...coreKeys, ...Object.keys(nutrients)]),
  ] as NutrientKey[];
  return {
    keys,
    values: Object.fromEntries(
      keys.map((k) => [k, String(nutrients[k]?.value ?? "")]),
    ),
    units: Object.fromEntries(
      keys.map((k) => [k, nutrients[k]?.unit ?? newFact(k).unit]),
    ),
    sources: Object.fromEntries(
      keys.map((k) => [k, nutrients[k]?.source ?? "unknown"]),
    ),
    source,
    baseline: structuredClone(nutrients),
  };
}
export class FieldError extends Error {
  field: string;
  constructor(message: string, field: string) {
    super(message);
    this.field = field;
  }
}
export function numberValue(raw: string, field: string, label: string) {
  try {
    return parseOptionalNumber(raw);
  } catch {
    throw new FieldError(`${label}：请输入完整的非负数字，或留空。`, field);
  }
}
export function buildFacts(
  draft: FactsDraft,
  prefix: string,
  label: string,
): Partial<Nutrients> {
  const facts: Partial<Nutrients> = {};
  for (const key of draft.keys) {
    const value = numberValue(
      draft.values[key] ?? "",
      `${prefix}nutrient-${key}`,
      `${label}${nutrientSpecs[key].label}`,
    );
    const previous = draft.baseline[key];
    // Empty visible fields are not annotations. Existing facts still retain deliberate clears.
    if (value === null && previous === undefined) continue;
    const fact = previous
      ? editFact(previous, value)
      : { ...newFact(key), value };
    const source =
      value === null
        ? "unknown"
        : draft.sources[key] === "unknown" || !draft.sources[key]
          ? draft.source
          : draft.sources[key];
    const unit = draft.units[key];
    if (
      previous &&
      value === previous.value &&
      (unit !== previous.unit || source !== previous.source)
    )
      fact.history.push({
        value: previous.value,
        unit: previous.unit,
        source: previous.source,
      });
    facts[key] = { ...fact, unit, source };
  }
  return facts;
}
export interface ItemDraft {
  packageEditing?: boolean;
  packageSize?: string;
  packageSizeUnit?: 'g' | 'ml';
  servingSize?: string;
  servingSizeUnit?: 'g' | 'ml';
  recipeBulkText?: string;
  recipeDraft?: {
    ingredients: ItemDraft[];
    kind: "fraction" | "cookedWeight";
    amount: string;
    total: string;
    sharePreset?: "whole" | "half" | "custom";
  };
  original: FoodItem;
  item: FoodItem;
  name: string;
  amount: string;
  unit: FoodUnit;
  localMatchAnswers: LocalFoodMatchAnswer[];
  grams: string;
  expanded: boolean;
  facts: FactsDraft;
  manualFacts: FactsDraft | null;
  basis: FoodLabel["basis"]["kind"];
  size: string;
  sizeUnit: "g" | "ml";
  target: string;
}
/** Invalidate assumptions identically for ordinary rows and recipe ingredients. */
export function patchItemDraft(
  row: ItemDraft,
  patch: Partial<ItemDraft>,
): ItemDraft {
  const next = { ...row, ...patch };
  const renamed = patch.name !== undefined && patch.name !== row.name;
  const unitChanged = patch.unit !== undefined && patch.unit !== row.unit;
  if ((patch.amount !== undefined && patch.amount !== row.amount || unitChanged) && next.item.preparation?.note.includes('AI候选') && !next.item.preparation.note.startsWith('当前份量已手动修改')) {
    next.item = { ...next.item, preparation: { ...next.item.preparation, note: `当前份量已手动修改；${next.item.preparation.note}` } };
  }
  if (row.item.label?.personal && !patch.item?.label?.personal &&
      (renamed || unitChanged || (patch.amount !== undefined && patch.amount !== row.amount))) {
    // Measured portions cannot be scaled or reassigned after a weight or identity edit.
    next.item={...next.item,label:null};
    next.facts=factsDraft({},"label");
    next.basis="consumed";
  }
  if (renamed || unitChanged) {
    next.localMatchAnswers = [];
    const { localFoodMatch: _discarded, ...itemWithoutStaleMatch } = next.item;
    next.item = itemWithoutStaleMatch;
    if (hasLocalIngredientReference(row.item)) {
      // These estimates belong to the previous food and dimension. Preserve explicit edits.
      const retained = Object.fromEntries(Object.entries(next.item.label?.nutrients ?? {}).filter(([,fact])=>fact?.source==='manual'||fact?.source==='label'));
      const nutrients = retained;
      const priorFacts=next.facts;
      next.item = {...next.item,reference:null,label:Object.keys(nutrients).length ? {...next.item.label!,nutrients} : null,
        preparation:next.item.preparation ? {...next.item.preparation,note:next.item.preparation.note.split('\n').filter(line=>!line.startsWith('通用营养参考：')).join('\n')} : undefined};
      next.facts=factsDraft(nutrients, 'label');
      const explicitKeys=priorFacts.keys.filter(key=>priorFacts.sources[key]==='manual'||priorFacts.sources[key]==='label');
      for (const key of explicitKeys) {
        if (!next.facts.keys.includes(key)) next.facts.keys.push(key);
        next.facts.values[key]=priorFacts.values[key];
        next.facts.units[key]=priorFacts.units[key];
        next.facts.sources[key]=priorFacts.sources[key];
        if (priorFacts.baseline[key]) next.facts.baseline[key]=priorFacts.baseline[key];
      }
      if (!Object.keys(nutrients).length && !explicitKeys.length) next.basis='consumed';
    }
    // Changing units invalidates mass mapping, not the user's source decision.
    const selection = renamed
      ? undefined
      : next.item.preparation?.referenceSelection;
    const retainedReference =
      selection === "explicit" && next.item.reference
        ? { ...next.item.reference, gramsPerUnit: null, portionConfirmed: false }
        : null;
    if (retainedReference) delete retainedReference.gramsPerUnitUnit;
    next.item = {
      ...next.item,
      preparation: {
        ...next.item.preparation,
        methodDishName: renamed ? undefined : next.item.preparation?.methodDishName,
        method: renamed
          ? inferPreparation(next.name)
          : (next.item.preparation?.method ?? "未说明"),
        note: next.item.preparation?.note ?? "",
        ...(next.item.preparation?.userDescription ? { userDescription: next.item.preparation.userDescription } : {}),
        referenceSelection: selection,
      },
      reference: retainedReference,
    };
    const entry = selectedPreparationEntry(next.item, next.name);
    next.grams =
      next.unit === "piece" ? String(entry?.defaultGramsPerUnit ?? "") : "";
  }
  return next;
}
export function itemDraft(item: FoodItem): ItemDraft {
  const editable = structuredClone(item);
  const countSize =
    item.quantity.unit === "serving"
      ? item.label?.servingSize
      : item.quantity.unit === "package"
        ? item.label?.packageSize
        : undefined;
  if (
    editable.reference &&
    !countSize &&
    (item.quantity.unit === "serving" || item.quantity.unit === "package") &&
    editable.reference.gramsPerUnitUnit !== item.quantity.unit
  )
    editable.reference.portionConfirmed = false;
  const size =
    item.label?.basis.kind === "perPackage"
      ? item.label.packageSize
      : item.label?.servingSize;
  return {
    ...(item.recipe
      ? {
          recipeDraft: {
            ingredients: item.recipe.ingredients.map(itemDraft),
            kind: item.recipe.portion.kind,
            amount: String(item.recipe.portion.amount),
            total: String(item.recipe.portion.total ?? ""),
            sharePreset: item.recipe.portion.kind === "fraction" && item.recipe.portion.amount === 1 && item.recipe.portion.total === 1
              ? "whole" : item.recipe.portion.kind === "fraction" && item.recipe.portion.amount === 1 && item.recipe.portion.total === 2
                ? "half" : "custom",
          },
        }
      : {}),
    original: structuredClone(item),
    ...(item.label?.entryMode === 'package' ? { packageEditing: true } : {}),
    packageSize: String(item.label?.packageSize?.amount ?? ''),
    packageSizeUnit: item.label?.packageSize?.unit ?? 'g',
    servingSize: String(item.label?.servingSize?.amount ?? ''),
    servingSizeUnit: item.label?.servingSize?.unit ?? 'g',
    item: editable,
    name: item.name,
    amount: String(item.quantity.amount ?? ""),
    unit: item.quantity.unit,
    localMatchAnswers: item.localFoodMatch?.answers.map(answer => ({ ...answer })) ?? [],
    grams: String(
      !countSize &&
        (item.quantity.unit === "serving" ||
          item.quantity.unit === "package") &&
        item.reference?.gramsPerUnitUnit !== item.quantity.unit
        ? ""
        : (item.reference?.gramsPerUnit ?? ""),
    ),
    expanded: false,
    facts: factsDraft(
      item.label?.nutrients ?? item.manual,
      item.label ? "label" : item.kind === "nutrient" ? "manual" : "label",
    ),
    manualFacts:
      item.label && Object.values(item.manual).some((f) => f?.value != null)
        ? factsDraft(item.manual, "manual")
        : null,
    basis: item.label?.basis.kind ?? "consumed",
    size: String(size?.amount ?? ""),
    sizeUnit: size?.unit ?? "g",
    target: "",
  };
}
export function buildItem(draft: ItemDraft, index: number): FoodItem {
  if ((draft.item.localFoodMatch || hasLocalIngredientReference(draft.item)) && (draft.name!==draft.item.name || draft.unit!==draft.item.quantity.unit))
    draft=patchItemDraft({...draft,name:draft.item.name,unit:draft.item.quantity.unit},{name:draft.name,unit:draft.unit});
  const prefix = `${draft.item.id}-`,
    label = `食物 ${index + 1} · `;
  if (!draft.name.trim())
    throw new FieldError(`${label}请填写食物名称。`, `${prefix}name`);
  const quantity = {
    amount: numberValue(draft.amount, `${prefix}amount`, `${label}数量`),
    unit: draft.unit,
  };
  const legacyReference = draft.item.reference
    ? {
        ...draft.item.reference,
        gramsPerUnit: numberValue(
          draft.grams,
          `${prefix}grams`,
          `${label}每单位可食部`,
        ),
      }
    : null;
  const grams = numberValue(
    draft.grams,
    `${prefix}grams`,
    `${label}每单位可食部`,
  );
  if (grams === 0)
    throw new FieldError(`${label}每单位可食部必须大于零。`, `${prefix}grams`);
  const facts = buildFacts(draft.facts, prefix, label);
  let manual: Partial<Nutrients> = draft.manualFacts
      ? buildFacts(draft.manualFacts, `${prefix}manual-`, `${label}本次覆盖 · `)
      : structuredClone(draft.item.manual),
    foodLabel = draft.item.label;
  // Nutrient fragments keep their consumed manual facts so attribution stays explicit.
  if (
    !draft.item.label &&
    (draft.item.kind === "nutrient" ||
      (draft.basis === "consumed" && Object.keys(draft.item.manual).length > 0))
  ) {
    manual = facts;
  } else if (
    Object.values(facts).some((f) => f?.value !== null) ||
    draft.item.label
  ) {
    foodLabel = {
      ...foodLabel,
      basis: { kind: draft.basis },
      nutrients: facts,
    };
    if (draft.packageEditing && draft.basis !== 'perPackage') {
      const packageAmount = numberValue(draft.packageSize ?? '', `${prefix}package-size`, `${label}净含量`);
      delete foodLabel.packageSize;
      if (packageAmount !== null) {
        if (packageAmount === 0) throw new FieldError('净含量必须大于零。', `${prefix}package-size`);
        foodLabel.packageSize = { amount: packageAmount, unit: draft.packageSizeUnit ?? 'g' };
      }
    }
    if (draft.packageEditing && draft.basis !== 'perServing') {
      const servingAmount = numberValue(draft.servingSize ?? '', `${prefix}serving-size`, `${label}每份容量`);
      delete foodLabel.servingSize;
      if (servingAmount !== null) {
        if (servingAmount === 0) throw new FieldError('每份容量必须大于零。', `${prefix}serving-size`);
        foodLabel.servingSize = { amount: servingAmount, unit: draft.servingSizeUnit ?? 'g' };
      }
    }
    if (draft.basis === "perServing" || draft.basis === "perPackage") {
      delete foodLabel[
        draft.basis === "perServing" ? "servingSize" : "packageSize"
      ];
      const amount = numberValue(
        draft.size,
        `${prefix}size`,
        `${label}${draft.basis === "perServing" ? "每份" : "每包"}容量`,
      );
      if (amount !== null) {
        if (amount === 0)
          throw new FieldError(
            `${label}份/包容量必须大于零。`,
            `${prefix}size`,
          );
        foodLabel[
          draft.basis === "perServing" ? "servingSize" : "packageSize"
        ] = { amount, unit: draft.sizeUnit };
      }
    }
    // A dimensional label replaces the consumed facts it was explicitly converted from.
    if (!draft.manualFacts && !draft.item.label)
      for (const key of draft.facts.keys)
        if (
          draft.basis !== "consumed" ||
          draft.facts.values[key] !==
            String(draft.facts.baseline[key]?.value ?? "")
        )
          delete manual[key];
  }
  const preparedReference = draft.item.preparation
    ? preparationReference(
        { ...draft.item, label: foodLabel },
        draft.name,
        draft.unit,
        grams,
      )
    : legacyReference;
  const originalMatch = draft.original.localFoodMatch;
  const originalReference = draft.original.reference;
  const sameAnswers = JSON.stringify(draft.localMatchAnswers) === JSON.stringify(originalMatch?.answers ?? []);
  const selection = draft.item.preparation?.referenceSelection;
  const replaceAnswerReference = !sameAnswers && selection !== "explicit" &&
    draft.original.preparation?.referenceSelection !== "explicit" &&
    originalReference?.matchMethod === "manual" &&
    preparedReference?.catalogId === originalReference.catalogId &&
    originalMatch && originalMatch.answers.length > 0 &&
    originalMatch.candidateIds.length === 1 && originalMatch.candidateIds[0] === originalReference.catalogId;
  const reference = replaceAnswerReference ? null : preparedReference;
  if (draft.recipeDraft && !draft.recipeDraft.amount.trim())
    throw new FieldError("请填写本人食用量。", `${prefix}share`);
  const recipe = draft.recipeDraft
    ? {
        ingredients: draft.recipeDraft.ingredients.map(buildItem),
        portion: {
          kind: draft.recipeDraft.kind,
          amount:
            numberValue(
              draft.recipeDraft.amount,
              `${prefix}share`,
              "本人食用量",
            ) ?? 1,
          total: numberValue(
            draft.recipeDraft.total,
            `${prefix}total`,
            "整锅成品量",
          ),
        },
      }
    : undefined;
  const changes = {
    portionText: draft.item.portionText,
    ...(recipe ? { recipe } : {}),
    ...(draft.item.preparation ? { preparation: syncLocalIngredientPreparation({...draft.item, reference}) } : {}),
    name: draft.name.trim(),
    quantity,
    reference,
    localFoodMatch: undefined as FoodItem["localFoodMatch"],
    label: foodLabel,
    manual,
  };
  const unchangedMatchInputs = changes.name === draft.original.name &&
    quantity.amount === draft.original.quantity.amount &&
    quantity.unit === draft.original.quantity.unit && sameAnswers;
  const sameReferenceSelection = legacyReference?.catalogId === originalReference?.catalogId &&
    selection === draft.original.preparation?.referenceSelection &&
    draft.item.preparation?.method === draft.original.preparation?.method;
  const carriedMatch = sameAnswers && sameReferenceSelection ? draft.item.localFoodMatch : undefined;

  if (selection !== "none") {
    const candidate = { ...draft.item, ...changes, localFoodMatch: carriedMatch };
    const localMatch = buildLocalFoodMatchPresentation(candidate, draft.localMatchAnswers);
    const unchangedReference = JSON.stringify(legacyReference) === JSON.stringify(originalReference);
    if (localMatch.status !== "superseded" && unchangedMatchInputs && unchangedReference && carriedMatch && originalMatch && !candidate.recipe) {
      // Reopening a saved range retains the reference and evidence from that snapshot.
      changes.localFoodMatch = structuredClone(originalMatch);
      changes.reference = structuredClone(draft.original.reference);
    } else if (localMatch.status === "ready" && (!reference || localMatch.reference === reference)) {
      changes.localFoodMatch = localMatch.evidence ?? undefined;
      changes.reference = reference ?? localMatch.reference;
    }
  }
  const before = {
    portionText: draft.original.portionText,
    ...(draft.original.recipe ? { recipe: draft.original.recipe } : {}),
    ...(draft.original.preparation
      ? { preparation: draft.original.preparation }
      : {}),
    name: draft.original.name,
    quantity: draft.original.quantity,
    reference: draft.original.reference,
    localFoodMatch: draft.original.localFoodMatch,
    label: draft.original.label,
    manual: draft.original.manual,
  };
  if (JSON.stringify(before) === JSON.stringify(changes)) return structuredClone(draft.original);
  const revised = reviseFoodItem(
    { ...draft.original, history: draft.item.history.length > draft.original.history.length ? structuredClone(draft.item.history) : draft.original.history },
    changes,
    "核对食物、份量或营养标注；保留此前依据。",
  );
  if (revised.localFoodMatch === undefined) delete revised.localFoodMatch;
  return revised;
}
