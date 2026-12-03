# Meal Recording Navigation Implementation Plan

> 公开前技术阶段记录（已脱敏）。其中旧PR编号、旧SHA和机器操作属于私有开发阶段，不对应本公开仓库历史，也不是当前待执行任务；当前入口见仓库README与CURRENT。

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the inline three-tab editor with a dedicated mode picker, add intuitive parent/exit navigation with draft protection, and make food, dish, and package starts focused and visually consistent.

**Architecture:** `FoodMealEditor` owns a small UI state machine (`choose` or `edit`) while existing domain drafts and save contracts remain unchanged. New focused picker components choose a recording mode or dish path; existing confirmation and bottom-sheet foundations from Stage 1 protect replacement and low-frequency content.

**Tech Stack:** React 19.3.1, TypeScript 7, Vite 8, Vitest 5, Testing Library, shared overlays/date field from `2026-11-20-shared-surfaces-diet-home.md`, existing `lucide-react`. Add no runtime dependency.

## Global Constraints

- Stage 1 must be complete and approved before this plan starts.
- Do not change the meal persistence schema, nutrition calculations, local food catalog, AI contract, or saved records.
- Do not read, request, print, or change secrets.
- Do not deploy, publish, tag, enable OCR, or enable a paid service.
- New records open a dedicated three-choice screen; editing an existing or reused record opens its editor directly.
- The visible names remain `食物与份量`, `整道菜`, and `包装食品`.
- Returning to the mode picker retains the current draft; choosing a different mode with content requires confirmation and then replaces the draft.
- Historical mixed records remain in legacy editing and never enter the three-choice conversion path.
- The ordinary single-food result keeps its already verified nutrition hierarchy and does not regain dish/package shortcuts.
- All interactive targets remain at least 44px; 200% text may scroll vertically without horizontal overflow.

---

## File Structure

- `src/features/nutrition/components/RecordingModePicker.tsx`: the dedicated three-choice screen.
- `src/features/nutrition/components/RecordingFlowHeader.tsx`: parent back and explicit cancel semantics for child flows.
- `src/features/nutrition/components/MealRecordingShell.tsx`: page frame only; no tablist or mode switching.
- `src/features/nutrition/components/DishPathPicker.tsx`: two consistent dish paths.
- `src/features/nutrition/components/FoodMealEditor.tsx`: owns recording step, current mode, pending replacement, and current form content.
- `src/features/nutrition/components/PersonalFoodPicker.tsx`: compact trigger whose list opens in a shared sheet.
- `src/features/nutrition/components/DishSuggestion.tsx`: shared overlay surface instead of a private confirmation panel.
- `src/features/nutrition/components/mealRecording.css`: responsive picker, flow header, and progressive disclosure styles.
- `src/test/chooseRecordingMode.ts`: shared test helper replacing repeated tab clicks.

---

### Task 1: Replace mode tabs with a dedicated picker and child header

**Files:**
- Create: `src/features/nutrition/components/RecordingModePicker.tsx`
- Create: `src/features/nutrition/components/RecordingModePicker.test.tsx`
- Create: `src/features/nutrition/components/RecordingFlowHeader.tsx`
- Modify: `src/features/nutrition/components/MealRecordingShell.tsx`
- Modify: `src/features/nutrition/components/MealRecordingShell.test.tsx`
- Modify: `src/features/nutrition/components/mealRecording.css`

**Interfaces:**
- Produces:

```ts
export interface RecordingModePickerProps {
  busy: boolean;
  onSelect: (mode: UserRecordingMode) => void;
  onCancel: () => void;
}
export function RecordingModePicker(props: RecordingModePickerProps): JSX.Element;

export interface RecordingFlowHeaderProps {
  title: string;
  busy: boolean;
  onBackToModes?: () => void;
}
export function RecordingFlowHeader(props: RecordingFlowHeaderProps): JSX.Element;

export interface MealRecordingShellProps {
  title: string;
  isEditing: boolean;
  busy: boolean;
  onBackToModes?: () => void;
  children: ReactNode;
}
```

