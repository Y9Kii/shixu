# GitHub安全整合 Implementation Plan

> 公开前技术阶段记录（已脱敏）。其中旧PR编号、旧SHA和机器操作属于私有开发阶段，不对应本公开仓库历史，也不是当前待执行任务；当前入口见仓库README与CURRENT。

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在不改写现有`implementation/phase-1`历史、不force push的前提下，从GitHub最新`main`创建具有共同祖先的集成分支，重放本地成果、验证树与测试，再由用户明确决定是否推送和创建PR。

**Architecture:** 远端`main`与本地`<private-stage-commit>`提交历史不同，但2026-11-05只读核对时两者树哈希均为`e3a6e92c0ee682be54e8adadacddd5f64d1b3432`。因此保留当前本地分支作为原始历史，在独立worktree中从最新`origin/main`建立新分支，按拓扑顺序cherry-pick本地基线后的提交；以最终树完全一致和全量验证证明没有丢内容。任何远端变化、冲突、树差异或测试失败都停止，不通过force解决。

**Tech Stack:** Git、GitHub、PowerShell、Node.js 24、npm；不修改产品实现。

## Global Constraints

- 固定仓库为`<repo-root>`；源分支为`implementation/phase-1`，保留不动。
- 2026-11-05已确认GitHub仓库`<private-archive>`为private，默认且唯一分支为`main`；当时指针为`<private-stage-commit>`，树为`e3a6e92c0ee682be54e8adadacddd5f64d1b3432`。
- Git CLI当时连接`github.com:443`超时；GitHub连接器可读。执行时必须重新核对，不能把旧指针当作仍然有效。
- 不读取或输出密钥，不操作真实餐食/身体数据，不部署、不收费、不更新仓库设置或分支保护。
- 不执行force push、rebase现有分支、reset、clean、checkout覆盖、filter-branch或改写已有提交。
- 不删除源分支和本地工作区；整合只能发生在新worktree和新分支`integration/phase-1-github`。
- 不把仓库外`<private-notes>`、`.env`、`dist`、`.qa`或`.superpowers`内容纳入提交；项目本地worktree固定放在已被Git忽略的`.worktrees/`。
- 推送和创建PR是外部写操作，必须在本地重放与验证完成后再次取得用户明确确认；本计划编写和本地准备不构成推送授权。

---

### Task 1: 重新核对远端与源分支边界

**Files:** 无文件修改。

**Interfaces:**
- Consumes: 本地`implementation/phase-1`、远端`<private-archive>/main`。
- Produces: 锁定的`sourceHead`、`sourceTree`、`remoteMainHead`、`remoteMainTree`和按顺序重放的提交列表。

- [ ] **Step 1: 核对本地源分支干净且线性**

Run:

```powershell
git switch implementation/phase-1
git status --porcelain
git rev-list --merges <private-stage-commit>..implementation/phase-1
$sourceHead = git rev-parse implementation/phase-1
$sourceTree = git show -s --format=%T $sourceHead
$replayCommits = @(git rev-list --reverse <private-stage-commit>..$sourceHead)
$replayCommits | ForEach-Object { git show -s --format='%H %s' $_ }
```

Expected: 工作区无输出、范围内没有merge提交、提交列表非空且最后一项等于`sourceHead`。若工作区不干净或出现merge，停止并重新评估，不隐藏或丢弃改动。

- [ ] **Step 2: 重新获取远端main**

网络恢复后运行：

```powershell
git fetch --no-tags origin main:refs/remotes/origin/main
$remoteMainHead = git rev-parse refs/remotes/origin/main
$remoteMainTree = git show -s --format=%T $remoteMainHead
git show -s --format='%H %T %s' $remoteMainHead
```

同时用GitHub只读接口核对仓库仍为private、默认分支仍为`main`、远端指针与`remoteMainHead`一致。若CLI仍只有网络超时，停止；不把连接失败解释成认证失败，也不通过GitHub写接口绕过本地整合验证。

- [ ] **Step 3: 验证共同内容基线**

Run:

```powershell
$localBaseTree = git show -s --format=%T <private-stage-commit>
if ($remoteMainTree -ne $localBaseTree) { throw "Remote main changed from the verified baseline; inspect before integration." }
git diff --exit-code <private-stage-commit> refs/remotes/origin/main -- .
```

Expected: 两个树哈希完全相同且diff退出0。若远端内容变化，停止并生成新的逐文件比较；不继续cherry-pick，不覆盖远端。

### Task 2: 在独立worktree重放本地提交

**Files:** 不直接编辑产品文件；使用根目录`.gitignore`已忽略的`.worktrees/`承载隔离检出，只在新分支生成等价提交历史。

**Interfaces:**
- Consumes: Task 1锁定的`sourceHead`、`sourceTree`、`remoteMainHead`和`replayCommits`。
- Produces: 基于远端`main`的本地分支`integration/phase-1-github`，其最终文件树与源分支完全相同。

- [ ] **Step 1: 创建隔离worktree**

执行时先使用`using-git-worktrees`技能。优先使用平台原生worktree工具；若没有原生工具，再使用以下Git回退。先确认本地与远端均不存在同名分支、`.worktrees`已被忽略，再从锁定的远端提交建立：

