# Shared Surfaces and Diet Home Implementation Plan

> 公开前技术阶段记录（已脱敏）。其中旧PR编号、旧SHA和机器操作属于私有开发阶段，不对应本公开仓库历史，也不是当前待执行任务；当前入口见仓库README与CURRENT。

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the shared overlay and date foundations, reduce mobile navigation to three top-level sections, and turn the diet home and record history into a compact overview/detail hierarchy.

**Architecture:** Shared overlays live under `src/shared` and expose one focus/dismissal contract to confirmations, sheets, choices, and dates. Existing route IDs remain valid, but `meals` becomes a detail route whose top-level section is `today`; the home uses a new compact daily overview while record details and actions move into sheets.

**Tech Stack:** React 19.3.1, TypeScript 7, Vite 8, Vitest 5, Testing Library, existing `lucide-react`, existing CSS custom properties. Add no runtime dependency.

## Global Constraints

- Do not change the meal, nutrition, settings, or personal-food persistence schema.
- Do not read, request, print, or change secrets.
- Do not migrate, clear, overwrite, or fabricate real meal data.
- Do not deploy, publish, tag, or enable a paid service.
- Mobile top-level navigation is exactly `饮食｜训练｜我的`; `#today` and `#meals` remain valid routes.
- Replace business `input[type=date]` controls across the application; do not replace the keyboard, camera permission, or file chooser.
- Use the existing warm-neutral and sage token family; no purple/blue accent and no added slogan copy.
- All interactive targets remain at least 44px; 200% text may scroll vertically but must not overflow horizontally.
- Preserve package version `0.1.0` and all current nutrition behavior.

---

## File Structure

- `src/shared/OverlaySurface.tsx`: portal, focus trap, Escape handling, backdrop policy, scroll lock, and focus restoration.
- `src/shared/overlay.css`: responsive sheet/dialog surface and layer tokens.
- `src/shared/BottomSheet.tsx`: low-risk sheet wrapper over `OverlaySurface`.
- `src/shared/DateField.tsx`: date trigger plus quick dates and expandable calendar.
- `src/shared/dateCalendar.ts`: timezone-independent ISO date and calendar-grid helpers.
- `src/test/chooseDate.ts`: shared date-sheet helper for migrated integration tests.
- `src/shared/ChoicePanel.tsx`: keep anchored desktop choices; align mobile lifecycle and surface with `OverlaySurface` rules.
- `src/features/nutrition/components/BottomSheet.tsx`: compatibility re-export so existing imports survive this stage.
- `src/app/ConfirmDialog.tsx`: dangerous/confirming wrapper over `OverlaySurface`.
- `src/app/modules.ts`: explicit route type, three visible modules, and route-to-section mapping.
- `src/app/AppShell.tsx`: three-item navigation, active mapping, fixed mobile navigation, and footer relocation.
- `src/features/nutrition/components/DailyOverview.tsx`: compact energy and four-nutrient home summary with one setup prompt.
- `src/features/nutrition/components/MealRecordDetails.tsx`: read-only food details extracted from `MealList`.
- `src/features/nutrition/components/MealDetailSheet.tsx`: record detail sheet.
- `src/features/nutrition/components/MealActionSheet.tsx`: edit, repeat, save-as-favorite, and delete actions.
- `src/features/nutrition/components/MealList.tsx`: compact rows that open detail/action sheets.
- `src/features/nutrition/components/HistoryView.tsx`: detail-page count/energy line and record list only.
- `src/app/FitnessApp.tsx`: overview/detail composition and migration of the app-level date trigger.
- `src/styles/app.css`, `src/shared/select.css`: responsive layout and surface styling.

---

### Task 1: Create the shared overlay lifecycle

**Files:**
- Create: `src/shared/OverlaySurface.tsx`
- Create: `src/shared/OverlaySurface.test.tsx`
- Create: `src/shared/overlay.css`
- Create: `src/shared/BottomSheet.tsx`
- Modify: `src/features/nutrition/components/BottomSheet.tsx`
- Modify: `src/features/nutrition/components/BottomSheet.test.tsx`
- Modify: `src/app/ConfirmDialog.tsx`
- Test: `src/shared/OverlaySurface.test.tsx`

