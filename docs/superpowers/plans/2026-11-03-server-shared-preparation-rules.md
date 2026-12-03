# 服务端与共享做法规则提交 Implementation Plan

> 公开前技术阶段记录（已脱敏）。其中旧PR编号、旧SHA和机器操作属于私有开发阶段，不对应本公开仓库历史，也不是当前待执行任务；当前入口见仓库README与CURRENT。

> 状态：2026-11-03计划及2026-11-04执行结果的历史快照（2026-11-04标记）。保留当时范围、步骤、验证数字和执行结果，不代表当前工作区；下文指令不是新任务。当前产品边界见[AI边界](../../architecture/ai-boundaries.md)，Git状态见[CURRENT](../../handoff/CURRENT.md)及`git log`/`git status`；新AI候选不生成、保存或计算模型营养。

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在不改写现有业务实现的前提下，把已经完成的服务端做法澄清、本人事实边界和候选门禁整理为一个可独立验证的本地提交。

**Architecture:** `shared/dishInputFacts.mjs` 作为输入数量事实的唯一有限规则，`server/dishInputFacts.mjs` 保留兼容导出；`shared/dishPreparation.mjs` 提供浏览器与服务端共用的做法事实和澄清策略，`server/dishProviderResult.mjs` 在提供商结果进入应用契约前执行排除项、做法冲突和错菜门禁。本计划只整理这条服务端/共享边界，不暂存依赖这些共享模块的前端改动。

**Tech Stack:** Node.js 24、ES modules、Node test runner、Git、PowerShell；不新增依赖。

## Global Constraints

- 固定分支为 `implementation/phase-1`，固定仓库为 `<repo-root>`。
- 只允许暂存本计划列出的 10 个 `server/` 与 `shared/` 文件，使用 `git add -- <明确路径>`。
- 现有实现早于本整理计划；本轮不伪造新的红绿测试历史。若验证失败，先按系统化调试定位，再决定是否需要修改计划或代码。
- 不暂存前端、样式、验收文档、当前交接或其他工作区改动。
- 不读取或输出 `.env` 与密钥，不调用真实模型，不改动或清理真实餐食。
- 不执行 merge、push、tag、reset、clean、checkout 覆盖、rebase 或 force push。
- 不为拆分提交进行批量格式化、换行转换或无关重构。

---

### Task 1: 锁定候选提交边界

**Files:**
- Modify: `server/dishAi.mjs`
- Modify: `server/dishIdentity.node-test.mjs`
- Modify: `server/dishInputFacts.mjs`
- Modify: `server/dishProviderResult.mjs`
- Modify: `server/dishReliability.node-test.mjs`
- Create: `server/dishPreparation.node-test.mjs`
- Create: `shared/dishInputFacts.d.mts`
- Create: `shared/dishInputFacts.mjs`
- Create: `shared/dishPreparation.d.mts`
- Create: `shared/dishPreparation.mjs`

**Interfaces:**
- Consumes: `parseAiDishSuggestion`、`DishIdentityError`、现有 `suggestDish` 提供商边界。
- Produces: `reconcileInputFacts(suggestion, text)`、`dishPreparationFacts(text)`、`dishPreparationPolicy(text)`、`affirmativePreparationText(text)`、`uncertainFishSuggestion(text)`。

- [x] **Step 1: 核对 10 个候选文件状态**

Run:

```powershell
git status --short -- server/dishAi.mjs server/dishIdentity.node-test.mjs server/dishInputFacts.mjs server/dishProviderResult.mjs server/dishReliability.node-test.mjs server/dishPreparation.node-test.mjs shared/dishInputFacts.d.mts shared/dishInputFacts.mjs shared/dishPreparation.d.mts shared/dishPreparation.mjs
```

Expected: 5 个已修改 `server` 文件、1 个新增服务端测试、4 个新增 `shared` 文件；没有其他路径。

- [x] **Step 2: 核对导入关系没有穿透到其他未提交服务端文件**

Run:

```powershell
rg -n "dishInputFacts|dishPreparation" server shared src --glob '!dist/**'
```

Expected: 服务端只从本批文件导入；前端 `DishSuggestion.tsx` 消费共享策略但保持未暂存，基线前端不会因为新增共享文件而改变行为。

- [x] **Step 3: 核对敏感和生成文件仍被忽略**

Run:

```powershell
git check-ignore .env dist
git ls-files .env dist
```

Expected: `.env` 与 `dist` 被忽略，跟踪列表为空；不读取其内容。

### Task 2: 验证现有服务端实现

**Files:**
- Test: `server/dishPreparation.node-test.mjs`
- Test: `server/*.node-test.mjs`

**Interfaces:**
- Consumes: Task 1 锁定的共享规则和服务端门禁。
- Produces: 候选提交可以独立通过服务端测试的证据。

- [x] **Step 1: 单独运行新增做法规则测试**

