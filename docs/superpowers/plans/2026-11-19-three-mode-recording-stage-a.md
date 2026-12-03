# 食序三种记餐入口与食物结果态阶段 A Implementation Plan

> 公开前技术阶段记录（已脱敏）。其中旧PR编号、旧SHA和机器操作属于私有开发阶段，不对应本公开仓库历史，也不是当前待执行任务；当前入口见仓库README与CURRENT。

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在不迁移既有餐食数据的前提下，把记餐页拆成“食物与份量 / 整道菜 / 包装食品”三个清楚入口，并让一个普通食物整理后进入可在默认手机视口一屏完成的专注结果态。

**Architecture:** 记录方式只作为 React 界面状态，由纯函数从既有 `MealInput` 推导，不写入顶层 storage schema。`FoodMealEditor` 保留草稿构建、校验和保存编排，新增轻量入口外壳、食物结果视图和两个可访问小窗；现有 `RecipeEditor`、`DishSuggestion` 与 `PackageFoodEditor` 被移到各自入口，历史混合记录继续使用兼容布局。阶段 A 不统一菜品领域流程，也不实现 OCR。

**Tech Stack:** React 19.3.1、TypeScript 7.0.2、Vite 8.3.5、Vitest 5.0.5、Testing Library 16.3.3、Lucide React 1.61.0；不新增运行时或测试依赖。

## Global Constraints

- 用户可见一级命名固定为“食物与份量”“整道菜”“包装食品”；页面总标题为“这餐怎么记？”。
- 新建记录默认选中“食物与份量”并直接显示输入框，不增加必需点击。
- “食物与份量”主结果页不出现 AI、菜品、包装或“更多记录方式”入口。
- 主结果页直接保留日期餐次、能量、蛋白质、脂肪、碳水、膳食纤维、供能构成和食物依据；后两项默认折叠但不能删除。
- 不使用自动滚动或遮挡内容的固定底栏完成主要流程。
- 默认字体以 320×800、360×720 和 390×844 一屏完成一个普通食物为目标；200% 文字放大允许纵向滚动，但不得横向滚动、遮挡或丢失操作。
- 所有按钮和小窗选项最小触控高度 44px；小窗具有名称、焦点约束、Escape 关闭和触发点焦点恢复。
- 三种方式继续生成既有 `MealInput` / `FoodItem` / `Recipe` / `FoodLabel`；不得新增顶层持久化字段、仓库键、版本号或 tag。
- 历史混合记录不自动拆分、转换、迁移、重算或删除；无法归入单一方式时进入兼容布局。
- 包装、本人手动值和既有明确参考保持优先；未知仍为 `null`，不把未决范围写成人工或包装事实，mL 不自动等于 g。
- 当前阶段不实现 OCR，不调用真实模型，不扩大 AI 契约；界面不展示可用的“拍摄营养成分表”承诺。
- 不读取、清理、迁移或覆盖真实浏览器餐食和身体数据；自动化只使用内存仓库。
- 不读取、索要、复制、输出或提交密钥；不部署、不发布、不推送、不自动开通收费服务。
- 已知的“水煮鸡蛋改为蒸后可能恢复旧参考”保存层问题单独跟踪，本阶段不能用界面状态掩盖。
- 不使用 `git add .`、`git add -A`、`reset`、`clean`、force push 或覆盖式 checkout。

---

## Scope boundary and file map

阶段 A 的新建普通食物主路径：

```text
记一餐
  → MealRecordingShell（默认：食物与份量）
  → FoodMealEditor 输入态（原文 + 整理食物）
  → 仅一个普通 FoodItem 时切换到 FoodResultView
  → FoodEditSheet / FoodClarificationSheet 按需打开
  → 既有 buildInput / normalizeIntake / repository 保存
```

新建文件：

- `src/features/nutrition/components/recordingMode.ts`：从既有餐食内容推导界面模式；不持久化模式。
- `src/features/nutrition/components/recordingMode.test.ts`：普通食物、菜品、包装和历史混合记录分类边界。
- `src/features/nutrition/components/MealRecordingShell.tsx`：页面标题、三个入口和兼容模式说明。
- `src/features/nutrition/components/MealRecordingShell.test.tsx`：默认选中、名称、键盘语义和兼容模式测试。
- `src/features/nutrition/components/BottomSheet.tsx`：两个小窗共用的对话框、焦点约束和关闭生命周期。
- `src/features/nutrition/components/BottomSheet.test.tsx`：初始焦点、Tab 循环、Escape 与焦点恢复。
- `src/features/nutrition/components/FoodResultView.tsx`：普通食物摘要、营养、供能构成和食物依据。
- `src/features/nutrition/components/FoodResultView.test.tsx`：结果层级、文案和不暴露其他流程。
- `src/features/nutrition/components/FoodEditSheet.tsx`：名称、份量、单位、做法、参考与删除。
- `src/features/nutrition/components/FoodClarificationSheet.tsx`：一次一个生活化问题、“稍后再说”和答案提交。
- `src/features/nutrition/components/mealRecording.css`：入口、结果态和小窗的移动端样式。
- `docs/meal-recording-stage-a-checks.md`：完成后的自动化、模拟视口和真机证据。

修改文件：

