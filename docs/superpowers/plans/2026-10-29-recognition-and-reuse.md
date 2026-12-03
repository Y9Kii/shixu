# 首次识别与个人复用 Implementation Plan

> 公开前技术阶段记录（已脱敏）。其中旧PR编号、旧SHA和机器操作属于私有开发阶段，不对应本公开仓库历史，也不是当前待执行任务；当前入口见仓库README与CURRENT。

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 让首次菜名生成可改配料，让确认后的餐食能重复使用，并保护全部旧记录。

**Architecture:** 独立个人库Repository＋MealInput复制函数；AI同源客户端/Node服务端/受限共享JSON契约；组件只负责候选预览与采用，计算继续使用现有domain。

**Tech Stack:** 已安装React19/TypeScript/Vite/Vitest；Node24内置http/fetch；沿用CSS/lucide，不新增运行时依赖。

## Global Constraints

- 用户已批准实施；在现有implementation/phase-1工作，不中断当前手机预览，不新建未经要求的用户任务。
- 不清空用户存储，不读真实个人餐食，不上传身体数据；无密钥不得声称已真实接通模型。
- 原文/明确营养优先，unknown!=0，mL!=g，配料只计一次，修改本餐不改历史/模板。
- 测试先行；使用合成数据。每任务提交前定向测试/typecheck/diff检查，审查后再继续。
- 产品色彩/圆角/菜单沿用现有主题与组件；所有外部免费条件核对官方来源，密钥不进入前端。

---

### Task 1: 餐食重记与最小个人常吃

**Files:** 新建domain/mealReuse.ts、data/PersonalFoodRepository.ts、data/localPersonalFoodRepository.ts及对应测试；新建components/PersonalFoodPicker.tsx和reuse.css；修改FitnessApp.tsx、FoodMealEditor.tsx、MealList.tsx、HistoryView.tsx、main.tsx（若依赖注入需要）。

**Interfaces:**

```ts
interface PersonalFoodTemplate { id: string; name: string; input: MealInput; revision: number; createdAt: string; updatedAt: string }
interface PersonalFoodRepository {
  list(): Promise<PersonalFoodTemplate[]>;
  create(name: string, input: MealInput): Promise<PersonalFoodTemplate>;
  remove(id: string, revision: number): Promise<void>;
}
// Produces new IDs for food items/recipe descendants; retains annotations.
function copyMealForDate(input: MealInput, date: string): MealInput;
// FoodMealEditor accepts seed?: MealInput separately from record (new vs update).
```

- [x] 先写domain测试：昨天input复制到今天，递归ID不相同，改副本不改变原餐，标签/mL/配方份额保留；运行见RED。
- [x] 先写存储测试：旧餐食键不变、模板存取/删除/同名独立、损坏/额度失败保留；运行见RED。
- [x] 实现复制及独立版本键shixu.personal-library.v1，validateMeal/normalizeIntake复用校验，返回深副本，删除revision保护。
- [x] 先写真实组件流程：历史再记→今天草稿→保存新餐；存常吃命名→新记餐选择→调整→保存→刷新→原餐/模板未变；运行见RED。
- [x] 实现各入口、轻量命名/选择/删除（主题组件），错误保留、删除确认、不意外提交。不默认展开巨大列表；入口少而清晰。默认不替换非空草稿，采用确认遵循现有ConfirmDialog。
- [x] 执行定向Vitest/typecheck/diff检查；保存报告；提交feat: add personal meal reuse。独立审查范围和质量。

Task1交付：<private-stage-commit>＋<private-stage-commit>；27文件366测试、typecheck/build/diff通过，独立规格/质量审查批准。真实4173合成浏览器复用流程通过；320/390/1280无横溢，实际动作触控高度45.98px。完整证据保留本计划ledger/report/review。

### Task 2: AI契约、最小服务端与客户端

**Files:** 新建shared/aiDishContract.ts（根shared供Node与浏览器读取，可用.mjs＋声明文件）、server/dishAi.mjs、server/index.mjs、对应测试；src/services/ai/dishClient.ts；修改package.json/scripts、vite.config.ts、.env.example及server/README.md。

**Interfaces:**

```ts
type AiDishRequest = { text: string }; // only current description, max1000chars
type AiDishIngredient = {
  name: string; amount: number | null; unit: 'g'|'ml'|'piece';
  preparation: string; quantityBasis: 'provided'|'estimated'|'unknown'; reason: string;
  estimatedPer100g?: { energy: number|null; protein:number|null; fat:number|null; carbs:number|null; fiber:number|null };
  nutritionReason?: string;
};
type AiDishSuggestion = { version:1; dishName:string; summary:string; ingredients:AiDishIngredient[]; questions:string[] };
// POST /api/dish-suggestions -> { suggestion: AiDishSuggestion, provider:string, model:string }
// GET /api/ai-status -> {configured:boolean}; never returns key.
// browser function requests same-origin endpoint; accepts AbortSignal; no personal data fields.
```

