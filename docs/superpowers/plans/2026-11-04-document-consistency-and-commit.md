# 文档一致性与独立提交 Implementation Plan

> 公开前技术阶段记录（已脱敏）。其中旧PR编号、旧SHA和机器操作属于私有开发阶段，不对应本公开仓库历史，也不是当前待执行任务；当前入口见仓库README与CURRENT。

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 让当前权威文档准确反映`<private-stage-commit>`后的产品边界，把历史设计、计划和验收证据标成历史快照，并形成一个不含业务源码的独立`docs:`本地提交。

**Architecture:** 当前入口只描述现状：AI拆菜提供食材、本人原文明示数量、单位、做法和澄清候选，营养来自本地参考、包装、本人手动值和确定性计算。历史文档不删除、不伪造旧测试数，只在顶部标明日期、快照性质和被当前规则取代的内容；Git提交使用精确路径并保持业务源码不变。

**Tech Stack:** Markdown、Git、PowerShell；不新增依赖，不改产品代码。

## Global Constraints

- 固定仓库为`<repo-root>`，固定分支为`implementation/phase-1`，业务基线提交为`<private-stage-commit>`。
- 不读取或输出密钥，不清理、迁移或覆盖真实餐食与身体数据，不启动收费或部署服务。
- 不修改`src/`、`server/*.mjs`、`shared/`、`package.json`或锁文件；`server/README.md`属于文档，可以修改。
- 不把私人`<private-notes>`内容、私有QA路径中的文件或真实餐食写入仓库。
- 不改写历史提交，不执行push、merge、tag、rebase、reset、clean、checkout覆盖或force push。
- 历史验收中的旧测试数、旧资产名和当时工作区状态作为带日期证据保留；不得把它们冒充当前状态。
- 当前事实以`docs/handoff/CURRENT.md`、`docs/architecture/ai-boundaries.md`、`docs/product/roadmap.md`和实际Git状态为准。
- 文档提交前必须确认暂存区只含本计划列出的文档路径。

---

### Task 1: 对齐当前规则、标记历史快照并提交文档

**Files:**
- Modify: `README.md`
- Modify: `CHANGELOG.md`
- Modify: `server/README.md`
- Modify: `docs/index.md`
- Modify: `docs/product/roadmap.md`
- Modify: `docs/architecture/ai-boundaries.md`
- Modify: `docs/food-model.md`
- Modify: `docs/ai-nutrition-quality.md`
- Modify: `docs/handoff/CURRENT.md`
- Modify: `docs/handoff/working-tree-map-2026-11-02.md`
- Create/Review: `docs/dish-nutrition-checks.md`
- Create/Review: `docs/lightweight-dish-checks.md`
- Create/Review: `docs/recording-stage-a-checks.md`
- Create/Review: `docs/superpowers/plans/2026-10-30-lightweight-dish.md`
- Create/Review: `docs/superpowers/plans/2026-10-30-recording-stage-a.md`
- Create/Review: `docs/superpowers/plans/2026-11-03-lightweight-recording-nutrition-integration.md`
- Create/Review: `docs/superpowers/plans/2026-11-03-server-shared-preparation-rules.md`
- Create/Review: `docs/superpowers/specs/2026-10-30-lightweight-dish-design.md`
- Create: `docs/superpowers/plans/2026-11-04-document-consistency-and-commit.md`

**Interfaces:**
- Consumes: `<private-stage-commit>`后的真实代码边界、518/518应用测试、60/60服务端测试、类型检查与生产构建结果，以及未完成的真机验收事实。
- Produces: 当前规则内部一致、历史材料可追溯、只含文档的本地提交；工作区与暂存区恢复为空。

- [x] **Step 1: 修正当前权威入口**

更新README、CHANGELOG、服务说明、文档导航、路线图、AI边界和食物模型：明确新AI候选不生成、保存或计算模型营养；共享契约只为旧响应/旧记录保留兼容；知识库匹配不到时保持未知。把`ai-nutrition-quality.md`标为已停用的历史规则，并从“当前权威文档”移到历史证据入口。路线图把“57项尚未提交”改成三笔业务提交已经完成，保留真机、文档、远端和版本发布尚未完成。

