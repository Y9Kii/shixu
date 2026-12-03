# 食序第二轮手机体验 Implementation Plan

> 公开前技术阶段记录（已脱敏）。其中旧PR编号、旧SHA和机器操作属于私有开发阶段，不对应本公开仓库历史，也不是当前待执行任务；当前入口见仓库README与CURRENT。

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** 简化菜谱录入，修复无单位食物识别，集中选择特殊情况，完整解释营养参考，统一选择器。

**Architecture:** 本地确定性解析与有限菜名模板，不引入远程服务。配料继续复用现有ItemDraft/buildItem计算与存储，简洁模式仅收拢界面。个人资料兼容新增可选特殊情况数组，营养百分比说明与g数值分别建模。最后引入统一选择器并迁移相关交互测试。

**Tech Stack:** React19、TypeScript、Vite、Vitest、Testing Library、原生CSS、已有Lucide。

## Global Constraints

- 该阶段已批准实施移动端改进方案；保持墨绿暖白/轻盈日常方向，不引入远程AI/云端/新运行依赖。
- unknown/null不等于0；mL不等于g；菜谱子项只计一次；包装和手动明确值优先。
- 不从菜名猜食材数量或油量，不把模板当实际菜谱证据；允许先保存不完整记录。
- 旧记录、旧个人资料和历史目标快照读取不迁移写回，不清真实浏览器数据。
- 自动建议沿用已核验2017/2018标准和已有2023BMR研究适用范围，不自动扩大人群、不称2023完整表。
- 同一手机预览来源192.0.2.10:4173，保留现有开发分支implementation/phase-1及运行服务；构建完成才更新dist。
- 普通交互不新增重复确认，仅替换已填内容时复用确认。触控至少44px，320px宽/200%字号/深浅主题可用。
- 使用环境中的Git/Node命令；每个任务先验证、再实现、相关回归/typecheck后提交。使用仓库级确认的隐私身份，不修改全局Git身份；历史阶段不直接推送。

## Workspace decision

沿用已服务手机预览的产品目录和既有开发分支，当前基线<private-stage-commit>、工作区干净。此次不更换目录、origin或本地存储来源。任务按序执行，不并行修改产品文件。内部ledger放`.superpowers/sdd/2026-10-28-mobile-round2/`；私人进度文档由主代理维护。

### Task 1: 食物简称解析、菜名模板与简洁配料

**Files:**
- Modify: `src/features/nutrition/domain/foodParser.ts`
- Create: `src/features/nutrition/domain/recipeTemplates.ts`, `recipeTemplates.test.ts`, `shorthand.test.ts`
- Modify: `src/features/nutrition/components/FoodItemRow.tsx`, `FoodMealEditor.tsx`, `RecipeEditor.tsx`, `foodEditorDraft.ts`, `recipe.css`
- Create when sharing parent/ingredient annotation controls: `src/features/nutrition/components/ItemAnnotations.tsx`.
- Test: `src/features/nutrition/recipeEntry.test.tsx`, new `quickRecipe.test.tsx`

**Interfaces:**
- Existing `parseFoodText(rawText:string):ParsedFoodText`, `itemDraft(FoodItem):ItemDraft`, `patchItemDraft(ItemDraft,Partial<ItemDraft>):ItemDraft` stay compatible.
- Produce `recipeTemplate(name:string):{name:string;ingredients:FoodItem[]}|null`, each result fresh IDs, raw ingredients with explicit catalog sources only when known; unknown oil remains unknown.
- Add optional `compact?:boolean` to FoodItemRow; ordinary row behavior unchanged. Details use the same actual fields, no hidden duplicate inputs.