**Interfaces:**
- Produces:

```ts
export type OverlayVariant = "sheet" | "dialog";
export interface OverlaySurfaceProps {
  open: boolean;
  title: string;
  variant: OverlayVariant;
  onClose: () => void;
  children: ReactNode;
  dismissOnBackdrop?: boolean;
  closeLabel?: string;
  initialFocusRef?: RefObject<HTMLElement | null>;
}
export function OverlaySurface(props: OverlaySurfaceProps): ReactPortal | null;
export function BottomSheet(props: Omit<OverlaySurfaceProps, "variant">): ReactPortal | null;
```

- Consumes: `.app-frame` as the preferred portal owner and existing theme tokens.

- [ ] **Step 1: Write failing lifecycle tests**

```tsx
test("traps focus, locks background scroll, closes with Escape and restores the trigger", async () => {
  const user = userEvent.setup();
  render(<OverlayHarness />);
  const trigger = screen.getByRole("button", { name: "打开" });
  await user.click(trigger);
  expect(screen.getByRole("dialog", { name: "测试小窗" })).toHaveAttribute("aria-modal", "true");
  expect(document.body).toHaveClass("overlay-open");
  await user.keyboard("{Escape}");
  expect(screen.queryByRole("dialog", { name: "测试小窗" })).not.toBeInTheDocument();
  expect(document.body).not.toHaveClass("overlay-open");
  expect(trigger).toHaveFocus();
});

test("does not dismiss a dangerous dialog from its backdrop", async () => {
  const onClose = vi.fn();
  render(<OverlaySurface open title="删除记录" variant="dialog" dismissOnBackdrop={false} onClose={onClose}><button>删除</button></OverlaySurface>);
  fireEvent.pointerDown(document.querySelector(".overlay-backdrop")!);
  expect(onClose).not.toHaveBeenCalled();
});
```

- [ ] **Step 2: Run the new test and verify RED**

Run: `npm.cmd test -- src/shared/OverlaySurface.test.tsx`

Expected: FAIL because `OverlaySurface.tsx` does not exist.

- [ ] **Step 3: Implement the shared lifecycle**

```tsx
export function OverlaySurface({ open, title, variant, onClose, children,
  dismissOnBackdrop = true, closeLabel, initialFocusRef }: OverlaySurfaceProps) {
  const titleId = useId();
  const panel = useRef<HTMLElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (!open || !panel.current) return;
    const previous = document.activeElement;
    document.body.classList.add("overlay-open");
    (initialFocusRef?.current ?? closeButton.current ?? panel.current).focus({ preventScroll: true });
    const keydown = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); onClose(); }
      if (event.key === "Tab") keepTabInside(event, panel.current!);
    };
    document.addEventListener("keydown", keydown);
    return () => {
      document.removeEventListener("keydown", keydown);
      document.body.classList.remove("overlay-open");
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true });
    };
  }, [open, onClose, initialFocusRef]);
  if (!open) return null;
  return createPortal(
    <div className="overlay-layer">
      <div className="overlay-backdrop" onPointerDown={event => {
        if (dismissOnBackdrop && event.target === event.currentTarget) onClose();
      }} />
      <section className={`overlay-surface overlay-${variant}`} ref={panel}
        role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}>
        <header><h2 id={titleId}>{title}</h2>{closeLabel &&
          <button ref={closeButton} type="button" className="text-button" onClick={onClose}>{closeLabel}</button>}</header>
        {children}
      </section>
    </div>, document.querySelector(".app-frame") ?? document.body);
}
```

Implement `keepTabInside` with the current `BottomSheet` visibility filter, and make cleanup idempotent so nested rerenders cannot leave `overlay-open` behind.

- [ ] **Step 4: Wrap existing components without changing their public behavior**

```tsx
// src/features/nutrition/components/BottomSheet.tsx
export { BottomSheet } from "../../../shared/BottomSheet";
export type { BottomSheetProps } from "../../../shared/BottomSheet";
```

Use `OverlaySurface variant="dialog" dismissOnBackdrop={false}` inside `ConfirmDialog`; pass its cancel-button ref as `initialFocusRef`.

- [ ] **Step 5: Run overlay and existing sheet tests**

