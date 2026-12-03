# 轻量记录与菜品营养闭环 Implementation Plan

> 公开前技术阶段记录（已脱敏）。其中旧PR编号、旧SHA和机器操作属于私有开发阶段，不对应本公开仓库历史，也不是当前待执行任务；当前入口见仓库README与CURRENT。

> 2026-11-04最终整分支审查补充：发现缺少原文同名数量时仍会保留模型`estimated`/伪`provided`数值，可能通过本地参考计算进入新记录。已以独立源码提交`<private-stage-commit>`（`fix: trust only explicit ingredient quantities`）修复。共享核对规则现覆盖服务端、浏览器未采纳预览和采纳；数量缺失/冲突为`null/unknown`，明示0、g、ml及受支持个数保留，本人后续手填仍可计算；模型营养继续丢弃，旧已保存记录不迁移、不删除。服务端2项、采纳3项、预览2项先真实RED再GREEN；最终服务端62/62、完整应用39个文件523/523、类型检查、构建及差异检查通过。下文原有518等数字保留为历史快照。当前HEAD以`git log`为准；真机、远端推送与alpha发布仍未完成。

> 状态：2026-11-03计划及2026-11-04执行结果的历史快照（2026-11-04标记）。保留当时范围、步骤、验证数字和执行结果，不代表当前工作区；下文指令不是新任务。当前产品边界见[AI边界](../../architecture/ai-boundaries.md)，Git状态见[CURRENT](../../handoff/CURRENT.md)及`git log`/`git status`；新AI候选不生成、保存或计算模型营养。

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把现有自然输入、包装录入、做法澄清、本地食材参考、菜品营养显示和轻量手机界面整理为可复现提交，同时落实“AI只给食材候选，营养不进入模型推断链”的产品边界。

**Architecture:** 先以独立服务端修复提交停止请求和返回模型营养字段，保留共享契约对旧响应的兼容解析；随后前端采用候选时主动忽略旧服务可能携带的模型营养，只允许包装、本人手动值、本地食材参考和确定性计算进入营养汇总。其余41项现有 `src` 改动共享 `FoodItem`、`FoodMealEditor`、`RecipeEditor` 和样式，作为一个经过直接测试、全量测试、类型检查、构建与移动端检查的集成提交，不制造不可构建的中间历史。

**Tech Stack:** React 19、TypeScript 7、Vite 8、Vitest 5、Testing Library、Node.js 24、Node test runner、Git、PowerShell；不新增依赖。

## Global Constraints

- 固定仓库为 `<repo-root>`，固定分支为 `implementation/phase-1`，起始HEAD为`<private-stage-commit>`。
- 保留`<private-stage-commit>`，不amend、不rebase、不覆盖第一批提交；新发现形成后续提交。
- AI候选可以保留食材名、本人原文明示数量的候选、单位、做法说明和必要问题；模型营养不得写入新餐食或参与新菜品计算。
- 旧记录中已经存在的AI营养只做兼容读取，不迁移、不删除、不重新解释。
- 本地营养只来自包装标签、本人手动输入、本地食材参考和确定性换算；匹配不到保持未知。
- 不读取或输出密钥，不调用真实模型，不修改或清理真实餐食，不开通收费或部署服务。
- 不新增依赖，不批量格式化，不因LF/CRLF提示改写全文件。
- 使用精确路径暂存；禁止`git add .`、`git add -A`、reset、clean、checkout覆盖和force push。
- 本计划不提交 `docs/`，计划、验收和CURRENT进入后续独立文档审查。
- 不推送、不合并、不打tag；`v0.2.0-alpha.1`仍是候选目标，不是已发布版本。

---

### Task 1: 服务端停止生成和返回模型营养

**Files:**
- Modify: `server/dishAi.mjs`
- Modify: `server/dishProviderResult.mjs`
- Modify: `server/dishReliability.node-test.mjs`

**Interfaces:**
- Consumes: `parseProviderDish(content, text)` 当前兼容提供商JSON的边界。
- Produces: 返回给浏览器的每个候选食材只含 `name`、`amount`、`unit`、`preparation`、`quantityBasis`、`reason`；旧提供商附带的 `estimatedPer100g` 与 `nutritionReason` 被丢弃。

- [x] **Step 1: 写入会失败的服务端回归测试**

修改 `server/dishReliability.node-test.mjs` 中“invalid optional nutrition”测试为：提供商同时返回一个结构完整、数值合法的 `estimatedPer100g` 和 `nutritionReason`，断言最终 `result.suggestion.ingredients[0]` 不含这两个字段，食材名、数量边界和总食材数仍保留。

- [x] **Step 2: 运行单测并确认当前实现失败**

Run:

```powershell
node --test --test-concurrency=1 server/dishReliability.node-test.mjs
```

Expected: 新断言失败，因为当前 `parseProviderDish` 会保留合法模型营养。

