# 原57项业务改动地图

状态：2026-11-02盘点与2026-11-04整理结果快照；当前产品边界见[AI边界](../architecture/ai-boundaries.md)，当前Git状态见[CURRENT](CURRENT.md)及`git log`/`git status`。
日期：2026-11-04（Asia/Shanghai；保留2026-11-02原始盘点范围）

## 基线

本地图以[标准化前工作区基线](2026-11-02-pre-standardization.md)记录的31个已修改文件和26个未跟踪文件为准。2026-11-02只读检查显示，已跟踪文件合计增加554行、删除161行；未跟踪文件另行列出。新运行的515项应用测试和60项服务端检查通过，但这些结果不自动证明每个候选批次都能单独构建。

下列路径每个只归属一个批次；确实同时承载多个阶段的文件集中放入“跨批次共享文件”，不为了得到更多提交而假装它们可以安全拆分。

## 整理结果（2026-11-04）

- `<private-stage-commit> feat: share dish preparation safeguards`：提交10个服务端/共享做法规则文件；
- `<private-stage-commit> fix: keep AI dish responses ingredient-only`：服务端停止请求和返回模型营养；
- `<private-stage-commit> feat: integrate lightweight meal recording`：提交45个互相依赖的前端、领域、样式和测试文件；
- 业务整理结束时源码工作区和暂存区为空，原待处理文档实际为10份：本文、CURRENT及8份历史计划、设计与验收；本任务另更新8份权威文档并新增文档整理计划，独立文档提交集合共19份；最新业务提交为`<private-stage-commit>`，当前HEAD以`git log`为准；
- 最终验证为服务端60/60、直接相关16文件190/190、完整应用39文件518/518、类型检查和生产构建通过；
- 页面、JS、CSS与AI状态接口HTTP 200；320×800、390×844和真机触控流程因浏览器控制不可用仍待用户确认。

原地图的“不能按文件名强拆”结论得到验证：A、C、D和B的前端部分最终作为一个可构建集成提交，而服务端事实门禁与AI营养边界保持独立提交。没有推送、合并或打tag。

## 批次A：自然输入与包装入口

**用户目的：** 用户可以用更自然的短句保留食物和份量说明，也可以从轻量记餐直接进入包装录入，明确选择标注基准后按实际食用量换算。

**归属文件（14）：**

- `src/features/nutrition/components/foodEditorDraft.ts`
- `src/features/nutrition/components/PackageFoodEditor.tsx`
- `src/features/nutrition/components/packageFood.css`
- `src/features/nutrition/components/packageFoodDraft.ts`
- `src/features/nutrition/domain/foodParser.ts`
- `src/features/nutrition/domain/foodValidation.ts`
- `src/features/nutrition/domain/types.ts`
- `src/features/nutrition/domain/validation.ts`
- `src/features/nutrition/domain/naturalFoodText.test.ts`
- `src/features/nutrition/domain/packageBasis.test.ts`
- `src/features/nutrition/packageFood.test.tsx`
- `src/features/nutrition/recordingStageA.test.tsx`
- `docs/recording-stage-a-checks.md`
- `docs/superpowers/plans/2026-10-30-recording-stage-a.md`

**直接验证：**

```powershell
npm.cmd test -- src/features/nutrition/domain/naturalFoodText.test.ts src/features/nutrition/domain/packageBasis.test.ts src/features/nutrition/packageFood.test.tsx src/features/nutrition/recordingStageA.test.tsx --maxWorkers=2
```

**依赖与可提交性：** `PackageFoodEditor`由共享的`FoodMealEditor`接入；包装基准依赖共享`food.ts`类型，输入说明最终由共享`FoodMealEditor`和`MealList`保存/回看。因此本批不能只按归属文件提交为一个可构建版本，必须与共享集成文件一起验证，或使用逐块暂存并在临时检出中证明中间提交可构建。

## 批次B：做法事实与服务端门禁

**用户目的：** 对“水煮鱼”等关键做法只问必要问题，把本人澄清绑定当前菜名；浏览器和服务端共用有限事实规则，明确排除、错菜和做法冲突不能被AI候选绕过。

**归属文件（21）：**

- `server/dishAi.mjs`
- `server/dishIdentity.node-test.mjs`
- `server/dishInputFacts.mjs`
- `server/dishProviderResult.mjs`
- `server/dishReliability.node-test.mjs`
- `server/dishPreparation.node-test.mjs`
- `shared/dishInputFacts.d.mts`
- `shared/dishInputFacts.mjs`
- `shared/dishPreparation.d.mts`
- `shared/dishPreparation.mjs`
- `src/features/nutrition/components/DishSuggestion.tsx`
- `src/features/nutrition/components/PreparationFields.tsx`
- `src/features/nutrition/components/dishSuggestion.css`
- `src/features/nutrition/dishSuggestionEntry.test.tsx`
- `src/features/nutrition/dishPreparationFlow.test.tsx`
- `src/features/nutrition/domain/dishRequestContext.test.ts`
- `src/features/nutrition/domain/dishRequestContext.ts`
- `src/features/nutrition/domain/dishSuggestion.ts`
- `docs/lightweight-dish-checks.md`
- `docs/superpowers/plans/2026-10-30-lightweight-dish.md`
- `docs/superpowers/specs/2026-10-30-lightweight-dish-design.md`

**直接验证：**

```powershell
npm.cmd run test:server
npm.cmd test -- src/features/nutrition/domain/dishRequestContext.test.ts src/features/nutrition/dishSuggestionEntry.test.tsx src/features/nutrition/dishPreparationFlow.test.tsx --maxWorkers=2
```