- Consumes: `UserRecordingMode`; no draft state.

- [ ] **Step 1: Write failing picker tests**

```tsx
test("shows three full-width choices with concrete descriptions", async () => {
  const user = userEvent.setup();
  const onSelect = vi.fn();
  render(<RecordingModePicker busy={false} onSelect={onSelect} onCancel={vi.fn()} />);
  expect(screen.getByRole("heading", { name: "这餐怎么记？" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /食物与份量.*知道食物和数量/ })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /整道菜.*按菜名估算/ })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /包装食品.*包装营养表/ })).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: /整道菜/ }));
  expect(onSelect).toHaveBeenCalledWith("dish");
});
```

- [ ] **Step 2: Run picker tests and verify RED**

Run: `npm.cmd test -- src/features/nutrition/components/RecordingModePicker.test.tsx`

Expected: FAIL because the picker does not exist.

- [ ] **Step 3: Implement the picker from a data table**

```tsx
const choices = [
  { mode: "food", title: "食物与份量", description: "知道食物和数量", icon: Apple },
  { mode: "dish", title: "整道菜", description: "按菜名估算，或按称重食物计算", icon: CookingPot },
  { mode: "package", title: "包装食品", description: "照包装营养表填写", icon: Package },
] as const;
```

Render one semantic button per row. Use icons only as `aria-hidden`; the text remains complete without them. The only exit on this screen is “返回饮食”.

- [ ] **Step 4: Remove tab semantics from MealRecordingShell**

`MealRecordingShell` renders `RecordingFlowHeader` and children. Delete `role="tablist"`, keyboard tab switching, hidden panels, `showModes`, `mode`, and `onModeChange` from its public interface.

- [ ] **Step 5: Run direct component tests**

Run: `npm.cmd test -- src/features/nutrition/components/RecordingModePicker.test.tsx src/features/nutrition/components/MealRecordingShell.test.tsx`

Expected: both files PASS; no tab role remains.

- [ ] **Step 6: Commit Task 1**

```bash
git add src/features/nutrition/components/RecordingModePicker.tsx src/features/nutrition/components/RecordingModePicker.test.tsx src/features/nutrition/components/RecordingFlowHeader.tsx src/features/nutrition/components/MealRecordingShell.tsx src/features/nutrition/components/MealRecordingShell.test.tsx src/features/nutrition/components/mealRecording.css
git commit -m "feat: add focused recording mode picker"
```

---

### Task 2: Add the recording-step and protected-draft state machine

**Files:**
- Modify: `src/features/nutrition/components/FoodMealEditor.tsx`
- Modify: `src/features/nutrition/recordingStageA.test.tsx`
- Modify: `src/features/nutrition/singleFoodMatchFlow.test.tsx`
- Create: `src/test/chooseRecordingMode.ts`

**Interfaces:**
- Produces:

```ts
export type RecordingStep = "choose" | "edit";
export async function chooseRecordingMode(user: UserEvent, label: "食物与份量" | "整道菜" | "包装食品"): Promise<void>;
```

- Consumes: picker and child header from Task 1; existing `applyMode` remains the only destructive mode reset.

- [ ] **Step 1: Rewrite the new-record integration test to expect the picker**

```tsx
test("new recording chooses a mode before any form is rendered", async () => {
  const { user } = renderStage();
  expect(screen.getByRole("heading", { name: "这餐怎么记？" })).toBeInTheDocument();
  expect(screen.queryByLabelText("食物与数量")).not.toBeInTheDocument();
  await chooseRecordingMode(user, "食物与份量");
  expect(screen.getByLabelText("食物与数量")).toBeInTheDocument();
});
```

Add tests that an existing record and a repeated seed open directly in edit mode, while a historical mixed record shows the legacy editor and no mode picker.

- [ ] **Step 2: Run the rewritten test and verify RED**

Run: `npm.cmd test -- src/features/nutrition/recordingStageA.test.tsx`