- [x] **Step 3: 最小化服务端实现**

修改 `server/dishProviderResult.mjs`：在 `normalizeIngredient` 后仍先用核心字段验证结构，但无论可选模型营养是否合法，最终都只返回 `core`；不要把模型营养格式问题写成用户必须处理的营养警告。

修改 `server/dishAi.mjs` 的系统提示：删除 `estimatedPer100g`、`nutritionReason`、营养范围和热量高估要求；明确只返回主要食材候选、原文明示数量候选、必要做法与最多2个澄清问题，未明数量保持 `null/unknown`，不得生成营养数值。

- [x] **Step 4: 运行服务端验证**

Run:

```powershell
node --test --test-concurrency=1 server/dishReliability.node-test.mjs
npm.cmd run test:server
git diff --check -- server/dishAi.mjs server/dishProviderResult.mjs server/dishReliability.node-test.mjs
```

Expected: 定向文件与完整60项服务端测试全部通过，格式检查退出码0；无真实模型调用。

- [x] **Step 5: 精确暂存并形成服务端修复提交**

Run:

```powershell
git add -- server/dishAi.mjs server/dishProviderResult.mjs server/dishReliability.node-test.mjs
git diff --cached --name-only
git diff --cached --check
git commit -m "fix: keep AI dish responses ingredient-only"
```

Expected: 提交只含上述3个文件，暂存区随后为空，不推送。

### Task 2: 前端拒绝采用旧服务携带的模型营养

**Files:**
- Modify: `src/features/nutrition/domain/dishSuggestion.ts`
- Modify: `src/features/nutrition/domain/dishSuggestion.test.ts`
- Modify: `src/features/nutrition/components/DishSuggestion.tsx`
- Modify: `src/features/nutrition/dishSuggestionEntry.test.tsx`

**Interfaces:**
- Consumes: 共享契约为兼容旧服务仍可能解析的可选 `estimatedPer100g` 与 `nutritionReason`。
- Produces: `applyDishSuggestion(parent, response)` 不把这两个字段转成 `FoodLabel`；精确本地目录匹配仍可建立数据库参考，未知食材营养保持未知。

- [x] **Step 1: 写入前端边界回归断言**

在 `dishSuggestion.test.ts` 增加/改写用例，传入合法模型营养后断言：

```typescript
expect(converted.recipe!.ingredients[0].label).toBeNull();
expect(converted.recipe!.ingredients[0].reference).toBeNull();
expect(converted.recipe!.ingredients[0].preparation!.note).toContain('AI候选');
```

另保留两个对照：精确本地目录匹配仍使用数据库参考；父级本人/包装营养不被覆盖。更新原有以“保存模型营养”为成功条件的测试，使其改为验证忽略、未知和旧记录兼容，不删除数量、来源、历史记录与精确目录优先级覆盖。

在 `dishSuggestionEntry.test.tsx` 断言候选弹窗不出现“AI每100g营养推断”和 `nutritionReason`，采用并保存后模型营养不计入本菜数值；精确本地参考仍可显示。

- [x] **Step 2: 运行定向测试并确认当前实现失败**

Run:

```powershell
npm.cmd test -- src/features/nutrition/domain/dishSuggestion.test.ts src/features/nutrition/dishSuggestionEntry.test.tsx --maxWorkers=2
```

Expected: 新的“忽略模型营养”断言在实现修改前失败。

- [x] **Step 3: 最小化前端实现**

修改 `dishSuggestion.ts`：删除新候选AI能量复核与 `estimatedPer100g` 转 `FoodLabel` 的分支；只有 `findFoodCandidates` 的精确本地目录匹配可以建立营养参考。保留食材数量候选、理由、模型标识、父级身份和历史。

修改 `DishSuggestion.tsx`：候选预览的营养只来自采用草稿中的本地目录参考；没有参考时显示“营养依据待补”，不显示模型营养与 `nutritionReason`。按钮文案保持“采用食材候选”。

- [x] **Step 4: 运行定向测试**

Run:

```powershell
npm.cmd test -- src/features/nutrition/domain/dishSuggestion.test.ts src/features/nutrition/dishSuggestionEntry.test.tsx --maxWorkers=2
```

Expected: 两个文件全部通过；新候选模型营养不进入保存或计算，旧 `FoodItem` 兼容测试仍通过。

### Task 3: 修复自然并列输入与折叠可访问性

**Files:**
- Modify: `src/features/nutrition/domain/foodParser.ts`
- Modify: `src/features/nutrition/domain/naturalFoodText.test.ts`
- Modify: `src/features/nutrition/components/FoodItemRow.tsx`
- Modify: `src/test/chooseOption.ts`
- Modify: `src/features/nutrition/quickRecipe.test.tsx`

