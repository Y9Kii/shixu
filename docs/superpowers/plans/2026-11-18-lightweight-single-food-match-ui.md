# 普通单食材轻量匹配 UI Implementation Plan

> 公开前技术阶段记录（已脱敏）。其中旧PR编号、旧SHA和机器操作属于私有开发阶段，不对应本公开仓库历史，也不是当前待执行任务；当前入口见仓库README与CURRENT。

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在不改变包装、手动营养和既有历史记录语义的前提下，把本地单食材匹配与营养区间接入默认记餐流程，让普通单食材输入立即得到点值或诚实范围，并能用最多两个同维度问题缩小范围。

**Architecture:** 新增一个纯领域展示适配器，把 `FoodItem`、最多两个本人回答、`matchLocalFood` 和 `rangeForCandidates` 组合成稳定的 `LocalFoodMatchPresentation`。未决候选使用可选、版本化的 `LocalFoodMatchEvidence` 随食物保存；确定的高置信参考继续沿用现有 `FoodReference`。新 UI 只接入“当前草稿恰好一个普通单食材”的纵切，其他多食物、菜谱、包装和 AI 路径保持现状，避免把一个小阶段扩成整条路线重写。

**Tech Stack:** React 19.3.1、TypeScript 7.0.2、Vite 8.3.5、Vitest 5.0.5、Testing Library 16.3.3；不新增运行时依赖。

## Global Constraints

- 从执行时最新、已核对的 `main` 建立隔离 worktree；先使用 `using-git-worktrees`，不得在 `main` 直接实施功能。
- 不读取、索要、复制、输出或提交 `.env`、模型 Key、Token 或其他凭据。
- 不读取浏览器真实 `localStorage`，不清理、迁移、重算或覆盖真实餐食和身体数据。
- 旧记录无 `localFoodMatch` 时继续通过；新增字段必须可选，不能要求清空数据完成兼容。
- `null` 表示未知，只有明确证据支持的 `0` 才是零；mL 不自动等于 g。
- 包装、本次本人手动值和既有明确参考保持优先；未决区间不能写成手动事实或包装事实。
- AI 仍只负责食材候选和必要问题；本计划不调用真实模型，不扩大 AI 契约，不生成模型营养。
- 当前切片只覆盖一个普通单食材；菜谱、AI 拆菜后的多食材、包装 OCR、餐食照片、语义向量、账户、云同步、部署、版本号和 tag 均不进入本计划。
- 默认界面不显示检索分数、概率、目录版本或“修改参考基准”等内部术语；完整依据仅放在主动展开的详情。
- 最多保存两个回答；每个问题的选项必须来自同一个 `FoodFacet`，回答“不确定”也消耗一次。
- 自动化模拟不能冒充真机；实际手机验收只能使用测试草稿并取消，不保存测试餐食。
- 不使用 `git add .`、`git add -A`、reset、clean、force push 或覆盖式 checkout。

---

## Scope boundary and file map

本计划交付一个可独立验收的纵切：

```text
普通文字输入（一个 FoodItem）
  → 已有 parseFoodText / automaticFoodReference
  → LocalFoodMatchPresentation（点值、范围、未知原因、当前追问）
  → LightweightNutritionCard（三段式）
  → 最多两个本人回答
  → LocalFoodMatchEvidence（可选、版本化、保存时区间）
  → 原有保存与重新打开流程
```

新增文件：

- `src/features/nutrition/domain/localFoodMatchEvidence.ts`：保存证据的数据契约和运行时校验。
- `src/features/nutrition/domain/localFoodMatchPresentation.ts`：纯函数展示适配器，不依赖 React。
- `src/features/nutrition/domain/localFoodMatchPresentation.test.ts`：点值、范围、问题、量纲和失败边界。
- `src/features/nutrition/components/LightweightNutritionCard.tsx`：三段式只读结果与回答按钮。
- `src/features/nutrition/components/lightweightNutritionCard.css`：320px/390px 手机布局。
- `src/features/nutrition/components/LightweightNutritionCard.test.tsx`：语义、键盘和文案测试。
- `src/features/nutrition/singleFoodMatchFlow.test.tsx`：从整理输入到保存回读的纵向测试。
- `docs/single-food-match-ui-checks.md`：自动化、视口和真机验收证据。

修改文件：

- `src/features/nutrition/domain/food.ts`：在当前食物及历史快照上增加可选 `localFoodMatch`。
- `src/features/nutrition/domain/foodValidation.ts`：校验新增证据，不放宽其他字段。
- `src/features/nutrition/domain/food.test.ts`：新字段的兼容、拒绝和历史保留测试。
- `src/features/nutrition/components/foodEditorDraft.ts`：草稿回答、失效规则和保存时证据刷新。
- `src/features/nutrition/components/recipePatch.test.ts`：确认草稿补丁不会误保留旧匹配证据。
- `src/features/nutrition/components/FoodMealEditor.tsx`：只在单食材纵切中装配适配器和新卡片。
- `src/features/nutrition/components/FoodItemRow.tsx`：单食材默认层级移除内部术语。
- `src/features/nutrition/components/nutritionAmounts.css`：只在实际渲染检查发现共用间距冲突时做最小调整；不改现有点值语义。
- `src/features/nutrition/domain/localFoodKnowledge.test.ts`、`foodMatcher.test.ts`、`nutritionRange.test.ts`：仅在新适配器暴露既有边界缺口时增加直接回归，不改变当前门槛。
- `README.md`、`docs/handoff/CURRENT.md`、`docs/product/roadmap.md`、`CHANGELOG.md`：完成后更新当前事实，不提前改版本号。

明确不修改：

- `server/**`、`shared/aiDishContract.mjs`、模型提示词和模型配置。
- `src/features/nutrition/data/localFoodCatalog.generated.ts`、目录源数据和评估 JSONL。
- `src/features/nutrition/domain/nutritionRange.ts` 与 `foodMatcher.ts` 的既有公开语义；新适配器消费它们，不重写它们。
- 本地存储顶层 schema 版本、餐食仓库键、包版本和 Git tag。

---

### Task 1: 建立可选、版本化的未决匹配证据契约

