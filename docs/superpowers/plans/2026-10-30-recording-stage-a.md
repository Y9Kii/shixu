# 记餐 A 阶段实施计划

> 公开前技术阶段记录（已脱敏）。其中旧PR编号、旧SHA和机器操作属于私有开发阶段，不对应本公开仓库历史，也不是当前待执行任务；当前入口见仓库README与CURRENT。

> 状态：2026-10-30历史计划快照（2026-11-04标记）。保留当时范围、步骤、验证数字和执行结果；下文指令及未提交状态不是当前任务。当前产品边界见[AI边界](../../architecture/ai-boundaries.md)，Git状态见[CURRENT](../../handoff/CURRENT.md)及`git log`/`git status`；新AI候选不生成、保存或计算模型营养。

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** 自然描述不制造伪食物，包装输入有直达入口且标注基准不再隐藏默认。
**Architecture:** 扩展既有 FoodItem 可选份量文字，解析器只关联有把握的日常表达。包装编辑复用既有 FoodLabel 与计算器；未知基准显式保存但不计入摄入；父编辑器维护唯一草稿。
**Tech Stack:** React / TypeScript / Vite / Vitest，沿用本地存储。

## Global Constraints
- 用户已于2026-10-30确认私人设计稿，授权本轮只做A；B/C不自动实施。
- 不读取密钥，不删除真实餐食，不新增依赖/付费/部署，不自动重新解析历史记录。
- 未知不等于零，g/ml不互换，不默认全包吃完；包装/手动值优先，配料不重复计入。
- 保留当前35项未提交修改；使用现有 implementation/phase-1，不重置或自动提交，Git身份未配置。
- UI沿用墨绿暖白/Geist，触控目标至少44px，窄屏单列，不加重复来源勾选。

## Task 1: 有限自然描述解析与事实保留
Files: domain/foodParser.ts, domain/food.ts, domain/foodValidation.ts, domain/naturalFoodText.test.ts。
Interfaces: FoodItem.portionText?: string（本人原话，不进入数量计算）；ParsedFoodText.notes: string[]（未决关系，不作为食物）。
- [x] 先加入失败回归并运行：原走查句应只有番茄炒蛋、米饭，分别保留半盘、一碗，quantity.amount仍null。
- [x] 覆盖番茄炒蛋和米饭，吃了一半：两个名称，份量不任意绑定；吃了半盘单独句保留notes无假food；营养片段维持pending。
- [x] 有限连接词/叙述前缀/碗盘份表达解析；保留rawText。保存验证允许可选portionText并防无效类型。
- [x] 针对性测试与原food/shorthand回归，记录证据供独立审查。

## Task 2: 包装紧凑编辑与未知基准
Files: components/PackageFoodEditor.tsx, components/packageFood.css, packageFood.test.tsx, domain/food.ts, foodValidation.ts, foodCalculation.ts, components/foodEditorDraft.ts。
Interfaces: PackageFoodEditor({row,index,changeRow,errorId}); ItemDraft.packageEditing?:boolean；FoodBasis.kind追加unspecified。draft.size只表示当前份/包基准容量，packageSize需保留在label以支持per100g按包食用。
- [x] 行为测试先失败：基准未选80不计入；per100g80、50g=>40；100ml/kJ；perServing与perPackage不混；净含量不自动食用；零/空/无效数字；手动覆盖优先。
- [x] 新包装行basis为unspecified，量为空。食品名、单次基准、能量单位、P/F/C、实际食用量紧凑表单；扩展营养折叠；无来源选择。
- [x] 支持g/ml/份/包；包量快捷整包/半包/自定义比例，只在跨维度转换需要时填容量。修改量只改quantity；原label数值保留。
- [x] 换算预览复用buildItem/calculateFoodItem；错误定位原字段；不能默认unknownbasis转包基准。

## Task 3: 父编辑器接入、未决保存与回看
Files: FoodMealEditor.tsx, FoodItemRow.tsx, MealList.tsx, domain/types.ts, domain/validation.ts, recordingStageA.test.tsx。
- [x] DOM完整路径测试先失败：原句整理保存重载；纯未决说明整理后可保存，无空白保存；包装从记餐页及食品摘要直入、混合餐不覆盖；取消/原文重整确认/无效数字不被简记吞掉。
- [x] 原文统一保留，inputNotes?:string[]持久化；旧记录不重解析。份量文字展示在摘要且可纠正，不赋固定克数。
- [x] 包装行用专用表单，不突出AI；普通食品摘要提供补包装标注。已有手动覆盖保持深入编辑入口。
- [x] 保留整理与确认两步，不实施B的一步保存/AI失败整页出口/首页目标改版。

## Task 4: 验证与交接
- [x] 针对性测试→全量Vitest/Node/typecheck/build/diff，独立审查本轮变更，修复重要问题。
- [x] 隔离测试origin，用同样失败输入与包装案例实际操作；手机窄屏/桌面证据，模拟与真机分开，不改真实origin数据。
- [x] 更新docs验收及私人交接，记录未提交状态、真实边界与下一阶段待批准范围。