- `src/features/nutrition/components/FoodMealEditor.tsx`：保留状态与保存编排，加入模式路由、输入/结果状态和小窗状态。
- `src/features/nutrition/components/FoodItemRow.tsx`：把“食材依据”改为“食物依据”，允许编辑小窗隐藏包装入口。
- `src/features/nutrition/components/LightweightNutritionCard.tsx`：只展示能量、四项营养、范围与未知原因，把回答和依据移到结果视图的对应区域。
- `src/features/nutrition/components/lightweightNutritionCard.css`：移除内嵌追问布局，压缩结果态间距。
- `src/features/nutrition/recordingStageA.test.tsx`：三个入口、模式替换确认、包装入口和历史混合记录兼容。
- `src/features/nutrition/singleFoodMatchFlow.test.tsx`：普通食物整理后的结果态、编辑、追问、保存和回读。
- `src/features/nutrition/components/LightweightNutritionCard.test.tsx`：新只读卡片契约。
- `src/styles/app.css`：删除当前“更多记录方式”专属紧凑规则，避免与新局部样式冲突。
- `docs/handoff/CURRENT.md`、`docs/product/roadmap.md`、`CHANGELOG.md`：仅在阶段全部验证后更新当前事实。

明确不修改：

- `src/features/nutrition/domain/types.ts`、`src/features/nutrition/data/localRepository.ts` 和任何顶层存储 schema。
- `src/features/nutrition/data/localFoodCatalog.generated.ts`、目录源数据、固定评估数据和匹配阈值。
- `server/**`、`shared/aiDishContract.mjs`、模型提示词、模型配置和环境变量。
- `package.json` 版本、依赖、Git tag、部署或远端仓库状态。

---

### Task 1: 建立无迁移的记录方式分类与入口外壳

**Files:**
- Create: `src/features/nutrition/components/recordingMode.ts`
- Create: `src/features/nutrition/components/recordingMode.test.ts`
- Create: `src/features/nutrition/components/MealRecordingShell.tsx`
- Create: `src/features/nutrition/components/MealRecordingShell.test.tsx`
- Create: `src/features/nutrition/components/mealRecording.css`

**Interfaces:**
- Consumes: 既有 `MealInput`、`FoodItem.recipe`、`FoodLabel.entryMode`。
- Produces: `type UserRecordingMode = "food" | "dish" | "package"`、`type RecordingMode = UserRecordingMode | "legacy"`、`recordingModeForInput(input?: MealInput): RecordingMode`。
- Produces: `MealRecordingShell({ mode, isEditing, busy, onModeChange, onCancel, children })`；`legacy` 不显示可切换入口。

- [ ] **Step 1: 写模式分类失败测试**

创建 `recordingMode.test.ts`，覆盖新建默认、单/多普通食物、单菜品、单包装和混合历史记录：

```ts
import { expect, test } from "vitest";
import { newMealInput } from "../domain/defaults";
import { newFoodItem } from "../domain/food";
import { newRecipe } from "../domain/recipe";
import { recordingModeForInput } from "./recordingMode";

test("defaults a new meal and plain foods to food mode", () => {
  expect(recordingModeForInput()).toBe("food");
  const first = newFoodItem("苹果");
  const second = newFoodItem("鸡蛋");
  expect(recordingModeForInput({ ...newMealInput("2026-11-19"), items: [first, second] })).toBe("food");
});

test("recognizes one recipe and one package without storing a mode", () => {
  const dish = newFoodItem("番茄炒蛋");
  dish.recipe = newRecipe();
  const packaged = newFoodItem("酸奶");
  packaged.label = { entryMode: "package", basis: { kind: "per100g" }, nutrients: {} };
  expect(recordingModeForInput({ ...newMealInput("2026-11-19"), items: [dish] })).toBe("dish");
  expect(recordingModeForInput({ ...newMealInput("2026-11-19"), items: [packaged] })).toBe("package");
});

test("keeps mixed historical shapes in the compatibility mode", () => {
  const rice = newFoodItem("米饭");
  const packaged = newFoodItem("酸奶");
  packaged.label = { entryMode: "package", basis: { kind: "unspecified" }, nutrients: {} };
  expect(recordingModeForInput({ ...newMealInput("2026-11-19"), items: [rice, packaged] })).toBe("legacy");
});
```

- [ ] **Step 2: 运行分类测试并确认 RED**

Run: `npm.cmd test -- src/features/nutrition/components/recordingMode.test.ts`

Expected: FAIL because `./recordingMode` does not exist.

- [ ] **Step 3: 写最小分类实现**

创建 `recordingMode.ts`；只有 `entryMode === "package"` 才算包装方式，普通食物的手动 `label` 不能被误分：

```ts
import type { MealInput } from "../domain/types";

export type UserRecordingMode = "food" | "dish" | "package";
export type RecordingMode = UserRecordingMode | "legacy";

export function recordingModeForInput(input?: MealInput): RecordingMode {
  const items = input?.items ?? [];
  if (items.length === 0) return "food";
  const recipes = items.filter(item => item.recipe);
  const packages = items.filter(item => item.label?.entryMode === "package");
  if (items.length === 1 && recipes.length === 1) return "dish";
  if (items.length === 1 && packages.length === 1) return "package";
  if (recipes.length === 0 && packages.length === 0) return "food";
  return "legacy";
}
```

- [ ] **Step 4: 写入口外壳失败测试**

创建 `MealRecordingShell.test.tsx`，断言三个生活化名称、默认选中和兼容状态：

```tsx
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { MealRecordingShell } from "./MealRecordingShell";

test("shows three unambiguous modes with food selected", () => {
  const onModeChange = vi.fn();
  render(<MealRecordingShell mode="food" isEditing={false} busy={false} onModeChange={onModeChange} onCancel={() => {}}><p>内容</p></MealRecordingShell>);
  expect(screen.getByRole("heading", { name: "这餐怎么记？" })).toBeInTheDocument();
  expect(screen.getByRole("tab", { name: "食物与份量" })).toHaveAttribute("aria-selected", "true");
  fireEvent.click(screen.getByRole("tab", { name: "包装食品" }));
  expect(onModeChange).toHaveBeenCalledWith("package");
});

test("does not offer destructive mode conversion for a legacy mixed record", () => {
  render(<MealRecordingShell mode="legacy" isEditing busy={false} onModeChange={() => {}} onCancel={() => {}}><p>兼容编辑内容</p></MealRecordingShell>);
  expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
  expect(screen.getByText("此记录包含多种录入方式，将按原样编辑。" )).toBeInTheDocument();
});
```