Expected: FAIL because new records still start in food mode.

- [ ] **Step 3: Initialize and render the new state machine**

```ts
const initialMode = recordingModeForInput(record?.input ?? seed);
const [mode, setMode] = useState<RecordingMode>(initialMode);
const [recordingStep, setRecordingStep] = useState<RecordingStep>(
  record || seed || initialMode === "legacy" ? "edit" : "choose",
);
```

When `recordingStep === "choose"`, render `RecordingModePicker`. Selecting the current mode sets `edit`; selecting a different empty mode calls `applyMode(next)` then sets `edit`.

- [ ] **Step 4: Preserve draft on parent back and confirm replacement**

```ts
function backToModes() {
  if (!busy && mode !== "legacy") setRecordingStep("choose");
}
function selectMode(next: UserRecordingMode) {
  if (next === mode) { setRecordingStep("edit"); return; }
  requestMode(next);
}
```

Keep the existing draft-content detection in `requestMode`. On confirmation, call `applyMode(pendingMode)`, set `recordingStep("edit")`, and call `onDirty`. On cancellation, leave the picker visible and retain all current fields.

- [ ] **Step 5: Name exit actions explicitly**

The child form keeps a bottom secondary button labeled `取消记餐`, which delegates to the existing `onCancel` and app-level dirty confirmation. The small header control is `返回记录方式` and never calls `onCancel`.

- [ ] **Step 6: Add the shared test helper and update affected direct flows**

```ts
export async function chooseRecordingMode(user: UserEvent,
  label: "食物与份量" | "整道菜" | "包装食品") {
  const picker = screen.queryByRole("heading", { name: "这餐怎么记？" });
  if (picker) await user.click(screen.getByRole("button", { name: new RegExp(label) }));
}
```

Use it in new-record tests; do not call it for edit/reuse flows that intentionally bypass the picker.

- [ ] **Step 7: Run state-machine regressions**

Run: `npm.cmd test -- src/features/nutrition/recordingStageA.test.tsx src/features/nutrition/singleFoodMatchFlow.test.tsx src/features/nutrition/flow.test.tsx src/features/nutrition/reuseFlow.test.tsx`

Expected: all selected files PASS, including mixed legacy preservation and app-level unsaved-change confirmation.

- [ ] **Step 8: Commit Task 2**

```bash
git add src/features/nutrition/components/FoodMealEditor.tsx src/features/nutrition/recordingStageA.test.tsx src/features/nutrition/singleFoodMatchFlow.test.tsx src/features/nutrition/flow.test.tsx src/features/nutrition/reuseFlow.test.tsx src/test/chooseRecordingMode.ts
git commit -m "feat: navigate recording modes without losing drafts"
```

---

### Task 3: Focus the food start and move favorites into a sheet

**Files:**
- Modify: `src/features/nutrition/components/PersonalFoodPicker.tsx`
- Modify: `src/features/nutrition/components/reuse.css`
- Modify: `src/features/nutrition/components/FoodMealEditor.tsx`
- Modify: `src/features/nutrition/components/mealRecording.css`
- Modify: `src/features/nutrition/reuseFlow.test.tsx`
- Modify: `src/features/nutrition/recordingStageA.test.tsx`

**Interfaces:**
- Consumes: shared `BottomSheet`; existing `PersonalFoodRepository` and explicit template adoption.
- Produces: one compact `从常吃选择` trigger; the template list is never inline.

- [ ] **Step 1: Write failing food-start hierarchy tests**

```tsx
await chooseRecordingMode(user, "食物与份量");
expect(screen.getByLabelText("食物与数量")).toBeInTheDocument();
expect(screen.getByRole("button", { name: "整理食物" })).toBeInTheDocument();
expect(screen.getByRole("button", { name: "从常吃选择" })).toBeInTheDocument();
expect(screen.queryByText("本次摄入预览")).not.toBeInTheDocument();
expect(screen.queryByText("供能明细")).not.toBeInTheDocument();
```

- [ ] **Step 2: Run the tests and verify RED**