**Files:**
- Create: `src/features/nutrition/domain/localFoodMatchEvidence.ts`
- Modify: `src/features/nutrition/domain/food.ts`
- Modify: `src/features/nutrition/domain/foodValidation.ts`
- Modify: `src/features/nutrition/domain/food.test.ts`

**Interfaces:**
- Consumes: `FoodFacet`、`NutritionRange`、`RangeQuantity`。
- Produces: `LocalFoodMatchAnswer`、`LocalFoodMatchEvidence`、`isLocalFoodMatchEvidence(value)`。
- Persistence rule: 只保存目录版本、查询、回答顺序、候选 ID、当时数量语义和当时区间；它不是用户手动营养事实。

- [ ] **Step 1: 先写失败测试，证明旧记录兼容且坏证据被拒绝**

在 `food.test.ts` 增加以下用例；用现有 `newFoodItem` 和 `validateFoodItem`，不要自行构造另一套校验入口：

```ts
test("accepts an absent local match on old records and a bounded saved range", () => {
  const old = newFoodItem("苹果");
  expect(() => validateFoodItem(old)).not.toThrow();

  const item = newFoodItem("猪里脊");
  item.localFoodMatch = {
    version: 1,
    catalogSnapshot: "local-food-catalog-v0.2-tfda-2026-10-05",
    query: "猪里脊",
    answers: [{ facet: "cut", value: "tenderloinLeanOnly" }],
    candidateIds: ["usda:168249"],
    quantity: { amount: 100, unit: "g", basis: "edible" },
    range: {
      energy: { min: 109, max: 109, complete: true, sourceIds: ["usda:168249"] },
      protein: { min: 20.95, max: 20.95, complete: true, sourceIds: ["usda:168249"] },
      fat: { min: 2.17, max: 2.17, complete: true, sourceIds: ["usda:168249"] },
      carbs: { min: 0, max: 0, complete: true, sourceIds: ["usda:168249"] },
      fiber: { min: 0, max: 0, complete: true, sourceIds: ["usda:168249"] },
    },
  };
  expect(() => validateFoodItem(item)).not.toThrow();
});

test.each([
  { version: 2 },
  { catalogSnapshot: "" },
  { answers: [{ facet: "invented", value: "x" }] },
  { answers: [{ facet: "cut", value: "a" }, { facet: "state", value: "b" }, { facet: "skin", value: "c" }] },
  { candidateIds: [] },
  { quantity: { amount: -1, unit: "g", basis: "edible" } },
  { range: { energy: { min: 2, max: 1, complete: true, sourceIds: ["usda:168249"] } } },
])("rejects invalid local match evidence %j", patch => {
  const item = validItemWithLocalFoodMatch();
  Object.assign(item.localFoodMatch!, patch);
  expect(() => validateFoodItem(item)).toThrow();
});
```

把完整有效夹具提取为本测试文件内的 `validItemWithLocalFoodMatch()`，五项区间都必须存在，不允许用类型断言掩盖缺字段。

- [ ] **Step 2: 运行测试并观察 RED**

Run:

```powershell
npm.cmd test -- src/features/nutrition/domain/food.test.ts
```

Expected: TypeScript 或运行时因 `localFoodMatch` 尚不存在而失败；现有测试必须继续执行，不得修改超时或 Vitest 配置。

- [ ] **Step 3: 实现精确的数据契约和校验**

创建 `localFoodMatchEvidence.ts`，使用以下公开类型：

```ts
import type { FoodFacet } from "./localFoodKnowledge";
import type { NutritionRange, RangeQuantity } from "./nutritionRange";

export interface LocalFoodMatchAnswer {
  facet: FoodFacet;
  value: string;
}

export interface LocalFoodMatchEvidence {
  version: 1;
  catalogSnapshot: string;
  query: string;
  answers: readonly LocalFoodMatchAnswer[];
  candidateIds: readonly string[];
  quantity: RangeQuantity;
  range: NutritionRange;
}

export function isLocalFoodMatchEvidence(value: unknown): value is LocalFoodMatchEvidence;
```

`isLocalFoodMatchEvidence` 必须逐层检查：

```ts
const facets = new Set<FoodFacet>([
  "category", "species", "cut", "state", "skin", "edibleBasis", "preparation",
]);
const nutrientKeys = ["energy", "protein", "fat", "carbs", "fiber"] as const;
```

- 根对象仅接受 `version === 1`。
- `catalogSnapshot`、`query`、答案 value、候选 ID 必须为非空字符串。
- 回答为 0–2 个，facet 不重复，顺序原样保留。
- `candidateIds` 为 1–3 个不重复 ID；范围来源必须是它们的子集。
- 数量必须为有限非负数，单位只接受 `g | ml | piece`，basis 只接受 `edible | gross`。
- 五项区间全部存在；min/max 为有限非负数且 `min <= max`；`complete` 为 boolean；sourceIds 不重复。

在 `food.ts` 增加类型导入和两个可选字段：

```ts
import type { LocalFoodMatchEvidence } from "./localFoodMatchEvidence";

export interface FoodItem {
  localFoodMatch?: LocalFoodMatchEvidence;
}

export interface FoodItemHistory {
  localFoodMatch?: LocalFoodMatchEvidence;
}
```

`reviseFoodItem` 写入历史时，如果旧项存在证据，使用 `structuredClone(item.localFoodMatch)` 保存；没有时不增加字段。`foodValidation.ts` 在当前项和历史项上调用 `isLocalFoodMatchEvidence`，但旧记录字段缺失必须通过。

- [ ] **Step 4: 运行契约测试和现有食物校验测试**

Run:

```powershell
npm.cmd test -- src/features/nutrition/domain/food.test.ts src/features/nutrition/domain/validation.test.ts
```

Expected: 两个文件全部通过；坏证据被拒绝，旧记录仍通过。

- [ ] **Step 5: 暂存并提交契约任务**

```powershell
git add -- src/features/nutrition/domain/localFoodMatchEvidence.ts src/features/nutrition/domain/food.ts src/features/nutrition/domain/foodValidation.ts src/features/nutrition/domain/food.test.ts
git diff --cached --name-only
git diff --cached --check
git commit -m "feat: add versioned local match evidence"
```