- [ ] **Step 5: 运行外壳测试并确认 RED**

Run: `npm.cmd test -- src/features/nutrition/components/MealRecordingShell.test.tsx`

Expected: FAIL because `MealRecordingShell` does not exist.

- [ ] **Step 6: 实现外壳与基础样式**

`MealRecordingShell.tsx` 使用 `role="tablist"` / `role="tab"`，但不保存模式；先定义完整 props 和显示选项：

```tsx
import type { ReactNode } from "react";
import type { RecordingMode, UserRecordingMode } from "./recordingMode";

export interface MealRecordingShellProps {
  mode: RecordingMode;
  isEditing: boolean;
  busy: boolean;
  onModeChange: (mode: UserRecordingMode) => void;
  onCancel: () => void;
  children: ReactNode;
}

const modeOptions: ReadonlyArray<{ value: UserRecordingMode; label: string }> = [
  { value: "food", label: "食物与份量" },
  { value: "dish", label: "整道菜" },
  { value: "package", label: "包装食品" },
];
```

再实现外壳；`mealRecording.css` 保证三项可换行、每项最小高度 44px：

```tsx
export function MealRecordingShell({ mode, isEditing, busy, onModeChange, onCancel, children }: MealRecordingShellProps) {
  return <section className="editor-view food-editor meal-recording-shell">
    <button type="button" className="text-button back-button" disabled={busy} onClick={onCancel}>返回</button>
    <header className="page-heading"><div><span className="eyebrow">{isEditing ? "修改餐食记录" : "记下这一餐"}</span><h1>这餐怎么记？</h1></div></header>
    {mode === "legacy" ? <p className="compatibility-note">此记录包含多种录入方式，将按原样编辑。</p> :
      <div className="recording-modes" role="tablist" aria-label="记录方式">
        {modeOptions.map(option => <button key={option.value} type="button" role="tab" aria-selected={mode === option.value} onClick={() => onModeChange(option.value)}>{option.label}</button>)}
      </div>}
    {children}
  </section>;
}
```

- [ ] **Step 7: 运行直接测试和类型检查**

Run: `npm.cmd test -- src/features/nutrition/components/recordingMode.test.ts src/features/nutrition/components/MealRecordingShell.test.tsx`

Expected: 2 files PASS.

Run: `npm.cmd run typecheck`

Expected: exit 0.

- [ ] **Step 8: 提交 Task 1**

```bash
git add -- src/features/nutrition/components/recordingMode.ts src/features/nutrition/components/recordingMode.test.ts src/features/nutrition/components/MealRecordingShell.tsx src/features/nutrition/components/MealRecordingShell.test.tsx src/features/nutrition/components/mealRecording.css
git commit -m "feat: add meal recording mode shell"
```

---

### Task 2: 把现有菜品和包装能力移到独立入口并保护历史记录

**Files:**
- Modify: `src/features/nutrition/components/FoodMealEditor.tsx`
- Modify: `src/features/nutrition/recordingStageA.test.tsx`

**Interfaces:**
- Consumes: Task 1 的 `recordingModeForInput`、`UserRecordingMode`、`MealRecordingShell`。
- Produces: `FoodMealEditor` 内部 `mode`、`pendingMode` 和 `applyMode(mode)`；模式切换只替换未保存草稿，不写仓库。
- Existing capability mapping: `dish` 复用 `DishSuggestion` / `RecipeEditor`；`package` 复用 `PackageFoodEditor`；`legacy` 继续渲染当前混合编辑布局。

- [ ] **Step 1: 先把集成测试改成新入口契约并观察失败**

在 `recordingStageA.test.tsx` 增加新建默认和模式边界，并把现有包装主路径中的“录包装”点击替换为“包装食品”入口：

```tsx
test("new recording starts in food mode without an extra click", async () => {
  await start();
  expect(screen.getByRole("tab", { name: "食物与份量" })).toHaveAttribute("aria-selected", "true");
  expect(screen.getByLabelText("食物与数量")).toHaveFocus();
  expect(screen.queryByRole("button", { name: "录包装" })).not.toBeInTheDocument();
  expect(screen.queryByText("更多记录方式")).not.toBeInTheDocument();
});

test("package mode opens the existing manual package editor", async () => {
  const { user } = await start();
  await user.click(screen.getByRole("tab", { name: "包装食品" }));
  expect(screen.getByRole("group", { name: "包装食品 1" })).toBeInTheDocument();
  expect(screen.getByText("手动填写包装信息")).toBeInTheDocument();
  expect(screen.queryByText(/拍摄营养成分表/)).not.toBeInTheDocument();
});
```

新增混合历史 fixture：保存一个普通 `FoodItem` 与一个 `entryMode: "package"` 的 `FoodItem`，重新打开后断言兼容提示、两项均存在、保存后仍为同一条记录且两项未丢失。

- [ ] **Step 2: 运行集成测试并确认 RED**

Run: `npm.cmd test -- src/features/nutrition/recordingStageA.test.tsx`

Expected: FAIL because the old editor has no mode tabs and still exposes `录包装` / `更多记录方式`.