- [x] Write regression tests before implementation. Example:
```ts
it.each(['1鸡蛋','鸡蛋1','一鸡蛋','鸡蛋一','１ 鸡蛋'])('parses %s', raw => {
 const p=parseFoodText(raw);
 expect(p.items[0]).toMatchObject({name:'鸡蛋',rawText:raw,quantity:{amount:1,unit:'piece'}});
});
```
Also mixed text, Chinese numbers, ambiguous米饭100/油10,维生素B1/name digits,裸蛋白质20g unchanged. Infer count only known countable names; leave ambiguous quantity/unit unresolved with visible prompt; do not strip food name digits globally.
- [x] Run `npm.cmd test -- src/features/nutrition/domain/shorthand.test.ts` and record expected failure.
- [x] Implement controlled numeric normalization after preserving rawText; recognize omitted units with bounded countable-name grammar. Derive visible inference/missing-unit hints in UI without breaking saved schema/history.
- [x] Test fresh tomato egg template aliases, no guessed amounts, oil placeholder, unknown dishes null, no repeated ingredient IDs. Implement:
```ts
recipeTemplate('西红柿炒鸡蛋') // 番茄(生)、鸡蛋(生)、用油待补，各amount:null
```
No new nutrient data records; source 170457/171287 already verified; oil not silently olive oil.
- [x] Add flow tests: organize番茄炒蛋→拆成食材; recipe name match suggestion→template; quick bulk ingredients; existing ingredients replacement confirm; save/reload/half share literal267.4/133.7. First run failing, then implement. Keep normal food record option; template conversion must not keep original dish as an extra top-level duplicate.
- [x] Compact rows show name/amount/unit/summary; full preparation/source/annotations/history in per-row details. Show unknown oil and seasoning reminder without invented0. Default share整份/一半/custom; custom opens old ratio/cookedWeight fields, preserving existing saved ratios. Bulk text and template replacement confirmation reuse ConfirmDialog.
- [x] Converting an already annotated ordinary dish preserves and clearly displays its parent overrides; parent label/manual values remain editable through shared ItemAnnotations fields, collapsed by default. Regression500→400 after conversion must persist while ingredients stay intact. Do not strand an overriding nutrition value in an inaccessible field.
- [x] Run focused parser/recipe/food mobile flows + typecheck. If old test relied on now-collapsed controls, explicitly open details/custom share first and preserve behavior assertions. Run full tests once before commit. Commit task and write report with RED/GREEN evidence.

### Task 2: 特殊情况、完整营养参考说明

**Files:**
- Create: `src/features/nutrition/domain/profileConditions.ts`, `profileConditions.test.ts`, `src/features/nutrition/components/SpecialConditions.tsx`, new focused flow tests.
- Modify: `domain/recommendations.ts`, `recommendations.test.ts`, `components/ProfileForm.tsx`, `ReferenceDisplay.tsx`, `DailySummary.tsx`, `personalReference.test.tsx`
- Modify: focused personal CSS (new `personal.css` or existing personal section only).

**Interfaces:**
- Add `PersonalProfile.specialConditions?:SpecialCondition[]` optional. Define enum including pregnancy, lactation, medicalDiet, unsure, legacyPregnancyLactation; [] explicitly none.
- Produce `profileConditions(profile:PersonalProfile|undefined):SpecialCondition[]` for legacy mapping; `applyProfileConditions(profile,conditions):PersonalProfile` maps back compatible booleans; `isOrdinaryAdultProfile(profile):boolean` shared by recommend + display.
- Expose shared macro ratio metadata and a focused view helper if needed. ReferenceValue.unit remains g/mg/ug/kcal; never store percentages as g. `targetsForDate`, adopted snapshots/versions stay compatible.

- [x] Write tests for new profile defaults vs existing unknown mapping; old healthy=false, pregnant=true uncertainty; mutually exclusive none/unsure and combined special conditions; validate enum duplicates/invalid combinations. Run to expected RED before implementation.
- [x] Implement optional enum-array validation and centralized mapping. New unsaved profile shows none explicitly and saves/adopts corresponding flags; loaded unknown remains unsure. One special conditions entry replaces two persistent checkboxes; multiple special states select, none/unsure mutually exclusive. Persist only on save/adopt. Special states retain manual targets and block ordinary adult recommendations.
- [x] Test recommend/targets/display with missing activity, no energy, manual energy with adopted eligible profile, out-of-scope profiles, custom macros, legacy energy-only, old historical dates. Use real repository fixtures and literal values, e.g.2250kcal→fat50–75g; unsupported auto-energy must not block valid ordinary nutrition ratio display.
- [x] Implement: fixed energy/P/carbs/fat/fiber presentation. No absent blank recommendation: show setup/action or reason. Eligible ordinary nutritional profile without energy shows existing standard fat20–30%E/carbs50–65%E as explanatory text with g conversion instruction. Existing adopted eligible nutrient reference snapshot + valid energy can derive grams without altering historical stored objects; explicit manual macro always wins. Legacy energy alone cannot establish population eligibility. Profile-only edits never replace adopted goals. VitaminsC/D retained with honest unknown intake.
- [x] Reference preview contains P/carbs/fat/fiber, including reasons if not generated; header/source indicate energy baseline manual vs estimated. Preserve original snapshot display and old unknown warnings. No unverified new medical values; this task changes UX, not guideline coefficients.
- [x] Related tests/typecheck/full tests once, commit with report RED/GREEN evidence. Keep selects native for now; Task3 replaces them.