---

### Task 2: 建立单食材展示适配器

**Files:**
- Create: `src/features/nutrition/domain/localFoodMatchPresentation.ts`
- Create: `src/features/nutrition/domain/localFoodMatchPresentation.test.ts`

**Interfaces:**
- Consumes: `FoodItem`、`LocalFoodMatchAnswer[]`、`matchLocalFood`、`rangeForCandidates`、当前目录版本。
- Produces: `buildLocalFoodMatchPresentation(item, answers)`、`LocalFoodMatchPresentation`。
- Does not mutate: 输入食物、目录、候选或回答数组。

- [ ] **Step 1: 先写点值、范围和收窄的失败测试**

在新测试文件建立帮助函数：

```ts
function food(name: string, amount: number | null, unit: FoodUnit = "g"): FoodItem {
  const item = newFoodItem(name);
  item.quantity = { amount, unit };
  return item;
}
```

写入下列断言：

```ts
it("returns a point range for 200g apple", () => {
  const result = buildLocalFoodMatchPresentation(food("苹果", 200), []);
  expect(result).toMatchObject({ status: "ready", exact: true, confidence: "high" });
  if (result.status !== "ready") throw new Error("expected ready");
  expect(result.range.energy).toMatchObject({ min: 104, max: 104 });
  expect(result.clarification).toBeNull();
});

it("returns a pork tenderloin range and narrows it with one same-facet answer", () => {
  const initial = buildLocalFoodMatchPresentation(food("猪里脊", 100), []);
  expect(initial).toMatchObject({ status: "ready", exact: false });
  if (initial.status !== "ready") throw new Error("expected ready");
  expect(initial.range.energy).toMatchObject({ min: 109, max: 120 });
  expect(initial.clarification?.facet).toBe("cut");

  const narrowed = buildLocalFoodMatchPresentation(food("猪里脊", 100), [
    { facet: "cut", value: "tenderloinLeanOnly" },
  ]);
  if (narrowed.status !== "ready") throw new Error("expected ready");
  expect(narrowed.range.energy).toMatchObject({ min: 109, max: 109 });
  expect(narrowed.evidence?.answers).toEqual([{ facet: "cut", value: "tenderloinLeanOnly" }]);
  expect(narrowed.reference).toMatchObject({ catalogId: "usda:168249", matchMethod: "manual" });
});
```

- [ ] **Step 2: 写失败和优先级测试**

```ts
it.each([
  ["苹果", null, "g", "missingQuantity"],
  ["苹果", 100, "ml", "incompatibleDimension"],
  ["未收录食物xyz", 100, "g", "noCandidates"],
  ["番茄炒蛋", 100, "g", "notSingleIngredient"],
] as const)("keeps %s honest when range cannot be formed", (name, amount, unit, reason) => {
  expect(buildLocalFoodMatchPresentation(food(name, amount, unit), [])).toMatchObject({
    status: "unavailable",
    reason,
  });
});

it("does not compete with package or user-confirmed nutrition", () => {
  const packaged = food("苹果", 100);
  packaged.label = {
    entryMode: "package",
    basis: { kind: "per100g" },
    nutrients: { energy: { ...newFact("energy"), value: 60, source: "label" } },
  };
  expect(buildLocalFoodMatchPresentation(packaged, [])).toMatchObject({
    status: "superseded",
    reason: "explicitNutrition",
  });
});

it("stops after two answers including unsure", () => {
  const result = buildLocalFoodMatchPresentation(food("肉", 100), [
    { facet: "species", value: "unsure" },
    { facet: "cut", value: "unsure" },
    { facet: "state", value: "cooked" },
  ]);
  expect(result.answers).toHaveLength(2);
  expect(result.clarification).toBeNull();
});
```

- [ ] **Step 3: 运行新测试并观察 RED**

Run:

```powershell
npm.cmd test -- src/features/nutrition/domain/localFoodMatchPresentation.test.ts
```

Expected: 模块不存在或导出缺失导致失败。

- [ ] **Step 4: 实现稳定的展示联合类型**

新文件导出以下类型，后续组件只能根据 `status` 分支，不读取检索分数：

```ts
export type LocalFoodMatchUnavailableReason =
  | "missingQuantity"
  | "unsupportedUnit"
  | "incompatibleDimension"
  | "missingConversion"
  | "noCandidates"
  | "notSingleIngredient";

export type LocalFoodMatchPresentation =
  | {
      status: "ready";
      confidence: "high" | "medium" | "low";
      exact: boolean;
      range: NutritionRange;
      clarification: ClarificationPrompt | null;
      answers: readonly LocalFoodMatchAnswer[];
      candidateNames: readonly string[];
      evidence: LocalFoodMatchEvidence | null;
      reference: FoodReference | null;
    }
  | {
      status: "unavailable";
      reason: LocalFoodMatchUnavailableReason;
      clarification: ClarificationPrompt | null;
      answers: readonly LocalFoodMatchAnswer[];
      candidateNames: readonly string[];
    }
  | {
      status: "superseded";
      reason: "explicitNutrition";
      answers: readonly LocalFoodMatchAnswer[];
    };
```

实现 `buildLocalFoodMatchPresentation` 时按以下固定顺序处理：