Run: `npm.cmd test -- src/features/nutrition/recordingStageA.test.tsx src/features/nutrition/reuseFlow.test.tsx`

Expected: FAIL because empty preview/meta sections still render and favorites expand inline.

- [ ] **Step 3: Render only the food start essentials**

Add explicit booleans:

```ts
const foodStart = mode === "food" && foodStage === "input" && rows.length === 0;
const showDraftReview = mode === "legacy" || rows.length > 0;
const showIntakePreview = !foodStart && (rows.length > 0 || whole);
```

Use them to suppress empty review headings, nutrition preview, energy breakdown, whole-meal annotations, and manual-add controls before organization. Keep the compact date/meal summary available.

- [ ] **Step 4: Move the favorite list into BottomSheet**

The existing trigger opens `BottomSheet title="从常吃选择"`. Render loading, error, empty, template selection, and delete confirmation inside the sheet. Selecting a template closes the sheet before calling `onSelect`; changing `selectionVersion` also closes it.

- [ ] **Step 5: Run food start and favorite regressions**

Run: `npm.cmd test -- src/features/nutrition/recordingStageA.test.tsx src/features/nutrition/reuseFlow.test.tsx src/features/nutrition/singleFoodMatchFlow.test.tsx`

Expected: all selected files PASS; saved-template deletion and current-draft preservation remain correct.

- [ ] **Step 6: Commit Task 3**

```bash
git add src/features/nutrition/components/PersonalFoodPicker.tsx src/features/nutrition/components/reuse.css src/features/nutrition/components/FoodMealEditor.tsx src/features/nutrition/components/mealRecording.css src/features/nutrition/reuseFlow.test.tsx src/features/nutrition/recordingStageA.test.tsx
git commit -m "feat: focus the food recording start"
```

---

### Task 4: Add the two-path dish start and unify the suggestion overlay

**Files:**
- Create: `src/features/nutrition/components/DishPathPicker.tsx`
- Create: `src/features/nutrition/components/DishPathPicker.test.tsx`
- Modify: `src/features/nutrition/components/FoodMealEditor.tsx`
- Modify: `src/features/nutrition/components/DishSuggestion.tsx`
- Modify: `src/features/nutrition/components/dishSuggestion.css`
- Modify: `src/features/nutrition/components/mealRecording.css`
- Modify: `src/features/nutrition/dishSuggestionEntry.test.tsx`
- Modify: `src/features/nutrition/quickRecipe.test.tsx`
- Modify: `src/features/nutrition/recipeEntry.test.tsx`

**Interfaces:**
- Produces:

```ts
export type DishPath = "estimate" | "ingredients";
export interface DishPathPickerProps {
  onSelect: (path: DishPath) => void;
}
```

- Consumes: `newManualRecipeRow`, `itemDraft(newFoodItem(...))`, and shared `OverlaySurface`.

- [ ] **Step 1: Write failing dish-path tests**

```tsx
test("explains the two dish paths before rendering either form", async () => {
  const user = userEvent.setup();
  const onSelect = vi.fn();
  render(<DishPathPicker onSelect={onSelect} />);
  await user.click(screen.getByRole("button", { name: /按菜名估算.*大致份量/ }));
  expect(onSelect).toHaveBeenCalledWith("estimate");
  expect(screen.getByRole("button", { name: /按食物详细计算.*称过/ })).toBeInTheDocument();
});
```

- [ ] **Step 2: Run the new test and verify RED**

Run: `npm.cmd test -- src/features/nutrition/components/DishPathPicker.test.tsx`

Expected: FAIL because the component does not exist.

- [ ] **Step 3: Implement the dish-path picker and integrate it**

When `mode === "dish" && rows.length === 0`, render only `DishPathPicker` plus the flow header. Map paths exactly:

```ts
function selectDishPath(path: DishPath) {
  setRows(path === "estimate"
    ? [itemDraft(newFoodItem("待命名菜品"))]
    : [newManualRecipeRow()]);
  mark();
}
```