### Task 3: 统一选择器、交互与整体验证

**Files:**
- Create: `src/shared/SelectField.tsx`, `SelectField.test.tsx`, `select.css`, `src/test/chooseOption.ts`
- If sharing the single/multi chooser surface: `src/shared/ChoicePanel.tsx` with its behavior covered by SelectField/SpecialConditions tests; keep each component focused rather than growing a monolithic selector.
- Modify: `components/PreparationFields.tsx`, `FoodItemRow.tsx`, `FoodMealEditor.tsx`, `RecipeEditor.tsx`, `ProfileForm.tsx`, `SpecialConditions.tsx`, `FactsFields.tsx`, `NutrientFields.tsx`, and other relevant select call sites discovered by `rg '<select' src`.
- Modify existing tests with native select event assertions to exercise real custom chooser clicks/options; do not add test-only production hidden selects/events.

**Interfaces:**
- `SelectField({label,value,options,onChange,id?,disabled?,className?})`, options `{value:string,label:string,description?:string,disabled?:boolean}[]`; single-select actual trigger button + listbox/dialog.
- If special conditions is multi-select, reuse chooser panel primitives/styles with aria-multiselectable and explicit finish action; changing conditions marks dirty but only existing profile save persists.
- `chooseOption(label:string,value:string,index?:number):void` test helper uses real trigger and option clicks; keep selected labels checked by text/aria, not fabricated value on a button.

- [x] Write actual chooser harness test: keyboard open→arrows→Enter changes selection, Escape restores trigger focus, outside close, option disabled, repeated instances only one open, long names. Run expected RED.
- [x] Implement no-dependency component; use app theme tokens even if portal outside app by applying copied data-theme/app-frame or choose anchored portal-free top-layer dialog with inherited tokens. Default white/green rounded outline. Desktop adjacent popover, mobile bounded bottom sheet scrollable. Avoid clipping by overflow/parent details. Safe IDs via useId; no nesting button in label that ambiguously binds other inputs. Trigger type=button.
- [x] Keyboard/focus: appropriate combobox/listbox/dialog ARIA; arrows/Home/End/Enter/Escape, Tab and outside close, return focus when dismissed, no global key traps without cleanup; mobile modal trap only when modal. Scroll selected option into view with browser capability guard for jsdom. Handle disabled/unmount and single-open coordination without leaking listeners.
- [x] Migrate relevant selects; replace previous native tests with actual chooser semantics and preserve nutrition source none/explicit/unit roundtrip assertions. Settings sex/activity and special conditions follow same styling. Include theme/form inline selectors to avoid mixed system menus on used flows.
- [x] Browser-discovered integration fix: RecipeEditor replacement ConfirmDialog currently portals to document.body outside `.app-frame` and loses theme tokens (observed transparent background/black text in dark). Mount shared surfaces/this confirmation inside the owning theme root outside the form, or explicitly inherit scoped theme tokens; preserve non-submitting confirm/cancel behavior. Add a focused owning-root/interaction regression and verify dark/light actual computed colors.
- [x] Resolve only the converted dish's unrecognized hint after explicit 拆成食材, preserving all other unrecognized original fragments and stored rawText; add flow regression. Root browser observed stale 番茄炒蛋 未识别 warning after successful conversion.
- [x] Run related tests, typecheck, full tests and build; no network/model requests. Commit and report scope plus test evidence. Root performs independent production browser check and final whole-branch review after this task.

## Root completion checklist

- [x] Per-task spec+quality review with fixed diff packages, repair Important findings before next task.
- [x] Whole-branch review after all tasks; address remaining findings with scoped verification.
- [x] Final full tests/typecheck/build/diff check and actual4173 HTTP desktop Chrome mobile dimensions, snapshots with synthetic fresh profile. No pageerrors/horizontal overflow at320/390/768/1280 and200%字号, dark/light chooser.
- [x] Update private proposal/progress/handoff and product acceptance docs with actual evidence, pending user's own phone retest explicit. Commit final docs locally; private GitHub backup update remains separate safe connector operation if performed, never force-push divergent history.