- [x] 测试先行：POST仅描述，拒绝额外个人字段/过长/畸形JSON，模型结构/单位/有限非负数/理由校验；无key503，429/超时/坏JSON不泄密，不自动重试付费。
- [x] 实现共享校验、中文JSON提示（不造权威引用；未知留空；估算假设且热量偏高有理由）、厂商固定配置调用。选择官方核实免费模型，默认无key禁用，不把凭据写入日志/响应。
- [x] 实现Node服务：http路由及健康状态；默认127.0.0.1:8787；请求/响应字节上限、有限并发、超时与断连取消；同源Origin/Host检查与明确本地预览允许项，拒绝跨站/任意模型/任意URL代理。可同源静态托管dist（路径规范化、只读已构建产物）以便手机使用；服务不做公网无认证部署。
- [x] 客户端测试真实fetch边界合成Response：503提示、取消/超时、schema拒绝，返回不执行内容。实现状态查询+请求接口；Vite dev/preview代理到回环8787，不改变既有4173链接。
- [x] npm.cmd run test/typecheck；Node测试若单独runner加入test:server并实际运行；.env.example仅示例，不写真实key；提交feat: add bounded dish suggestion service。独立审查。

Task2交付：<private-stage-commit>；17 Node测试与378 Vitest测试、typecheck/build、实际dev/preview代理测试通过，独立规格/质量审查批准。当前服务仅AI端点，不做可选静态托管（沿用Vite预览），不提供公网账户。真实Key配置及模型烟测独立记录，不计入合成测试证据。

### Task 3: 候选预览、原料数据与串联

**Files:** 新建components/DishSuggestion.tsx、domain/dishSuggestion.ts和测试；修改FoodMealEditor.tsx/RecipeEditor.tsx的最小接入、ingredientSources.ts/foodCatalog.ts/preparation.ts；更新数据来源文档。

**Consumes:** Task1个人库和seed接口；Task2契约/API客户端。所有新props可选以兼容已有测试/旧入口。

- [x] 先核查并记录至少辣椒/明确猪肉部位的官方原料营养，新增不可变ID；不能改8条旧记录含义。
- [x] 写RED domain测试：模型量为估算标明；未知不为0；数据库参考胜模型；泛称肉不自动确认为猪瘦肉；父标注不丢；无g映射不换mL；不重复计算。
- [x] 转换为现有FoodItem/Recipe，营养推断使用estimate/source note，不携带模型伪造URL；用户原有明确值保留。缺信息显示questions。
- [x] 写RED组件测试：未知菜点击AI→加载→预览→采用进入配料；个人配方/本地模板优先；手改/删除/取消/超时/迟到/重新整理/离开编辑保护；非空配料替换确认；未配置有清晰提示但手工仍可记。
- [x] 实现轻量候选预览、采用/取消/重试，与原主题一致。采用后可继续修改，再经原保存→个人常吃→第二次复用。没有真实模型不把fixture作为产品兜底。
- [x] 定向回归/typecheck/build；提交feat: connect dish suggestions to food logging。独立审查。

Task3交付<private-stage-commit>＋<private-stage-commit>：401 Vitest＋17 Node（修复前整轮）、修复后28项定向/typecheck/diff；独立审查发现甜椒/青椒品种歧义自动匹配，已修并复审通过。新增4条核验原料、总12条；真实生产Chrome使用合成网络边界验证候选采用466.8/保存刷新/个人复用486.8/原餐模板不变/取消迟到/未配置手工保存/深浅色3203901280，全部通过。这些不等于真实模型质量验证。

### Task 4: 全流程验收、文档与交付

实测后的必要修整：用户通过标准API Key成功完成免费glm-4-flash-250414最小调用（HTTP200/有效JSON/934ms）；4.7-Flash在该时段20s超时及1305平台过载。轻量型号食材返回暴露可选营养字段层级歧义，严格校验拒收。新增本轮ledger的task-4-runtime-brief.md：改为一个固定的官方免费轻量型号（不是自动或付费回退），完整嵌套示例/简洁候选输出、认证失败指引、模型转录来源待核对文案，再实测。校验、20s时限和旧记录规则不降低，费用不授权充值。此为已批准范围内的可行性修整，不声称每次成功或永久免费。

- [x] 完成上述运行期修整的TDD/定向测试、审查与实际烟测；记录失败和耗时，不能仅用fixture证明模型。

- [x] 全量npm.cmd test、typecheck、build、server测试和git diff --check，记录实际输出。
- [x] 独立Chrome合成数据验证：昨天复制今天、个人配方刷新/删后历史、AI未配置、受控接口fixture取消/迟到/失败/采用/保存刷新、320/390/1280/深浅主题；真实接口若未有key明确待验，不伪造。
- [x] 广泛最终审查一次；重要问题单次集中修复和定向复审。已整理food-first-checks、roadmap及私人接续文档，回执由收尾同步。
- [x] 构建后检查4173实际资源与页面；保持用户旧数据；业务源码已提交。私有备份的执行回执独立保存在私人handoff，按expected SHA/force=false更新，禁止force-push修复不同历史。
- [x] 准备交付说明：本地可用、用户标准API Key已验证、真实成功与失败、仍无公网/云同步；不以fixture冒充模型质量。

最终业务<private-stage-commit>：427 Vitest/21 Node/typecheck/build/diff通过，I1与M1定向复审关闭无新重要问题。三组生产Chrome流程通过；真实辣椒炒肉/蒜蓉西兰花可拆候选、自创名可澄清、已知分量可记录部分营养；宫保鸡丁存在超时/格式错误，不声称已稳定。营养估算有新候选质量提示，不对旧记录或手动/包装/DB做静默修改。[详细验收](../../recognition-reuse-checks.md)。源码私有备份不等于餐食云同步，精确Git树与回执由本地handoff维护，避免在提交中自引用本次提交SHA。
