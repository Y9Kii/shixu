# 轻量记餐与做法澄清 Implementation Plan

> 公开前技术阶段记录（已脱敏）。其中旧PR编号、旧SHA和机器操作属于私有开发阶段，不对应本公开仓库历史，也不是当前待执行任务；当前入口见仓库README与CURRENT。

> 状态：2026-10-30历史计划快照（2026-11-04标记）。保留当时范围、步骤、验证数字和执行结果；下文指令及未完成项不是当前任务。当前产品边界见[AI边界](../../architecture/ai-boundaries.md)，Git状态见[CURRENT](../../handoff/CURRENT.md)及`git log`/`git status`；新AI候选不生成、保存或计算模型营养。

> **For agentic workers:** 按下列任务逐项实现，使用test-driven-development与requesting-code-review。用户已要求开始，完成必要工作后交付，不增加方案审批。

**Goal:** 用更少界面文字完成日常记餐，并在水煮鱼的关键做法歧义处只问一次。

**Architecture:** 共享纯函数负责有限做法规则，服务端执行结果门禁；浏览器将本人做法/澄清绑定菜名并持久化到现有草稿。轻量展示不改变营养计算与存储键。

**Tech Stack:** 现有React/TypeScript/Vite、Node、CSS、Vitest；不添加依赖。

## Global Constraints

- 以`2026-10-30-lightweight-dish-design.md`与私人交接第10/11节为范围；不做拍照/OCR、训练、账号、收费、部署或数据迁移。
- 不读输出密钥，不清理真实餐食；在既有implementation/phase-1工作区保留当前服务和数据。
- 未知≠0，ml≠g，标签/手动值优先，配料只计一次；采用候选≠本人确认事实。
- 保留改名隔离、取消/迟到保护、已有配料替换确认及旧记录兼容。

## Task 1：共享规则与服务端门禁

Files: 新建`shared/dishPreparation.mjs`及`.d.mts`、`server/dishPreparation.node-test.mjs`；修改`server/dishProviderResult.mjs`、`server/dishAi.mjs`。

接口：`dishPreparationPolicy(text)`返回`{needsClarification:boolean,style:'clear'|'spicy'|'unknown'|'other'|null}`；供UI判断是否提问。输入仍为现有结构化文本，事实仅取菜名/原文/已有本人说明/本人选择做法，忽略生成注释。

- [x] 测试先行：裸水煮鲈鱼、普通煮、清水、川式、未知、其他；结果排除油/花椒/辣椒与蒸煮矛盾；不放鱼露不等于不放鱼。
- [x] 运行新增Node测试确认缺能力而失败。
- [x] 实现共享规则。服务在缺关键信息时本地提问，明确不确定时本地返回鱼主料未知量，其余不猜；parseProviderDish在补漏前拒绝排除项/明显做法冲突，使用既有dish_mismatch错误。明确主料量则共用`shared/dishInputFacts.mjs`核对，server保留兼容导出。
- [x] 提示词补充事实优先与做法约束，保持固定提供商/时限/无重试；运行全部Node测试。

## Task 2：做法归属、澄清操作与候选减法

Files: `food.ts`/`foodValidation.ts`/`dishRequestContext.ts`/`dishSuggestion.ts`，`PreparationFields.tsx`、`DishSuggestion.tsx`、`dishSuggestion.css`，两处调用组件与对应测试。

- [x] 新增真实表单边界回归：当前选择做法进入请求、改名不带旧做法、先澄清不请求、回答留在草稿、保存重载不重问、未知不调用模型、取消/过期不回写。
- [x] 观察新增测试失败，再新增可选`methodDishName`、`clarification:{dishName,style,text}`并校验；旧记录无迁移。请求构造集中在domain函数，保留原有限定。
- [x] 澄清回答用回调立即写入父草稿；下一轮render才继续请求，避免签名变更误关闭/旧响应采用。其他选择给一句文本输入，未知直接本地候选。
- [x] 候选详情折叠每100g、模型与长依据，首层保留本人输入、估算/未知、必要问题及本餐结果。新增input进入焦点环，回答换阶段后焦点留在弹层。
- [x] 运行相关Vitest、typecheck，检查签名/替换确认与保存重载。

## Task 3：日常界面轻量化

Files: `FoodItemRow.tsx`、`FoodMealEditor.tsx`、`RecipeEditor.tsx`、`MealList.tsx`、`AppShell.tsx`和对应CSS。

- [x] 普通行默认紧凑，错误/待归属修正可达。日期餐次摘要；原料/标注/手动添加归入更多；日志明细按需展开；存储提示一处保留。
- [x] 不为纯视觉写镜像测试；必要调整已有交互测试，在对应详情中操作，新增普通输入到保存的行为验收。
- [x] 减少菜谱常驻说明，保留实际份额与编辑路径；手机触控≥44px、主操作层级、换行样式已实现，无额外动画。横向溢出/实际视觉验收仍在Task4待办。

## Task 4：验证、审查、文档

- [x] 运行全量Vitest/Node/typecheck/build/diff检查，任何回归定位后修正。448 Vitest、60 Node通过。
- [ ] 用受控合成数据检查生产UI完整链，真实餐食不清理；检查320/390/桌面渲染、键盘焦点、长文本与错误取消。真实模型如使用，只用合成输入并记录结果局限。
- [x] 独立代码审查（requesting-code-review）；修复重要问题后复查，Spec/Quality无未解决重要问题。
- [x] 更新本计划完成项、产品验收文档和私人交接；核对预览资产/服务是否新版本，记录无法完成的真机反馈边界。

实际渲染待办的工具阻碍与本轮HTTP/自动回归证据见`docs/lightweight-dish-checks.md`。本机浏览器工具已因URL确认失败自动停止，未绕过；没有把JSDOM或HTTP检查写成视觉验收通过。真实提供商本轮未调用。