Run: `npm.cmd test -- src/shared/OverlaySurface.test.tsx src/features/nutrition/components/BottomSheet.test.tsx src/features/nutrition/flow.test.tsx`

Expected: all selected files PASS; Escape and focus restoration remain covered.

- [ ] **Step 6: Commit Task 1**

```bash
git add src/shared/OverlaySurface.tsx src/shared/OverlaySurface.test.tsx src/shared/overlay.css src/shared/BottomSheet.tsx src/features/nutrition/components/BottomSheet.tsx src/features/nutrition/components/BottomSheet.test.tsx src/app/ConfirmDialog.tsx
git commit -m "refactor: share overlay lifecycle"
```

---

### Task 2: Build ISO date helpers and the custom date field

**Files:**
- Create: `src/shared/dateCalendar.ts`
- Create: `src/shared/dateCalendar.test.ts`
- Create: `src/shared/DateField.tsx`
- Create: `src/shared/DateField.test.tsx`
- Modify: `src/shared/overlay.css`

**Interfaces:**
- Produces:

```ts
export interface CalendarCell { iso: string; day: number; inMonth: boolean; }
export function shiftIsoDate(value: string, days: number): string;
export function shiftIsoMonth(value: string, months: number): string;
export function monthCells(month: string): CalendarCell[]; // month is YYYY-MM-01
export function formatDateLabel(value: string): string;

export interface DateFieldProps {
  id?: string;
  label: string;
  value: string;
  today: string;
  invalid?: boolean;
  disabled?: boolean;
  onChange: (value: string) => void;
}
export function DateField(props: DateFieldProps): JSX.Element;
```

- Consumes: `validDate` from `src/features/nutrition/domain/validation.ts` and `BottomSheet` from Task 1.

- [ ] **Step 1: Write failing pure-calendar tests**

```ts
test("shifts ISO dates across month boundaries without local timezone parsing", () => {
  expect(shiftIsoDate("2026-03-01", -1)).toBe("2026-02-28");
  expect(shiftIsoDate("2024-03-01", -1)).toBe("2024-02-29");
});

test("builds a Monday-first six-week grid", () => {
  const cells = monthCells("2026-11-01");
  expect(cells).toHaveLength(42);
  expect(cells[0]).toMatchObject({ iso: "2026-10-26", inMonth: false });
  expect(cells.find(cell => cell.iso === "2026-11-20")).toMatchObject({ day: 20, inMonth: true });
});
```

- [ ] **Step 2: Run calendar tests and verify RED**

Run: `npm.cmd test -- src/shared/dateCalendar.test.ts`

Expected: FAIL because the helper module does not exist.

- [ ] **Step 3: Implement calendar helpers with UTC integer parts**

```ts
function parts(value: string) {
  if (!validDate(value)) throw new Error("invalid ISO date");
  return value.split("-").map(Number) as [number, number, number];
}
function iso(year: number, monthIndex: number, day: number) {
  return new Date(Date.UTC(year, monthIndex, day)).toISOString().slice(0, 10);
}
export function shiftIsoDate(value: string, days: number) {
  const [year, month, day] = parts(value);
  return iso(year, month - 1, day + days);
}
```

Build `monthCells` from the Monday offset `(utcDay + 6) % 7`; always return 42 cells.

- [ ] **Step 4: Write failing DateField interaction tests**

```tsx
test("offers quick dates and expands the full calendar in the same sheet", async () => {
  const user = userEvent.setup();
  const onChange = vi.fn();
  render(<DateField label="用餐日期" value="2026-11-20" today="2026-11-20" onChange={onChange} />);
  await user.click(screen.getByRole("button", { name: "用餐日期，2026年11月20日" }));
  await user.click(screen.getByRole("button", { name: "昨天" }));
  expect(onChange).toHaveBeenCalledWith("2026-11-19");
  await user.click(screen.getByRole("button", { name: /用餐日期/ }));
  await user.click(screen.getByRole("button", { name: "选择其他日期" }));
  expect(screen.getByRole("grid", { name: "2026年11月" })).toBeInTheDocument();
});
```

- [ ] **Step 5: Implement DateField**

