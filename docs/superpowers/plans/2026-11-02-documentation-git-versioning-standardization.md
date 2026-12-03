# 食序文档、Git 与版本规划渐进式标准化 Implementation Plan

> 公开前技术阶段记录（已脱敏）。其中旧PR编号、旧SHA和机器操作属于私有开发阶段，不对应本公开仓库历史，也不是当前待执行任务；当前入口见仓库README与CURRENT。

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在不覆盖现有 57 项业务改动的前提下，建立食序的权威文档、Git 规则、版本路线和可追溯的本地改动地图。

**Architecture:** 先保存标准化前基线，再逐层建立产品、架构、评估、Git 和版本的权威文档，最后收敛 README、CURRENT 和旧入口。现有业务改动只做只读分类，不在本计划中重写、格式化或提交；每个标准化任务只暂存明确列出的文档文件并独立提交。

**Tech Stack:** Markdown、Git、PowerShell、现有 React/TypeScript/Vite/Node 项目；不新增运行时或开发依赖。

## Global Constraints

- 适用仓库固定为 `<repo-root>`。
- 标准化开始前的业务工作区基线为 57 项已修改或新增文件，暂存区为 0，分支为 `implementation/phase-1`，HEAD 为 `<private-stage-commit>`。
- 不重命名仓库、项目目录、包名或源码目录。
- 不移动或删除现有历史文档；首轮只建立索引并标注状态。
- 不引入 Prettier、ESLint 或其他依赖，不批量格式化源码。
- 不修改、迁移或清理真实餐食与身体数据。
- 不读取、输出或提交密钥、令牌和 `.env` 内容。
- 不开通收费、部署服务，不创建公网发布。
- 不 force push、reset 或覆盖远端历史；远端历史未核对前不推送。
- 所有 Git 作者身份只配置到当前仓库，不修改全局 Git 配置，不推测用户邮箱。
- 提交时只使用 `git add -- <明确文件>`，禁止 `git add .`、`git add -A` 和通配暂存。
- `package.json` 保持 `0.1.0`；本计划不创建 tag，不把 `v0.2.0-alpha.1` 写成已发布。
- 仓库核心文件名保持简短英文，文档标题、导航和正文使用中文。

---

## File Map

### 本计划创建

- `docs/handoff/2026-11-02-pre-standardization.md`：标准化前的只读基线和保护边界。
- `docs/product/vision.md`：产品定位、用户问题、原则、非目标与成功指标。
- `docs/product/roadmap.md`：按版本完成条件组织的当前路线。
- `docs/architecture/overview.md`：当前系统、数据流、存储和服务边界。
- `docs/architecture/ai-boundaries.md`：AI、知识库、确定性计算和用户确认的职责边界。
- `docs/decisions/ADR-0001-product-and-portfolio-positioning.md`：产品与作品集定位决策。
- `docs/evaluation/README.md`：产品、AI、计算、OCR、性能与发布评估口径。
- `docs/standards/git-and-releases.md`：Git、提交、分支、版本、发布和远端分歧规则。
- `docs/index.md`：全部文档的权威性地图。
- `docs/handoff/CURRENT.md`：两页以内的当前事实快照。
- `docs/handoff/working-tree-map-2026-11-02.md`：原 57 项业务改动的分类和后续验证地图。
- `docs/handoff/2026-11-02-standardization-verification.md`：本计划的最终核验结果。
- `CHANGELOG.md`：未发布变化和历史未标记基线。

### 本计划修改

- `README.md`：删除易过期的测试计数和阶段流水账，改为稳定项目入口。
- `docs/roadmap.md`：增加历史状态横幅，指向 `docs/product/roadmap.md`。
- `docs/design.md`：增加历史状态横幅，指向 `docs/product/vision.md` 和架构文档。
- `docs/extension-and-release.md`：增加历史状态横幅，指向 Git 与发布规范。
- `<private-project-notes>/fitness-tracker-project.md`：私人总入口指向仓库权威文档。
- `<private-project-notes>/fitness-tracker-next-chat-2026-10-29.md`：追加一次标准化交接，不继续承担未来流水账。
- `<private-project-notes>/fitness-tracker-next-chat-prompt.md`：下一聊天先读 `docs/handoff/CURRENT.md` 和私人项目入口。

### 本计划只读取

- `package.json`、`.gitignore`、`server/README.md`。
- `src/`、`server/`、`shared/` 下全部现有业务修改。
- 现有 `docs/*-checks.md`、`docs/superpowers/plans/`、`docs/superpowers/specs/`。

---