- [ ] **Step 3: 在编辑器中加入纯 UI 模式状态和替换确认**

在 `FoodMealEditor` 的 baseline 后初始化模式；切换已有草稿时使用现有 `ConfirmDialog`：

```ts
const initialMode = recordingModeForInput(record?.input ?? seed);
const [mode, setMode] = useState<RecordingMode>(initialMode);
const [pendingMode, setPendingMode] = useState<UserRecordingMode | null>(null);

function requestMode(next: UserRecordingMode) {
  if (next === mode) return;
  try {
    rows.forEach((row, index) => buildItem(row, index));
  } catch (error) {
    problem(error);
    return;
  }
  if (edited || rawText.trim() || rows.length || inputNotes.length) setPendingMode(next);
  else applyMode(next);
}

function applyMode(next: UserRecordingMode) {
  setMode(next);
  setRawText("");
  setOrganizedRaw("");
  setInputNotes([]);
  setUnrecognized([]);
  setFacts(factsDraft(newMealInput(mealDate).nutrients, "manual"));
  setWhole(false);
  setRows(next === "package" ? [newPackageDraft()] : []);
  setEdited(false);
  setError("");
  setErrorId("");
  request.current = null;
  setPendingMode(null);
}
```

确认文案必须明确只替换当前未保存草稿；`onCancel` 保留草稿和当前模式。

- [ ] **Step 4: 按模式渲染既有能力**

用 `MealRecordingShell` 包住现有 `<form>`。食物方式只保留普通文字输入和普通食物；包装方式直接渲染 `PackageFoodEditor` 并显示“手动填写包装信息”；整道菜方式显示两个现有能力入口。先增加一个只构造现有菜谱草稿的本地 helper：

```ts
function newManualRecipeRow(): ItemDraft {
  const item = newFoodItem("待命名菜品");
  item.recipe = { ...newRecipe(), ingredients: [newFoodItem("待命名食物")] };
  return itemDraft(item);
}
```

再按方式渲染：

```tsx
{mode === "dish" && rows.length === 0 && <div className="mode-start panel">
  <h2>记录整道菜</h2>
  <button type="button" onClick={() => setRows([itemDraft(newFoodItem("待命名菜品"))])}>快速估算</button>
  <button type="button" onClick={() => setRows([newManualRecipeRow()])}>按食物详细计算</button>
</div>}
```

`快速估算` 继续由既有 `FoodItemRow + DishSuggestion` 提供候选；`按食物详细计算` 继续由既有 `RecipeEditor` 编辑。普通食物方式不得渲染 `DishSuggestion`、`recipeTemplate` 转换、`onPackage` 或 `meal-more`。`legacy` 保留这些旧控件，仅用于无法安全分类的历史内容。

- [ ] **Step 5: 迁移旧包装测试而不削弱数据保护**

对 `recordingStageA.test.tsx` 现有测试做以下精确改写：

- 纯包装新建：先点击 `role="tab" name="包装食品"`，后续数值与保存断言原样保留。
- “bad package number”：切到包装方式后输入 `8x`，继续断言聚焦错误字段且仓库为空。
- “food summary opens package editing directly”：改成历史混合记录兼容测试，不再从普通食物结果进入包装。
- “invalid reference grams before switching package”：改为切换模式时先验证当前普通食物；错误存在时不允许替换，修正后再显示替换确认。
- “unsaved annotation enters packaging”：改为确认切换会替换草稿，而不是暗中把普通食物转成包装食品；取消确认时原标注仍在。

- [ ] **Step 6: 运行入口、旧流程和保存回归**

Run: `npm.cmd test -- src/features/nutrition/recordingStageA.test.tsx src/features/nutrition/packageFood.test.tsx src/features/nutrition/recipeEntry.test.tsx src/features/nutrition/dishSuggestionEntry.test.tsx src/features/nutrition/reuseFlow.test.tsx`

Expected: all selected files PASS; no test is deleted without an equivalent new-mode or compatibility assertion.

- [ ] **Step 7: 提交 Task 2**

```bash
git add -- src/features/nutrition/components/FoodMealEditor.tsx src/features/nutrition/recordingStageA.test.tsx
git commit -m "feat: separate meal recording entry modes"
```

---

### Task 3: 把一个普通食物切换为专注结果态

**Files:**
- Create: `src/features/nutrition/components/FoodResultView.tsx`
- Create: `src/features/nutrition/components/FoodResultView.test.tsx`
- Modify: `src/features/nutrition/components/FoodMealEditor.tsx`
- Modify: `src/features/nutrition/components/LightweightNutritionCard.tsx`
- Modify: `src/features/nutrition/components/LightweightNutritionCard.test.tsx`
- Modify: `src/features/nutrition/components/lightweightNutritionCard.css`
- Modify: `src/features/nutrition/singleFoodMatchFlow.test.tsx`

**Interfaces:**
- Consumes: `ItemDraft`、`FoodItem`、`LocalFoodMatchPresentation`、`Nutrients`、`energyBreakdown()` 返回值。
- Produces:

```ts
export interface FoodResultViewProps {
  row: ItemDraft;
  item?: FoodItem;
  presentation: Exclude<LocalFoodMatchPresentation, { status: "superseded" }> | null;
  preview: Nutrients | undefined;
  breakdown: ReturnType<typeof energyBreakdown> | null;
  mealDate: string;
  mealType: MealType;
  onMealDateChange: (date: string) => void;
  onMealTypeChange: (mealType: MealType) => void;
  onEditFood: () => void;
  onRequestClarification: () => void;
}
```