1. 截断并去重回答到最多两个；同 facet 后一个不能覆盖前一个。
2. 若存在包装 `entryMode`、`manual` 非空值或来源为 `manual/label` 的明确营养，返回 `superseded`。
3. 缺数量、`serving/package`、负数或非有限值分别返回有限失败，不进入区间计算。
4. 若当前 `FoodItem.reference` 指向可用目录记录，优先使用该唯一记录；piece 且 `gramsPerUnit` 非空时先换成明确可食 g，再计算点值，不能用目录范围覆盖本人已经确认的每个重量。原项同时有 `localFoodMatch` 时，按当前数量刷新 evidence 并保留回答；只有普通自动/明确 reference 没有未决匹配历史时才返回 `evidence: null`。两种情况都返回原 reference 且不再追问。
5. 否则调用 `matchLocalFood`；只允许精确/别名候选和专门支持的泛称“肉”进入区间。全为模糊关键词的完整菜名返回 `notSingleIngredient`。
6. 高置信时只使用 `automaticId`，返回由该 ID 构造的自动 `FoodReference`、`evidence: null`；否则使用正常显示的最多三个候选。
7. g/ml 候选的 basis 全为 edible 时使用 `edible`；全为 boneIn/shellOn 时使用 `gross`；混合语义返回 `missingConversion`。piece 继续使用目录的 `portions`，不得再次乘可食比例。
8. 中低置信回答后若只剩一个候选且当前单位可建立确定性映射，返回 `matchMethod: "manual"` 的 `FoodReference`，同时保留非空 evidence 记录本人回答；仍有多个候选时 reference 为 null，只保存 evidence。
9. 捕获 `rangeForCandidates` 的三个预期错误并映射到有限 reason；其他程序错误继续抛出，不能静默吞掉数据损坏。
10. `exact` 仅当五项均 `min === max`；展示层不以 confidence 代替区间宽度。
11. `evidence` 只保存需要本人回答或仍未决的区间；现有/自动唯一参考继续以 `FoodReference` 为营养计算事实，不重复保存未决证据。

回答转 selections 时保留数组顺序：

```ts
function answersToSelections(answers: readonly LocalFoodMatchAnswer[]) {
  return Object.fromEntries(answers.map(answer => [answer.facet, answer.value]));
}
```

- [ ] **Step 5: 运行适配器、匹配器和区间测试**

Run:

```powershell
npm.cmd test -- src/features/nutrition/domain/localFoodMatchPresentation.test.ts src/features/nutrition/domain/foodMatcher.test.ts src/features/nutrition/domain/nutritionRange.test.ts
```

Expected: 全部通过；现有 `matchLocalFood` 和 `nutritionRange` 的行为不改。

- [ ] **Step 6: 暂存并提交适配器任务**

```powershell
git add -- src/features/nutrition/domain/localFoodMatchPresentation.ts src/features/nutrition/domain/localFoodMatchPresentation.test.ts
git diff --cached --name-only
git diff --cached --check
git commit -m "feat: adapt local matches for single-food display"
```

---

### Task 3: 把本人回答和保存证据接入现有草稿生命周期

**Files:**
- Modify: `src/features/nutrition/components/foodEditorDraft.ts`
- Modify: `src/features/nutrition/components/recipePatch.test.ts`
- Modify: `src/features/nutrition/domain/food.test.ts`

**Interfaces:**
- Consumes: `buildLocalFoodMatchPresentation`、已保存 `FoodItem.localFoodMatch`。
- Produces: `ItemDraft.localMatchAnswers`、保存时刷新后的 `FoodItem.localFoodMatch`。
- Invalidation: 改名或改单位清空旧回答和旧证据；只改数量保留回答并重新计算范围。

- [ ] **Step 1: 先写草稿回读、数量刷新和身份失效测试**

在 `recipePatch.test.ts` 或同目录现有草稿测试中增加：

```ts
it("restores saved local answers and refreshes range after quantity changes", () => {
  const item = matchedPorkItem();
  const draft = itemDraft(item);
  expect(draft.localMatchAnswers).toEqual([{ facet: "cut", value: "tenderloinLeanOnly" }]);

  const changed = patchItemDraft(draft, { amount: "200" });
  const built = buildItem(changed, 0);
  expect(built.localFoodMatch?.range.energy).toMatchObject({ min: 218, max: 218 });
  expect(built.localFoodMatch?.answers).toEqual([{ facet: "cut", value: "tenderloinLeanOnly" }]);
});

it.each([
  { name: "牛里脊" },
  { unit: "ml" as const },
])("clears stale answers and evidence after identity or dimension changes", patch => {
  const draft = itemDraft(matchedPorkItem());
  const changed = patchItemDraft(draft, patch);
  expect(changed.localMatchAnswers).toEqual([]);
  expect(changed.item.localFoodMatch).toBeUndefined();
});
```

再增加“仅修改数量不把旧区间写入历史两次”和“包装编辑返回时不恢复未决范围”的断言。

- [ ] **Step 2: 运行草稿测试并观察 RED**

Run:

```powershell
npm.cmd test -- src/features/nutrition/components/recipePatch.test.ts src/features/nutrition/domain/food.test.ts
```

Expected: `localMatchAnswers` 缺失或保存后没有证据，测试失败。

- [ ] **Step 3: 扩展 `ItemDraft`，保持 UI 状态和保存事实分离**

为 `ItemDraft` 增加：

```ts
localMatchAnswers: LocalFoodMatchAnswer[];
```

`itemDraft(item)` 使用下式恢复：

```ts
localMatchAnswers: item.localFoodMatch?.answers.map(answer => ({ ...answer })) ?? [],
```

`patchItemDraft` 规则：

```ts
if (renamed || unitChanged) {
  next.localMatchAnswers = [];
  const { localFoodMatch: _discarded, ...itemWithoutStaleMatch } = next.item;
  next.item = itemWithoutStaleMatch;
}
```

数量改变不清回答，因为同一食材的部位/品种选择仍是本人事实；保存时必须按新数量重算。

- [ ] **Step 4: 保存时只写当前可证明的证据**

在 `buildItem` 完成名称、数量、reference、label 和 manual 组装后，调用展示适配器：

```ts
const candidate = { ...draft.item, ...changes } as FoodItem;
const localMatch = buildLocalFoodMatchPresentation(candidate, draft.localMatchAnswers);
const localFoodMatch = localMatch.status === "ready" ? localMatch.evidence ?? undefined : undefined;
const localReference = localMatch.status === "ready" ? localMatch.reference : null;
```

把 `localFoodMatch` 加入 `changes`；当 `localReference` 非空时，以它更新 `changes.reference`，从而让唯一匹配继续进入现有 `calculateFoodItem`、保存记录和日汇总。若包装或手动值使结果为 `superseded`，明确删除旧未决证据，但保留原优先来源；若只是旧记录原样打开且证据目录版本不同、字段没有编辑，保留原证据和当时范围，不用当前目录静默重算历史。用以下比较决定“原样打开”：