- [x] **Step 2: 标记历史计划与验收证据**

在三份验收、两份2026-10-30计划、一份设计规范和两份2026-11-03计划顶部加入简短状态说明：保留当时证据；当前产品边界和Git状态以CURRENT/AI边界为准。只修正会误导当前读者的无日期结论，例如“模型营养可直接进入新记录”；不要改写当时的测试数、截图、模拟数据或执行结果。

- [x] **Step 3: 更新交接和工作区地图**

把剩余文档数量写成实际的10份原有文档，加上本计划和权威文档修订后形成同一文档批次；移除会在提交后立即失真的“当前HEAD为<private-stage-commit>”，改为“最新业务提交为<private-stage-commit>，当前HEAD以git log为准”。下一步只保留真机确认、远端安全核对和alpha发布条件，不再把本批文档写成尚未开始。

- [x] **Step 4: 运行一致性与格式检查**

Run:

```powershell
rg -n "模型营养推断存入|估算营养必须|营养及理由为原料|57项.*尚未|当前HEAD：`<private-stage-commit>`|B/C尚未实施" README.md CHANGELOG.md server/README.md docs/index.md docs/product/roadmap.md docs/architecture/ai-boundaries.md docs/food-model.md docs/ai-nutrition-quality.md docs/handoff/CURRENT.md docs/handoff/working-tree-map-2026-11-02.md docs/dish-nutrition-checks.md docs/lightweight-dish-checks.md docs/recording-stage-a-checks.md
git diff --check -- README.md CHANGELOG.md server/README.md docs
git status --short
```

Expected: 当前入口没有把模型营养写成新记录来源，没有把57项业务代码写成仍未提交；历史命中必须位于清楚标注的日期快照中；格式检查退出码0；状态不含业务源码。

- [x] **Step 5: 精确暂存并核对文档集合**

使用`git add --`逐项列出本任务19个路径，不使用`.`、通配符或`-A`。随后运行：

```powershell
git diff --cached --name-only
git diff --cached --stat
git diff --cached --check
git status --short
```

Expected: 暂存区恰好19个文档路径；不含`src/`、业务`server/*.mjs`、`shared/`、密钥、生成文件或私人目录。

- [x] **Step 6: 创建并复核本地文档提交**

Run:

```powershell
git commit -m "docs: align current product boundaries"
git show --stat --oneline --decorate HEAD
git diff --cached --name-only
git status --short
```

Expected: 提交只含19个文档文件；暂存区和工作区为空；不推送、不合并、不打tag。

---

## Completion Boundary

### 2026-11-04实际结果与复核入口

- 8份权威文档已统一新AI候选不生成、保存或计算模型营养，旧契约仅兼容；营养来自本地参考、包装、本人手动值和确定性程序，未匹配保持未知。
- 8份历史设计、计划与验收已标记日期快照；旧测试数、资产名、模拟数据与当时工作区结果保留，AI营养复核规则已停用并转入历史入口。
- 原待处理文档实际10份，加8份权威文档修订及本计划，共19个文档路径。CURRENT与工作区地图记录最新业务提交为`<private-stage-commit>`，当前HEAD以`git log`为准。
- 一致性搜索仅在已标日期快照中命中旧B/C范围结论；工作区与缓存格式、19路径集合均按上列命令核对。独立提交使用`docs: align current product boundaries`，提交哈希与提交后干净状态的完整命令证据记录在本次任务报告；使用`git show --stat HEAD`及`git status --short`复核。
- 六步勾选随本次文档提交一同交付，不表示真机320/390操作、远端推送、合并、tag或`v0.2.0-alpha.1`发布完成；这些仍在交接的下一步与发布条件中。

1. 当前权威文档一致说明“AI识别候选、知识/标签/本人输入提供营养、程序确定性计算”。
2. 历史材料保留原证据并明确不是当前规则或当前Git状态。
3. 最新业务提交仍为`<private-stage-commit>`，文档提交不包含产品代码。
4. 真机320/390触控流程仍如实标记未完成，`v0.2.0-alpha.1`仍未发布。
5. 文档格式、暂存集合、最终提交和干净工作区均有命令证据。
6. 没有密钥读取、真实数据变更、部署、收费、推送、合并、tag或历史改写。