Run:

```powershell
node --test --test-concurrency=1 server/dishPreparation.node-test.mjs
```

Expected: 做法澄清、明确排除项、清蒸冲突、未知做法和本人数量事实全部通过；测试只使用合成 provider response，不调用真实模型。

- [x] **Step 2: 运行完整服务端测试**

Run:

```powershell
npm.cmd run test:server
```

Expected: 全部服务端测试通过且退出码为 0；实际测试数记录到当前交接，不预先写死。

- [x] **Step 3: 检查候选差异格式**

Run:

```powershell
git diff --check -- server/dishAi.mjs server/dishIdentity.node-test.mjs server/dishInputFacts.mjs server/dishProviderResult.mjs server/dishReliability.node-test.mjs server/dishPreparation.node-test.mjs shared/dishInputFacts.d.mts shared/dishInputFacts.mjs shared/dishPreparation.d.mts shared/dishPreparation.mjs
```

Expected: 退出码为 0；既有 LF/CRLF 提示可以记录，但不触发批量换行修改。

### Task 3: 精确暂存并审查候选提交

**Files:** Task 1 的同一组 10 个文件。

**Interfaces:**
- Consumes: Task 2 的绿色服务端验证。
- Produces: 只含服务端与共享规则的暂存区。

- [x] **Step 1: 逐路径暂存**

Run:

```powershell
git add -- server/dishAi.mjs server/dishIdentity.node-test.mjs server/dishInputFacts.mjs server/dishProviderResult.mjs server/dishReliability.node-test.mjs server/dishPreparation.node-test.mjs shared/dishInputFacts.d.mts shared/dishInputFacts.mjs shared/dishPreparation.d.mts shared/dishPreparation.mjs
```

- [x] **Step 2: 核对暂存路径恰好为 10 个**

Run:

```powershell
git diff --cached --name-only
git diff --cached --stat
git diff --cached --check
```

Expected: 路径集合与 Task 1 完全一致，数量为 10，格式检查退出码为 0。

- [x] **Step 3: 核对未暂存业务改动仍被保留**

Run:

```powershell
git status --short
```

Expected: 前端、样式、验收文档和 `docs/handoff/CURRENT.md` 仍是未暂存状态；没有路径被删除或清理。

### Task 4: 形成并复核本地业务提交

**Files:** Task 1 的同一组 10 个文件。

**Interfaces:**
- Consumes: Task 3 已审查的暂存区。
- Produces: 一个可独立回看和回退的本地业务提交。

- [x] **Step 1: 创建本地提交**

Run:

```powershell
git commit -m "feat: share dish preparation safeguards"
```

Expected: 提交成功；不推送远端。

- [x] **Step 2: 核对提交内容**

Run:

```powershell
git show --stat --oneline --decorate HEAD
git show --format= --name-only HEAD
git diff --cached --name-only
```

Expected: 最新提交只含 10 个候选文件，暂存区为空。

- [x] **Step 3: 在提交后重新运行完整服务端测试**

Run:

```powershell
npm.cmd run test:server
```

Expected: 全部服务端测试再次通过且退出码为 0。

### Task 5: 更新可追溯交接，不混入业务提交

**Files:**
- Modify: `docs/handoff/CURRENT.md`
- Create: `docs/superpowers/plans/2026-11-03-server-shared-preparation-rules.md`

**Interfaces:**
- Consumes: Task 4 的实际提交哈希和测试结果。
- Produces: 下一轮可以确认的当前状态；不把整个前端集成描述为已提交。

- [x] **Step 1: 写入实际提交和验证事实**

使用 `apply_patch` 更新 `docs/handoff/CURRENT.md`：记录本批提交哈希、实际测试数、仍未提交的前端/领域/文档改动，以及下一批为“轻量记录与菜品营养集成”。不得把 `v0.2.0-alpha.1` 写成已发布。

- [x] **Step 2: 验证文档差异**

Run:

```powershell
git diff --check -- docs/handoff/CURRENT.md docs/superpowers/plans/2026-11-03-server-shared-preparation-rules.md
```

Expected: 退出码为 0。

- [x] **Step 3: 暂停在文档审查边界**

本计划文件与 CURRENT 保持未暂存，和其余历史验收文档一起进入后续 `docs:` 提交审查；本任务不推送、不合并、不打标签。

---

## Completion Boundary

本计划只有在以下条件同时满足时完成：

1. 10 个服务端/共享文件形成一个且仅一个本地业务提交。
2. 新增做法测试与完整服务端测试在提交前后都通过。
3. 提交不包含前端、样式、验收文档、交接或敏感文件。
4. 原有其他业务改动完整保留，暂存区为空。
5. CURRENT 记录真实提交与限制，但文档尚未与业务代码混提交。
6. 没有 merge、push、tag、部署、真实模型调用、数据清理或历史改写。