### Task 1: 保存基线并建立可提交的标准化入口

**Files:**
- Create: `docs/handoff/2026-11-02-pre-standardization.md`
- Include in commit: `docs/superpowers/specs/2026-11-02-documentation-git-versioning-standardization-design.md`
- Include in commit: `docs/superpowers/plans/2026-11-02-documentation-git-versioning-standardization.md`

**Interfaces:**
- Consumes: 当前分支、HEAD、`git status --porcelain=v1`、`.gitignore` 和仓库级 Git 配置。
- Produces: 后续任务可以引用的不可歧义基线，以及完成本计划所需的仓库级作者身份。

- [ ] **Step 1: 重新确认工作区没有被并行改动**

Run:

```powershell
git branch --show-current
git rev-parse --short HEAD
git diff --cached --name-only
$all = git status --porcelain=v1
$all.Count
$all
```

Expected:

- branch 输出 `implementation/phase-1`；
- HEAD 输出 `<private-stage-commit>`；
- 暂存列表为空；
- 总数为 59：原 57 项业务改动，加本次已批准的设计稿和实施计划。

如果数量或文件集合不一致，停止执行并先说明新增差异，不使用 reset 恢复。

- [ ] **Step 2: 核对仓库级作者身份，缺失时暂停向用户索取**

Run:

```powershell
git config --local --get user.name
git config --local --get user.email
```

Expected: 两条命令都输出用户明确确认的值。任一为空时停止并先取得用户回复；确认后在交互式 PowerShell 中执行：

```powershell
$confirmedName = Read-Host '请输入刚才确认的 Git 提交者名称'
$confirmedEmail = Read-Host '请输入刚才确认的邮箱或 GitHub 隐私邮箱'
if ([string]::IsNullOrWhiteSpace($confirmedName) -or [string]::IsNullOrWhiteSpace($confirmedEmail)) {
  throw 'Git 提交者名称和邮箱不能为空'
}
git config --local user.name $confirmedName
git config --local user.email $confirmedEmail
git config --local --get user.name
git config --local --get user.email
```

最后两条输出必须与用户刚才确认的值一致。不读取或要求访问令牌。

- [ ] **Step 3: 检查私人和运行文件仍被排除**

Run:

```powershell
git check-ignore -v .env .env.local .qa
$trackedPrivate = git ls-files | Where-Object {
  (($_ -match '(^|/)\.env($|\.)') -and ($_ -notmatch '(^|/)\.env\.example$')) -or
  ($_ -match '(^|/)\.qa/') -or
  ($_ -match '<private-notes>')
}
$trackedPrivate
```

Expected: 第一条显示 `.gitignore` 规则；`$trackedPrivate` 没有输出。被允许跟踪的空模板 `.env.example` 不属于敏感文件。不要打开 `.env`。

- [ ] **Step 4: 写入标准化前基线**

Create `docs/handoff/2026-11-02-pre-standardization.md` with these sections and actual command evidence:

```markdown
# 标准化前工作区基线

状态：验收证据
日期：2026-11-02（Asia/Shanghai）

## Git 基线
## 原 57 项业务改动
### 已修改文件
### 未跟踪文件
## 本次标准化新增文件
## 敏感和私人资料边界
## 恢复与禁止操作
```

“原 57 项业务改动”必须逐行记录 Task 1 Step 1 中除设计稿和计划外的实际路径。“恢复与禁止操作”写明不得 reset、clean、checkout 覆盖、force push；该文件不是代码备份，真正保护依赖后续逻辑提交。

- [ ] **Step 5: 检查新文档格式和差异**

Run:

```powershell
rg -n '待补内容|尚未决定|占位符' docs/handoff/2026-11-02-pre-standardization.md docs/superpowers/specs/2026-11-02-documentation-git-versioning-standardization-design.md
git diff --check -- docs/handoff/2026-11-02-pre-standardization.md docs/superpowers/specs/2026-11-02-documentation-git-versioning-standardization-design.md
```

Expected: 两条命令都没有错误输出。

- [ ] **Step 6: 只暂存本任务三个文件并核对**

```powershell
git add -- docs/handoff/2026-11-02-pre-standardization.md docs/superpowers/specs/2026-11-02-documentation-git-versioning-standardization-design.md docs/superpowers/plans/2026-11-02-documentation-git-versioning-standardization.md
git diff --cached --name-only
```

Expected: 只输出上述三个路径。

- [ ] **Step 7: 提交基线和规范设计**

```powershell
git commit -m "docs: define documentation and release standardization"
git status --short
```