```powershell
git show-ref --verify --quiet refs/heads/integration/phase-1-github
if ($LASTEXITCODE -eq 0) { throw 'Local integration branch already exists; inspect it instead of overwriting.' }
git ls-remote --exit-code --heads origin integration/phase-1-github
if ($LASTEXITCODE -eq 0) { throw 'Remote integration branch already exists; inspect it instead of overwriting.' }
if ($LASTEXITCODE -ne 2) { throw 'Remote branch check failed; do not create a worktree.' }
git check-ignore --quiet --no-index -- '.worktrees/probe'
if ($LASTEXITCODE -ne 0) { throw '.worktrees must be ignored before creation.' }
git worktree add '.worktrees/integration-phase-1-github' -b 'integration/phase-1-github' $remoteMainHead
```

Expected: 本地与远端均没有同名分支；新worktree HEAD精确等于锁定的`remoteMainHead`。若平台原生工具使用其他受管位置，记录实际路径，不要同时再建手工worktree。

- [ ] **Step 2: 按源分支顺序重放提交**

在新worktree中使用Task 1已打印并人工核对的`replayCommits`数组：

```powershell
git cherry-pick -- $replayCommits
```

Expected: 每个提交顺序应用且无冲突。任何冲突立即停止，保留现场并报告具体提交和文件；不使用`--ours`、`--theirs`批量吞并，不跳过提交。

- [ ] **Step 3: 验证最终文件树完全一致**

Run:

```powershell
$integrationHead = git rev-parse HEAD
$integrationTree = git show -s --format=%T $integrationHead
if ($integrationTree -ne $sourceTree) { throw "Replayed tree differs from source branch." }
git diff --exit-code $sourceHead $integrationHead -- .
git status --porcelain
```

Expected: 树哈希精确相同、diff和status均无输出。若不一致，停止，不推送。

### Task 3: 验证可复现分支

**Files:** 无文件修改。

**Interfaces:**
- Consumes: Task 2的集成worktree。
- Produces: 推送前的完整测试、构建和敏感边界证据。

- [ ] **Step 1: 安装锁定依赖并运行完整验证**

Run:

```powershell
npm.cmd ci
npm.cmd test -- --maxWorkers=2 --reporter=dot
npm.cmd run test:server
npm.cmd run typecheck
npm.cmd run build
git diff --check $remoteMainHead HEAD
```

Expected: 应用523项和服务端62项或届时更高的实际数全部通过；typecheck、build和diff检查退出0。不得因为重放后文件树相同而跳过本worktree验证。

- [ ] **Step 2: 检查提交和敏感文件边界**

Run:

```powershell
git log --oneline --reverse $remoteMainHead..HEAD
git diff --name-only $remoteMainHead..HEAD
git ls-files .env dist .qa .superpowers
git status --porcelain
```

Expected: 提交数量与`replayCommits`一致；文件列表只属于产品仓库；敏感/生成/私有路径跟踪列表和工作区状态均为空。

- [ ] **Step 3: 停止在外部写操作确认点**

报告远端基线、集成HEAD、树哈希、提交数、测试数和任何限制。此处必须停止并询问用户是否允许推送`integration/phase-1-github`并创建面向`main`的PR。

### Task 4: 用户明确授权后推送并创建PR

**Files:** GitHub远端新分支和PR；不修改`main`。

**Interfaces:**
- Consumes: Task 3的绿色验证与用户本轮明确推送授权。
- Produces: 新远端分支和一个以`main`为base的PR。

- [ ] **Step 1: 最后复核远端main未移动**

Run:

```powershell
git fetch --no-tags origin main:refs/remotes/origin/main
if ((git rev-parse refs/remotes/origin/main) -ne $remoteMainHead) { throw "Remote main moved; re-run integration verification." }
```

Expected: 远端指针仍等于Task 1锁定值。若移动，停止并从Task 1重新开始，不force。

- [ ] **Step 2: 普通推送新分支**

仅在用户明确授权后运行：

```powershell
git push -u origin integration/phase-1-github
```

Expected: 新分支创建成功。禁止`--force`或`--force-with-lease`；如果远端同名分支已存在，停止并核对，不覆盖。

- [ ] **Step 3: 创建PR并记录结果**

创建`integration/phase-1-github`到`main`的PR，正文列出轻量记餐、AI食材候选边界、本地营养、包装录入、测试证据、真机未完成限制和无数据迁移。创建后只读核对PR差异、检查状态与目标分支；不自动合并。

---

## Completion Boundary

1. 原`implementation/phase-1`分支和提交保持不变。
2. 集成分支从执行时最新且已锁定的远端`main`建立，具有共同祖先。
3. 重放后文件树与源分支精确相同，全量测试、类型检查和构建通过。
4. 没有敏感、生成、私有或真实餐食文件进入Git。
5. 推送前取得用户明确授权；只新建远端分支和PR，不修改或force更新`main`。
6. 真机验收、PR合并、版本更新和tag仍是后续独立决策，不冒充完成。