Do not render date editing, empty nutrition, whole-meal annotations, or form submit actions until a path is selected.

- [ ] **Step 4: Replace DishSuggestion's private modal shell**

Keep fetch cancellation, validation, candidate rendering, and apply logic intact. Render its content inside `OverlaySurface title="核对整道菜" variant="sheet"` on mobile and responsive dialog styling on desktop. Pass the existing cancel button as initial focus; keep Escape cancellation and request abort behavior.

- [ ] **Step 5: Update dish-entry tests to select the new path**

Replace tab clicks with `chooseRecordingMode(user, "整道菜")`, then choose either `按菜名估算` or `按食物详细计算` before accessing form fields. Keep all existing nutrition and request assertions.

- [ ] **Step 6: Run dish and recipe regressions**

Run: `npm.cmd test -- src/features/nutrition/components/DishPathPicker.test.tsx src/features/nutrition/dishSuggestionEntry.test.tsx src/features/nutrition/dishPreparationFlow.test.tsx src/features/nutrition/quickRecipe.test.tsx src/features/nutrition/recipeEntry.test.tsx src/features/nutrition/dishNutritionDisplay.test.tsx`

Expected: all selected files PASS; local/remote suggestion status, cancellation, recipe calculation, and evidence remain unchanged.

- [ ] **Step 7: Commit Task 4**

```bash
git add src/features/nutrition/components/DishPathPicker.tsx src/features/nutrition/components/DishPathPicker.test.tsx src/features/nutrition/components/FoodMealEditor.tsx src/features/nutrition/components/DishSuggestion.tsx src/features/nutrition/components/dishSuggestion.css src/features/nutrition/components/mealRecording.css src/features/nutrition/dishSuggestionEntry.test.tsx src/features/nutrition/quickRecipe.test.tsx src/features/nutrition/recipeEntry.test.tsx
git commit -m "feat: guide whole-dish recording paths"
```

---

### Task 5: Progressively disclose package fields and previews

**Files:**
- Modify: `src/features/nutrition/components/PackageFoodEditor.tsx`
- Modify: `src/features/nutrition/components/FoodMealEditor.tsx`
- Modify: `src/features/nutrition/components/mealRecording.css`
- Modify: `src/features/nutrition/packageFood.test.tsx`
- Modify: `src/features/nutrition/recordingStageA.test.tsx`

**Interfaces:**
- Consumes: current `ItemDraft`, `blankPackageRow`, basis calculations, and existing save validation.
- Produces: a direct manual-package form with no OCR affordance and no empty intake preview.

- [ ] **Step 1: Add failing package hierarchy tests**

```tsx
await chooseRecordingMode(user, "包装食品");
expect(screen.getByRole("group", { name: "包装食品 1" })).toBeInTheDocument();
expect(screen.queryByText("上传包装图片")).not.toBeInTheDocument();
expect(screen.queryByText("本次摄入待补")).not.toBeInTheDocument();
await user.type(screen.getByLabelText("包装食品名称"), "燕麦棒");
expect(screen.getByText(/本次摄入/)).toBeInTheDocument();
```

- [ ] **Step 2: Run package tests and verify RED**

Run: `npm.cmd test -- src/features/nutrition/packageFood.test.tsx src/features/nutrition/recordingStageA.test.tsx`

Expected: FAIL because the current empty package preview renders immediately.

- [ ] **Step 3: Add an explicit package-input predicate**

```ts
export function hasPackageInput(row: ItemDraft) {
  return Boolean(row.name.trim() || row.amount.trim() || row.size.trim() ||
    Object.values(row.facts.values).some(value => value.trim()) ||
    Object.values(row.manualFacts?.values ?? {}).some(value => value.trim()));
}
```

Render the preview only when `hasPackageInput(row)`. Keep basis, amount, size, label nutrients, and manual override behavior unchanged. The “添加包装食品” control remains available after the first item.

- [ ] **Step 4: Collapse low-frequency nutrient additions**