Expected: 提交成功；原 57 项业务改动仍全部存在且未暂存。

---

### Task 2: 建立产品愿景与定位决策

**Files:**
- Create: `docs/product/vision.md`
- Create: `docs/decisions/ADR-0001-product-and-portfolio-positioning.md`

**Interfaces:**
- Consumes: 已批准的最高层原则、现有 `README.md`、`docs/design.md` 和私人产品方向文档中的已确认决策。
- Produces: roadmap、README、架构和评估文档共同引用的产品原则与决策编号 ADR-0001。

- [ ] **Step 1: 创建产品愿景**

Create `docs/product/vision.md` with exactly these top-level sections:

```markdown
# 食序产品愿景

状态：当前
更新日期：2026-11-02（Asia/Shanghai）

## 一句话定位
## 目标用户与核心场景
## 用户问题
## 产品原则
## 差异化假设
## 当前非目标
## 成功指标
## 事实、规则、假设与未知
```

Required content:

- 一句话定位：面向普通人的轻量、可信记餐工具。
- 最高层原则原文：以用户价值为决策主线，以 AI 应用为技术亮点，以产品型全栈能力保证完整交付。
- 三个核心场景：随手记录一顿饭、拍/录外卖或餐食、记录有包装食品；照片能力明确写成后续能力，不冒充已实现。
- 差异化写成待验证假设：尽量少填、渐进式精度、来源与不确定性透明、无需重复录入。
- 非目标包含医疗诊断、全自动精确估算、强制填写完整营养、社交与付费扩张。
- 成功指标定义为记录完成时间、完成率、修正率、未知率、保存失败率和移动端可用性；不填写虚构结果。
- 末节分别定义“用户事实、产品规则、AI 假设、未知”的写法。

- [ ] **Step 2: 创建 ADR-0001**

Create `docs/decisions/ADR-0001-product-and-portfolio-positioning.md`:

```markdown
# ADR-0001：产品与作品集定位

状态：已采纳
日期：2026-11-02

## 背景
## 决策
## 选择理由
## 被否决的替代方案
## 后果
## 复审条件
```

Decision must state:

> 食序以用户价值为决策主线，以 AI 应用为技术亮点，以产品型全栈能力保证完整交付。

Rejected alternatives must cover “纯 AI 技术展示” and “AI 只作为无评估的接口调用”. Consequences must state that OCR、RAG、视觉模型只在真实场景和评估成立后加入；deterministic nutrition calculation does not move into an LLM. Review conditions are a changed target role, target user, or validated user evidence that contradicts the positioning.

- [ ] **Step 3: 检查两份文档的一致性**

Run:

```powershell
rg -n '以用户价值为决策主线，以 AI 应用为技术亮点，以产品型全栈能力保证完整交付' docs/product/vision.md docs/decisions/ADR-0001-product-and-portfolio-positioning.md
rg -n '已经实现|已上线|准确率为|用户数为' docs/product/vision.md docs/decisions/ADR-0001-product-and-portfolio-positioning.md
git diff --check -- docs/product/vision.md docs/decisions/ADR-0001-product-and-portfolio-positioning.md
```

Expected: 原则在两份文件各出现一次；第二条没有虚构现状命中；diff check 无错误。

- [ ] **Step 4: 只提交产品定位文档**

```powershell
git add -- docs/product/vision.md docs/decisions/ADR-0001-product-and-portfolio-positioning.md
git diff --cached --name-only
git commit -m "docs: define product vision and portfolio positioning"
```

Expected: 暂存列表只包含两份文件，提交成功。

---

### Task 3: 建立当前架构与 AI 边界

**Files:**
- Create: `docs/architecture/overview.md`
- Create: `docs/architecture/ai-boundaries.md`

**Interfaces:**
- Consumes: `package.json`、`README.md`、`docs/food-model.md`、`docs/ai-nutrition-quality.md`、`server/README.md` 和 ADR-0001。
- Produces: README、roadmap、evaluation 和 CURRENT 引用的实际系统边界。

- [ ] **Step 1: 创建系统架构说明**

Create `docs/architecture/overview.md` with sections:

```markdown
# 食序系统架构

状态：当前
更新日期：2026-11-02（Asia/Shanghai）

## 系统范围
## 组件
## 记餐数据流
## AI 拆菜数据流
## 数据与存储
## 失败和恢复
## 当前未实现
## 相关文档
```

Required current facts:

