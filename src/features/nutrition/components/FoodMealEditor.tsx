import {resolvePersonalItems} from "../data/apiRepository";
import {usingPersonalNutrition} from "../domain/nutritionMode";
import { SelectField } from "../../../shared/SelectField";
import { DateField } from "../../../shared/DateField";
import { RecipeEditor } from "./RecipeEditor";
import { newRecipe } from "../domain/recipe";
import { Fragment, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { recipeTemplate } from "../domain/recipeTemplates";
import { dishRequestContext } from "../domain/dishRequestContext";
import { createId } from "../../../shared/createId";
import { Check, Plus } from "lucide-react";
import type {
  MealInput,
  MealRecord,
  Nutrients,
  MealType,
  IntakeBasis,
} from "../domain/types";
import { newMealInput } from "../domain/defaults";
import { validDate } from "../domain/validation";
import {
  newFoodItem,
  bindFoodNutrients,
  resolveFoodNutrient,
  type FoodItem,
} from "../domain/food";
import { parseFoodText } from "../domain/foodParser";
import { calculateFoodMeal, energyBreakdown } from "../domain/foodCalculation";
import { normalizeIntake } from "../domain/normalizeIntake";
import { mealLabels, nutrientSpecs } from "../domain/nutrientSpecs";
import { FactsFields } from "./FactsFields";
import { FoodItemRow } from "./FoodItemRow";
import { FoodClarificationSheet, FoodClarificationTrigger } from "./FoodClarificationSheet";
import { FoodEditSheet } from "./FoodEditSheet";
import {
  patchItemDraft,
  factsDraft,
  itemDraft,
  buildItem,
  buildFacts,
  numberValue,
  FieldError,
  type ItemDraft,
} from "./foodEditorDraft";
import { numberText } from "./DailySummary";
import { ConfirmDialog } from "../../../app/ConfirmDialog";
import type {
  PersonalFoodRepository,
  PersonalFoodTemplate,
} from "../data/PersonalFoodRepository";
import { PersonalFoodPicker } from "./PersonalFoodPicker";
import { DishSuggestion, dishSuggestionPatch, manualDishEntryPatch } from './DishSuggestion';
import { DishCompose, dishReviewState } from './DishCookbook';
import { copyMealForDate } from "../domain/mealReuse";
import { hasPackageInput, PackageFoodEditor } from './PackageFoodEditor';
import { packageFieldsVisible, readerAvailable, scanIssue, type PackageRow } from './packageScanDraft';
import { newPackageDraft, beginPackageDraft } from './packageFoodDraft';
import { NutritionAmounts, previewDraftItem } from './NutritionAmounts';
import { catalogEntryById } from "../domain/foodCatalog";
import { buildLocalFoodMatchPresentation } from "../domain/localFoodMatchPresentation";
import { inferPreparation } from "../domain/preparation";
import { LightweightNutritionCard } from "./LightweightNutritionCard";
import { FoodResultView, type WholeMealEvidence } from "./FoodResultView";
import type { LocalFoodMatchAnswer } from "../domain/localFoodMatchEvidence";
import { MealRecordingShell } from "./MealRecordingShell";
import { RecordingModePicker } from "./RecordingModePicker";
import { DishPathPicker, type DishPath } from "./DishPathPicker";
import { recordingModeForInput, type RecordingMode, type UserRecordingMode } from "./recordingMode";
import { ChineseNutritionPresentation } from "./NutritionPresentation";

export type RecordingStep = "choose" | "edit";

const recordingTitles: Record<RecordingMode, string> = {
  food: "食物与份量",
  dish: "整道菜",
  package: "包装食品",
  legacy: "餐食记录",
};

type MealRow = PackageRow & { preserveOriginal?: boolean; untouchedPackage?: boolean };

function hasSingleOrdinaryFood(items: FoodItem[] | undefined) {
  return items?.length === 1 && items[0].kind === "food" && !items[0].recipe && items[0].label?.entryMode !== "package";
}

function restoredRows(input: MealInput): MealRow[] {
  const preserveOriginal = recordingModeForInput(input) === "legacy";
  return (input.items ?? []).map(item => ({ ...itemDraft(item), preserveOriginal }));
}

// Disclosure, binding choices, and unorganized ingredient text only change the editor.
function changesItemContent(row: ItemDraft, patch: Partial<ItemDraft>): boolean {
  return (Object.keys(patch) as (keyof ItemDraft)[]).some(key => {
    if (key === "expanded" || key === "target" || key === "recipeBulkText" || row[key] === patch[key]) return false;
    if (key !== "recipeDraft" || !row.recipeDraft || !patch.recipeDraft) return true;
    const before = row.recipeDraft;
    const after = patch.recipeDraft;
    return before.kind !== after.kind || before.amount !== after.amount || before.total !== after.total ||
      before.ingredients.length !== after.ingredients.length ||
      after.ingredients.some((child, i) => child !== before.ingredients[i] && changesItemContent(before.ingredients[i], child));
  });
}

function buildRow(row: MealRow, index: number): FoodItem {
  return row.preserveOriginal ? row.original : buildItem(row, index);
}

function blankPackageRow(): MealRow {
  return { ...newPackageDraft(), untouchedPackage: true };
}

function newManualRecipeRow(): ItemDraft {
  const item = newFoodItem("待命名菜品");
  item.recipe = { ...newRecipe(), ingredients: [newFoodItem("待命名原料")] };
  return itemDraft(item);
}

function referenceSupportsPreparation(catalogId: string, method: string): boolean {
  const entry = catalogEntryById(catalogId);
  if (!entry) return false;
  if (method === "生食") return entry.attributes.state === "raw";
  if (entry.attributes.state !== "cooked") return false;
  // A specific catalog name such as 水煮全蛋 is more precise than its cooking group.
  const namedMethod = inferPreparation(entry.name);
  if (namedMethod !== "未说明") return namedMethod === method;
  switch (entry.attributes.preparation) {
    case "boiledSteamed": return method === "煮" || method === "蒸";
    case "roastedPanFried": return method === "烤" || method === "煎";
    case "deepFried": return method === "炸";
    default: return false;
  }
}

export function FoodMealEditor({
  record,
  seed,
  date,
  reuseDate = date,
  personalRepository,
  editorial = false,
  onDirty,
  onSave,
  onCancel,
}: {
  record?: MealRecord;
  seed?: MealInput;
  date: string;
  reuseDate?: string;
  personalRepository?: PersonalFoodRepository;
  editorial?: boolean;
  onDirty: () => void;
  onSave: (input: MealInput, id: string) => Promise<void>;
  onCancel: () => void;
}) {
  const [baseline] = useState(() =>
    structuredClone(record?.input ?? seed ?? newMealInput(date)),
  );
  const initialMode = recordingModeForInput(record?.input ?? seed);
  const [mode, setMode] = useState<RecordingMode>(initialMode);
  const [recordingStep, setRecordingStep] = useState<RecordingStep>(
    record || seed || initialMode === "legacy" ? "edit" : "choose",
  );
  const [awaitingDishPath, setAwaitingDishPath] = useState(false);
  const [cookbookReview, setCookbookReview] = useState(false);
  const [foodStage, setFoodStage] = useState<"input" | "result" | "review" | "template">(() => {
    if (mode === "food" && hasSingleOrdinaryFood(baseline.items)) return "result";
    return record || seed ? "review" : "input";
  });
  const [pendingMode, setPendingMode] = useState<UserRecordingMode | null>(null);
  const [pendingDishPath, setPendingDishPath] = useState<DishPath | null>(null);
  const nutritionResult = useRef<HTMLElement>(null);
  const mealMetadata = useRef<HTMLDetailsElement>(null);
  const answeredClarification = useRef(false);
  const [clarificationOpen, setClarificationOpen] = useState(false);
  const [editSheetOpen, setEditSheetOpen] = useState(false);
  const [rawText, setRawText] = useState(baseline.rawText ?? "");
  const [organizedRaw, setOrganizedRaw] = useState(baseline.rawText ?? ""),
    [stale, setStale] = useState(false);
  const [rows, setRows] = useState<MealRow[]>(() => restoredRows(baseline));
  const [name, setName] = useState(baseline.name);
  const [mealDate, setDate] = useState(baseline.date),
    [mealType, setMealType] = useState(baseline.mealType);
  const [whole, setWhole] = useState(
      Object.values(baseline.nutrients).some((f) => f?.value !== null),
    ),
    [facts, setFacts] = useState(() =>
      factsDraft(baseline.nutrients, "manual"),
    );
  const [basis, setBasis] = useState(baseline.basis.kind),
    [amount, setAmount] = useState(
      baseline.basis.kind === "consumed"
        ? ""
        : String(baseline.basis.amount ?? ""),
    );
  const [replace, setReplace] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [errorId, setErrorId] = useState("");
  const [unrecognized, setUnrecognized] = useState<string[]>([]);
  const [inputNotes, setInputNotes] = useState<string[]>(baseline.inputNotes ?? []);
  const [edited, setEdited] = useState(false),
    [pendingTemplate, setPendingTemplate] = useState<PersonalFoodTemplate | null>(null),
    [selectionVersion, setSelectionVersion] = useState(0);
  const resultEditButton = useRef<HTMLButtonElement>(null);
  const dishReviewSummary = useRef<HTMLElement>(null);
  const focusDishReview = useRef(false);
  useLayoutEffect(() => {
    if (selectionVersion > 0) resultEditButton.current?.focus();
  }, [selectionVersion]);
  const request = useRef<{ id: string; signature: string } | null>(null);
  const [suggestionVersion, setSuggestionVersion] = useState(0);
  function mark() {
    setSuggestionVersion(value => value + 1);
    setEdited(true);
    onDirty();
    setError("");
    setErrorId("");
  }
  function applyMode(next: UserRecordingMode) {
    setCookbookReview(false);
    setMode(next);
    setRecordingStep("edit");
    setFoodStage("input");
    setAwaitingDishPath(next === "dish");
    setRawText("");
    setOrganizedRaw("");
    setInputNotes([]);
    setUnrecognized([]);
    setFacts(factsDraft(newMealInput(mealDate).nutrients, "manual"));
    setBasis("consumed");
    setAmount("");
    setWhole(false);
    setRows(next === "package" ? [blankPackageRow()] : []);
    setEdited(false);
    setError("");
    setErrorId("");
    request.current = null;
    setPendingMode(null);
    setPendingDishPath(null);
  }
  function requestMode(next: UserRecordingMode) {
    if (next === mode || busy) return;
    const filledRows = rows.filter(row => !row.untouchedPackage);
    try {
      // Rejected or unselected scans have no editable name yet. They still
      // count as drafts for the replacement dialog and cannot be saved.
      filledRows.forEach((row, i) => {
        if (packageFieldsVisible(row)) buildRow(row, i);
      });
    } catch (error) {
      setRecordingStep("edit");
      if (mode === "dish") setAwaitingDishPath(false);
      problem(error);
      return;
    }
    const defaultFacts = factsDraft(newMealInput(mealDate).nutrients, "manual");
    const hasWholeMealSettings = facts.source !== defaultFacts.source ||
      facts.keys.some(key => !defaultFacts.keys.includes(key) || facts.units[key] !== defaultFacts.units[key]);
    const hasMealDraft = rawText.trim() || inputNotes.length || unrecognized.length ||
      hasWholeMealFacts || hasWholeMealSettings || basis !== "consumed" || amount.trim();
    if (filledRows.length || hasMealDraft) setPendingMode(next);
    else applyMode(next);
  }
  function backToModes() {
    if (!busy && mode !== "legacy") setRecordingStep("choose");
  }
  function backToDishPaths() {
    if (!busy && mode === "dish") setAwaitingDishPath(true);
  }
  function selectMode(next: UserRecordingMode) {
    if (next === mode) setRecordingStep("edit");
    else requestMode(next);
  }
  function applyDishPath(path: DishPath) {
    setCookbookReview(false);
    setRows(path === "estimate"
      ? [itemDraft(newFoodItem("待命名菜品"))]
      : [newManualRecipeRow()]);
    setAwaitingDishPath(false);
    setPendingDishPath(null);
    mark();
  }
  function selectDishPath(path: DishPath) {
    const currentPath: DishPath | null = rows.length
      ? rows[0].recipeDraft && !cookbookReview ? "ingredients" : "estimate"
      : null;
    if (currentPath === path) {
      setAwaitingDishPath(false);
      return;
    }
    if (currentPath) setPendingDishPath(path);
    else applyDishPath(path);
  }
  async function adoptTemplate(template: PersonalFoodTemplate) {
    const input = copyMealForDate(template.input, reuseDate);
    if(usingPersonalNutrition()){
      setBusy(true);
      try { await resolvePersonalItems(input.items??[],window.localStorage,template.input.items) }
      catch { setError("个人营养查询失败，已保留原输入。");return }
      finally { setBusy(false) }
    }
    setCookbookReview(false);
    setMode(recordingModeForInput(input));
    setRecordingStep("edit");
    setAwaitingDishPath(false);
    // Only collapse complete, consumed whole-meal templates. Never hide a pending portion.
    const simpleMeal = recordingStep === "choose" && !input.items?.length && input.basis.kind === "consumed"
      && Object.values(input.nutrients).some(fact => fact?.value != null);
    setFoodStage(simpleMeal ? "template" : hasSingleOrdinaryFood(input.items) ? "result" : "review");
    setRawText(input.rawText ?? "");
    setOrganizedRaw(input.rawText ?? "");
    setRows(restoredRows(input));
    setName(input.name);
    setDate(input.date);
    setMealType(input.mealType);
    setFacts(factsDraft(input.nutrients, "manual"));
    setWhole(Object.values(input.nutrients).some(fact => fact?.value !== null));
    setBasis(input.basis.kind);
    setAmount(input.basis.kind === "consumed" ? "" : String(input.basis.amount ?? ""));
    setUnrecognized([]);
    setInputNotes(input.inputNotes ?? []);
    setStale(false);
    setPendingTemplate(null);
    setSelectionVersion(value => value + 1);
    request.current = null;
    mark();
  }
  function selectTemplate(template: PersonalFoodTemplate) {
    if (
      edited || rawText.trim() || rows.length || name.trim() ||
      Object.values(facts.values).some(value => value !== "")
    )
      setPendingTemplate(template);
    else adoptTemplate(template);
  }
  function changeRow(index: number, patch: Partial<PackageRow>) {
    // Recognition may finish after a sibling was edited, moved or removed.
    const id=rows[index].item.id;
    setRows(
      current => current.map(row => row.item.id === id
        ? {
            ...patchItemDraft(row, patch),
            preserveOriginal: row.preserveOriginal && !changesItemContent(row, patch),
            untouchedPackage: false,
          }
        : row),
    );
    mark();
  }
  function openPackage(index: number, row: ItemDraft) {
    try {
      // Keep invalid existing edits reachable before replacing their editor.
      buildItem(row, index);
      changeRow(index, beginPackageDraft(row));
    } catch (error) {
      problem(error);
    }
  }
  function problem(error: unknown) {
    const message = error instanceof Error ? error.message : "请检查输入后重试。";
    setError(message.startsWith("保存失败：") ? message : `保存失败：${message}`);
    if (error instanceof FieldError) {
      setErrorId(error.field);
      if (error.field !== "meal-date" && (foodStage === "result" || foodStage === "template")) setFoodStage("review");
      if (
        error.field.startsWith("nutrient-") ||
        error.field === "whole-amount" ||
        error.field === "meal-name"
      )
        setWhole(true);
      setRows((previous) =>
        previous.map((row) =>
          error.field.startsWith(`${row.item.id}-nutrient-`) ||
          error.field.startsWith(`${row.item.id}-manual-`)
            ? { ...row, expanded: true }
            : row,
        ),
      );
      requestAnimationFrame(() => {
        if (error.field === "meal-date" && mealMetadata.current) mealMetadata.current.open = true;
        document.getElementById(error.field)?.focus();
      });
    }
  }
  const latestText=useRef(rawText);
  latestText.current=rawText;
  async function organize() {
    const parsed = parseFoodText(rawText);
    if(usingPersonalNutrition()){
      setBusy(true);
      try {
        await resolvePersonalItems(parsed.items,window.localStorage);
        if(latestText.current!==rawText)return;
      } catch {
        setError("个人营养查询失败，请保留输入并核对本机服务。");
        return;
      } finally {setBusy(false)}
    }
    setOrganizedRaw(rawText);
    setRows(parsed.items.map(itemDraft));
    setFoodStage(mode === "food" && hasSingleOrdinaryFood(parsed.items) ? "result" : "review");
    setUnrecognized(parsed.unrecognized);
    setInputNotes(parsed.notes);
    // Replacement is explicit and includes meal-level annotations.
    setFacts(
      factsDraft(
        { ...newMealInput(mealDate).nutrients, ...parsed.mealOverrides },
        "manual",
      ),
    );
    setBasis("consumed");
    setAmount("");
    if (Object.keys(parsed.mealOverrides).length) setWhole(true);
    setReplace(false);
    mark();
  }
  function buildInput(checkAttribution = false): MealInput {
    if (!validDate(mealDate))
      throw new FieldError("请填写有效的用餐日期。", "meal-date");
    if (name.trim().length > 120)
      throw new FieldError("餐名最多 120 个字。", "meal-name");
    if (checkAttribution) rows.forEach((row,i)=>{
      if (!row.scan) return;
      const issue=scanIssue(row);
      if(issue || !row.scan.confirmed) throw new FieldError(
        `包装食品 ${i+1} · ${issue || '请核对基准、营养值和食用量。'}`,
        row.item.id+(issue?'-scan':'-verified'));
    });
    const items = rows.map(buildRow);
    if (checkAttribution) {
      const pending = items.findIndex((i) => i.attribution === "pending");
      if (pending !== -1)
        throw new FieldError(
          `食物 ${pending + 1} 的营养归属待核对，请绑定食品或确认为独立项。`,
          `${items[pending].id}-target`,
        );
    }
    const nutrients = buildFacts(facts, "", "整餐 · ") as Nutrients;
    const mealBasis: IntakeBasis =
      basis === "consumed"
        ? { kind: basis }
        : {
            kind: basis,
            amount: numberValue(amount, "whole-amount", "整餐实际食用量"),
          };
    if (
      !items.length &&
      !Object.values(nutrients).some((f) => f?.value !== null) &&
      !(rawText.trim() && organizedRaw === rawText)
    )
      throw new FieldError("请先写下这一餐并整理，或录入包装。", "food-text");
    return {
      ...baseline,
      name: name.trim() || mealLabels[mealType],
      date: mealDate,
      mealType,
      rawText,
      inputNotes,
      items,
      nutrients,
      basis: mealBasis,
    };
  }
  const hasWholeMealFacts = Object.values(facts.values).some(value => value.trim() !== "");
  let wholeMealEvidence: WholeMealEvidence = null;
  let preview: Nutrients | undefined,
    previewItems: FoodItem[] = [];
  let previewOverrides: Partial<Nutrients> | undefined;
  let previewNeedsReview = false;
  try {
    const input = buildInput();
    preview = calculateFoodMeal(input.items!, input.nutrients, input.basis);
    previewItems = input.items!;
    previewOverrides = input.nutrients;
    if (hasWholeMealFacts) {
      wholeMealEvidence = input.basis.kind !== "consumed" && input.basis.amount === null ? "pending" : "applied";
    }
  } catch {
    previewNeedsReview = true;
    try {
      const items = rows.map((row, index) => row.preserveOriginal ? row.original : previewDraftItem(row, index).item);
      const nutrients = buildFacts(facts, '', '整餐 · ');
      const mealBasis: IntakeBasis = basis === 'consumed' ? { kind: basis } : { kind: basis, amount: numberValue(amount, 'whole-amount', '整餐实际食用量') };
      preview = calculateFoodMeal(items, nutrients, mealBasis);
      previewItems = items;
      previewOverrides = nutrients;
    } catch { /* Keep all invalid input available for correction. */ }
  }
  const singleRow = rows.length === 1 ? rows[0] : undefined;
  const reviewingDish = !!singleRow?.recipeDraft;
  const cookbookComposer = !record && !seed && mode === "dish" && !!singleRow && !reviewingDish && singleRow.item.kind === "food";
  const review = mode === "dish" && cookbookReview && singleRow?.recipeDraft ? dishReviewState(singleRow, 0) : undefined;
  const firstIssue = review?.issues[0];
  const reviewActions = review && (
    <div className="form-actions dish-review-actions cookbook-review-actions">
      {firstIssue ? <>
        <button type="submit" className="secondary-button" disabled={busy}>
          {busy ? "正在保存…" : "存为待补记录"}
        </button>
        <button type="button" className="primary-button" disabled={busy} onClick={openIssue}>
          {review.issues.length === 1 ? `补全${firstIssue.name}` : `核对剩余 ${review.issues.length} 项`}
        </button>
      </> : <button type="submit" className="primary-button" disabled={busy}>{busy ? "正在保存…" : editorial && !cookbookComposer && !review ? record ? "保存修改" : "保存记录" : "确认记录"}</button>}
    </div>
  );
  function startCookbookReview(patch: Partial<ItemDraft>) {
    focusDishReview.current = true;
    setCookbookReview(true);
    changeRow(0, patch);
  }
  function openIssue() {
    if (!firstIssue) return;
    const row = document.getElementById(`dish-review-${firstIssue.id}`);
    const control = row?.querySelector<HTMLElement>(
      firstIssue.action === "amount" ? '[data-dish-amount]' : '.ingredient-details-toggle',
    );
    row?.scrollIntoView?.({ block: "nearest" });
    control?.focus({ preventScroll: true });
    if (control?.matches("button") && control.getAttribute("aria-expanded") !== "true") control.click();
  }
  useLayoutEffect(() => {
    if (!reviewingDish || !focusDishReview.current) return;
    focusDishReview.current = false;
    const summary = dishReviewSummary.current;
    summary?.focus({ preventScroll: true });
    summary?.scrollIntoView?.({ block: "nearest" });
  }, [reviewingDish]);
  const personalFoodPicker = !record && personalRepository && (
    <PersonalFoodPicker repository={personalRepository} onSelect={selectTemplate} selectionVersion={selectionVersion}
      shortcut={recordingStep === "choose"} disabled={busy} />
  );
  const singleItem = previewItems[0];
  const preparation = singleRow?.item.preparation;
  // An adopted lookup can be an estimate. Do not mask it with an empty public catalog result.
  const singleMatchPresentation = !singleItem?.label?.personal && singleRow?.item.kind === "food" &&
    !singleRow.recipeDraft && !singleRow.packageEditing && singleItem &&
    preparation?.referenceSelection !== "none"
    ? buildLocalFoodMatchPresentation(singleItem, singleRow.localMatchAnswers)
    : null;
  const chosenMethod = preparation?.methodDishName === singleRow?.name && preparation?.referenceSelection !== "explicit"
    ? preparation?.method : undefined;
  const referenceIds = singleItem?.reference ? [singleItem.reference.catalogId]
    : singleMatchPresentation?.status === "ready" ? singleMatchPresentation.evidence?.candidateIds ?? [] : [];
  const hasUnsupportedPreparation = chosenMethod && chosenMethod !== "未说明" &&
    (!referenceIds.length || !referenceIds.every(id => referenceSupportsPreparation(id, chosenMethod)));
  // Legacy count conversions can calculate nutrition once a serving or package size is known.
  const hasCountNutrition = singleMatchPresentation?.status === "unavailable" &&
    singleMatchPresentation.reason === "unsupportedUnit" &&
    Object.values(preview ?? {}).some(fact => fact?.value != null);
  const showLightweightNutrition = !hasWholeMealFacts && singleMatchPresentation && singleMatchPresentation.status !== "superseded" &&
    !hasCountNutrition && !hasUnsupportedPreparation;
  const clarification = showLightweightNutrition ? singleMatchPresentation.clarification : null;
  useLayoutEffect(() => {
    if (clarificationOpen || !answeredClarification.current) return;
    answeredClarification.current = false;
    // BottomSheet restores its trigger when another question remains.
    if (!clarification) nutritionResult.current?.focus();
  }, [clarificationOpen, clarification]);
  function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || cookbookComposer) return;
    if ((rows.length || inputNotes.length) && organizedRaw !== rawText) {
      setStale(true);
      return;
    }
    void saveDraft();
  }
  async function saveDraft() {
    if (busy) return;
    setStale(false);
    setError("");
    try {
      const input = buildInput(true);
      normalizeIntake(input);
      const signature = JSON.stringify(input);
      if (request.current?.signature !== signature)
        request.current = { id: createId(), signature };
      setBusy(true);
      await onSave(input, request.current!.id);
    } catch (error) {
      problem(error);
    } finally {
      setBusy(false);
    }
  }
  function attribute(index: number, independent: boolean) {
    try {
      const items = rows.map(buildRow);
      const next = independent
        ? resolveFoodNutrient(items, items[index].id)
        : bindFoodNutrients(items, items[index].id, rows[index].target);
      // The attribution operation returns fully built snapshots, including untouched siblings.
      setRows(next.map(item => ({ ...itemDraft(item), preserveOriginal: mode === "legacy" })));
      mark();
    } catch (error) {
      problem(error);
    }
  }
  function answerMatch(answer: LocalFoodMatchAnswer) {
    answeredClarification.current = true;
    const answers = rows[0].localMatchAnswers.filter(current => current.facet !== answer.facet);
    changeRow(0, { localMatchAnswers: [...answers, answer].slice(0, 2) });
    setClarificationOpen(false);
  }
  const breakdown = preview ? energyBreakdown(preview) : null;
  const foodEntry = mode === "food" || mode === "legacy";
  const dishEntry = mode === "dish" || mode === "legacy";
  const focusedRow = mode === "food" && foodStage === "result" ? singleRow : undefined;
  const foodStart = mode === "food" && foodStage === "input" && rows.length === 0;
  const showDraftReview = mode === "legacy" || rows.length > 0;
  const enableScan = mode === "package" && !record && !seed && readerAvailable();
  const showIntakePreview = mode === "package"
    ? rows.some(hasPackageInput) || hasWholeMealFacts
    : !foodStart && (rows.length > 0 || whole);
  const MealOptions = mode === "legacy" ? "details" : "div";
  const templateDialog = pendingTemplate && (
    <ConfirmDialog
      title="替换当前记餐草稿？"
      description={`当前填写的食物、份量和标注将替换为“${pendingTemplate.name}”，日期设为今天。替换后仍需核对并确认记录。`}
      confirm="替换为这份常吃"
      cancel="保留当前草稿"
      busy={busy}
      error={error}
      onConfirm={() => adoptTemplate(pendingTemplate)}
      onCancel={() => setPendingTemplate(null)}
    />
  );
  if (recordingStep === "choose") {
    return (
      <>
        <RecordingModePicker busy={busy} onSelect={selectMode} onCancel={onCancel} favorites={personalFoodPicker} />
        {error && !pendingTemplate && <p className="error-message" role="alert">{error}</p>}
        {templateDialog}
        {pendingMode && (
          <ConfirmDialog
            title="切换记录方式？"
            description="切换方式只会替换当前未保存的草稿。已保存的记录不受影响。"
            confirm="替换草稿"
            cancel="保留当前草稿"
            busy={busy}
            error=""
            onConfirm={() => { applyMode(pendingMode); onDirty(); }}
            onCancel={() => setPendingMode(null)}
          />
        )}
      </>
    );
  }

  if (mode === "dish" && awaitingDishPath) {
    return (
      <>
        <MealRecordingShell editorial={editorial} compact={editorial} title={recordingTitles[mode]} isEditing={!!record} busy={busy} onBackToModes={backToModes}>
          <DishPathPicker onSelect={selectDishPath} />
        </MealRecordingShell>
        {pendingDishPath && (
          <ConfirmDialog
            title="切换整道菜记录方式？"
            description="改用另一种方式会替换当前尚未保存的整道菜草稿。已保存的记录不受影响。"
            confirm="改用所选方式"
            cancel="保留当前方式"
            busy={busy}
            error=""
            onConfirm={() => applyDishPath(pendingDishPath)}
            onCancel={() => setPendingDishPath(null)}
          />
        )}
      </>
    );
  }

  const [, month, day] = mealDate.split("-");
  const mealControls = (
          <details className="meal-meta-details" ref={mealMetadata}>
          <summary aria-label={cookbookComposer || review ? "修改日期与餐次" : undefined}>{(cookbookComposer || review) && month && day ? `${Number(month)}月${Number(day)}日` : mealDate} · {mealLabels[mealType]}{cookbookComposer || review ? <span aria-hidden="true">⌄</span> : <span>{foodStage === "template" ? "修改日期与餐次" : "修改"}</span>}</summary>
          <div className="form-grid meal-meta">
            <div className="field">
              <span>用餐日期</span>
              <DateField
                closeLabel={editorial && !cookbookComposer && !review ? "关闭":undefined}
                label="用餐日期"
                id="meal-date"
                invalid={errorId === "meal-date"}
                value={mealDate}
                today={reuseDate}
                disabled={busy}
                onChange={(value) => {
                  setDate(value);
                  mark();
                }}
              />
            </div>
            <div className="field">
              <span>餐次</span>
              <SelectField
                label="餐次"
                value={mealType}
                onChange={(value) => {
                  setMealType(value as MealType);
                  mark();
                }}
                options={[
                  ...Object.entries(mealLabels).map(([k, v]) => ({ value: k, label: v })),
                ]}
              />
            </div>
          </div>
          </details>
  );
  return (
    <ChineseNutritionPresentation value={editorial && !cookbookComposer && !review}><MealRecordingShell
      title={foodStage === "template" ? "核对这餐" : recordingTitles[mode]}
      editorial={editorial && mode === "food"}
      compact={editorial && !cookbookComposer && !review}
      cookbook={cookbookComposer || !!review}
      isEditing={!!record}
      busy={busy}
      onBackToModes={mode === "legacy" ? undefined : mode === "dish" ? backToDishPaths : backToModes}
      backLabel={mode === "dish" ? "返回整道菜方式" : undefined}
    >
      {mode === "legacy" && <p className="compatibility-note">此记录包含多种录入方式，将按原样编辑。</p>}
      {clarification &&
        <FoodClarificationSheet open={clarificationOpen} clarification={clarification}
          onAnswer={answerMatch} onDefer={() => setClarificationOpen(false)} onClose={() => setClarificationOpen(false)} />}
      {focusedRow && <FoodEditSheet open={editSheetOpen} row={focusedRow} item={singleItem} errorId={errorId}
        onChange={patch => changeRow(0, patch)} onClose={() => setEditSheetOpen(false)}
        onRemove={() => {
          setEditSheetOpen(false);
          setRows([]);
          setFoodStage("review");
          mark();
        }} />}
      <form onSubmit={submit} noValidate>
        <fieldset disabled={busy}>
          {foodStage === "template" ? (
            <section className="food-result panel">
              {mealControls}
              <div className="food-result-summary">
                <h2>{name || mealLabels[mealType]}</h2>
                <button type="button" ref={resultEditButton} className="text-button" onClick={() => setFoodStage("review")}>修改</button>
              </div>
              <NutritionAmounts title="本次整餐" review={{}} nutrients={preview} needsReview={previewNeedsReview} energyTestId="meal-preview" />
            </section>
          ) : focusedRow ? (
            <FoodResultView nutritionResultRef={nutritionResult} editButtonRef={resultEditButton}
              row={focusedRow} item={singleItem} preview={preview} breakdown={breakdown}
              wholeMealEvidence={wholeMealEvidence}
              candidateNames={wholeMealEvidence && singleMatchPresentation?.status !== "superseded"
                ? singleMatchPresentation?.candidateNames : undefined}
              presentation={showLightweightNutrition ? singleMatchPresentation : null}
              mealControls={mealControls} onChange={patch => changeRow(0, patch)}
              onEditFood={() => setEditSheetOpen(true)} onEditWholeMeal={() => setFoodStage("review")}
              onRequestClarification={() => setClarificationOpen(true)} />
          ) : cookbookComposer && singleRow ? (
            <DishCompose row={singleRow} dateControls={mealControls} update={patch => changeRow(0, patch)}
              onManual={() => changeRow(0, { recipeDraft: newManualRecipeRow().recipeDraft })}
              supplement={personalFoodPicker}
              action={recipeTemplate(singleRow.name) ? <button type="button" className="primary-button" onClick={() => {
                const { description } = dishRequestContext({ ...singleRow.item, name: singleRow.name });
                const template = recipeTemplate(singleRow.name, description)!;
                const converted = { ...singleRow.item, recipe: { ...newRecipe(), ingredients: template.ingredients } };
                startCookbookReview({ recipeDraft: itemDraft(converted).recipeDraft });
              }}>拆分食材</button> : <DishSuggestion row={singleRow} cookbook invalidationKey={suggestionVersion}
                onSaveWithoutSplit={() => void saveDraft()}
                onPreparationChange={preparation => changeRow(0, { item: { ...singleRow.item, preparation } })}
                onManual={() => changeRow(0, manualDishEntryPatch(singleRow))}
                onApply={candidate => startCookbookReview(dishSuggestionPatch(singleRow, candidate))} />}
            />
          ) : <>
          {mode === "dish" && rows.length === 0 && <div className="mode-start panel">
            <button type="button" onClick={() => selectDishPath("estimate")}>按菜名估算</button>
            <button type="button" onClick={() => selectDishPath("ingredients")}>按食物详细计算</button>
          </div>}
          {mode === "package" && <h2>{enableScan ? '拍照或手填包装信息' : '手动填写包装信息'}</h2>}
          {foodEntry && <div className="food-compose panel">
            <label className="field" htmlFor="food-text">
              <span>食物与数量</span>
              <textarea
                id="food-text"
                aria-label="食物与数量"
                autoFocus
                value={rawText}
                placeholder="例如：3个鸡蛋、50g红薯、蛋白质20g"
                onChange={(e) => {
                  setRawText(e.target.value);
                  mark();
                }}
              />
            </label>
            <div className="compose-actions">
              <button
                type="button"
                className={rows.length ? 'secondary-button' : 'primary-button'}
                onClick={() => {
                  if (
                    rows.length ||
                    Object.values(facts.values).some((v) => v !== "")
                  )
                    setReplace(true);
                  else organize();
                }}
              >
                整理食物
              </button>
              {mode === "legacy" && <button type="button" className="text-button" onClick={() => {
                setRows(current => [...current, blankPackageRow()]);
                mark();
              }}>录包装</button>}
            </div>
          </div>}
          {!reviewingDish && personalFoodPicker}
          {unrecognized.length > 0 && (
            <details className="source-history">
              <summary>原文补充</summary>
              <p className="helper">{unrecognized.join("；")}</p>
            </details>
          )}
          {inputNotes.length > 0 && (
            <p className="helper input-notes">已保留说明：{inputNotes.join('；')} · 份量关系待核对</p>
          )}
          {mealControls}
          {rows.length > 0 && !reviewingDish && (
            <div className="section-heading">
              <h2>核对食物</h2>
              <span>{rows.length} 项 · 可修改</span>
            </div>
          )}
          {showDraftReview && <div className="food-draft-list">
            {rows.map((row, index) =>
              row.packageEditing ? (
                <PackageFoodEditor key={row.item.id} row={row} index={index}
                  enableScan={enableScan}
                  errorId={errorId} changeRow={changeRow}
                  onRemove={() => {
                    setRows(rows.filter((_, i) => i !== index));
                    if (!row.untouchedPackage) mark();
                  }} />
              ) : row.recipeDraft ? (
                <RecipeEditor
                  onProblem={problem}
                  key={row.item.id}
                  row={row}
                  index={index}
                  changeRow={changeRow}
                  errorId={errorId}
                  suggestionVersion={suggestionVersion}
                  summaryRef={reviewingDish ? dishReviewSummary : undefined}
                  reviewActions={reviewActions}
                  review={review}
                  onRemove={() => {
                    setRows(rows.filter((_, i) => i !== index));
                    mark();
                  }}
                />
              ) : (
                <Fragment key={row.item.id}>
                <FoodItemRow
                  key={row.item.id}
                  row={row}
                  index={index}
                  rows={rows}
                  item={previewItems[index]}
                  showCompactNutrition={!showLightweightNutrition}
                  errorId={errorId}
                  changeRow={changeRow}
                  attribute={attribute}
                  onPackage={mode === "legacy" ? () => openPackage(index, row) : undefined}
                  onRemove={() => {
                    setRows(rows.filter((_, i) => i !== index));
                    mark();
                  }}
                />
                {dishEntry && row.item.kind === "food" && recipeTemplate(row.name) && (
                  <button type="button" className="secondary-button recipe-convert" onClick={() => {
                    const { description } = dishRequestContext({ ...row.item, name: row.name });
                    const template = recipeTemplate(row.name, description)!;
                    // Keep this food's explicit facts; replace its role with a recipe, never append a duplicate dish.
                    const converted = { ...row.item, recipe: { ...newRecipe(), ingredients: template.ingredients } };
                    focusDishReview.current = rows.length === 1;
                    changeRow(index, { recipeDraft: itemDraft(converted).recipeDraft });
                    setUnrecognized(current => {
                      const matched = current.indexOf(row.item.rawText);
                      return matched < 0 ? current : current.filter((_, i) => i !== matched);
                    });
                  }}>拆成食材</button>
                )}
                {dishEntry && row.item.kind === 'food' && !recipeTemplate(row.name) && <DishSuggestion row={row} invalidationKey={suggestionVersion} onPreparationChange={preparation => changeRow(index, { item: { ...row.item, preparation } })}
                  onManual={() => changeRow(index, manualDishEntryPatch(row))}
                  onApply={candidate => {
                    focusDishReview.current = rows.length === 1;
                    changeRow(index, dishSuggestionPatch(row, candidate));
                  }} />}
                </Fragment>
              ),
            )}
          </div>}
          {reviewingDish && personalFoodPicker}
          {mode === "package" && <button
            className="secondary-button add-package-food"
            type="button"
            onClick={() => setRows(current => [...current, blankPackageRow()])}
          >
            <Plus aria-hidden="true" />
            添加包装食品
          </button>}
          {showLightweightNutrition && <>
            <LightweightNutritionCard ref={nutritionResult} presentation={singleMatchPresentation} />
            {clarification && <FoodClarificationTrigger onClick={() => setClarificationOpen(true)} />}
          </>}
          {!foodStart && <MealOptions {...(mode === "legacy" ? { className: "meal-more", open: whole || errorId.startsWith("whole-") || undefined } : {})}>
          {mode === "legacy" && <summary>更多记录方式</summary>}
          {foodEntry && <button
            className="secondary-button add-food"
            type="button"
            onClick={() => {
              setRows([...rows, itemDraft(newFoodItem("待命名食物"))]);
              mark();
            }}
          >
            <Plus aria-hidden="true" />
            手动添加食物
          </button>}
          {mode === "legacy" && <button
            type="button"
            className="secondary-button add-food"
            onClick={() => {
              setRows([...rows, newManualRecipeRow()]);
              mark();
            }}
          >
            按食材算一道菜
          </button>}
          <div className="whole-meal-section">
            <button
              type="button"
              className="text-button"
              aria-expanded={whole}
              onClick={() => setWhole(!whole)}
            >
              整餐标注
            </button>
          </div>
          {whole && (
            <div className="panel whole-meal-fields">
              <label className="field">
                <span>餐名（可选）</span>
                <input
                  aria-label="餐名"
                  id="meal-name"
                  aria-invalid={errorId === "meal-name" || undefined}
                  value={name}
                  placeholder={mealLabels[mealType]}
                  onChange={(e) => {
                    setName(e.target.value);
                    mark();
                  }}
                />
              </label>
              <div className="field">
                <span>数值对应</span>
                <SelectField
                  label="数值对应"
                  value={basis}
                  onChange={(value) => {
                    setBasis(value as IntakeBasis["kind"]);
                    mark();
                  }}
                  options={[
                    { value: "consumed", label: "本次吃下的整餐" },
                    { value: "per100g", label: "每 100 克" },
                    { value: "perServing", label: "每份 / 每盒" },
                  ]}
                />
              </div>
              {basis !== "consumed" && (
                <label className="field">
                  <span>
                    {basis === "per100g"
                      ? "本次实际吃了多少克"
                      : "本次实际吃了多少份 / 盒"}
                  </span>
                  <input
                    id="whole-amount"
                    aria-label="实际食用量"
                    inputMode="decimal"
                    value={amount}
                    onChange={(e) => {
                      setAmount(e.target.value);
                      mark();
                    }}
                  />
                </label>
              )}
              <FactsFields
                draft={facts}
                errorId={errorId}
                onChange={(draft) => {
                  setFacts(draft);
                  mark();
                }}
              />
            </div>
          )}
          </MealOptions>}
          {showIntakePreview && !showLightweightNutrition && (!review || hasWholeMealFacts) && <NutritionAmounts title="本次摄入预览" portions={{items:previewItems, nutrients:previewOverrides}} nutrients={preview} needsReview={previewNeedsReview} energyTestId={review ? undefined : "meal-preview"} />}
          {showIntakePreview && breakdown && (
            <details className="energy-breakdown">
              <summary>
                查看供能明细{!breakdown.complete ? " · 数据不全" : ""}
              </summary>
              {!breakdown.complete ? (
                <p className="helper">
                  部分营养资料缺失，暂不显示完整供能比例。
                </p>
              ) : (
                <div className="breakdown-list">
                  {(["protein", "fat", "carbs", "other"] as const).map(
                    (key) => (
                      <p key={key}>
                        {key === "other" ? "其他" : nutrientSpecs[key].label}
                        <span>
                          {breakdown[key] === null
                            ? "—"
                            : `${numberText(breakdown[key]!)}%`}
                        </span>
                      </p>
                    ),
                  )}
                </div>
              )}
              {breakdown.warnings.map((w) => (
                <p className="helper" key={w}>
                  {w}
                </p>
              ))}
            </details>
          )}
          </>}
        </fieldset>
        {error && (
          <div className="error-message" role="alert">
            {error}
          </div>
        )}
        {!cookbookComposer && !review && <div className={reviewingDish ? "form-actions dish-review-actions" : "form-actions"}>
          <button
            type="button"
            className="secondary-button"
            disabled={busy}
            onClick={onCancel}
          >
            取消记餐
          </button>
          <button type="submit" className={rows.length || whole ? 'primary-button' : 'secondary-button'} disabled={busy || (editorial && mode === "food" && foodStage === "input" && !rows.length && !whole)}>
            <Check aria-hidden="true" />
            {busy ? "正在保存…" : editorial && !cookbookComposer && !review ? record ? "保存修改" : "保存记录" : "确认记录"}
          </button>
        </div>}
      </form>
      {templateDialog}
      {stale && (
        <ConfirmDialog
          title="原文已修改，食物明细尚未更新"
          description="现有食物明细仍来自上一次整理。返回可重新整理；也可以明确保留现有食物，把新原文作为备注一起保存。"
          confirm="保留现有食物并保存"
          cancel="返回核对"
          busy={busy}
          error=""
          onConfirm={() => void saveDraft()}
          onCancel={() => setStale(false)}
        />
      )}
      {replace && (
        <ConfirmDialog
          title="替换当前食物与标注草稿？"
          description="重新整理将替换当前食物、人工修改及整餐标注。原文会保留，请核对后确认。"
          confirm="替换并重新整理"
          cancel="保留当前草稿"
          busy={false}
          error=""
          onConfirm={organize}
          onCancel={() => setReplace(false)}
        />
      )}
    </MealRecordingShell></ChineseNutritionPresentation>
  );
}