**依赖与可提交性：** 其中10个`server`/`shared`文件可以形成一个候选服务端规则提交，并用60项服务端检查验证。前端做法澄清依赖共享`food.ts`、`RecipeEditor`和`FoodMealEditor`，不能和共享集成层完全分离。后续计划应先评估“服务端与共享规则”提交，再把前端部分放入最终集成提交。

## 批次C：食材参考与菜品营养显示

**用户目的：** AI拆出食材并填写用量后，用户能够看到本菜本人份额的能量和各营养数值；可乐、翅中等关键歧义通过明确选项匹配本地参考，未知保持未知。

**归属文件（11）：**

- `src/features/nutrition/components/AiEnergyCaution.tsx`
- `src/features/nutrition/components/NutritionAmounts.tsx`
- `src/features/nutrition/components/nutritionAmounts.css`
- `src/features/nutrition/domain/dishIngredientReferences.ts`
- `src/features/nutrition/domain/ingredientNutritionReference.test.ts`
- `src/features/nutrition/domain/ingredientNutritionReference.ts`
- `src/features/nutrition/domain/foodCalculation.ts`
- `src/features/nutrition/domain/foodCatalog.ts`
- `src/features/nutrition/dishNutritionDisplay.test.tsx`
- `src/features/nutrition/ingredientReferenceEntry.test.tsx`
- `docs/dish-nutrition-checks.md`

**直接验证：**

```powershell
npm.cmd test -- src/features/nutrition/domain/ingredientNutritionReference.test.ts src/features/nutrition/ingredientReferenceEntry.test.tsx src/features/nutrition/dishNutritionDisplay.test.tsx --maxWorkers=2
```

**依赖与可提交性：** `NutritionAmounts`同时用于整餐和菜谱预览；食材参考由共享`RecipeEditor`采用，并依赖共享`food.ts`和`FoodItemRow`提供的份量/来源字段。本批不能在不包含共享集成文件的情况下形成可用界面提交。

## 批次D：轻量界面与共享编辑器

**用户目的：** 收敛手机记餐页面文字和层级，把日期、来源、批量配料和计算说明按需展开；把自然输入、包装、做法和菜品营养接入同一草稿，避免重复填写。

本批不是独立附加功能，而是A、B、C真正接入产品的共享层。

## 批次E：设计、计划与验收证据

**用户目的：** 保留已确认方案、实际命令、操作结果和限制，使业务提交可以复核，但不把验收文档当成代码正确性的替代品。

归属文档已经随A、B、C放在各自功能批次：

- A：`docs/recording-stage-a-checks.md`、`docs/superpowers/plans/2026-10-30-recording-stage-a.md`
- B：`docs/lightweight-dish-checks.md`、轻量拆菜计划与设计稿
- C：`docs/dish-nutrition-checks.md`

推荐在对应代码验证后单独形成`docs:`提交，或与直接功能提交一同提交；不得先把“完成回执”提交成已验证，而代码仍未形成可复现提交。

## 跨批次共享文件

以下11个文件每个只在本节列一次：

- `src/app/AppShell.tsx`：简化应用外壳文字，属于整体轻量化。
- `src/features/nutrition/components/FoodItemRow.tsx`：同时承载日常份量、包装入口和食材参考提示。
- `src/features/nutrition/components/FoodMealEditor.tsx`：接入自然输入说明、包装编辑、做法澄清、菜谱和营养预览。
- `src/features/nutrition/components/MealList.tsx`：回看输入说明、份量文字和折叠食物明细。
- `src/features/nutrition/components/RecipeEditor.tsx`：同时接入做法候选、食材参考选择和菜品营养显示。
- `src/features/nutrition/domain/food.ts`：同时新增包装未选基准、做法归属/澄清和日常份量文字。
- `src/features/nutrition/foodFlow.test.tsx`：调整整体记餐流程断言。
- `src/features/nutrition/mobileEntry.test.tsx`：调整手机入口与轻量交互断言。
- `src/features/nutrition/quickRecipe.test.tsx`：同时覆盖菜谱轻量化、做法和营养入口。
- `src/styles/app.css`：A、B、C及整体轻量界面共享样式。
- `src/test/chooseOption.ts`：为新增选项交互提供共享测试帮助。

**可提交性结论：** A、C和D高度互相依赖，B的前端部分也进入同一共享层。实际已将这些前端/领域改动整理为`<private-stage-commit>`“轻量记录与菜品营养闭环”集成提交，并以直接测试、完整测试、类型检查和构建证明该边界可复现；没有按文件名强拆出不能构建的中间历史。

## 每批验证命令

候选服务端规则提交：

```powershell
npm.cmd run test:server
```

前端/领域集成提交至少运行A、B、C各自的直接测试，以及：

```powershell
npm.cmd test -- src/features/nutrition/foodFlow.test.tsx src/features/nutrition/mobileEntry.test.tsx src/features/nutrition/quickRecipe.test.tsx --maxWorkers=2
npm.cmd run typecheck
npm.cmd run build
```

形成发布候选前运行：

```powershell
npm.cmd test -- --maxWorkers=2
npm.cmd run test:server
npm.cmd run typecheck
npm.cmd run build
```

实际界面仍需要320px、390px和可用真机检查；本轮浏览器控制不可用，自动化测试和HTTP检查没有被当作触控、键盘、文本密度或长内容验收。

## 后续文档边界

代码拆分已经完成；本批19份文档已完成当前边界对齐与历史快照标记，历史测试数和资产名按原日期保留，不改写当时证据。当前新AI候选不生成、保存或计算模型营养，共享契约只兼容旧响应和旧记录；营养来自本地参考、包装与本人手动值，由确定性程序计算，知识库未匹配时保持未知。下一步只保留真机确认、远端安全核对和alpha发布条件评估；`v0.2.0-alpha.1`仍未发布，未推送、合并或打tag。