- React 19 + TypeScript + Vite front end; Node local AI relay; shared ESM contracts; Vitest and Node test runner.
- Meals and personal library are stored in browser localStorage; no account, cloud sync, image upload, or public authentication.
- Nutrition calculation is deterministic and source-aware; `null` is unknown and `0` is known zero.
- AI flow is user-triggered, returns editable candidates, can timeout/fail without blocking manual save, and does not save meals server-side.
- Include one Mermaid flow from input to draft, reference/label/AI candidate, deterministic calculation, user confirmation, local save, and daily aggregation.
- “当前未实现” must include OCR, public deployment, cloud persistence, multi-user isolation, and meal-photo nutrition estimation.

- [ ] **Step 2: 创建 AI 能力边界**

Create `docs/architecture/ai-boundaries.md` with sections:

```markdown
# AI 能力、数据与确定性计算边界

状态：当前原则
更新日期：2026-11-02（Asia/Shanghai）

## 分工原则
## AI 可以负责
## AI 不负责
## 数据优先级
## 不确定性与拒绝
## OCR、餐食照片与 RAG 的进入条件
## 版本与可追溯性
## 隐私边界
```

Required rules:

- AI extracts or proposes ingredients; structured food data and deterministic formulas calculate nutrition.
- Manual and package facts outrank verified reference data, which outranks AI estimates; unknown remains unknown.
- OCR is justified for package labels but must validate number, unit, basis, net content, and serving relationship.
- Meal photos use a separate, slower path and may conservatively estimate oil/sugar with a visible high-estimate notice; inability to estimate must remain explicit.
- RAG is optional for source-backed nutrition explanation, not a replacement for querying structured food rows.
- Record app, data snapshot, schema, model, prompt, and evaluation-set versions separately.
- Do not include keys, provider raw errors, full diet history, or unrelated body data in AI requests.

- [ ] **Step 3: 验证架构描述没有越过实际代码**

Run:

```powershell
rg -n 'localStorage|Node|确定性|未实现|OCR|RAG|用户触发' docs/architecture/overview.md docs/architecture/ai-boundaries.md
rg -n '已部署|云端已保存|已经支持图片|自动精确' docs/architecture/overview.md docs/architecture/ai-boundaries.md
git diff --check -- docs/architecture/overview.md docs/architecture/ai-boundaries.md
```

Expected: 第一条覆盖所有关键边界；第二条没有错误现状命中；diff check 无错误。

- [ ] **Step 4: 提交架构边界文档**

```powershell
git add -- docs/architecture/overview.md docs/architecture/ai-boundaries.md
git diff --cached --name-only
git commit -m "docs: document system architecture and AI boundaries"
```

Expected: 只提交两份架构文档。

---

### Task 4: 建立评估、Git 与发布规范

**Files:**
- Create: `docs/evaluation/README.md`
- Create: `docs/standards/git-and-releases.md`

**Interfaces:**
- Consumes: 标准化设计、产品愿景、系统架构和当前 Git 状态。
- Produces: 后续版本路线、业务改动整理和发布候选共同采用的验收与提交规则。

- [ ] **Step 1: 创建评估规范**

Create `docs/evaluation/README.md` with sections:

```markdown
# 食序评估规范

状态：当前规范；尚未执行的指标不填写结果
更新日期：2026-11-02（Asia/Shanghai）

## 评估原则
## 产品流程
## 食材抽取与实体匹配
## OCR
## 营养计算
## 餐食照片
## RAG
## 性能与可靠性
## 发布证据格式
```

Define exact metric meanings without invented thresholds:

- Product: median/p95 time to saved meal, tap count, completion rate, correction rate, save failure rate.
- Extraction: ingredient precision/recall/F1, exact-set match, excluded-ingredient violation, quantity/unit retention.
- Retrieval: coverage, Recall@k, MRR, wrong auto-match rate, abstention rate.
- OCR: key-field exact match, numeric exact match, unit/basis accuracy, net-content relationship accuracy; CER is secondary.
- Nutrition: kcal and macro MAE/MAPE against labeled ground truth, double-count rate, reproducibility rate, unknown coverage.
- Meal photo: top-k recognition, portion MAE, kcal MAE/MAPE, correction rate, abstention correctness, conservative-estimate interval coverage.
- RAG only when implemented: retrieval relevance/recall, faithfulness, answer relevance, citation support.
- System: p50/p95/p99 latency, timeout/error rate, throughput, queue wait, fallback success, cost per successful log.
- Each report records date, version, dataset version, command, environment, result, limitations; absent measurements say “未测量”, not zero.

- [ ] **Step 2: 创建 Git 与发布规范**

Create `docs/standards/git-and-releases.md` with sections:

```markdown
# Git 与发布规范

状态：当前规范
更新日期：2026-11-02（Asia/Shanghai）

## 仓库身份与凭据
## 分支
## 提交
## 工作区保护
## 远端分歧处理
## 版本号
## 发布条件
## 回退与数据兼容
```

Required rules:

- repository-local identity only; credentials never documented;
- `main`, `feature/<topic>`, `fix/<topic>`, `docs/<topic>`, `release/<version>` meanings;
- conventional prefixes `feat`, `fix`, `docs`, `test`, `refactor`, `chore`;
- exact-path staging only in a dirty worktree;
- no reset/clean/checkout overwrite/force push as default recovery;
- divergent remote history goes to a new safety branch for comparison;
- SemVer meaning plus alpha/beta conditions;
- app/schema/data/model-prompt/eval versions recorded separately;
- tag only after changelog, tests, compatibility notes, known limitations, and rollback path exist.

- [ ] **Step 3: 检查规范没有把目标写成既成事实**

Run:

```powershell
rg -n '未测量|Recall@k|MRR|MAE|p95|force push|repository-local|v0\.2\.0-alpha\.1' docs/evaluation/README.md docs/standards/git-and-releases.md
rg -n '当前准确率|已支持万人|已经发布 v0\.2' docs/evaluation/README.md docs/standards/git-and-releases.md
git diff --check -- docs/evaluation/README.md docs/standards/git-and-releases.md
```

Expected: 第一条覆盖规则；第二条没有虚构结果；diff check 无错误。

- [ ] **Step 4: 提交评估和 Git 规则**

```powershell
git add -- docs/evaluation/README.md docs/standards/git-and-releases.md
git diff --cached --name-only
git commit -m "docs: define evaluation and Git release standards"
```

Expected: 只提交两份规范文件。

---

### Task 5: 建立版本路线与变更记录

**Files:**
- Create: `docs/product/roadmap.md`
- Create: `CHANGELOG.md`
- Read: `package.json`

**Interfaces:**
- Consumes: vision、ADR-0001、architecture、evaluation、Git/release standard and current `0.1.0` package version.
- Produces: README、CURRENT 和后续发布计划引用的唯一当前路线与变更入口。

- [ ] **Step 1: 创建按完成条件组织的路线图**

Create `docs/product/roadmap.md` with sections:

```markdown
# 食序产品路线图

状态：当前
更新日期：2026-11-02（Asia/Shanghai）

## 版本原则
## 当前基线：0.1.0
## v0.2.0-alpha.1：整理当前成果
## v0.2.0：稳定核心记餐
## 后续候选里程碑
## v1.0.0 进入条件
## 不构成承诺的事项
```

Required content:

- `0.1.0` is the package baseline, not a verified tagged public release.
- `v0.2.0-alpha.1` requires logical commits for current work, authoritative docs, actual tests, mobile walkthrough, known limitations, and no data loss.
- `v0.2.0` requires a stable quick-log flow, clear data sources, graceful AI failure, real mobile checks, compatibility statement, and reproducible release evidence.
- Later candidates are food retrieval/entity linking, package OCR, accounts/cloud, meal-photo research; their order must be re-approved and they are not promised releases.
- `v1.0.0` requires supported scenarios, privacy, migration, backup, monitoring, SLOs, and public reliability.

- [ ] **Step 2: 创建变更记录**

Create `CHANGELOG.md` with:

```markdown
# 版本记录

本文件记录用户可感知变化、兼容性和已知限制。开发过程与测试证据分别记录在设计、验收和评估文档中。

## [Unreleased]

### Documentation

- 建立产品愿景、架构、AI 边界、评估、Git 和版本规范。

## 0.1.0 — 历史本地基线（未建立 Git tag）

- 用于标识标准化前的本地原型包版本，不补写无法验证的发布日期或发布结果。
```

Do not add `v0.2.0-alpha.1` as released and do not change `package.json`.

- [ ] **Step 3: 核对版本一致性**

Run:

```powershell
node -p "require('./package.json').version"
git tag --list
rg -n '0\.1\.0|v0\.2\.0-alpha\.1|v1\.0\.0|未建立 Git tag' docs/product/roadmap.md CHANGELOG.md
git diff --check -- docs/product/roadmap.md CHANGELOG.md
```

Expected: package version remains `0.1.0`; tag list remains empty; roadmap describes future versions as conditions, not releases.

- [ ] **Step 4: 提交路线和变更记录**

```powershell
git add -- docs/product/roadmap.md CHANGELOG.md
git diff --cached --name-only
git commit -m "docs: establish version roadmap and changelog"
```