Use a normal button as the field trigger. The sheet initially renders today, yesterday, and the day before; `expanded` controls the month grid. Quick-date and day-cell clicks call `onChange` and close immediately. Month navigation changes only the displayed month.

```tsx
<button type="button" className="date-trigger" aria-haspopup="dialog"
  aria-expanded={open} aria-invalid={invalid || undefined}
  aria-label={`${label}，${formatDateLabel(value)}`} onClick={() => setOpen(true)}>
  <CalendarDays aria-hidden="true" /><span>{formatDateLabel(value)}</span><ChevronDown aria-hidden="true" />
</button>
```

- [ ] **Step 6: Run date tests**

Run: `npm.cmd test -- src/shared/dateCalendar.test.ts src/shared/DateField.test.tsx`

Expected: both files PASS, including leap dates, month navigation, quick dates, focus restoration, and disabled state.

- [ ] **Step 7: Commit Task 2**

```bash
git add src/shared/dateCalendar.ts src/shared/dateCalendar.test.ts src/shared/DateField.tsx src/shared/DateField.test.tsx src/shared/overlay.css
git commit -m "feat: add themed date picker"
```

---

### Task 3: Replace application date inputs and align choice surfaces

**Files:**
- Modify: `src/app/FitnessApp.tsx`
- Modify: `src/features/nutrition/components/FoodMealEditor.tsx`
- Modify: `src/features/nutrition/components/FoodResultView.tsx`
- Modify: `src/features/nutrition/components/FoodResultView.test.tsx`
- Modify: `src/features/nutrition/components/MealEditor.tsx`
- Modify: `src/shared/ChoicePanel.tsx`
- Modify: `src/shared/SelectField.test.tsx`
- Modify: `src/shared/select.css`
- Create: `src/test/chooseDate.ts`
- Test: `src/features/nutrition/flow.test.tsx`
- Test: `src/features/nutrition/singleFoodMatchFlow.test.tsx`

**Interfaces:**
- Consumes: `DateFieldProps` from Task 2 and `OverlaySurface` lifecycle rules from Task 1.
- Produces: zero business `<input type="date">` elements under `src`, plus:

```ts
export async function chooseDate(user: UserEvent, label: "查看日期" | "用餐日期", iso: string): Promise<void>;
```

- [ ] **Step 1: Add failing migration assertions**

```tsx
expect(screen.queryByLabelText("查看日期", { selector: 'input[type="date"]' })).not.toBeInTheDocument();
expect(screen.getByRole("button", { name: /查看日期，/ })).toBeInTheDocument();
```

Add equivalent assertions for `用餐日期` in `FoodResultView.test.tsx` and the legacy-editor flow.

- [ ] **Step 2: Run selected tests and verify RED**

Run: `npm.cmd test -- src/features/nutrition/components/FoodResultView.test.tsx src/features/nutrition/flow.test.tsx`

Expected: FAIL because native date inputs still render.

- [ ] **Step 3: Replace each native date control**

```tsx
<DateField label="用餐日期" value={mealDate} today={reuseDate ?? date}
  invalid={errorId === "meal-date"} disabled={busy}
  onChange={value => { setDate(value); mark(); }} />
```

In `FitnessApp`, pass the app's `today`. In editor components, pass the existing `reuseDate` with the editor date as a test-safe fallback. Do not derive “today” from the browser clock inside components.

- [ ] **Step 4: Align mobile ChoicePanel with the shared layer contract**

Keep desktop positioning and listbox keyboard behavior. On mobile, add body scroll locking, a shared backdrop tone, safe-area padding, and focus restoration matching `OverlaySurface`; retain one-open-choice-at-a-time behavior.

- [ ] **Step 5: Add a calendar helper and migrate date tests**

```ts
export async function chooseDate(user: UserEvent, label: "查看日期" | "用餐日期", iso: string) {
  await user.click(screen.getByRole("button", { name: new RegExp(`^${label}，`) }));
  await user.click(screen.getByRole("button", { name: "选择其他日期" }));
  await user.click(screen.getByRole("button", { name: iso }));
}
```

Give each calendar day button its ISO value as the accessible name and the localized date in `aria-description`. Replace direct `fireEvent.change` calls in `flow.test.tsx`, `reuseFlow.test.tsx`, `singleFoodMatchFlow.test.tsx`, and `FoodResultView.test.tsx` with this helper.