**Interfaces:**
- Consumes: `parseFoodText(rawText)`、`.ingredient-details-toggle` 与 `chooseElementOption(trigger, value)`。
- Produces: 全部片段均有有限证据时，三项及以上顶层“和/与/及”输入整体拆分；每个折叠按钮始终控制真实存在的详情节点；测试只展开目标食物行。

- [x] **Step 1: 写入三个失败回归测试**

1. `naturalFoodText.test.ts`：`米饭和鸡蛋和红薯` 得到 `['米饭','鸡蛋','红薯']`，而 `和风沙拉` 和含未知复合菜名仍不拆。
2. `quickRecipe.test.tsx`：紧凑配料行关闭时，按钮 `aria-controls` 对应的元素存在且有 `hidden`。
3. `quickRecipe.test.tsx`：两条配料均关闭时，通过第二条隐藏详情中的下拉框调用 `chooseElementOption`，只展开第二条，第一条仍 `aria-expanded="false"`。

- [x] **Step 2: 运行测试并确认当前实现失败**

Run:

```powershell
npm.cmd test -- src/features/nutrition/domain/naturalFoodText.test.ts src/features/nutrition/quickRecipe.test.tsx --maxWorkers=2
```

Expected: 三项并列、缺失受控节点或误展开至少一个断言失败。

- [x] **Step 3: 实现最小修复**

修改 `naturalParts`：收集全部顶层连接词位置，切成所有片段；只有每个片段去除叙述前缀后都属于有限常见食品或完整“数量+食品”时才整体返回，任一未知则原句不拆。保留每个片段对应的 `rawText`。

修改 `FoodItemRow.tsx`：始终渲染带固定 `id` 的 `.food-row-details`，只用 `hidden={!showDetails}` 控制可见性，使 `aria-controls` 永远有效。

修改 `chooseOption.ts`：当触发器位于隐藏详情时，按 `hiddenRow.id` 精确寻找 `aria-controls` 相同的按钮并只点击一次；找不到按钮时抛出明确错误，不扫描整个 `fieldset`。

- [x] **Step 4: 运行定向测试**

Run:

```powershell
npm.cmd test -- src/features/nutrition/domain/naturalFoodText.test.ts src/features/nutrition/quickRecipe.test.tsx --maxWorkers=2
```

Expected: 所有新增与既有断言通过。

### Task 4: 验证整个前端集成批次

**Files:**
- Modify/Create: 当前 `git status --short -- src` 列出的41项原始集成文件。
- Modify: `src/features/nutrition/domain/dishSuggestion.test.ts`（本计划新增到提交边界）。

**Interfaces:**
- Consumes: Tasks 2–3 的修复，以及现有自然输入、包装、做法、本地参考、营养显示和轻量UI改动。
- Produces: 一个可以类型检查、构建并通过完整应用测试的集成工作区。

- [x] **Step 1: 运行13个原始直接测试和新增领域测试**

Run:

```powershell
npm.cmd test -- src/features/nutrition/domain/naturalFoodText.test.ts src/features/nutrition/domain/packageBasis.test.ts src/features/nutrition/packageFood.test.tsx src/features/nutrition/recordingStageA.test.tsx src/features/nutrition/domain/dishRequestContext.test.ts src/features/nutrition/domain/dishSuggestion.test.ts src/features/nutrition/dishSuggestionEntry.test.tsx src/features/nutrition/dishPreparationFlow.test.tsx src/features/nutrition/domain/ingredientNutritionReference.test.ts src/features/nutrition/ingredientReferenceEntry.test.tsx src/features/nutrition/dishNutritionDisplay.test.tsx src/features/nutrition/foodFlow.test.tsx src/features/nutrition/mobileEntry.test.tsx src/features/nutrition/quickRecipe.test.tsx --maxWorkers=2
```

Expected: 全部通过；实际文件数和测试数记录到CURRENT。

Actual: 初次集成为14个直接测试文件、173项测试；代码审查补充复用、包装份量、改名与原文边界后，最终16个直接测试文件、190项测试全部通过。

- [x] **Step 2: 运行完整验证**

Run:

```powershell
npm.cmd test -- --maxWorkers=2 --reporter=dot
npm.cmd run typecheck
npm.cmd run build
git diff --check -- src
```

Expected: 39个应用测试文件全部通过，类型检查和生产构建退出码0；实际测试数按修改后的结果记录，不预先假定仍为515。

Actual: 初次为39个应用测试文件、508项测试；审查修复后最终39个文件、518项测试全部通过；`typecheck`、`build` 与 `git diff --check -- src` 均退出码0。

- [x] **Step 3: 检查局域网构建与移动尺寸**