- State rule: `FoodMealEditor` 的 `foodStage: "input" | "result"`；只有 `mode === "food"`、恰好一个普通非菜谱非包装食物且整理成功时进入结果态。

- [ ] **Step 1: 写结果视图失败测试**

在 `FoodResultView.test.tsx` 用苹果 200g 的真实 presentation 渲染结果，断言主信息与排除项：

```tsx
test("shows the compact food result without dish or package actions", () => {
  const item = newFoodItem("苹果");
  item.quantity = { amount: 200, unit: "g" };
  const presentation = buildLocalFoodMatchPresentation(item, []);
  expect(presentation.status).not.toBe("superseded");
  if (presentation.status === "superseded") throw new Error("unexpected explicit nutrition");
  render(<FoodResultView
    row={itemDraft(item)} item={item} presentation={presentation}
    preview={undefined} breakdown={null}
    mealDate="2026-11-19" mealType="lunch"
    onMealDateChange={() => {}} onMealTypeChange={() => {}}
    onEditFood={() => {}} onRequestClarification={() => {}}
  />);
  expect(screen.getByLabelText("用餐日期")).toHaveValue("2026-11-19");
  expect(screen.getByRole("combobox", { name: "餐次" })).toHaveTextContent("午餐");
  expect(screen.getByRole("heading", { name: "苹果 · 200 克" })).toBeInTheDocument();
  expect(screen.getByText("104 kcal")).toBeInTheDocument();
  expect(screen.getByText("蛋白质")).toBeInTheDocument();
  expect(screen.getByText("膳食纤维")).toBeInTheDocument();
  expect(screen.getByText("供能构成")).toBeInTheDocument();
  expect(screen.getByText("食物依据")).toBeInTheDocument();
  expect(screen.queryByText(/AI/)).not.toBeInTheDocument();
  expect(screen.queryByText(/包装/)).not.toBeInTheDocument();
  expect(screen.queryByText("更多记录方式")).not.toBeInTheDocument();
});
```

- [ ] **Step 2: 运行结果视图测试并确认 RED**

Run: `npm.cmd test -- src/features/nutrition/components/FoodResultView.test.tsx`

Expected: FAIL because `FoodResultView` does not exist.

- [ ] **Step 3: 将轻量营养卡改为只读结果**

从 `LightweightNutritionCard` 删除 `onAnswer`、内嵌 `.lightweight-question` 和参考详情，使它只负责能量、四项营养、范围与未知原因。候选食物依据统一由 `FoodResultView` 的单一折叠区展示，避免出现两个“食物依据”：

```tsx
export function LightweightNutritionCard({ presentation }: {
  presentation: Exclude<LocalFoodMatchPresentation, { status: "superseded" }>;
}) {
  return <section className="lightweight-nutrition-card" aria-label="本餐营养">
    <div className="lightweight-energy">
      <p className="lightweight-label">能量</p>
      {presentation.status === "ready"
        ? <IntervalAmount interval={presentation.range.energy} unit={nutrientSpecs.energy.unit} />
        : <p>{unavailableCopy[presentation.reason]}</p>}
    </div>
    <div>
      <p className="lightweight-label">营养物质</p>
      <dl className="lightweight-nutrients">
        {nutrientKeys.map(key => <div key={key}><dt>{nutrientSpecs[key].label}</dt><dd>
          {presentation.status === "ready"
            ? <IntervalAmount interval={presentation.range[key]} unit={nutrientSpecs[key].unit} />
            : <span>待补</span>}
        </dd></div>)}
      </dl>
    </div>
  </section>;
}
```

更新组件测试：点值、范围和未知仍通过；断言卡片本身不再渲染回答按钮或依据详情。

- [ ] **Step 4: 实现主结果视图**

`FoodResultView` 顶部使用紧凑的日期 input 与餐次 `SelectField`，使日期餐次在主结果页可直接修改；食物摘要旁保留“修改”按钮。营养优先使用 `LightweightNutritionCard`，显式标注/手动值继续使用 `NutritionAmounts`。供能构成和食物依据使用原生 `details/summary`，默认关闭；食物依据从 `presentation.candidateNames`、`item.reference`、`item.manual` 与 `item.label` 生成生活化说明，不显示内部 ID。

食物摘要格式复用 `unitNames`，做法只在不是“未说明”时追加。不得显示候选 ID、检索分数、目录版本或每单位克重。

- [ ] **Step 5: 让整理成功进入结果态**

在 `FoodMealEditor` 中增加：

```ts
const [foodStage, setFoodStage] = useState<"input" | "result">(
  initialMode === "food" && (baseline.items?.length ?? 0) === 1 ? "result" : "input",
);

function organize() {
  const parsed = parseFoodText(rawText);
  // existing state updates remain
  const ordinary = parsed.items.length === 1 && parsed.items[0].kind === "food" && !parsed.items[0].recipe && parsed.items[0].label?.entryMode !== "package";
  setFoodStage(ordinary ? "result" : "input");
  mark();
}
```

结果态隐藏原 textarea、`核对食物` 标题和 `FoodItemRow`；保留底部普通流式“取消 / 确认记录”按钮。多项普通食物暂用现有兼容编辑，不伪装成已完成的一屏体验。

- [ ] **Step 6: 更新纵向测试**

在 `singleFoodMatchFlow.test.tsx` 增加：输入苹果 200g 后，textarea 消失、结果显示 104 kcal、日期餐次和确认按钮仍在；保存后仓库仍是原 `MealInput` 结构。猪里脊范围、不兼容 mL、未知食物与刷新回读的既有断言保留。

- [ ] **Step 7: 运行结果态直接与纵向测试**