- [ ] **Step 6: Run date, choice, editor, and grep gates**

Run:

```bash
npm.cmd test -- src/shared/SelectField.test.tsx src/features/nutrition/components/FoodResultView.test.tsx src/features/nutrition/flow.test.tsx src/features/nutrition/singleFoodMatchFlow.test.tsx
rg -n 'type="date"' src
```

Expected: all tests PASS and `rg` exits 1 with no matches.

- [ ] **Step 7: Commit Task 3**

```bash
git add src/app/FitnessApp.tsx src/features/nutrition/components/FoodMealEditor.tsx src/features/nutrition/components/FoodResultView.tsx src/features/nutrition/components/FoodResultView.test.tsx src/features/nutrition/components/MealEditor.tsx src/shared/ChoicePanel.tsx src/shared/SelectField.test.tsx src/shared/select.css src/test/chooseDate.ts src/features/nutrition/flow.test.tsx src/features/nutrition/reuseFlow.test.tsx src/features/nutrition/singleFoodMatchFlow.test.tsx
git commit -m "refactor: use shared date and choice surfaces"
```

---

### Task 4: Reduce top-level navigation to three sections

**Files:**
- Modify: `src/app/modules.ts`
- Create: `src/app/modules.test.ts`
- Modify: `src/app/AppShell.tsx`
- Create: `src/app/AppShell.test.tsx`
- Modify: `src/app/FitnessApp.tsx`
- Modify: `src/styles/app.css`
- Modify: `src/features/nutrition/flow.test.tsx`
- Modify: `src/features/nutrition/reuseFlow.test.tsx`
- Modify: `src/features/nutrition/components/personalReference.test.tsx`

**Interfaces:**
- Produces:

```ts
export type ModuleId = "today" | "meals" | "training" | "settings";
export type TopLevelModuleId = Exclude<ModuleId, "meals">;
export const modules: readonly { id: TopLevelModuleId; label: string; icon: LucideIcon }[];
export function topLevelModule(id: ModuleId): TopLevelModuleId;
```

- Consumes: existing hash navigation and `onNavigate(ModuleId)`.

- [ ] **Step 1: Write failing route and shell tests**

```ts
test("maps meal history to the diet top-level section", () => {
  expect(modules.map(module => module.label)).toEqual(["饮食", "训练", "我的"]);
  expect(topLevelModule("meals")).toBe("today");
});
```

```tsx
expect(within(screen.getByRole("navigation", { name: "手机应用导航" })).getAllByRole("link")).toHaveLength(3);
expect(within(screen.getByRole("navigation", { name: "手机应用导航" })).getByRole("link", { name: "饮食" })).toHaveAttribute("aria-current", "page");
```

Render the shell with `active="meals"` for the second assertion.

- [ ] **Step 2: Run the tests and verify RED**

Run: `npm.cmd test -- src/app/modules.test.ts src/app/AppShell.test.tsx`

Expected: FAIL because there are four visible modules and no `topLevelModule`.

- [ ] **Step 3: Implement explicit route mapping**

```ts
export const modules = [
  { id: "today", label: "饮食", icon: NotebookPen },
  { id: "training", label: "训练", icon: Dumbbell },
  { id: "settings", label: "我的", icon: SlidersHorizontal },
] as const;
export function topLevelModule(id: ModuleId): TopLevelModuleId {
  return id === "meals" ? "today" : id;
}
```

`readModule` accepts all four route IDs, while both desktop and mobile navigation iterate only `modules` and compare against `topLevelModule(active)`.

- [ ] **Step 4: Make the mobile navigation fixed without covering content**

Use one custom property for both nav height and content padding:

```css
@media (max-width: 767px) {
  .app-frame { --mobile-nav-height: calc(64px + env(safe-area-inset-bottom)); }
  .mobile-nav { position: fixed; inset: auto 0 0; min-height: var(--mobile-nav-height); z-index: 30; }
  .workspace { padding-bottom: var(--mobile-nav-height); }
  .workspace-footer { display: none; }
}
```

- [ ] **Step 5: Give the meal-history route an internal back action**