```ts
const unchangedMatchInputs =
  draft.name.trim() === draft.original.name &&
  quantity.amount === draft.original.quantity.amount &&
  quantity.unit === draft.original.quantity.unit &&
  JSON.stringify(draft.localMatchAnswers) === JSON.stringify(draft.original.localFoodMatch?.answers ?? []);
```

当 `unchangedMatchInputs` 为 true 且旧证据存在时保留 `structuredClone(draft.original.localFoodMatch)`；否则使用当前计算或删除。

- [ ] **Step 5: 运行草稿、食物、解析和持久化回归**

Run:

```powershell
npm.cmd test -- src/features/nutrition/components/recipePatch.test.ts src/features/nutrition/domain/food.test.ts src/features/nutrition/domain/naturalFoodText.test.ts src/features/nutrition/data/foodPersistence.test.ts src/features/nutrition/data/finalFixPersistence.test.ts
```

Expected: 全部通过；旧记录、自动苹果引用和现有持久化不变。

- [ ] **Step 6: 暂存并提交草稿任务**

```powershell
git add -- src/features/nutrition/components/foodEditorDraft.ts src/features/nutrition/components/recipePatch.test.ts src/features/nutrition/domain/food.test.ts
git diff --cached --name-only
git diff --cached --check
git commit -m "feat: persist bounded local match answers"
```

---

### Task 4: 实现三段式轻量结果卡

**Files:**
- Create: `src/features/nutrition/components/LightweightNutritionCard.tsx`
- Create: `src/features/nutrition/components/lightweightNutritionCard.css`
- Create: `src/features/nutrition/components/LightweightNutritionCard.test.tsx`

**Interfaces:**
- Consumes: `LocalFoodMatchPresentation`。
- Produces: `onAnswer(answer)`；组件不直接修改草稿或调用匹配器。
- Accessibility: 一个命名 region、一个当前问题组、按钮文本即生活化选项。

- [ ] **Step 1: 写失败的点值、范围、未知和问题语义测试**

测试构造真实的 presentation，不复制领域计算：

```tsx
it("renders energy first, four nutrient ranges second and one same-facet question last", () => {
  const presentation = buildLocalFoodMatchPresentation(food("猪里脊", 100), []);
  const onAnswer = vi.fn();
  render(<LightweightNutritionCard presentation={presentation} onAnswer={onAnswer} />);

  const card = screen.getByRole("region", { name: "本餐营养" });
  expect(within(card).getByText("109–120 kcal")).toBeVisible();
  expect(within(card).getByText("营养物质")).toBeVisible();
  expect(within(card).getByText("帮助算得更准")).toBeVisible();
  expect(within(card).getByRole("group", { name: /部位/ })).toBeVisible();

  fireEvent.click(within(card).getByRole("button", { name: "里脊（去除可分离脂肪）" }));
  expect(onAnswer).toHaveBeenCalledWith({ facet: "cut", value: "tenderloinLeanOnly" });
});

it("uses an em dash range only when bounds differ", () => {
  render(<LightweightNutritionCard
    presentation={buildLocalFoodMatchPresentation(food("苹果", 200), [])}
    onAnswer={() => {}}
  />);
  expect(screen.getByText("104 kcal")).toBeVisible();
  expect(screen.queryByText(/104–104/)).not.toBeInTheDocument();
  expect(screen.queryByText("帮助算得更准")).not.toBeInTheDocument();
});

it("shows an honest bounded message without zero-filling", () => {
  render(<LightweightNutritionCard
    presentation={buildLocalFoodMatchPresentation(food("苹果", 100, "ml"), [])}
    onAnswer={() => {}}
  />);
  expect(screen.getByText("当前单位不能直接换算营养")).toBeVisible();
  expect(screen.queryByText("0 kcal")).not.toBeInTheDocument();
});
```

- [ ] **Step 2: 运行组件测试并观察 RED**

Run:

```powershell
npm.cmd test -- src/features/nutrition/components/LightweightNutritionCard.test.tsx
```

Expected: 组件尚不存在导致失败。

- [ ] **Step 3: 实现固定三段式结构和有限文案**

组件签名固定为：

```ts
export function LightweightNutritionCard({
  presentation,
  onAnswer,
}: {
  presentation: Exclude<LocalFoodMatchPresentation, { status: "superseded" }>;
  onAnswer: (answer: LocalFoodMatchAnswer) => void;
})
```

显示规则：

- `ready`：第一段只突出能量；第二段显示蛋白质、脂肪、碳水、膳食纤维。
- 相同上下限显示一个值；不同上下限用中文破折号 `–`；最多一位小数，整数不显示 `.0`。
- `complete === false` 在该项后显示“已知范围”，不能显示“完整”。
- `unavailable`：能量位置显示有限原因文案，四项显示“待补”，不能生成 0。
- 有 `clarification` 时只渲染当前一个问题；按钮直接使用同 facet 的 `option.label`。
- “不确定”按钮保持在同一按钮组；点击后通过 `onAnswer` 消耗一次回答。
- 详情 `<details>` 才显示候选名称和“本地食材参考”；主界面不显示 score、confidence、ID、目录版本和技术术语。

有限失败文案固定映射：

```ts
const unavailableCopy: Record<LocalFoodMatchUnavailableReason, string> = {
  missingQuantity: "补充实际食用量后可计算",
  unsupportedUnit: "当前份量单位还不能换算营养",
  incompatibleDimension: "当前单位不能直接换算营养",
  missingConversion: "还缺少可食部或每个重量依据",
  noCandidates: "暂时没有可核对的本地食材参考",
  notSingleIngredient: "这更像一道菜，请先拆成食材再计算",
};
```

- [ ] **Step 4: 实现 320px 优先 CSS**

CSS 使用项目 token，不增加新色值：