Expected: 只提交路线和变更记录。

---

### Task 6: 收敛文档入口和当前交接

**Files:**
- Create: `docs/index.md`
- Create: `docs/handoff/CURRENT.md`
- Modify: `README.md`
- Modify: `docs/roadmap.md`
- Modify: `docs/design.md`
- Modify: `docs/extension-and-release.md`

**Interfaces:**
- Consumes: Tasks 1–5 产生的全部权威文档和现有文档清单。
- Produces: 首次访问、继续开发和历史追溯的三个稳定入口：README、docs/index、CURRENT。

- [ ] **Step 1: 创建文档地图**

Create `docs/index.md` with sections:

```markdown
# 食序文档导航

状态：当前
更新日期：2026-11-02（Asia/Shanghai）

## 首先阅读
## 当前权威文档
## 验收证据
## 历史设计与计划
## 待归档材料
## 私人资料边界
```

The index must link to every new canonical document. Existing files are classified by role:

- Current authority: `product/vision.md`, `product/roadmap.md`, `architecture/*`, `evaluation/README.md`, `standards/git-and-releases.md`, `handoff/CURRENT.md`, ADR-0001.
- Acceptance evidence: all current `*-checks.md` and screenshots, with dates and a warning that they are point-in-time evidence.
- Historical designs/plans: `docs/superpowers/plans/`, `docs/superpowers/specs/`, old `docs/design.md`, old `docs/roadmap.md`.
- Pending archive: only files whose current role has been replaced; do not move them in this task.
- State that private coaching files are outside Git and are not public sources of truth.

- [ ] **Step 2: 创建简短 CURRENT**

Create `docs/handoff/CURRENT.md` with sections:

```markdown
# 食序当前交接

状态：当前快照
更新日期：2026-11-02（Asia/Shanghai）

## 产品方向
## 当前实现
## 当前限制
## Git 与版本
## 正在整理的工作区
## 下一步
## 禁止和保护边界
```

Required facts:

- product principle from ADR-0001;
- current local/browser storage and optional local AI relay;
- no public accounts, cloud sync, OCR, meal-photo flow, or public deployment;
- current package `0.1.0`, branch `implementation/phase-1`, baseline HEAD `<private-stage-commit>`;
- original 57 business changes remain to be reviewed in separate implementation batches;
- next step is the working-tree map, then separate verified business commits;
- no secrets, real-data cleanup, paid services, deployment, force push, or history overwrite.

CURRENT must not include transient PID values or stale test totals.

- [ ] **Step 3: 精简 README 的易过期内容**

Modify `README.md`:

- Keep the product name, lightweight product promise, local run commands, security guidance, current data boundary, and core capabilities.
- Replace the opening “current stage” paragraph and raw test counts with durable links to `docs/index.md`, `docs/handoff/CURRENT.md`, `docs/product/vision.md`, and `docs/product/roadmap.md`.
- In “代码与文档”, make `docs/index.md` the first document link and remove wording that treats old `docs/roadmap.md` as the current authority.
- Keep all statements that public accounts, cloud sync, image recognition, and deployment are not implemented.
- Do not change commands, dependencies, ports, `.env` guidance, or feature behavior claims unless contradicted by current code evidence.

- [ ] **Step 4: 给三个旧入口增加历史状态横幅**

At the top, immediately after each H1:

`docs/roadmap.md`:

```markdown
> 状态：历史路线快照。当前路线以 [产品路线图](product/roadmap.md) 为准；本文保留 2026-10-29 的阶段判断和决策背景。
```

`docs/design.md`:

```markdown
> 状态：历史设计快照。当前产品定位见 [产品愿景](product/vision.md)，当前系统边界见 [系统架构](architecture/overview.md)。
```

`docs/extension-and-release.md`:

```markdown
> 状态：历史扩展说明。当前 Git、版本和发布规则见 [Git 与发布规范](standards/git-and-releases.md)。
```

Do not rewrite the historical body.

- [ ] **Step 5: 验证仓库内部 Markdown 链接**

Run this PowerShell link check from the repository root:

```powershell
$files = @(
  Get-Item README.md, CHANGELOG.md
  Get-ChildItem docs -Recurse -File -Filter *.md
)
$missing = foreach ($file in $files) {
  $text = Get-Content -Raw -LiteralPath $file.FullName
  $text = [regex]::Replace($text, '(?ms)^```[^\r\n]*\r?\n.*?^```\s*$', '')
  foreach ($match in [regex]::Matches($text, '!?' + '\[[^\]]*\]\((?!https?://|mailto:|#|codex:)([^)#]+)(?:#[^)]+)?\)')) {
    $target = [uri]::UnescapeDataString($match.Groups[1].Value.Trim('<', '>'))
    $resolved = Join-Path -Path $file.DirectoryName -ChildPath $target
    if (-not (Test-Path -LiteralPath $resolved)) {
      "$($file.FullName): $target"
    }
  }
}
if ($missing) { $missing; exit 1 }
```

Expected: no output and exit code 0. If existing historical documents contain pre-existing broken links, record each one and fix only the link target; do not rewrite their content.

- [ ] **Step 6: 检查入口没有冲突的当前声明**

Run:

```powershell
rg -n '436应用测试|43服务端检查|当前后续路线.*docs/roadmap|B–E为后续工作' README.md docs/index.md docs/handoff/CURRENT.md
rg -n '状态：历史' docs/roadmap.md docs/design.md docs/extension-and-release.md
git diff --check -- README.md docs/index.md docs/handoff/CURRENT.md docs/roadmap.md docs/design.md docs/extension-and-release.md
```

Expected: 第一条没有旧的权威性或测试计数命中；三个旧文档都有历史状态；diff check 无错误。

- [ ] **Step 7: 只提交入口收敛文件**

```powershell
git add -- README.md docs/index.md docs/handoff/CURRENT.md docs/roadmap.md docs/design.md docs/extension-and-release.md
git diff --cached --name-only
git commit -m "docs: establish canonical project entry points"
```

Expected: 只提交上述六个文件。

---

### Task 7: 为原 57 项业务改动建立后续提交地图

**Files:**
- Create: `docs/handoff/working-tree-map-2026-11-02.md`
- Read: all original 57 modified/untracked paths

**Interfaces:**
- Consumes: Task 1 baseline and actual per-file diff/statistics.
- Produces: 后续独立业务计划的输入；不在本任务提交任何业务文件。

- [ ] **Step 1: 逐文件获取改动规模与依赖线索**

Run:

```powershell
git status --short
git diff --stat
git diff --numstat
git ls-files --others --exclude-standard
```

Expected: 标准化文档已经提交；剩余未暂存集合仍对应 Task 1 记录的原 57 项业务改动。

- [ ] **Step 2: 检查跨批次共享文件**

Run:

```powershell
rg -n 'PackageFoodEditor|NutritionAmounts|dishInputFacts|dishPreparation|ingredientNutritionReference|naturalFoodText' src server shared
git diff -- src/features/nutrition/domain/types.ts src/features/nutrition/components/FoodMealEditor.tsx src/styles/app.css
```

Expected: 获得共享类型、主编辑器和样式对多个功能批次的实际依赖证据；不要修改文件来强行适配预设分组。

- [ ] **Step 3: 创建工作区地图**

Create `docs/handoff/working-tree-map-2026-11-02.md` with:

```markdown
# 原 57 项业务改动地图

状态：当前整理证据
日期：2026-11-02（Asia/Shanghai）

## 基线
## 批次 A：自然输入与包装入口
## 批次 B：做法事实与服务端门禁
## 批次 C：食材参考与营养显示
## 批次 D：轻量界面与共享编辑器
## 批次 E：设计、计划与验收证据
## 跨批次共享文件
## 每批验证命令
## 后续计划拆分
```

Every original path must appear exactly once as an owned file or in “跨批次共享文件”. For each batch record:

- user-visible purpose;
- exact file list;
- direct tests;
- build/typecheck dependency;
- known overlap;
- whether the batch can form a buildable commit alone.

If a shared file prevents buildable separation, state which batches must be combined. Do not invent a clean split.

Use these validation commands as candidates and narrow them with actual test-file evidence:

```powershell
npm.cmd test -- --maxWorkers=2
npm.cmd run test:server
npm.cmd run typecheck
npm.cmd run build
```

- [ ] **Step 4: 验证 57 项覆盖且业务文件未暂存**

Run:

```powershell
$baseline = Get-Content -Raw docs/handoff/2026-11-02-pre-standardization.md
$map = Get-Content -Raw docs/handoff/working-tree-map-2026-11-02.md
$businessPaths = git status --porcelain=v1 |
  ForEach-Object { $_.Substring(3) } |
  Where-Object { $_ -ne 'docs/handoff/working-tree-map-2026-11-02.md' }
$missing = $businessPaths | Where-Object { $map -notmatch [regex]::Escape($_) }
$missing
git diff --cached --name-only
```