In `FitnessApp`, render “返回饮食” before the `meals` heading and call `navigate("today")`. Keep `#meals` directly addressable and keep the diet nav item selected.

- [ ] **Step 6: Migrate route-label tests**

In `flow.test.tsx` and `personalReference.test.tsx`, replace top-level link name `今日` with `饮食`. In `reuseFlow.test.tsx`, open history from the diet home with `查看全部记录` instead of treating the old `饮食` top-level link as history. Retain a direct `#meals` test to prove old hashes still render the detail page.

- [ ] **Step 7: Run navigation regressions**

Run: `npm.cmd test -- src/app/modules.test.ts src/app/AppShell.test.tsx src/features/nutrition/flow.test.tsx src/features/nutrition/reuseFlow.test.tsx`

Expected: all files PASS; old `#meals` tests still reach history.

- [ ] **Step 8: Commit Task 4**

```bash
git add src/app/modules.ts src/app/modules.test.ts src/app/AppShell.tsx src/app/AppShell.test.tsx src/app/FitnessApp.tsx src/styles/app.css src/features/nutrition/flow.test.tsx src/features/nutrition/reuseFlow.test.tsx src/features/nutrition/components/personalReference.test.tsx
git commit -m "feat: nest meal history under diet"
```

---

### Task 5: Build the compact daily overview

**Files:**
- Create: `src/features/nutrition/components/DailyOverview.tsx`
- Create: `src/features/nutrition/components/DailyOverview.test.tsx`
- Modify: `src/app/FitnessApp.tsx`
- Modify: `src/styles/app.css`

**Interfaces:**
- Produces:

```ts
export interface DailyOverviewProps {
  summary: DaySummary;
  references: Partial<Record<NutrientKey, ReferenceValue>>;
  count: number;
  target: number | null;
  onSetup: () => void;
}
export function DailyOverview(props: DailyOverviewProps): JSX.Element;
```

- Consumes: `numberText`, `displayUnit`, and the existing reference eligibility functions; does not change calculations.

- [ ] **Step 1: Write failing hierarchy tests**

```tsx
test("shows one setup action instead of four repeated missing-reference explanations", () => {
  render(<DailyOverview summary={sumDay([], "2026-11-20")} references={{}} count={0} target={null} onSetup={vi.fn()} />);
  expect(screen.getByText("待记录")).toBeInTheDocument();
  expect(screen.getAllByRole("button", { name: "设置营养参考" })).toHaveLength(1);
  expect(screen.getByText("蛋白质")).toBeInTheDocument();
  expect(screen.getByText("膳食纤维")).toBeInTheDocument();
});
```

Add a known-partial test asserting `已知部分` and never `0 kcal` for unknown energy.

- [ ] **Step 2: Run the test and verify RED**

Run: `npm.cmd test -- src/features/nutrition/components/DailyOverview.test.tsx`

Expected: FAIL because the component does not exist.

- [ ] **Step 3: Implement a single compact summary surface**

```tsx
<section className="daily-overview" aria-label="今日摄入">
  <span className="daily-overview-label">今日摄入</span>
  <strong className="daily-overview-energy numeric">
    {energy.knownTotal === null ? (count ? "待补充" : "待记录") : numberText(energy.knownTotal)}
  </strong>
  <div className="daily-overview-nutrients">
    {(["protein", "carbs", "fat", "fiber"] as const).map(key =>
      <div key={key}><span>{summary[key]!.label}</span><strong>{summary[key]!.knownTotal === null ? "待补" : numberText(summary[key]!.knownTotal!) + displayUnit(summary[key]!.unit)}</strong></div>)}
  </div>
  {!hasCompleteSetup && <button className="text-button" onClick={onSetup}>设置营养参考</button>}
</section>
```

One progress line may render only when both energy and target are known. Do not add motivational copy.

- [ ] **Step 4: Replace the home `DailySummary` composition**

Render in this order: date trigger, `DailyOverview`, full-width `记一餐`, compact “今天” meal list, and `查看全部记录`. Remove the separate `journal-summary` aside on mobile; desktop may place the same compact component beside the list.

- [ ] **Step 5: Run overview and app flow tests**