```css
.lightweight-nutrition-card { min-width: 0; display: grid; gap: 16px; }
.lightweight-energy strong { display: block; color: var(--c-accent); font-size: clamp(1.55rem, 7vw, 2.1rem); }
.lightweight-nutrients { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.lightweight-question { padding: 14px; border-radius: 14px; background: var(--c-soft); }
.lightweight-question-options { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.lightweight-question button { min-height: 44px; white-space: normal; overflow-wrap: anywhere; }
@media (max-width: 340px) {
  .lightweight-question-options { grid-template-columns: minmax(0, 1fr); }
}
```

- [ ] **Step 5: 运行组件测试和无障碍查询**

Run:

```powershell
npm.cmd test -- src/features/nutrition/components/LightweightNutritionCard.test.tsx
```

Expected: 全部通过；测试只能通过 role/label/可见文本操作，不使用 CSS selector 代替用户语义。

- [ ] **Step 6: 暂存并提交结果卡任务**

```powershell
git add -- src/features/nutrition/components/LightweightNutritionCard.tsx src/features/nutrition/components/lightweightNutritionCard.css src/features/nutrition/components/LightweightNutritionCard.test.tsx
git diff --cached --name-only
git diff --cached --check
git commit -m "feat: add lightweight nutrition range card"
```

---

### Task 5: 接入默认单食材记餐纵切

**Files:**
- Modify: `src/features/nutrition/components/FoodMealEditor.tsx`
- Modify: `src/features/nutrition/components/FoodItemRow.tsx`
- Create: `src/features/nutrition/singleFoodMatchFlow.test.tsx`
- Test: `src/features/nutrition/foodFlow.test.tsx`
- Test: `src/features/nutrition/mobileEntry.test.tsx`

**Interfaces:**
- Consumes: `ItemDraft.localMatchAnswers`、`buildLocalFoodMatchPresentation`、`LightweightNutritionCard`。
- Produces: 从“整理食物”到“确认记录/重新打开”的单食材体验。
- Eligibility: 恰好一个 `kind === "food"`、无 `recipeDraft`、非包装编辑；其他路径继续使用现有 `NutritionAmounts`。

- [ ] **Step 1: 写苹果、模糊里脊、单位冲突和未知输入的失败流程测试**

新测试文件复用现有 `FoodMealEditor` 测试模式：

```tsx
function organize(text: string) {
  fireEvent.change(screen.getByLabelText("食物与数量"), { target: { value: text } });
  fireEvent.click(screen.getByRole("button", { name: "整理食物" }));
}

it("shows an immediate point result for 苹果200g before advanced recording", () => {
  setup();
  organize("苹果200g");
  const card = screen.getByRole("region", { name: "本餐营养" });
  expect(within(card).getByText("104 kcal")).toBeVisible();
  expect(card.compareDocumentPosition(screen.getByText("更多记录方式")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

it("narrows 猪里脊100g without exposing internal reference terminology", () => {
  setup();
  organize("猪里脊100g");
  expect(screen.getByText("109–120 kcal")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "里脊（去除可分离脂肪）" }));
  expect(screen.getByText("109 kcal")).toBeVisible();
  expect(screen.queryByText("修改参考基准")).not.toBeInTheDocument();
});

it.each([
  ["苹果100ml", "当前单位不能直接换算营养"],
  ["未收录食物xyz100g", "暂时没有可核对的本地食材参考"],
])("keeps %s honest", (text, message) => {
  setup();
  organize(text);
  expect(screen.getByText(message)).toBeVisible();
  expect(screen.queryByText("0 kcal")).not.toBeInTheDocument();
});
```

- [ ] **Step 2: 写保存回读、改名失效和优先级失败测试**

```tsx
it("persists the selected facet and saved range without writing it as manual nutrition", async () => {
  const { save, rerenderFromSaved } = setupWithRoundTrip();
  organize("猪里脊100g");
  fireEvent.click(screen.getByRole("button", { name: "里脊（去除可分离脂肪）" }));
  fireEvent.click(screen.getByRole("button", { name: "确认记录" }));
  await waitFor(() => expect(save).toHaveBeenCalled());

  const saved = save.mock.calls[0][0].items![0];
  expect(saved.localFoodMatch?.answers).toEqual([{ facet: "cut", value: "tenderloinLeanOnly" }]);
  expect(saved.localFoodMatch?.range.energy).toMatchObject({ min: 109, max: 109 });
  expect(saved.reference).toMatchObject({ catalogId: "usda:168249", matchMethod: "manual" });
  expect(saved.manual.energy).toBeUndefined();

  rerenderFromSaved(save.mock.calls[0][0]);
  expect(screen.getByText("109 kcal")).toBeVisible();
});

it("invalidates the old match after renaming while preserving typed text", () => {
  setup();
  organize("猪里脊100g");
  fireEvent.click(screen.getByRole("button", { name: "里脊（去除可分离脂肪）" }));
  fireEvent.change(screen.getByLabelText("食物名称"), { target: { value: "未知食物" } });
  expect(screen.queryByText("109 kcal")).not.toBeInTheDocument();
  expect(screen.getByLabelText("食物名称")).toHaveValue("未知食物");
});
```

再覆盖：包装录入继续显示原点值卡、本人手动数值继续优先、多食物继续使用现有预览、菜谱和 AI 按钮行为不变。

- [ ] **Step 3: 运行纵向测试并观察 RED**

Run:

```powershell
npm.cmd test -- src/features/nutrition/singleFoodMatchFlow.test.tsx
```

Expected: 页面尚未渲染新 region 或回答未进入草稿，测试失败。

- [ ] **Step 4: 在 `FoodMealEditor` 计算唯一单食材 presentation**

在 `previewItems` 已形成后计算：

```ts
const singleMatchIndex = rows.length === 1 && rows[0].item.kind === "food" &&
  !rows[0].recipeDraft && !rows[0].packageEditing ? 0 : -1;
const singleMatchPresentation = singleMatchIndex === 0 && previewItems[0]
  ? buildLocalFoodMatchPresentation(previewItems[0], rows[0].localMatchAnswers)
  : null;
```

在 `food-draft-list` 后、`更多记录方式` 前渲染：

```tsx
{singleMatchPresentation && singleMatchPresentation.status !== "superseded" && (
  <LightweightNutritionCard
    presentation={singleMatchPresentation}
    onAnswer={answer => {
      const current = rows[0].localMatchAnswers.filter(item => item.facet !== answer.facet);
      changeRow(0, { localMatchAnswers: [...current, answer].slice(0, 2) });
    }}
  />
)}
```