确认 `http://192.0.2.10:4173/`、当前JS、CSS和 `/api/ai-status` 返回HTTP 200。使用独立临时浏览器资料检查320×800和390×844，不读取或清理日常浏览器数据；至少覆盖普通随手记、包装录入、可乐鸡翅填写翅中个数/可乐ml/整份后显示本地营养、AI错误仍可手动。若浏览器自动化不可用，明确记录未完成并把真机操作留给用户确认，不以HTTP或jsdom冒充真机通过。

Actual: 页面、当前JS、CSS与`/api/ai-status`均返回HTTP 200；浏览器控制层未暴露当前标签页，新建in-app标签连续两次超时且独立Chrome会话不可用，因此320×800、390×844及真机点击流程仍待用户确认，未冒充通过。

### Task 5: 精确暂存并形成前端集成提交

**Files:** Task 4 的源码与测试文件；不含 `docs/`。

**Interfaces:**
- Consumes: Task 4 全部绿色验证和已知真机限制。
- Produces: 一个前端/领域集成本地提交，暂存区恢复为空。

- [x] **Step 1: 生成并核对精确路径列表**

Run:

```powershell
git status --short -- src
git diff --stat -- src
git diff --check -- src
```

Expected: 路径为原41项加 `src/features/nutrition/domain/dishSuggestion.test.ts`；没有 `server/`、`shared/` 或 `docs/`。

Actual: 初次为42项；审查修复增加`mealReuse.ts`、`mealReuse.test.ts`和`reuseFlow.test.tsx`后，最终`git status --short -- src`共45项，均位于`src/`；其中30项已跟踪修改、15项新文件，没有`server/`、`shared/`或`docs/`。

- [x] **Step 2: 精确暂存源码与测试**

使用 `git add --` 后逐项列出 Task 4 的实际路径，不使用点号、通配符或 `-A`。随后运行：

```powershell
git diff --cached --name-only
git diff --cached --stat
git diff --cached --check
git status --short
```

Expected: 暂存集合只含已验证的 `src` 文件；文档继续未暂存。

- [x] **Step 3: 创建本地集成提交**

Run:

```powershell
git commit -m "feat: integrate lightweight meal recording"
```

Expected: 提交成功，不推送。

- [x] **Step 4: 提交后复跑完整应用测试**

Run:

```powershell
npm.cmd test -- --maxWorkers=2 --reporter=dot
git show --stat --oneline --decorate HEAD
git diff --cached --name-only
```

Expected: 完整应用测试通过；最新提交只含 `src`；暂存区为空。

Actual: 本地提交为`<private-stage-commit> feat: integrate lightweight meal recording`；提交后完整应用测试39个文件、518项全部通过；`git show --stat HEAD`只包含45个`src/`文件，暂存区为空，未推送。

### Task 6: 更新交接并停在文档审查边界

**Files:**
- Modify: `docs/handoff/CURRENT.md`
- Modify: `docs/handoff/working-tree-map-2026-11-02.md`
- Create: `docs/superpowers/plans/2026-11-03-lightweight-recording-nutrition-integration.md`

**Interfaces:**
- Consumes: Tasks 1–5 的实际提交哈希、测试、构建和浏览器结果。
- Produces: 可继续审查的真实项目状态；文档仍不与业务代码混提交。

- [x] **Step 1: 记录实际结果**

使用 `apply_patch` 更新CURRENT和工作区地图：记录两个新提交、剩余文档路径、实际测试数、构建结果、真机完成或未完成状态，并明确模型营养不再进入新记录。

- [x] **Step 2: 验证文档与最终Git状态**

Run:

```powershell
git diff --check -- docs/handoff/CURRENT.md docs/handoff/working-tree-map-2026-11-02.md
git status --short
git diff --cached --name-only
```

Expected: 业务源码已提交，暂存区为空；只剩计划、验收和交接类文档等待独立 `docs:` 审查。

Actual: 三份本轮更新文档通过`git diff --check`（仅有Git提示未来会按仓库规则把LF转换为CRLF）；`git status --short`只列出9份已修改或未跟踪文档，`src/`、`server/`和`shared/`均干净；暂存区为空。

- [x] **Step 3: 停止在文档边界**

不推送、不合并、不打tag；下一任务为历史设计、验收证据和CURRENT的文档提交计划。

---

## Completion Boundary

本计划只有在以下条件同时满足时完成：

1. 服务端不再请求或返回模型营养，新前端也不采用旧响应中的模型营养。
2. 包装、本人输入、本地食材参考和确定性程序仍能显示能量及主要营养；未知保持未知。
3. 三项常见食物并列输入正确拆分，未知复合名称不被冒险拆分。
4. 折叠详情的 `aria-controls` 有真实目标，测试工具不会误展开其他食物。
5. 直接测试、完整测试、类型检查和生产构建通过；移动端实测状态被如实记录。
6. 服务端修复和前端集成分别形成可解释的本地提交，文档未混入。
7. 没有读取密钥、调用真实模型、清理数据、部署、推送、合并、打tag或改写历史。