Run: `npm.cmd test -- src/features/nutrition/components/DailyOverview.test.tsx src/features/nutrition/flow.test.tsx src/features/nutrition/mobileEntry.test.tsx`

Expected: all selected files PASS; calculations and saved records remain unchanged.

- [ ] **Step 6: Commit Task 5**

```bash
git add src/features/nutrition/components/DailyOverview.tsx src/features/nutrition/components/DailyOverview.test.tsx src/app/FitnessApp.tsx src/styles/app.css
git commit -m "feat: compact the diet home overview"
```

---

### Task 6: Move meal details and row actions into sheets

**Files:**
- Create: `src/features/nutrition/components/MealRecordDetails.tsx`
- Create: `src/features/nutrition/components/MealDetailSheet.tsx`
- Create: `src/features/nutrition/components/MealActionSheet.tsx`
- Create: `src/features/nutrition/components/MealList.test.tsx`
- Modify: `src/features/nutrition/components/MealList.tsx`
- Modify: `src/features/nutrition/components/HistoryView.tsx`
- Modify: `src/features/nutrition/components/PersonalFoodPicker.tsx`
- Modify: `src/features/nutrition/components/reuse.css`
- Modify: `src/styles/app.css`
- Test: `src/features/nutrition/reuseFlow.test.tsx`
- Test: `src/features/nutrition/loggedRecipe.test.tsx`

**Interfaces:**
- Produces:

```ts
export function MealRecordDetails({ record }: { record: MealRecord }): JSX.Element;
export interface MealActionSheetProps {
  record: MealRecord | null;
  personalRepository?: PersonalFoodRepository;
  onClose: () => void;
  onEdit: (record: MealRecord) => void;
  onRepeat?: (record: MealRecord) => void;
  onDelete: (record: MealRecord) => void;
}
```

- Consumes: shared `BottomSheet`, existing calculation/display helpers, and the current personal-food repository.

- [ ] **Step 1: Write failing row-behavior tests**

```tsx
test("opens details from the row and keeps destructive actions in a separate sheet", async () => {
  const user = userEvent.setup();
  const onDelete = vi.fn();
  render(<MealList records={[record]} onEdit={vi.fn()} onDelete={onDelete} />);
  await user.click(screen.getByRole("button", { name: /查看苹果/ }));
  expect(screen.getByRole("dialog", { name: "苹果" })).toHaveTextContent("100 g");
  await user.keyboard("{Escape}");
  await user.click(screen.getByRole("button", { name: /苹果的更多操作/ }));
  expect(screen.getByRole("button", { name: "删除记录" })).toBeInTheDocument();
  expect(onDelete).not.toHaveBeenCalled();
});
```

- [ ] **Step 2: Run the test and verify RED**

Run: `npm.cmd test -- src/features/nutrition/components/MealList.test.tsx`

Expected: FAIL because the row still edits directly and no action sheet exists.

- [ ] **Step 3: Extract read-only record details**

Move the current item/reference/recipe detail JSX from `MealList` into `MealRecordDetails`; keep its calculations and unknown/partial wording unchanged. `MealDetailSheet` renders it inside `BottomSheet title={record.input.name}`.

- [ ] **Step 4: Implement explicit row and action controls**

```tsx
<article className="meal-entry">
  <button className="meal-summary" aria-label={`查看${record.input.name}`} onClick={() => setDetail(record)}>{/* compact name, meal type, energy */}</button>
  <button className="meal-menu" aria-label={`${record.input.name}的更多操作`} onClick={() => setActions(record)}><MoreHorizontal aria-hidden="true" /></button>
</article>
```

The action sheet shows edit, repeat when supplied, save-as-favorite when a repository is supplied, and delete. Selecting edit/repeat closes the sheet before calling the existing callback. Selecting delete closes it and delegates to the existing `ConfirmDialog` path.

- [ ] **Step 5: Keep favorite naming inside a shared sheet**

Refactor `SavePersonalFood` so its naming form opens a nested shared sheet after the action sheet closes; never render the naming form inline beneath the meal row.

- [ ] **Step 6: Simplify HistoryView**

Retain only the count, known energy/partial state, and `MealList`. Remove the permanent helper sentence. Let `FitnessApp` own the heading, date field, back action, and “记一餐” button.