当新卡存在时不重复渲染底部 `NutritionAmounts`；`superseded`、多食物、包装、菜谱和营养补充项继续走原卡。

- [ ] **Step 5: 降级单食材默认层级中的内部术语**

`FoodItemRow` 把默认可见按钮文案调整为：

```tsx
修改参考基准 → 核对食材依据
补包装标注 → 按包装补充
```

详细的来源、每单位克重和手动营养字段仍留在主动展开的“详情”。本任务不改 `RecipeEditor` 中的同名按钮，因为菜谱不属于本纵切；在验收文档明确它仍是下一扩展切片的限制。

- [ ] **Step 6: 运行纵向、移动端和既有主流程测试**

Run:

```powershell
npm.cmd test -- src/features/nutrition/singleFoodMatchFlow.test.tsx src/features/nutrition/mobileEntry.test.tsx src/features/nutrition/foodFlow.test.tsx src/features/nutrition/dishSuggestionEntry.test.tsx src/features/nutrition/dishNutritionDisplay.test.tsx src/features/nutrition/packageFood.test.tsx
```

Expected: 全部通过；新卡只影响单食材路径，AI、菜谱和包装回归保持。

- [ ] **Step 7: 暂存并提交 UI 接入任务**

```powershell
git add -- src/features/nutrition/components/FoodMealEditor.tsx src/features/nutrition/components/FoodItemRow.tsx src/features/nutrition/singleFoodMatchFlow.test.tsx
git diff --cached --name-only
git diff --cached --check
git commit -m "feat: connect single-food match results to recording"
```

---

### Task 6: 完整回归、构建与数据保护检查

**Files:**
- Modify only if a real regression requires it: directly implicated source/test file from Tasks 1–5.
- Do not modify: test timeout, `vitest.config.ts`, catalog data, evaluation fixtures, package version.

**Interfaces:**
- Consumes: 完成的单食材纵切。
- Produces: 当前分支可审查的自动化证据。

- [ ] **Step 1: 运行目录和生成物门禁**

```powershell
npm.cmd run catalog:build
git diff --exit-code -- src/features/nutrition/data/localFoodCatalog.generated.ts
npm.cmd run test:scripts
npm.cmd run eval:catalog
```

Expected: 生成目录无漂移，脚本和固定评估通过；408条目录、sourceDigest、五个保留失败样本和门槛不因 UI 改动变化。

- [ ] **Step 2: 运行完整应用和服务端测试**

```powershell
npm.cmd test
npm.cmd run test:server
```

Expected: 两条命令退出 0。记录本次真实文件数和测试数，不复制历史数字；若出现资源敏感超时，先定向复现和诊断，不提高超时、不跳过用例。

- [ ] **Step 3: 运行类型、构建和差异检查**

```powershell
npm.cmd run typecheck
npm.cmd run build
git diff --check
git status --short --branch
```

Expected: 类型检查和构建退出 0；构建体积警告如实记录；工作树只包含计划内文档或尚未提交的计划内文件。

- [ ] **Step 4: 做旧数据与真实数据保护审计**

只使用内存 fixture 或测试仓库验证：

```text
旧 FoodItem 无 localFoodMatch → 可读取、编辑、保存
旧 FoodItem 有明确 reference → 仍按 reference 计算
包装 label / manual → 不生成或覆盖 localFoodMatch
保存未决范围 → consumed 点值不被区间伪造
更改名称/单位 → 旧证据失效，原文和输入不丢失
```

不得打开真实浏览器 storage，不得清站点数据，不得为通过测试迁移真实记录。

- [ ] **Step 5: 若门禁失败，停止完成声明并保留诊断证据**

先执行：

```powershell
git status --short
git diff --name-only
git diff
```

使用 `systematic-debugging` 定位失败；在原因、失败测试和需要修改的精确文件已确定前不改超时、不提交修复，也不把部分通过描述成完整通过。修复应回到直接涉及的前一任务补充 RED→GREEN 用例和明确文件清单，再重新执行本任务全部门禁。

---

### Task 7: 320px、390px 与实际手机验收

**Files:**
- Create: `docs/single-food-match-ui-checks.md`
- Modify: `src/features/nutrition/components/lightweightNutritionCard.css` only when observed rendering requires a targeted fix.
- Test: `src/features/nutrition/components/LightweightNutritionCard.test.tsx` when a visual fix changes interaction semantics.

**Interfaces:**
- Consumes: 生产构建和本地预览。
- Produces: 有日期、提交、视口、操作与限制的人工验收证据。

- [ ] **Step 1: 先检查端口、进程和当前 IP，不复用历史状态**

```powershell
Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object LocalPort -In 4173,8787
Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -notmatch '^(127\.|169\.254\.)' }
git rev-parse HEAD
```

如果端口被其他进程占用，记录并停止，不自动结束未知进程。AI 服务不是本次单食材验收依赖，不需要读取其配置状态。

- [ ] **Step 2: 用当前源码启动严格端口预览**

```powershell
npm.cmd run build
npm.cmd run preview -- --host 0.0.0.0 --port 4173 --strictPort
```

预览只用于本地/局域网验收，不描述成部署。服务停止后链接失效。

- [ ] **Step 3: 检查 320×800 和 390×844**

每个视口依次操作：

```text
1. 输入 苹果200g，整理；确认能量先出现，无横向滚动。
2. 输入 猪里脊100g，整理；选择去除可分离脂肪；确认范围立即收窄。
3. 输入 苹果100ml；确认没有把 mL 当 g，也没有 0 kcal 假值。
4. 输入 未收录食物xyz100g；确认原文保留并给有限未知反馈。
5. 放大文字到 200%；确认按钮、范围、问题选项不重叠。
6. 打开中文键盘；确认当前问题和“确认记录”可滚动到达，焦点不跳失。
```

记录首个营养反馈前的触控次数、是否需要展开详情、是否出现横向溢出。所有选项最小触控高度 44px。