Run: `npm.cmd test -- src/features/nutrition/components/LightweightNutritionCard.test.tsx src/features/nutrition/components/FoodResultView.test.tsx src/features/nutrition/singleFoodMatchFlow.test.tsx`

Expected: all selected files PASS.

- [ ] **Step 8: 提交 Task 3**

```bash
git add -- src/features/nutrition/components/FoodResultView.tsx src/features/nutrition/components/FoodResultView.test.tsx src/features/nutrition/components/FoodMealEditor.tsx src/features/nutrition/components/LightweightNutritionCard.tsx src/features/nutrition/components/LightweightNutritionCard.test.tsx src/features/nutrition/components/lightweightNutritionCard.css src/features/nutrition/singleFoodMatchFlow.test.tsx
git commit -m "feat: add focused food result state"
```

---

### Task 4: 用可访问小窗修改食物并保留草稿

**Files:**
- Create: `src/features/nutrition/components/BottomSheet.tsx`
- Create: `src/features/nutrition/components/BottomSheet.test.tsx`
- Create: `src/features/nutrition/components/FoodEditSheet.tsx`
- Modify: `src/features/nutrition/components/FoodItemRow.tsx`
- Modify: `src/features/nutrition/components/FoodMealEditor.tsx`
- Modify: `src/features/nutrition/singleFoodMatchFlow.test.tsx`
- Modify: `src/features/nutrition/components/mealRecording.css`

**Interfaces:**
- Produces:

```ts
export interface BottomSheetProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}

export interface FoodEditSheetProps {
  open: boolean;
  row: ItemDraft;
  item?: FoodItem;
  errorId: string;
  onChange: (patch: Partial<ItemDraft>) => void;
  onRemove: () => void;
  onClose: () => void;
}
```

关闭 `BottomSheet` 后恢复触发点焦点；`FoodEditSheet` 的修改直接写当前内存草稿，关闭不回滚。
- Consumes: 既有 `FoodItemRow`，通过省略 `onPackage` 隐藏包装捷径。

- [ ] **Step 1: 写通用小窗失败测试**

```tsx
test("traps focus, closes with Escape and restores the trigger", async () => {
  const user = userEvent.setup();
  function Harness() {
    const [open, setOpen] = useState(false);
    return <><button onClick={() => setOpen(true)}>打开修改</button><BottomSheet open={open} title="修改食物" onClose={() => setOpen(false)}><button>第一个</button><button>最后一个</button></BottomSheet></>;
  }
  render(<Harness />);
  const trigger = screen.getByRole("button", { name: "打开修改" });
  await user.click(trigger);
  expect(screen.getByRole("dialog", { name: "修改食物" })).toHaveAttribute("aria-modal", "true");
  await user.keyboard("{Escape}");
  expect(screen.queryByRole("dialog", { name: "修改食物" })).not.toBeInTheDocument();
  expect(trigger).toHaveFocus();
});
```

另加 Tab / Shift+Tab 循环和卸载后焦点返回测试。

- [ ] **Step 2: 运行小窗测试并确认 RED**

Run: `npm.cmd test -- src/features/nutrition/components/BottomSheet.test.tsx`

Expected: FAIL because `BottomSheet` does not exist.

- [ ] **Step 3: 实现通用小窗**

使用 `createPortal` 到 `.app-frame` 或 `document.body`，参照现有 `ConfirmDialog` 的焦点约束；初始聚焦关闭按钮，点击遮罩、Escape 和“完成”都调用 `onClose`。仅小窗打开时渲染 portal，不能用 `position: sticky` 占用主结果区。

- [ ] **Step 4: 实现食物修改小窗**

`FoodEditSheet` 在 `BottomSheet title="修改食物"` 中渲染一个 `FoodItemRow`：

```tsx
<FoodItemRow row={row} index={0} rows={[row]} item={item} errorId={errorId}
  changeRow={(_, patch) => onChange(patch)} attribute={() => {}}
  onRemove={onRemove} showCompactNutrition={false} />
```

不传 `onPackage`；把 `FoodItemRow` 的“核对食材依据”改为“核对食物依据”。修改名称、数量、单位或做法继续经过 `patchItemDraft`，从而沿用既有证据失效规则。

- [ ] **Step 5: 接入结果页的修改与删除**

`FoodMealEditor` 增加 `editSheetOpen`。结果页“修改”打开小窗；关闭保留即时修改并重新计算。删除唯一食物时关闭小窗、清空 rows、回到输入态，但不保存或删除仓库记录。

- [ ] **Step 6: 写纵向保护测试**

在 `singleFoodMatchFlow.test.tsx` 覆盖：

- 苹果 200g 结果页点击“修改”，名称/数量/单位/做法可达。
- 把 200 改为 100，关闭后主结果立即变成 52 kcal，重新打开仍为 100。
- Escape 关闭后焦点回到“修改”。
- 删除唯一食物回到输入态，仓库记录数不变。
- 修改单位导致不兼容量纲时显示诚实未知，不显示 0 kcal。

- [ ] **Step 7: 运行直接和相关回归**

Run: `npm.cmd test -- src/features/nutrition/components/BottomSheet.test.tsx src/features/nutrition/singleFoodMatchFlow.test.tsx src/features/nutrition/foodFlow.test.tsx src/features/nutrition/finalFixFlow.test.tsx`

Expected: all selected files PASS, including existing draft invalidation and save history cases.

- [ ] **Step 8: 提交 Task 4**

```bash
git add -- src/features/nutrition/components/BottomSheet.tsx src/features/nutrition/components/BottomSheet.test.tsx src/features/nutrition/components/FoodEditSheet.tsx src/features/nutrition/components/FoodItemRow.tsx src/features/nutrition/components/FoodMealEditor.tsx src/features/nutrition/components/mealRecording.css src/features/nutrition/singleFoodMatchFlow.test.tsx
git commit -m "feat: edit food results in an accessible sheet"
```