Expected: `$missing` has no output; staged list is empty before adding the map.

- [ ] **Step 5: 只提交工作区地图**

```powershell
git add -- docs/handoff/working-tree-map-2026-11-02.md
git diff --cached --name-only
git commit -m "docs: map pending business changes into review batches"
```

Expected: 只提交工作区地图；原 57 项业务文件保持未暂存。

---

### Task 8: 最终核验并更新私人交接入口

**Files:**
- Create: `docs/handoff/2026-11-02-standardization-verification.md`
- Modify outside repo: `<private-project-notes>/fitness-tracker-project.md`
- Modify outside repo: `<private-project-notes>/fitness-tracker-next-chat-2026-10-29.md`
- Modify outside repo: `<private-project-notes>/fitness-tracker-next-chat-prompt.md`

**Interfaces:**
- Consumes: all standardization commits and the working-tree map.
- Produces: 可复核的最终证据和简短私人接续入口；不推送远端、不发布版本。

- [ ] **Step 1: 执行仓库文档与 Git 最终检查**

Run:

```powershell
git log -8 --oneline --decorate
git status --short
git diff --cached --name-only
git diff --check
node -p "require('./package.json').version"
git tag --list
```

Expected:

- standardization commits are visible in local history;
- no staged files;
- original 57 business paths remain and match the worktree map;
- diff check has no whitespace errors; existing line-ending notices are reported separately and do not trigger mass formatting;
- package version remains `0.1.0`;
- no tags exist.

- [ ] **Step 2: 再次运行内部链接检查**

Use the exact PowerShell link checker from Task 6 Step 5.

Expected: no missing local targets.

- [ ] **Step 3: 创建标准化核验报告**

Create `docs/handoff/2026-11-02-standardization-verification.md`:

```markdown
# 文档、Git 与版本标准化核验

状态：验收证据
日期：2026-11-02（Asia/Shanghai）

## 已完成
## 未改变
## Git 证据
## 链接与格式检查
## 原 57 项业务改动
## 远端状态
## 下一步
```

Record actual commit hashes, commands, outputs summarized without secrets, and any remaining limitation. “远端状态” must say not pushed and not verified if network/authorization was unavailable. “下一步” must point to separate plans for the business batches; do not state that `v0.2.0-alpha.1` is released.

- [ ] **Step 4: 提交核验报告**

```powershell
git add -- docs/handoff/2026-11-02-standardization-verification.md
git diff --cached --name-only
git commit -m "docs: verify documentation standardization baseline"
```

Expected: only the verification report is committed.

- [ ] **Step 5: 更新私人项目入口和最后一次旧交接说明**

Using `apply_patch`, update the three private files:

- `fitness-tracker-project.md`: make it the short private index; link to the repository README, `docs/index.md`, `docs/handoff/CURRENT.md`, the standardization verification, and the private product-direction document.
- `fitness-tracker-next-chat-2026-10-29.md`: append one dated section stating that future current status moves to repository `docs/handoff/CURRENT.md` plus `fitness-tracker-project.md`; preserve the existing history and do not append future routine events here.
- `fitness-tracker-next-chat-prompt.md`: first instruct the next chat to read `fitness-tracker-project.md`, repository `docs/handoff/CURRENT.md`, and then verify actual Git status; retain prohibitions on secrets, real-data cleanup, paid services, deployment, reset, and force push.

Do not copy private content into the repository.

- [ ] **Step 6: 最终确认私人资料没有进入 Git**

Run:

```powershell
git status --short
git ls-files | Select-String -Pattern '<private-notes>|fitness-tracker-next-chat'
git diff --cached --name-only
```

Expected: Git status still shows only the original business changes; repository tracked files do not include coaching paths; staged list is empty.

- [ ] **Step 7: 停止在本地标准化边界**

Do not push, tag, merge, rename the repository, or start a business-change batch in this task. Report:

- local commit hashes;
- remaining original business-change count;
- missing GitHub verification, if any;
- the next recommended business batch from `working-tree-map-2026-11-02.md`.

---

## Completion Boundary

This plan is complete only when:

1. All canonical documents exist and their links resolve.
2. Old entry documents are clearly historical but not moved or deleted.
3. Local standardization commits contain only explicitly staged documentation files.
4. The original 57 business changes remain intact, unstaged, and fully mapped.
5. `package.json` remains `0.1.0`, no tag is created, and no remote push occurs.
6. Private handoff points to the new current sources without entering Git.

Actual review, testing, and committing of the 57 business changes require separate implementation plans derived from the worktree map.