- [ ] **Step 4: 使用实际手机完成两条测试草稿**

实际手机只执行并取消：

```text
苹果200g → 整理 → 查看点值 → 取消
猪里脊100g → 整理 → 选择部位 → 查看收窄范围 → 取消
```

验收文档必须写明设备/浏览器、日期、页面地址来源、是否冷启动、键盘遮挡、滚动负担和是否保存。不得写入真实餐食，不得清除站点数据。

- [ ] **Step 5: 若发现视觉问题，先写可复现断言再最小修复**

交互语义问题在 `LightweightNutritionCard.test.tsx` 加失败测试；纯换行/间距问题记录视口与截图后仅改组件 CSS。修复后重跑：

```powershell
npm.cmd test -- src/features/nutrition/components/LightweightNutritionCard.test.tsx src/features/nutrition/singleFoodMatchFlow.test.tsx
npm.cmd run typecheck
npm.cmd run build
```

- [ ] **Step 6: 写验收证据并提交**

`docs/single-food-match-ui-checks.md` 必须包含：

```markdown
# 普通单食材轻量匹配 UI 验收

- 日期与时区：实际执行时间（Asia/Shanghai）
- Git 提交：实际 `git rev-parse HEAD`
- 自动化命令：逐条命令、退出码、实际测试数
- 320×800：四条任务结果、横向溢出、键盘、触控
- 390×844：四条任务结果、横向溢出、键盘、触控
- 实际手机：设备、浏览器、冷启动、两条取消草稿结果
- 数据保护：未保存测试餐食，未清除或迁移真实数据
- 未覆盖：多食物范围、菜谱、AI 配料、包装 OCR、照片、云同步
```

提交：

```powershell
git add -- docs/single-food-match-ui-checks.md src/features/nutrition/components/lightweightNutritionCard.css src/features/nutrition/components/LightweightNutritionCard.test.tsx
git diff --cached --name-only
git diff --cached --check
git commit -m "test: record single-food match UI acceptance"
```

若 CSS 和测试没有变化，只暂存验收文档。

---

### Task 8: 对齐权威文档但保持版本边界

**Files:**
- Modify: `README.md`
- Modify: `docs/handoff/CURRENT.md`
- Modify: `docs/product/roadmap.md`
- Modify: `CHANGELOG.md`

**Interfaces:**
- Consumes: Tasks 1–7 的真实实现和验证证据。
- Produces: 不夸大范围的当前状态说明。

- [ ] **Step 1: 更新 README 能力与限制**

把“三段式轻量匹配 UI 仍待接入”改成精确事实：普通单食材纵切已接入；多食物、菜谱和 AI 配料范围仍未接入。不要写死会被本提交推进的 HEAD，也不要复制容易过期的总测试数。

- [ ] **Step 2: 更新 CURRENT 和路线图**

明确：

```text
已完成：普通单食材点值/范围、最多两次回答、保存证据、320/390/实际手机证据。
未完成：多食物范围汇总、菜谱与 AI 食材接入、整个轻量匹配 UI 里程碑收口。
版本：仍为 0.1.0；未建立 v0.2.0-alpha.1 tag。
```

不得把本纵切称为整个“轻量匹配 UI”里程碑完成。

- [ ] **Step 3: 更新 CHANGELOG 的 Unreleased**

只记录用户可感知变化、兼容性和限制：

```markdown
- 普通单食材整理后可直接显示本餐能量和四项核心营养的点值或范围，并以最多两个生活化问题缩小范围。
- 未决范围保存目录版本、候选和本人回答；旧记录无需迁移，包装与手动值继续优先。
- 多食物、菜谱和 AI 配料的范围汇总仍未接入默认界面。
```

- [ ] **Step 4: 检查文档一致性与敏感内容**

```powershell
rg -n "三段式轻量匹配UI仍待接入|轻量匹配UI.*未完成|v0\.2\.0-alpha\.1" README.md docs/handoff/CURRENT.md docs/product/roadmap.md CHANGELOG.md
rg -n "API[_ -]?KEY|Bearer |Token|真实餐食" README.md docs/handoff/CURRENT.md docs/product/roadmap.md CHANGELOG.md
git diff --check
```

逐条确认命中是当前限制、历史快照或保护边界，不得删除真实历史证据来消除搜索结果。

- [ ] **Step 5: 暂存并提交文档收口**

```powershell
git add -- README.md docs/handoff/CURRENT.md docs/product/roadmap.md CHANGELOG.md
git diff --cached --name-only
git diff --cached --check
git commit -m "docs: record single-food match UI boundary"
```

---

## Final verification gate

所有任务完成后，从干净的功能 worktree 重新执行，不引用中途或历史结果：

```powershell
npm.cmd run catalog:build
git diff --exit-code -- src/features/nutrition/data/localFoodCatalog.generated.ts
npm.cmd run test:scripts
npm.cmd run eval:catalog
npm.cmd test
npm.cmd run test:server
npm.cmd run typecheck
npm.cmd run build
git diff --check
git status --short --branch
```

完成声明必须同时满足：

- 全部命令使用执行时当前 HEAD，退出码为 0。
- 当前目录快照、固定评估样本和服务端 AI 边界没有被 UI 任务改变。
- 单食材保存回读、旧记录兼容、包装/手动优先、未知与量纲冲突均有自动化证据。
- 320px、390px 和实际手机证据存在；实际手机测试草稿已取消。
- 工作树干净；没有 `.env`、密钥、真实餐食、截图中的私人数据或仓库外辅导文档进入提交。
- 包版本保持 `0.1.0`，没有 tag、部署、发布或收费服务动作。

## Deferred follow-up slices

这些不属于本计划完成条件，必须再次确认后分别计划：

1. 多个普通食材的区间求和与部分已知传播。
2. 菜谱原料、本人份额和 AI 拆菜候选接入同一范围适配器。
3. 菜谱默认界面移除“补全营养参考”“修改参考基准”等内部术语。
4. 轻量匹配 UI 整体真机四任务收口及 `v0.2.0-alpha.1` 发布判断。
5. 包装 OCR、餐食照片、本地语义召回、账户、云同步和公网部署。