Keep core package label fields visible. Put the add-nutrient selector and manual override inside clearly named disclosure rows; opening them must not reset values.

- [ ] **Step 5: Run package and persistence regressions**

Run: `npm.cmd test -- src/features/nutrition/packageFood.test.tsx src/features/nutrition/recordingStageA.test.tsx src/features/nutrition/data/foodPersistence.test.ts`

Expected: all selected files PASS; scaling, pending bases, manual override precedence, and reload remain correct.

- [ ] **Step 6: Commit Task 5**

```bash
git add src/features/nutrition/components/PackageFoodEditor.tsx src/features/nutrition/components/FoodMealEditor.tsx src/features/nutrition/components/mealRecording.css src/features/nutrition/packageFood.test.tsx src/features/nutrition/recordingStageA.test.tsx
git commit -m "feat: focus manual package entry"
```

---

### Task 6: Verify recording navigation as an independent deliverable

**Files:**
- Modify: `src/features/nutrition/recordingStageA.test.tsx`
- Modify: `docs/meal-recording-stage-a-checks.md`

**Interfaces:**
- Consumes: all Stage 2 components.
- Produces: current automated and simulated-browser evidence; leaves illustrations and final phone sign-off to Stage 3.

- [ ] **Step 1: Add final navigation boundary tests**

Cover these exact cases:

```tsx
test("back to mode choice keeps the food draft and replacement requires confirmation", async () => {
  const { user } = renderStage();
  await chooseRecordingMode(user, "食物与份量");
  await user.type(screen.getByLabelText("食物与数量"), "苹果 200g");
  await user.click(screen.getByRole("button", { name: "返回记录方式" }));
  await chooseRecordingMode(user, "食物与份量");
  expect(screen.getByLabelText("食物与数量")).toHaveValue("苹果 200g");
  await user.click(screen.getByRole("button", { name: "返回记录方式" }));
  await chooseRecordingMode(user, "整道菜");
  expect(screen.getByRole("dialog", { name: "切换记录方式？" })).toBeInTheDocument();
});
```

Also assert that a mixed legacy edit has no “返回记录方式”, and that “取消记餐” delegates to the app-level unsaved confirmation.

- [ ] **Step 2: Run direct and full automated gates**

Run in order:

```bash
npm.cmd test -- src/features/nutrition/components/RecordingModePicker.test.tsx src/features/nutrition/components/DishPathPicker.test.tsx src/features/nutrition/components/MealRecordingShell.test.tsx src/features/nutrition/recordingStageA.test.tsx src/features/nutrition/singleFoodMatchFlow.test.tsx
npm.cmd test
npm.cmd run test:scripts
npm.cmd run eval:catalog
npm.cmd run test:server
npm.cmd run typecheck
npm.cmd run build
npm.cmd run catalog:build
git diff --exit-code -- src/features/nutrition/data/localFoodCatalog.generated.ts
git diff --check
```

Expected: every command exits 0. Record actual counts and bundle output.

- [ ] **Step 3: Inspect the production preview at target viewports**

At 320×640, 360×720, and 390×844 verify:

- the three-choice screen has no vertical or horizontal scroll at default text;
- food input and “整理食物” are visible without scrolling;
- back-to-modes retains text and same-mode reentry restores it;
- switching with content shows the themed confirmation;
- dish start shows only its two paths;
- package start has no OCR affordance and no empty preview;
- 200% text scrolls without overlap;
- ordinary single-food results still exclude dish/package entries.

Append exact viewport/document dimensions and scroll distances under “Stage 2 simulated browser” in the check document.

- [ ] **Step 4: Commit Stage 2 verification**

```bash
git add src/features/nutrition/recordingStageA.test.tsx docs/meal-recording-stage-a-checks.md
git commit -m "test: verify recording navigation"
```

- [ ] **Step 5: Stop and report the Stage 2 checkpoint**

Report commits, test evidence, simulated scroll measurements, remaining illustration/phone work, and limitations. Do not start Stage 3 until the user confirms.
