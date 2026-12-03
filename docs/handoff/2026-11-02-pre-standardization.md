# 标准化前工作区基线

状态：验收证据
日期：2026-11-02（Asia/Shanghai）

## Git 基线

- 仓库：`<repo-root>`
- 分支：`implementation/phase-1`
- HEAD：`<private-stage-commit>`
- 包版本：`0.1.0`
- 标准化开始前业务改动：57项，暂存0项
- 标准化设计稿和实施计划加入后：59项，暂存0项
- GitHub远端地址已配置；当前分支无上游，远端历史尚未重新核对
- 提交身份已按用户明确提供的信息配置到当前仓库；未修改全局Git配置

2026-11-02新运行的只读基线检查：

- `npm.cmd test -- --maxWorkers=2 --reporter=dot`：39个测试文件、515项测试通过
- `npm.cmd run test:server`：60项服务端检查通过

这些结果只证明本次命令对应的当前本地工作区，不代表远端、部署或真实模型质量。

## 原57项业务改动

### 已修改文件（31）

- `server/dishAi.mjs`
- `server/dishIdentity.node-test.mjs`
- `server/dishInputFacts.mjs`
- `server/dishProviderResult.mjs`
- `server/dishReliability.node-test.mjs`
- `src/app/AppShell.tsx`
- `src/features/nutrition/components/AiEnergyCaution.tsx`
- `src/features/nutrition/components/DishSuggestion.tsx`
- `src/features/nutrition/components/FoodItemRow.tsx`
- `src/features/nutrition/components/FoodMealEditor.tsx`
- `src/features/nutrition/components/MealList.tsx`
- `src/features/nutrition/components/PreparationFields.tsx`
- `src/features/nutrition/components/RecipeEditor.tsx`
- `src/features/nutrition/components/dishSuggestion.css`
- `src/features/nutrition/components/foodEditorDraft.ts`
- `src/features/nutrition/dishSuggestionEntry.test.tsx`
- `src/features/nutrition/domain/dishRequestContext.test.ts`
- `src/features/nutrition/domain/dishRequestContext.ts`
- `src/features/nutrition/domain/dishSuggestion.ts`
- `src/features/nutrition/domain/food.ts`
- `src/features/nutrition/domain/foodCalculation.ts`
- `src/features/nutrition/domain/foodCatalog.ts`
- `src/features/nutrition/domain/foodParser.ts`
- `src/features/nutrition/domain/foodValidation.ts`
- `src/features/nutrition/domain/types.ts`
- `src/features/nutrition/domain/validation.ts`
- `src/features/nutrition/foodFlow.test.tsx`
- `src/features/nutrition/mobileEntry.test.tsx`
- `src/features/nutrition/quickRecipe.test.tsx`
- `src/styles/app.css`
- `src/test/chooseOption.ts`

### 未跟踪文件（26）

- `docs/dish-nutrition-checks.md`
- `docs/lightweight-dish-checks.md`
- `docs/recording-stage-a-checks.md`
- `docs/superpowers/plans/2026-10-30-lightweight-dish.md`
- `docs/superpowers/plans/2026-10-30-recording-stage-a.md`
- `docs/superpowers/specs/2026-10-30-lightweight-dish-design.md`
- `server/dishPreparation.node-test.mjs`
- `shared/dishInputFacts.d.mts`
- `shared/dishInputFacts.mjs`
- `shared/dishPreparation.d.mts`
- `shared/dishPreparation.mjs`
- `src/features/nutrition/components/NutritionAmounts.tsx`
- `src/features/nutrition/components/PackageFoodEditor.tsx`
- `src/features/nutrition/components/nutritionAmounts.css`
- `src/features/nutrition/components/packageFood.css`
- `src/features/nutrition/components/packageFoodDraft.ts`
- `src/features/nutrition/dishNutritionDisplay.test.tsx`
- `src/features/nutrition/dishPreparationFlow.test.tsx`
- `src/features/nutrition/domain/dishIngredientReferences.ts`
- `src/features/nutrition/domain/ingredientNutritionReference.test.ts`
- `src/features/nutrition/domain/ingredientNutritionReference.ts`
- `src/features/nutrition/domain/naturalFoodText.test.ts`
- `src/features/nutrition/domain/packageBasis.test.ts`
- `src/features/nutrition/ingredientReferenceEntry.test.tsx`
- `src/features/nutrition/packageFood.test.tsx`
- `src/features/nutrition/recordingStageA.test.tsx`

## 本次标准化新增文件

下列文件不属于上述57项业务改动：

- `docs/superpowers/specs/2026-11-02-documentation-git-versioning-standardization-design.md`
- `docs/superpowers/plans/2026-11-02-documentation-git-versioning-standardization.md`
- 本基线文件

标准化文档使用明确路径单独暂存和提交，不把业务文件混入文档提交。

## 敏感和私人资料边界

- `.env`、`.env.*`和`.qa/`继续由`.gitignore`排除；允许跟踪的`.env.example`只包含公开空模板。
- 不读取、输出或提交密钥、令牌、真实餐食和身体数据。
- `<private-project-notes>`位于产品仓库外，不加入Git。
- 本地Git作者身份只写入本仓库`.git/config`，不写入项目文档，也不修改全局配置。

## 恢复与禁止操作

- 不使用`git reset --hard`、`git clean`或`git checkout --`覆盖当前改动。
- 不使用force push覆盖远端历史。
- 不根据旧HEAD推断工作区干净。
- 不把本文件当作代码备份；真正的保护依赖后续按逻辑拆分、验证并提交原57项业务改动。
- 若实际文件集合与本基线不一致，先停止并核对新增差异，不自动删除或恢复。
