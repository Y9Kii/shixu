# 手机录入与个人营养参考实施计划

> 公开前技术阶段记录（已脱敏）。其中旧PR编号、旧SHA和机器操作属于私有开发阶段，不对应本公开仓库历史，也不是当前待执行任务；当前入口见仓库README与CURRENT。

> **For agentic workers:** 使用 subagent-driven-development 或 executing-plans，逐项执行并验证；用户已于2026-10-28确认开始，不重复请求阶段内常规实施许可。

**Goal:** 减少记餐的重复操作，支持透明的做法/份量假设、按食材算菜，并提供有来源的维持体重营养参考及手动目标。

**Architecture:** 食物与菜谱计算保留确定性领域函数，数据与规则带来源版本；个人资料/目标通过MealRepository隔离保存。新字段可选，已有记录和手动目标保持兼容。AI、账号/云端和共享图鉴沿后续独立计划实施。

**Tech Stack:** React、TypeScript、Vite、Vitest、原生CSS；无新增运行依赖。

## Global Constraints

- 沿用implementation/phase-1现有工作区与局域网预览，保留已验证但未提交的HTTP保存修复；不覆盖用户记录、不清存储、不force push。
- 中文界面，墨绿暖白既有视觉；做法与数据来源分开；未知null不等于0，mL不直接等于g。
- 不伪称AI已接入或数据完整。已知标注优先，热量偏高偏好不改变每日参考需要量。
- 只提供维持体重参考、可手改；不自动生成减脂/增肌计划。算法来源未核实不得硬编码或冠以新版指南。
- 旧餐读取不写迁移，旧参考ID/数值不静默变化。新目标记录生效时间，修改不能重写历史目标。

## Task 1：短做法与无重复勾选录入

**Files:** domain/food.ts、foodParser.ts、foodCatalog.ts、foodValidation.ts；components/foodEditorDraft.ts、FoodItemRow.tsx、FoodMealEditor.tsx；独立的preparation领域/组件文件；foodFlow/finalFixFlow相关测试。

**Interfaces:** 兼容FoodItem、FoodReference旧字段；新做法字段可选；calculateFoodItem的已确认旧快照语义保持不变。通用做法包括未说明/煮/蒸/炒/焖/煎/烤/炸/炖/生食/其他，特殊说明可自由填写。

- [x] 先新增行为测试：明确“100g水煮鸡蛋”直接预览155kcal、保存、刷新；“1个煮鸡蛋”显示50g可食部假设、77.5kcal且能修改；未说明做法只提示必要信息；不出现两个确认checkbox；螃蟹不出现鸡蛋候选；不支持蒸时不能静默套煮。
- [x] 运行`npm.cmd test -- src/features/nutrition/mobileEntry.test.tsx`，确认失败原因是现有交互不足。
- [x] 实现短做法/行内假设，明确输入即生效；份/包/mL、生熟与可食部缺口保持未知，保留一次整餐保存；旧记录原样读取。
- [x] 更新原来依赖checkbox的UI测试为真实选择/修改行为，旧领域确认字段测试仍保留。
- [x] 运行录入与领域回归，检查标签覆盖、名称变更、单位切换/清空、草稿错误、键盘可访问性。

## Task 2：有来源食材与菜谱拆分

**Files:** 独立food catalog/source文件；domain/recipe.ts、recipe.test.ts；FoodItem可选recipe结构/validation/calculation；独立RecipeEditor与相关组件/测试。

**Interfaces:** recipe子食材复用FoodItem但禁止嵌套recipe；recipe份量有整锅/比例/熟成品克重；calculateFoodItem聚合子项一次，日汇总不再额外累计子项。

- [x] 核验可复用食材来源记录和基准，至少覆盖示例需要的番茄、鸡蛋、油，及可核验的蟹肉候选；新增记录独立ID，不改旧3条。
- [x] 先写领域测试：已知食材分量合计按1/2分配；未知子项不冒充完整；按成品g必须有成品总重；不把带壳蟹重当肉重；无效/嵌套/溢出阻止保存。
- [x] 写UI测试：可选“按食材算”入口，添加/修改配料，显示本人份量与来源；默认普通记餐路径不加复杂步骤。
- [x] 实现纯计算与独立编辑器；缺烹饪保留因子时标原料合计估算，不编维生素；油按录入实际/假设量计入，未知剩油不偷偷扣除。
- [x] 运行菜谱、换算、仓库重载与日汇总测试；验证只计一次、旧餐兼容。

## Task 3：个人营养参考与目标

**Files:** domain/recommendations.ts与版本规则/测试；data/MealRepository.ts、localRepository.ts；SettingsView拆出ProfileForm/TargetFields；DailySummary与独立参考展示；app/FitnessApp.tsx；相关测试/文档。

**Interfaces:** `recommend(profile)`返回有明确source/version/适用人群的能量预测与逐项参考（point/range/limit），不支持的规则返回原因；个人profile与reference、manualOverrides分开。旧Settings.dailyEnergyTarget保留，新增配置可选；新增保存方法不得破坏旧调用者。

- [x] 核验2023详细表/能量公式/PAL；若只能核验特定版本则明确标版本，不假冒2023。规则表应明确年龄、性别、身高/体重使用方式、能量公式和每营养参考来源，资料缺口独立记录。
- [x] 冻结核验范围后先写字面预期测试，覆盖年龄边界、单位与异常/缺失、PAL不重复加运动、舍入及不支持人群。
- [x] 设置界面可选一次填写年龄、公式所需性别、身高cm、体重kg、日常活动，预览后采用；保留手动设置与跳过。修改资料不自动覆盖自定义目标。
- [x] 目标版本有生效日期，旧手动目标兼容，历史展示不套用后来目标。先写保存/重新挂载、同日目标与旧日读取测试再实现。
- [x] 首页主层展示热量/P/F/C/纤维实际＋参考，维生素展开；范围不强塞成单点，缺失不显示精确“还差”，不诊断营养缺乏；来源可查看。
- [x] 测试设置→采用→修改→首页→历史日期和旧存储，验证默认无样例、无未经同意的个人资料上传。

## Task 4：整体验证、手机预览与进度

- [x] 检查全diff与约束；审查食物与食材重复计入、来源假冒、单位兼容、未知语义和目标覆盖。
- [x] 执行`npm.cmd test`、`npm.cmd run typecheck`、`npm.cmd run build`和`git diff --check`，必要问题修复后只重跑受影响项及最终全量。
- [x] 检查4173原服务与实际新JS的HTTP状态；代码更新必须构建dist。实际手机结果由用户反馈，不用桌面冒充真机通过。
- [x] 更新产品验收文档与私人coaching进度/试用/接续快照；记录已做、未做、核验版本、测试证据、Git本地与远端状态。
- [x] 在既有开发分支保存可恢复提交；不自动发布公网或覆盖远端不同历史。后续远端备份按既有连接器授权与安全同步方式处理。

## 执行记录

本轮实施与本地/局域网检查完成。Task1/2/3经独立审查与复审；整分支来源选择P2经<private-stage-commit>修复复审通过，主代理进一步以<private-stage-commit>保留换单位时的来源决定并完成25项针对性及最终270项全量验证。类型检查、构建、实际4173浏览器四流程均通过，来源、未知与旧记录兼容检查记录已更新。沿用当前开发分支；私有远端备份回执另记私人项目进度，不发布公网。本人真机复测仍待反馈，A阶段不因此全部打勾。