---

### Task 5: 把匹配澄清移入一次一问的小窗

**Files:**
- Create: `src/features/nutrition/components/FoodClarificationSheet.tsx`
- Modify: `src/features/nutrition/components/FoodMealEditor.tsx`
- Modify: `src/features/nutrition/components/FoodResultView.tsx`
- Modify: `src/features/nutrition/components/FoodResultView.test.tsx`
- Modify: `src/features/nutrition/singleFoodMatchFlow.test.tsx`
- Modify: `src/features/nutrition/components/mealRecording.css`

**Interfaces:**
- Consumes: `ClarificationPrompt` 与 `LocalFoodMatchAnswer`。
- Produces:

```ts
export interface FoodClarificationSheetProps {
  open: boolean;
  clarification: ClarificationPrompt;
  onAnswer: (answer: LocalFoodMatchAnswer) => void;
  onDefer: () => void;
  onClose: () => void;
}
```

- Answer rule: `onAnswer({ facet: clarification.facet, value })` 后关闭；最多两个回答和证据刷新继续由现有 `changeRow` / `buildItem` 负责。

- [ ] **Step 1: 写澄清小窗失败测试**

```tsx
test("shows one question, submits a life-language answer and allows deferring", async () => {
  const user = userEvent.setup();
  const onAnswer = vi.fn();
  const onDefer = vi.fn();
  const item = newFoodItem("猪里脊");
  item.quantity = { amount: 100, unit: "g" };
  const presentation = buildLocalFoodMatchPresentation(item, []);
  const clarification = presentation.status === "superseded" ? null : presentation.clarification;
  expect(clarification).not.toBeNull();
  if (!clarification) throw new Error("expected pork cut clarification");
  const lean = clarification.options.find(option => option.value === "tenderloinLeanOnly");
  expect(lean).toBeDefined();
  render(<FoodClarificationSheet open clarification={clarification} onAnswer={onAnswer} onDefer={onDefer} onClose={() => {}} />);
  expect(screen.getByRole("dialog", { name: "帮助算得更准" })).toBeInTheDocument();
  expect(lean!.label).toBe("里脊（去除可分离脂肪）");
  await user.click(screen.getByRole("button", { name: "里脊（去除可分离脂肪）" }));
  expect(onAnswer).toHaveBeenCalledWith({ facet: clarification.facet, value: "tenderloinLeanOnly" });
});
```

另加“稍后再说”只调用 `onDefer`、不生成答案的测试。

- [ ] **Step 2: 运行测试并确认 RED**

Run: `npm.cmd test -- src/features/nutrition/components/FoodResultView.test.tsx`

Expected: FAIL because `FoodClarificationSheet` and the result-page trigger do not exist.

- [ ] **Step 3: 实现一次一问的小窗**

使用 Task 4 的 `BottomSheet`。每个选项是最小 44px 的普通按钮；“不确定”若由领域 prompt 提供，与其他答案同组；底部单独提供“稍后再说”。不复制候选 ID、facet 名或检索分数到界面。

- [ ] **Step 4: 接入结果页并即时刷新**

`FoodResultView` 仅在 `presentation.clarification` 存在时显示“补充信息，让结果更准确”。`FoodMealEditor` 打开小窗；选择后沿用当前逻辑替换同 facet 回答并限制为两个：

```ts
const answers = rows[0].localMatchAnswers.filter(current => current.facet !== answer.facet);
changeRow(0, { localMatchAnswers: [...answers, answer].slice(0, 2) });
setClarificationOpen(false);
```

“稍后再说”关闭小窗，主结果保留范围或未知，不写入伪答案。

- [ ] **Step 5: 扩展真实纵向测试**

在 `singleFoodMatchFlow.test.tsx` 保留并改写猪里脊场景：初始 109–120 kcal；主结果不内嵌选项；点击补充信息后选择“里脊（去除可分离脂肪）”；小窗关闭，结果变为 109 kcal；保存和重新打开仍保留答案。再覆盖“稍后再说”保持范围、未知食物没有无意义问题。

- [ ] **Step 6: 运行匹配、保存与可访问性回归**

Run: `npm.cmd test -- src/features/nutrition/components/FoodResultView.test.tsx src/features/nutrition/singleFoodMatchFlow.test.tsx src/features/nutrition/domain/localFoodMatchPresentation.test.ts src/features/nutrition/data/foodPersistence.test.ts`

Expected: all selected files PASS.

- [ ] **Step 7: 提交 Task 5**

```bash
git add -- src/features/nutrition/components/FoodClarificationSheet.tsx src/features/nutrition/components/FoodMealEditor.tsx src/features/nutrition/components/FoodResultView.tsx src/features/nutrition/components/FoodResultView.test.tsx src/features/nutrition/components/mealRecording.css src/features/nutrition/singleFoodMatchFlow.test.tsx
git commit -m "feat: clarify food matches in a focused sheet"
```

---

### Task 6: 收紧移动端布局并完成全量验证和文档交接

**Files:**
- Modify: `src/features/nutrition/components/mealRecording.css`
- Modify: `src/styles/app.css`
- Modify: `src/features/nutrition/recordingStageA.test.tsx`
- Create: `docs/meal-recording-stage-a-checks.md`
- Modify: `docs/handoff/CURRENT.md`
- Modify: `docs/product/roadmap.md`
- Modify: `CHANGELOG.md`