- [ ] **Step 7: Run meal detail, reuse, and recipe regressions**

Run: `npm.cmd test -- src/features/nutrition/components/MealList.test.tsx src/features/nutrition/reuseFlow.test.tsx src/features/nutrition/loggedRecipe.test.tsx src/features/nutrition/flow.test.tsx`

Expected: all selected files PASS; edit, repeat, favorite, delete confirmation, recipes, and unknown values remain reachable.

- [ ] **Step 8: Commit Task 6**

```bash
git add src/features/nutrition/components/MealRecordDetails.tsx src/features/nutrition/components/MealDetailSheet.tsx src/features/nutrition/components/MealActionSheet.tsx src/features/nutrition/components/MealList.test.tsx src/features/nutrition/components/MealList.tsx src/features/nutrition/components/HistoryView.tsx src/features/nutrition/components/PersonalFoodPicker.tsx src/features/nutrition/components/reuse.css src/styles/app.css src/features/nutrition/reuseFlow.test.tsx src/features/nutrition/loggedRecipe.test.tsx
git commit -m "feat: focus meal records into detail sheets"
```

---

### Task 7: Verify Stage 1 as an independent deliverable

**Files:**
- Create: `src/features/nutrition/dietHomeStage.test.tsx`
- Modify: `docs/meal-recording-stage-a-checks.md`

**Interfaces:**
- Consumes: all Stage 1 components.
- Produces: automated and browser evidence for the Stage 1 checkpoint; no completion claim for recording navigation or illustrations.

- [ ] **Step 1: Add an end-to-end component test for the new hierarchy**

```tsx
test("diet home opens nested history and keeps the diet nav selected", async () => {
  const user = userEvent.setup();
  const repository = createLocalRepository(memoryStorage());
  await repository.create({ ...inputWithFacts({ energy: 104 }), date: "2026-11-20", name: "苹果" }, "diet-home-apple");
  render(<FitnessApp repository={repository} today="2026-11-20" />);
  expect(screen.getByRole("navigation", { name: "手机应用导航" })).toHaveTextContent("饮食训练我的");
  await user.click(screen.getByRole("button", { name: "查看全部记录" }));
  expect(screen.getByRole("heading", { name: "饮食记录" })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "饮食" })).toHaveAttribute("aria-current", "page");
  await user.click(screen.getByRole("button", { name: "返回饮食" }));
  expect(screen.getByRole("button", { name: "记一餐" })).toBeInTheDocument();
});
```

- [ ] **Step 2: Run Stage 1 direct and full gates**

Run in order:

```bash
npm.cmd test -- src/shared/OverlaySurface.test.tsx src/shared/DateField.test.tsx src/app/AppShell.test.tsx src/features/nutrition/components/DailyOverview.test.tsx src/features/nutrition/components/MealList.test.tsx src/features/nutrition/dietHomeStage.test.tsx
npm.cmd test
npm.cmd run typecheck
npm.cmd run build
git diff --check
```

Expected: every command exits 0. Record actual file/test counts and the actual Vite bundle warning; do not copy older counts.

- [ ] **Step 3: Inspect responsive layouts in the production preview**

At 320×640, 360×720, and 390×844 verify:

- three-item bottom navigation is visible and does not cover the final item;
- empty and three-meal home states have no horizontal overflow;
- at 390×844 the date, overview, record button, three compact rows, and bottom nav are reachable without manual scrolling;
- 200% text can scroll vertically and all actions remain reachable;
- meal-history date, details, actions, and deletion confirmation use themed surfaces.

Write measured viewport height, document height, scroll distance, and findings under a clearly labeled “Stage 1 simulated browser” section in `docs/meal-recording-stage-a-checks.md`; do not call it a phone result.

- [ ] **Step 4: Commit Stage 1 verification**

```bash
git add src/features/nutrition/dietHomeStage.test.tsx docs/meal-recording-stage-a-checks.md
git commit -m "test: verify shared diet experience"
```

- [ ] **Step 5: Stop and report the Stage 1 checkpoint**

Report commits, current test counts, simulated viewport results, remaining Stage 2/3 work, and any minor limitations. Do not start the recording-navigation plan until the user confirms the checkpoint.