**Interfaces:**
- Acceptance viewports: 320×800、360×720、390×844，默认文字；320px 宽度下无水平溢出。
- Enlarged text: 200% 可纵向滚动，但所有操作可达且无重叠。
- Real device: 目标 Android 手机 自带浏览器，冷启动；只用测试草稿并取消，不保存真实测试餐食。

- [ ] **Step 1: 增加静态结构和模式边界回归**

在 `recordingStageA.test.tsx` 增加最终断言：普通结果态只有一个“确认记录”、没有 sticky 专用控件、入口切换确认的取消不会丢草稿、历史混合记录无 tabs 且保持两项。

- [ ] **Step 2: 调整局部 CSS，不靠隐藏必要信息凑一屏**

`mealRecording.css` 使用以下布局约束：

```css
.recording-modes { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; }
.recording-modes > button { min-width: 0; min-height: 44px; white-space: normal; }
.food-result-view { display: grid; gap: 10px; }
.food-result-summary { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.food-result-meta { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.meal-recording-shell .form-actions { position: static; }
.bottom-sheet-panel { max-height: min(82dvh, 42rem); overflow-y: auto; }
```

不得用 `display:none` 隐藏日期餐次、任一核心营养、供能构成、食物依据或确认按钮。移除 `app.css` 中只服务于旧 `.meal-more` 的规则；保留其他历史兼容样式。

- [ ] **Step 3: 运行直接测试、全量应用和服务端门禁**

Run in order:

```bash
npm.cmd test -- src/features/nutrition/components/recordingMode.test.ts src/features/nutrition/components/MealRecordingShell.test.tsx src/features/nutrition/components/BottomSheet.test.tsx src/features/nutrition/components/FoodResultView.test.tsx src/features/nutrition/recordingStageA.test.tsx src/features/nutrition/singleFoodMatchFlow.test.tsx
npm.cmd test
npm.cmd run test:scripts
npm.cmd run eval:catalog
npm.cmd run test:server
npm.cmd run typecheck
npm.cmd run build
git diff --check
```

Expected: every command exits 0. Record actual file/test counts and the real Vite bundle warning; do not copy historical counts.

- [ ] **Step 4: 检查目录构建无漂移**

Run:

```bash
npm.cmd run catalog:build
git diff --exit-code -- src/features/nutrition/data/localFoodCatalog.generated.ts
```

Expected: catalog build exits 0 and generated catalog has no content diff.

- [ ] **Step 5: 用浏览器模拟三个视口和 200% 文字**

在生产构建预览中逐项检查苹果 200g、猪里脊 100g、苹果 100ml 和未知食物：

- 320×800、360×720、390×844 默认文字：结果、修改和确认无需手动滚动；`document.documentElement.scrollWidth <= window.innerWidth`。
- 200% 文字：允许纵向滚动；入口、小窗、取消和确认均可达，无横向滚动和内容遮挡。
- 修改小窗关闭后回到触发按钮；澄清小窗一次只显示一个问题。
- 普通食物结果没有 AI、菜品、包装或“更多记录方式”。

将浏览器、视口、输入、结果、滚动距离和发现的问题写入 `docs/meal-recording-stage-a-checks.md`。自动化浏览器结果不得写成真机结论。

- [ ] **Step 6: 在目标 Android 手机 自带浏览器做冷启动验收**

只创建测试草稿并取消，依次核对：

1. 苹果 200g → 104 kcal。
2. 猪里脊 100g → 109–120 kcal；回答“里脊（去除可分离脂肪）”后 109 kcal。
3. 苹果 100ml → 不兼容单位提示，不显示 0 kcal。
4. 未知食物 → 保留名称并诚实未知，不显示 0 kcal。
5. 默认文字下一个普通食物从结果到确认无需滚动；若设备浏览器实际可用高度导致滚动，记录精确高度和距离，不把模拟值代替真机值。

- [ ] **Step 7: 更新权威文档，只写本轮事实**

`docs/handoff/CURRENT.md`、`docs/product/roadmap.md` 和 `CHANGELOG.md` 写入本轮实际能力、真实测试计数、真机结果、已知限制与未完成的阶段 B/C。继续声明包版本 `0.1.0`、无 OCR、无部署、无 tag、无真实数据迁移；不写死未来端口或旧 SHA 作为当前状态。

- [ ] **Step 8: 检查最终差异并提交 Task 6**

Run:

```bash
git status --short
git diff --check
git diff --stat
```

确认只包含阶段 A 文件后提交：

```bash
git add -- src/features/nutrition/components/mealRecording.css src/styles/app.css src/features/nutrition/recordingStageA.test.tsx docs/meal-recording-stage-a-checks.md docs/handoff/CURRENT.md docs/product/roadmap.md CHANGELOG.md
git commit -m "docs: verify meal recording stage a"
```

---

## Completion boundary

阶段 A 完成时应满足：

- 新建普通记录无需先选模式即可输入。
- 三个入口名称清楚，菜品和包装能力不再混入普通食物结果页。
- 一个普通食物整理后进入专注结果态，可从当前页修改、回答问题并确认。
- 日期餐次、五项核心营养、供能构成和食物依据仍可见或可展开。
- 旧混合记录可编辑且不丢内容，存储 schema 未变。
- 所有自动化门禁、三个模拟视口和目标 Android 手机 冷启动验收有最新证据。

以下仍属于独立阶段，不因阶段 A 完成而宣称已交付：

- 阶段 B：统一“快速估算”和“按食物详细计算”的整道菜草稿与清单。
- 阶段 C：完善包装手填体验，并在单独设计、实现和验证后再提供 OCR。
- 多食物专注结果态、账户、云同步、部署、发布和版本 tag。
