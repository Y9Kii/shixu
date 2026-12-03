# 本地营养知识库与区间计算基础 Implementation Plan

> 公开前技术阶段记录（已脱敏）。其中旧PR编号、旧SHA和机器操作属于私有开发阶段，不对应本公开仓库历史，也不是当前待执行任务；当前入口见仓库README与CURRENT。

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 建立离线、版本化的300–500种基础食材知识库、确定性实体匹配、营养区间计算与可复现评估基线，并让高置信基础食材在现有记餐流程中自动得到营养。

**Architecture:** 使用提交到仓库的结构化源数据和确定性生成脚本产生浏览器可直接加载的目录快照；匹配流程按名称/别名召回、结构化属性过滤、保守决策分层运行，不使用生成式模型。区间计算作为独立领域模块，现阶段只把高置信点值接入现有`FoodReference`，中低置信区间与澄清接口供后续手机UI计划调用。

**Tech Stack:** React 19、TypeScript 7、Vite 8、Vitest 5、Node.js内置测试与脚本；无新增运行时依赖。

## Global Constraints

- 本计划只实现设计规范的阶段一；三段式手机卡片与AI拆菜接入另写UI计划，本地语义向量召回另写实验计划。
- 运行时完全离线，不请求外部营养API，不调用大模型，不增加密钥或收费服务。
- 目录最终包含300–500种高频基础食材；自动匹配或范围回退记录必须具备能量、蛋白质、脂肪、碳水和纤维五项核心值。
- 完整菜名不得直接绑定标准整菜营养；本计划的匹配入口只处理单个食材。
- 高置信自动采用精确率目标至少99%，错误自动匹配率目标低于1%，Recall@3目标至少95%；没有测量不得写成已达到。
- 本地检索p95目标不超过100ms；性能报告记录设备、Node/浏览器版本、样本量和冷暖状态，不使用易波动的100ms断言阻塞普通CI。
- 生熟、品种、部位、带皮、带骨/壳和量纲冲突不得自动采用。
- 每项最多两个澄清问题的约束体现在领域返回结构中；本计划不实现追问UI。
- 既有目录ID保持不变；旧`FoodReference`继续可读，新增字段必须可选，不迁移、不重算、不删除真实餐食。
- 用户手动、包装标注和当前已验证的本地参考继续优先；知识库匹配不得覆盖这些事实。
- 不推送、部署、打tag或发布`v0.2.0-alpha.1`；每个任务形成独立本地提交。

---

## 文件结构

### 新建

- `data/nutrition/local-food-catalog.v1.json`：人工核验、版本化的目录源数据；不由浏览器直接读取。
- `data/nutrition/evaluation/entity-matching.v1.jsonl`：合成或人工构造的实体匹配标注集，不含真实餐食。
- `scripts/build-local-food-catalog.mjs`：校验源数据并确定性生成浏览器目录快照。
- `scripts/build-local-food-catalog.node-test.mjs`：验证生成器拒绝重复ID、缺失核心营养和非法范围，并保证相同输入产生相同输出。
- `src/features/nutrition/data/localFoodCatalog.generated.ts`：生成文件；只由生成脚本改写。
- `src/features/nutrition/domain/localFoodKnowledge.ts`：知识库类型、运行时校验和按ID查询。
- `src/features/nutrition/domain/localFoodKnowledge.test.ts`：快照、兼容ID和准入规则测试。
- `src/features/nutrition/domain/foodQuery.ts`：名称规范化与品种、部位、生熟、皮脂、骨壳属性提取。
- `src/features/nutrition/domain/foodQuery.test.ts`：查询解析回归。
- `src/features/nutrition/domain/foodMatcher.ts`：确定性召回、属性过滤、排名、分层决策和澄清描述。
- `src/features/nutrition/domain/foodMatcher.test.ts`：精确、别名、歧义、冲突和拒绝测试。
- `src/features/nutrition/domain/nutritionRange.ts`：单食材区间、可食部换算、整餐求和与份额缩放。
- `src/features/nutrition/domain/nutritionRange.test.ts`：区间边界与异常保护测试。
- `src/features/nutrition/evaluation/localFoodBenchmark.ts`：Recall@3、MRR、自动精确率、错误自动匹配率、拒绝正确率和Wilson区间计算。
- `src/features/nutrition/evaluation/localFoodBenchmark.test.ts`：读取固定标注集并输出、断言可复现指标。
- `docs/evaluation/local-food-baseline.md`：记录实际执行环境、数据版本、样本量、结果、失败样本和未测量项。

### 修改

- `package.json`：加入目录生成、脚本测试和目录评估命令。
- `src/features/nutrition/domain/foodCatalog.ts`：保留现有导出名，改为版本化知识库的兼容适配器。
- `src/features/nutrition/domain/ingredientSources.ts`：把现有食材移入源数据后改为兼容导出或删除重复定义。
- `src/features/nutrition/domain/dishIngredientReferences.ts`：保留既有ID和值，并从统一快照取数。
- `src/features/nutrition/domain/food.ts`：为新引用增加可选快照版本和匹配方式。
- `src/features/nutrition/domain/foodValidation.ts`：验证新增可选字段，同时接受旧引用。
- `src/features/nutrition/domain/foodParser.ts`：只对高置信、属性兼容的单食材建立已确认引用。
- `src/features/nutrition/domain/foodCalculation.ts`：通过兼容目录读取新条目，不改变包装和手动覆盖优先级。
- `src/features/nutrition/domain/dishSuggestion.ts`：继续只让精确本地食材建立引用，不能用模糊候选自动绑定。
- `src/features/nutrition/domain/dishSuggestion.test.ts`、`src/features/nutrition/domain/food.test.ts`、`src/features/nutrition/domain/naturalFoodText.test.ts`：覆盖新目录与历史兼容。
- `docs/evaluation/README.md`、`docs/architecture/overview.md`、`docs/handoff/CURRENT.md`：记录实际实现边界、指标和未完成项。

---

### Task 1: 定义知识库、属性与区间契约

**Files:**
- Create: `src/features/nutrition/domain/localFoodKnowledge.ts`
- Create: `src/features/nutrition/domain/localFoodKnowledge.test.ts`
- Modify: `src/features/nutrition/domain/foodCatalog.ts`

**Interfaces:**
- Produces: `LocalFoodCatalogSnapshot`、`LocalFoodEntry`、`FoodAttributes`、`NumericRange`、`CatalogBasis`、`validateLocalFoodCatalog(snapshot)`、`findCatalogEntry(snapshot, id)`。
- Consumers: Tasks 2–8全部依赖这些名称和字段；后续任务不得另建第二套食材属性类型。

- [ ] **Step 1: 写知识库准入失败测试**

```ts
import { describe, expect, it } from "vitest";
import {
  validateLocalFoodCatalog,
  type LocalFoodCatalogSnapshot,
} from "./localFoodKnowledge";

const valid: LocalFoodCatalogSnapshot = {
  version: "test-v1",
  sourceDigest: "sha256:test",
  entries: [{
    id: "usda:test-apple",
    name: "苹果（带皮，生，可食部）",
    aliases: ["苹果"],
    attributes: {
      category: "fruit",
      state: "raw",
      skin: "withSkin",
      edibleBasis: "edible",
    },
    basis: { amount: 100, unit: "g" },
    nutrients: { energy: 52, protein: 0.26, fat: 0.17, carbs: 13.81, fiber: 2.4 },
    portions: [],
    source: { name: "USDA FoodData Central", version: "test", url: "https://fdc.nal.usda.gov/" },
  }],
};

describe("local food catalog contract", () => {
  it("accepts a complete, versioned entry", () => {
    expect(() => validateLocalFoodCatalog(valid)).not.toThrow();
  });

  it("rejects a missing core nutrient and an inverted range", () => {
    const broken = structuredClone(valid);
    delete (broken.entries[0].nutrients as Partial<typeof broken.entries[0].nutrients>).fiber;
    broken.entries[0].edibleRatio = { min: 0.8, max: 0.5 };
    expect(() => validateLocalFoodCatalog(broken)).toThrow("本地食材目录不正确");
  });
});
```

- [ ] **Step 2: 运行测试并确认RED**

Run: `npm.cmd test -- src/features/nutrition/domain/localFoodKnowledge.test.ts`

Expected: FAIL，模块或导出尚不存在。

- [ ] **Step 3: 实现最小领域契约和校验**

```ts
import type { CoreKey } from "./types";

export interface NumericRange { min: number; max: number }
export type FoodFacet = "category" | "species" | "cut" | "state" | "skin" | "edibleBasis" | "preparation";
export interface CatalogBasis { amount: 100; unit: "g" | "ml" }
export interface FoodAttributes {
  category: string;
  species?: string;
  cut?: string;
  state: "raw" | "cooked";
  skin: "withSkin" | "skinless" | "notApplicable" | "unknown";
  edibleBasis: "edible" | "boneIn" | "shellOn";
  preparation?: "boiledSteamed" | "roastedPanFried" | "deepFried";
}
export interface LocalFoodEntry {
  id: string;
  name: string;
  aliases: readonly string[];
  attributes: FoodAttributes;
  basis: CatalogBasis;
  nutrients: Record<CoreKey, number>;
  portions: readonly { unit: "piece"; edibleGrams: NumericRange }[];
  edibleRatio?: NumericRange;
  source: { name: string; version: string; url: string };
}
export interface LocalFoodCatalogSnapshot {
  version: string;
  sourceDigest: string;
  entries: readonly LocalFoodEntry[];
}
```

校验必须检查：版本非空、ID唯一、别名不与另一实体的标准名产生无标注冲突、五项核心营养为非负有限数、`basis.amount===100`、范围满足`0 <= min <= max`，骨壳条目的`edibleRatio`最大值不超过1。

- [ ] **Step 4: 运行定向测试和类型检查**

Run: `npm.cmd test -- src/features/nutrition/domain/localFoodKnowledge.test.ts`

Expected: PASS。

Run: `npm.cmd run typecheck`

Expected: PASS；此任务不得改变现有目录行为。

- [ ] **Step 5: 提交领域契约**

```powershell
git add -- src/features/nutrition/domain/localFoodKnowledge.ts src/features/nutrition/domain/localFoodKnowledge.test.ts src/features/nutrition/domain/foodCatalog.ts
git commit -m "feat: 定义本地食材知识库契约"
```

---

### Task 2: 建立可复现目录生成器并迁移既有ID

**Files:**
- Create: `data/nutrition/local-food-catalog.v1.json`
- Create: `scripts/build-local-food-catalog.mjs`
- Create: `scripts/build-local-food-catalog.node-test.mjs`
- Create: `src/features/nutrition/data/localFoodCatalog.generated.ts`
- Modify: `package.json`
- Modify: `src/features/nutrition/domain/foodCatalog.ts`
- Modify: `src/features/nutrition/domain/ingredientSources.ts`
- Modify: `src/features/nutrition/domain/dishIngredientReferences.ts`

**Interfaces:**
- Consumes: `LocalFoodCatalogSnapshot` from Task 1.
- Produces: `localFoodCatalogSnapshot` and compatibility exports `catalogEntryById(id)`、`foodCatalog`、`ingredientSources`、`dishIngredientReferences`。
- Invariant: existing IDs `usda:173424`、`usda:168484`、`usda:168483`、`usda:168249`、`usda:168312`、`usda:170427`、`usda:170497`、`usda:170457`、`usda:171287`、`usda:171413`、`usda:171411`、`usda:174205`、`srlegacy:05100`、`srlegacy:11216`、`srlegacy:16123`及其当前营养值不变。

- [ ] **Step 1: 写生成器失败测试**

```js
import test from "node:test";
import assert from "node:assert/strict";
import { buildCatalogModule } from "./build-local-food-catalog.mjs";

test("catalog build is deterministic and rejects duplicate ids", () => {
  const source = {
    version: "test-v1",
    entries: [{
      id: "usda:1", name: "苹果", aliases: ["苹果"],
      attributes: { category: "fruit", state: "raw", skin: "withSkin", edibleBasis: "edible" },
      basis: { amount: 100, unit: "g" },
      nutrients: { energy: 52, protein: 0.26, fat: 0.17, carbs: 13.81, fiber: 2.4 },
      portions: [], source: { name: "USDA", version: "test", url: "https://fdc.nal.usda.gov/" },
    }],
  };
  assert.equal(buildCatalogModule(source), buildCatalogModule(structuredClone(source)));
  source.entries.push(structuredClone(source.entries[0]));
  assert.throws(() => buildCatalogModule(source), /目录ID重复/);
});
```

- [ ] **Step 2: 增加脚本命令并确认RED**

在`package.json`加入：

```json
{
  "scripts": {
    "catalog:build": "node scripts/build-local-food-catalog.mjs",
    "test:scripts": "node --test --test-concurrency=1 scripts/*.node-test.mjs"
  }
}
```

Run: `npm.cmd run test:scripts`

Expected: FAIL，生成器导出尚不存在。

- [ ] **Step 3: 实现确定性生成器**

`buildCatalogModule(source)`必须：

1. 复用与Task 1相同的字段规则，不容忍重复ID和缺失核心营养；
2. 对条目按`id`稳定排序；别名去重并按中文locale稳定排序；
3. 对规范化JSON计算SHA-256并写入`sourceDigest`；
4. 只在生成内容变化时更新`localFoodCatalog.generated.ts`；
5. 输出`export const localFoodCatalogSnapshot = ... as const;`，不输出密钥、下载缓存或本机路径。

实现核心应类似：

```js
export function buildCatalogModule(source) {
  const normalized = normalizeAndValidate(source);
  const digest = createHash("sha256").update(JSON.stringify(normalized)).digest("hex");
  return `export const localFoodCatalogSnapshot = ${JSON.stringify({ ...normalized, sourceDigest: `sha256:${digest}` }, null, 2)} as const;\n`;
}
```

- [ ] **Step 4: 迁移现有目录并加入苹果基准样例**

将现有全部稳定ID和值写入`local-food-catalog.v1.json`。新增`usda:171688`“苹果（带皮，生，可食部）”，别名至少包含`苹果`和`生苹果`，使用SR Legacy记录的完整五项核心值及官方来源URL。运行：

Run: `npm.cmd run catalog:build`

Expected: 生成`localFoodCatalog.generated.ts`，再次运行时`git diff`不发生变化。

- [ ] **Step 5: 让旧模块变成统一快照的兼容适配器**

`foodCatalog.ts`继续导出`FoodCatalogEntry`、`foodCatalog`和`findFoodCandidates`，但条目来自`localFoodCatalogSnapshot`。旧组件仍可读取`entry.per100g`，适配器只向`basis.unit === "g"`的条目暴露这一旧字段；新匹配与区间模块读取`entry.nutrients`和`entry.basis`，不得继续扩张旧字段。

- [ ] **Step 6: 验证脚本、旧值和完整应用**

Run: `npm.cmd run test:scripts`

Expected: PASS。

Run: `npm.cmd test -- src/features/nutrition/domain/dishSuggestion.test.ts src/features/nutrition/domain/recipe.test.ts src/features/nutrition/domain/ingredientNutritionReference.test.ts`

Expected: 既有ID、数值和歧义行为全部PASS。

Run: `npm.cmd run typecheck`

Expected: PASS。

- [ ] **Step 7: 提交生成管线与兼容迁移**

```powershell
git add -- package.json data/nutrition/local-food-catalog.v1.json scripts/build-local-food-catalog.mjs scripts/build-local-food-catalog.node-test.mjs src/features/nutrition/data/localFoodCatalog.generated.ts src/features/nutrition/domain/foodCatalog.ts src/features/nutrition/domain/ingredientSources.ts src/features/nutrition/domain/dishIngredientReferences.ts
git commit -m "feat: 建立版本化本地食材目录"
```

---

### Task 3: 提取查询中的独立食材属性

**Files:**
- Create: `src/features/nutrition/domain/foodQuery.ts`
- Create: `src/features/nutrition/domain/foodQuery.test.ts`

**Interfaces:**
- Consumes: `FoodAttributes` and `FoodFacet` from Task 1.
- Produces: `FoodQuery` and `parseFoodQuery(rawName: string): FoodQuery`。

```ts
export interface FoodQuery {
  raw: string;
  normalizedName: string;
  attributes: Partial<FoodAttributes>;
  explicitFacets: readonly FoodFacet[];
}
```

- [ ] **Step 1: 写查询解析失败测试**

```ts
import { describe, expect, it } from "vitest";
import { parseFoodQuery } from "./foodQuery";

describe("food query attributes", () => {
  it.each([
    ["猪里脊", { species: "pork", cut: "tenderloin", state: "raw", edibleBasis: "edible" }],
    ["熟鸡胸肉", { species: "chicken", cut: "breast", state: "cooked" }],
    ["带骨翅中", { species: "chicken", cut: "midWing", edibleBasis: "boneIn" }],
    ["去皮鸡腿肉", { species: "chicken", cut: "thigh", skin: "skinless", edibleBasis: "edible" }],
  ])("parses %s without mixing facets", (raw, expected) => {
    expect(parseFoodQuery(raw).attributes).toMatchObject(expected);
  });
});
```

- [ ] **Step 2: 运行测试并确认RED**

Run: `npm.cmd test -- src/features/nutrition/domain/foodQuery.test.ts`

Expected: FAIL，模块不存在。

- [ ] **Step 3: 实现保守规范化与属性提取**

实现要求：

- 使用Unicode NFKC、去除无意义空白和全半角标点，但保留“生/熟、带骨/去骨、带皮/去皮”等区分词；
- 只有原文明确出现时才加入`explicitFacets`；
- 未说明的普通肉类可把`state`默认成`raw`，但默认值不得加入`explicitFacets`；
- “鸡肉”只设置`species`，不能同时设置`skin`或肥瘦；
- “炒肉”“红烧肉”等完整菜品提示不在本模块绑定食材实体，调用方负责只传单个食材名。

核心结构：

```ts
export function parseFoodQuery(rawName: string): FoodQuery {
  const normalizedName = normalizeFoodName(rawName);
  const attributes: Partial<FoodAttributes> = {};
  const explicitFacets: FoodFacet[] = [];
  applySpecies(normalizedName, attributes, explicitFacets);
  applyCut(normalizedName, attributes, explicitFacets);
  applyState(normalizedName, attributes, explicitFacets);
  applySkin(normalizedName, attributes, explicitFacets);
  applyEdibleBasis(normalizedName, attributes, explicitFacets);
  return { raw: rawName, normalizedName, attributes, explicitFacets };
}
```

- [ ] **Step 4: 运行定向测试**

Run: `npm.cmd test -- src/features/nutrition/domain/foodQuery.test.ts`

Expected: PASS，包括不同维度不混合。

- [ ] **Step 5: 提交查询解析器**

```powershell
git add -- src/features/nutrition/domain/foodQuery.ts src/features/nutrition/domain/foodQuery.test.ts
git commit -m "feat: 提取本地食材查询属性"
```

---

### Task 4: 实现确定性候选召回、冲突过滤和分层决策

**Files:**
- Create: `src/features/nutrition/domain/foodMatcher.ts`
- Create: `src/features/nutrition/domain/foodMatcher.test.ts`
- Modify: `src/features/nutrition/domain/foodCatalog.ts`

**Interfaces:**
- Consumes: `LocalFoodEntry`、`FoodFacet`、`FoodQuery`、`localFoodCatalogSnapshot`。
- Produces: `retrieveFoodCandidates(query, limit)`、`matchLocalFood(rawName, options?)`、`FoodMatchResult`、`FoodMatchOptions`、`ClarificationPrompt`。

```ts
export type MatchMethod = "canonical" | "alias" | "keyword";
export interface RankedFoodCandidate {
  entry: LocalFoodEntry;
  retrievalScore: number;
  method: MatchMethod;
}
export interface ClarificationPrompt {
  facet: FoodFacet;
  prompt: string;
  options: readonly { value: string; label: string; entryIds: readonly string[] }[];
}
export interface FoodMatchResult {
  confidence: "high" | "medium" | "low";
  automaticId: string | null;
  candidates: readonly RankedFoodCandidate[];
  clarification: ClarificationPrompt | null;
}
export interface FoodMatchOptions {
  selections?: Partial<Record<FoodFacet, string>>;
  limit?: number;
}
```

- [ ] **Step 1: 写匹配与拒绝失败测试**

```ts
import { describe, expect, it } from "vitest";
import { matchLocalFood } from "./foodMatcher";

describe("deterministic local food matching", () => {
  it("auto-matches an exact alias but not a generic meat", () => {
    expect(matchLocalFood("苹果")).toMatchObject({
      confidence: "high",
      automaticId: "usda:171688",
    });
    const meat = matchLocalFood("肉");
    expect(meat.automaticId).toBeNull();
    expect(meat.clarification?.facet).toBe("species");
    expect(meat.clarification?.options.map(option => option.label)).toEqual(
      expect.arrayContaining(["鸡肉", "猪肉", "牛肉", "羊肉", "不确定"]),
    );
  });

  it("filters raw entries from a cooked query and avoids a point match for bone-in weight", () => {
    expect(matchLocalFood("熟鸡胸肉").candidates.every(candidate =>
      candidate.entry.attributes.state === "cooked",
    )).toBe(true);
    expect(matchLocalFood("带骨鸡翅").automaticId).toBeNull();
  });
});
```

- [ ] **Step 2: 运行测试并确认RED**

Run: `npm.cmd test -- src/features/nutrition/domain/foodMatcher.test.ts`

Expected: FAIL，匹配器不存在。

- [ ] **Step 3: 实现不依赖向量的候选召回**

召回顺序：标准名精确、别名精确、规范化前缀/包含、中文字符二元组Dice分数。`retrievalScore`是排序分数而非正确概率，不能在文案中显示为百分比。精确标准名为1，精确别名为0.98；关键词分数只用于候选排序。

```ts
export function retrieveFoodCandidates(query: FoodQuery, limit = 3): RankedFoodCandidate[] {
  return localFoodCatalogSnapshot.entries
    .map(entry => rankEntry(query, entry))
    .filter((candidate): candidate is RankedFoodCandidate => candidate !== null)
    .filter(candidate => !hasAttributeConflict(query, candidate.entry))
    .sort(compareCandidates)
    .slice(0, limit);
}
```

- [ ] **Step 4: 实现保守自动采用和同层级澄清**

初始策略只允许以下情况自动采用：

- 标准名或唯一别名精确匹配；
- 所有原文明示属性与条目兼容；
- 同一规范名不存在多个营养代表性不同的合法条目。

关键词/模糊结果一律不自动采用，直到Task 7的独立评估支持阈值调整。澄清选项按单一`facet`生成；“品种”问题不得混入“偏瘦”等部位或脂肪选项。完全没有可用名称候选时先返回同层级“食物大类”澄清；调用方通过`options.selections`传回选择后，再从该类别生成候选范围。最多应用两个选择，仍不得自动绑定单个实体。

- [ ] **Step 5: 让旧`findFoodCandidates`委托新召回但保留歧义语义**

`findFoodCandidates(name)`返回兼容候选列表，不返回`automaticId`。既有测试中的“肉无精确候选”“辣椒有两个候选”“青甜椒只匹配青甜椒”必须继续成立。

- [ ] **Step 6: 运行匹配、旧目录和类型测试**

Run: `npm.cmd test -- src/features/nutrition/domain/foodMatcher.test.ts src/features/nutrition/domain/dishSuggestion.test.ts src/features/nutrition/domain/recipe.test.ts`

Expected: PASS。

Run: `npm.cmd run typecheck`

Expected: PASS。

- [ ] **Step 7: 提交确定性匹配器**

```powershell
git add -- src/features/nutrition/domain/foodMatcher.ts src/features/nutrition/domain/foodMatcher.test.ts src/features/nutrition/domain/foodCatalog.ts
git commit -m "feat: 添加确定性食材匹配基线"
```

---

### Task 5: 实现营养区间、可食部换算和整餐求和

**Files:**
- Create: `src/features/nutrition/domain/nutritionRange.ts`
- Create: `src/features/nutrition/domain/nutritionRange.test.ts`

**Interfaces:**
- Consumes: `LocalFoodEntry`、`NumericRange`、`CoreKey`。
- Produces: `NutritionRange`、`rangeForCandidates(entries, quantity)`、`sumNutritionRanges(ranges)`、`scaleNutritionRange(range, factor)`。

```ts
export interface NutrientInterval extends NumericRange {
  complete: boolean;
  sourceIds: readonly string[];
}
export type NutritionRange = Record<CoreKey, NutrientInterval>;
export interface RangeQuantity {
  amount: number;
  unit: "g" | "ml" | "piece";
  basis: "edible" | "gross";
}
```

- [ ] **Step 1: 写区间计算失败测试**

```ts
import { describe, expect, it } from "vitest";
import { catalogEntryById } from "./foodCatalog";
import { rangeForCandidates, scaleNutritionRange, sumNutritionRanges } from "./nutritionRange";

describe("nutrition intervals", () => {
  it("scales exact 200g apple to a point interval", () => {
    const apple = catalogEntryById("usda:171688")!;
    const result = rangeForCandidates([apple], { amount: 200, unit: "g", basis: "edible" });
    expect(result.energy).toMatchObject({ min: 104, max: 104, complete: true });
  });

  it("uses candidate extrema and scales the whole meal share", () => {
    const pork = [catalogEntryById("usda:168249")!, catalogEntryById("usda:168312")!];
    const range = rangeForCandidates(pork, { amount: 100, unit: "g", basis: "edible" });
    expect(range.energy).toMatchObject({ min: 109, max: 120 });
    expect(scaleNutritionRange(sumNutritionRanges([range, range]), 0.5).energy)
      .toMatchObject({ min: 109, max: 120 });
  });
});
```

- [ ] **Step 2: 运行测试并确认RED**

Run: `npm.cmd test -- src/features/nutrition/domain/nutritionRange.test.ts`

Expected: FAIL，区间模块不存在。

- [ ] **Step 3: 实现点值、候选极值和量纲换算**

规则：

- `g`只能使用`basis.unit === "g"`条目，`ml`只能使用`basis.unit === "ml"`条目；
- `basis:"edible"`直接按实际量缩放；
- `basis:"gross"`必须存在`edibleRatio`，可食克重范围为输入重量乘比例上下限；
- `piece`必须存在`portions`中的可食克重范围；
- 任一输入为负数、非有限数、量纲不匹配或倒置范围时抛出有限中文错误；
- 每项上下限独立求极值，`sourceIds`去重排序。

```ts
export function sumNutritionRanges(rows: readonly NutritionRange[]): NutritionRange {
  return Object.fromEntries(coreKeys.map(key => [key, {
    min: rows.reduce((sum, row) => sum + row[key].min, 0),
    max: rows.reduce((sum, row) => sum + row[key].max, 0),
    complete: rows.every(row => row[key].complete),
    sourceIds: [...new Set(rows.flatMap(row => row[key].sourceIds))].sort(),
  }])) as NutritionRange;
}
```

- [ ] **Step 4: 增加骨壳、计数和异常测试**

增加固定夹具验证：带骨重量使用`edibleRatio`范围；8个翅中使用`edibleGrams`范围；mL条目不能按g换算；缺少转换规则时抛出“缺少可食部换算”，不能返回0或`NaN`。

- [ ] **Step 5: 运行定向测试和类型检查**

Run: `npm.cmd test -- src/features/nutrition/domain/nutritionRange.test.ts`

Expected: PASS。

Run: `npm.cmd run typecheck`

Expected: PASS。

- [ ] **Step 6: 提交区间引擎**

```powershell
git add -- src/features/nutrition/domain/nutritionRange.ts src/features/nutrition/domain/nutritionRange.test.ts
git commit -m "feat: 添加确定性营养区间计算"
```

---

### Task 6: 扩充到300–500种高频基础食材

**Files:**
- Modify: `data/nutrition/local-food-catalog.v1.json`
- Modify: `src/features/nutrition/data/localFoodCatalog.generated.ts`
- Modify: `src/features/nutrition/domain/localFoodKnowledge.test.ts`

**Interfaces:**
- Consumes: Task 2的源数据格式与生成器。
- Produces: 满足数量、分类和完整性门禁的`localFoodCatalogSnapshot`。

- [ ] **Step 1: 先写规模和分类门禁测试**

```ts
it("contains the bounded v0.2 foundation catalog", () => {
  const entries = localFoodCatalogSnapshot.entries;
  expect(entries.length).toBeGreaterThanOrEqual(300);
  expect(entries.length).toBeLessThanOrEqual(500);
  const counts = entries.reduce<Record<string, number>>((totals, entry) => {
    totals[entry.attributes.category] = (totals[entry.attributes.category] ?? 0) + 1;
    return totals;
  }, {});
  expect(counts.staple ?? 0).toBeGreaterThanOrEqual(40);
  expect(counts.vegetable ?? 0).toBeGreaterThanOrEqual(60);
  expect(counts.fruit ?? 0).toBeGreaterThanOrEqual(40);
  expect((counts.meat ?? 0) + (counts.seafood ?? 0) + (counts.egg ?? 0)).toBeGreaterThanOrEqual(70);
  expect(counts.legumeNut ?? 0).toBeGreaterThanOrEqual(30);
  expect((counts.dairy ?? 0) + (counts.beverage ?? 0)).toBeGreaterThanOrEqual(25);
  expect(counts.oilCondiment ?? 0).toBeGreaterThanOrEqual(20);
});
```

- [ ] **Step 2: 运行测试并确认RED**

Run: `npm.cmd test -- src/features/nutrition/domain/localFoodKnowledge.test.ts`

Expected: FAIL，当前目录少于300条。

- [ ] **Step 3: 分类别补齐来源记录和中文别名**

按以下最小规模写入源JSON：主食/谷薯≥40、蔬菜≥60、水果≥40、肉禽水产蛋≥70、豆类坚果≥30、乳品饮料≥25、油与调味品≥20；剩余名额用于高频食材和必要的生熟/部位变体。每条必须满足：

```json
{
  "id": "usda:171688",
  "name": "苹果（带皮，生，可食部）",
  "aliases": ["苹果", "生苹果"],
  "attributes": {
    "category": "fruit",
    "state": "raw",
    "skin": "withSkin",
    "edibleBasis": "edible"
  },
  "basis": { "amount": 100, "unit": "g" },
  "nutrients": { "energy": 52, "protein": 0.26, "fat": 0.17, "carbs": 13.81, "fiber": 2.4 },
  "portions": [],
  "source": {
    "name": "USDA FoodData Central / SR Legacy",
    "version": "SR Legacy 2018 (April)",
    "url": "https://fdc.nal.usda.gov/food-details/171688/nutrients"
  }
}
```

不以模型生成值补齐缺项；来源没有五项核心值时不纳入自动目录。中文别名由项目人工核对，不把英文描述自动翻译后直接视为已确认别名。

- [ ] **Step 4: 生成目录并验证确定性**

Run: `npm.cmd run catalog:build`

Expected: 生成文件更新；紧接着再次运行命令后`git diff --exit-code -- src/features/nutrition/data/localFoodCatalog.generated.ts`返回0。

- [ ] **Step 5: 运行目录、脚本和类型门禁**

Run: `npm.cmd run test:scripts`

Expected: PASS。

Run: `npm.cmd test -- src/features/nutrition/domain/localFoodKnowledge.test.ts src/features/nutrition/domain/foodMatcher.test.ts src/features/nutrition/domain/nutritionRange.test.ts`

Expected: PASS。

Run: `npm.cmd run typecheck`

Expected: PASS。

- [ ] **Step 6: 提交已核验目录快照**

```powershell
git add -- data/nutrition/local-food-catalog.v1.json src/features/nutrition/data/localFoodCatalog.generated.ts src/features/nutrition/domain/localFoodKnowledge.test.ts
git commit -m "data: 扩充高频基础食材目录"
```

---

### Task 7: 建立标注集、评估指标和保守门禁

**Files:**
- Create: `data/nutrition/evaluation/entity-matching.v1.jsonl`
- Create: `data/nutrition/evaluation/nutrition-range.v1.jsonl`
- Create: `src/features/nutrition/evaluation/localFoodBenchmark.ts`
- Create: `src/features/nutrition/evaluation/localFoodBenchmark.test.ts`
- Create: `docs/evaluation/local-food-baseline.md`
- Modify: `package.json`

**Interfaces:**
- Consumes: `matchLocalFood` and `FoodMatchResult` from Task 4.
- Produces: `evaluateLocalFoodMatcher(cases)` and `LocalFoodBenchmarkResult`。

```ts
export interface LocalFoodEvaluationCase {
  id: string;
  partition: "development" | "calibration" | "heldout";
  query: string;
  acceptableIds: readonly string[];
  shouldAutoMatch: boolean;
}
export interface LocalFoodBenchmarkResult {
  sampleSize: number;
  autoPrecision: number;
  wrongAutoMatchRate: number;
  recallAt3: number;
  mrr: number;
  abstentionCorrectness: number;
  autoPrecision95: NumericRange | null;
  resolvedWithinTwoClarifications: number;
  nutritionRangeCoverage: number;
  medianEnergyRelativeWidth: number;
  medianClarificationShrink: number;
}
```

- [ ] **Step 1: 写指标函数失败测试**

```ts
it("computes precision, recall@3 and Wilson bounds from fixed outcomes", () => {
  const result = evaluateOutcomes([
    { rank: 1, auto: true, autoCorrect: true, shouldAuto: true },
    { rank: 2, auto: false, autoCorrect: false, shouldAuto: false },
    { rank: null, auto: false, autoCorrect: false, shouldAuto: false },
  ]);
  expect(result.sampleSize).toBe(3);
  expect(result.autoPrecision).toBe(1);
  expect(result.recallAt3).toBeCloseTo(2 / 3);
  expect(result.autoPrecision95).not.toBeNull();
  expect(result.autoPrecision95!.min).toBeGreaterThanOrEqual(0);
  expect(result.autoPrecision95!.max).toBeLessThanOrEqual(1);
});
```

- [ ] **Step 2: 运行测试并确认RED**

Run: `npm.cmd test -- src/features/nutrition/evaluation/localFoodBenchmark.test.ts`

Expected: FAIL，评估模块不存在。

- [ ] **Step 3: 实现指标与Wilson区间**

实现只读取预测和标注，不修改匹配器。零分母返回`null`并在报告标记未测量，不能写成0。

```ts
export function wilsonInterval(successes: number, total: number, z = 1.96): NumericRange | null {
  if (total === 0) return null;
  const p = successes / total;
  const denominator = 1 + z * z / total;
  const center = (p + z * z / (2 * total)) / denominator;
  const margin = z * Math.sqrt((p * (1 - p) + z * z / (4 * total)) / total) / denominator;
  return { min: Math.max(0, center - margin), max: Math.min(1, center + margin) };
}
```

- [ ] **Step 4: 建立不少于800条的分区实体标注集**

JSONL每行使用：

```json
{"id":"alias-apple-001","partition":"heldout","query":"苹果","acceptableIds":["usda:171688"],"shouldAutoMatch":true}
```

要求：development、calibration、heldout各自有独立query；heldout至少400条，其中至少300个实际自动决策样本用于解释低于1%的错误自动匹配目标；覆盖标准名、别名、错别字、品种、部位、生熟、皮脂、骨壳、单位冲突、多个合法候选、未知食物和应拒绝输入。合成样本明确标注为合成，不使用真实餐食。

- [ ] **Step 5: 建立营养区间与澄清收窄标注集**

`nutrition-range.v1.jsonl`至少包含100条固定场景，每行保存查询、可选的同层级选择、用量、真值目录ID和最多两次澄清路径：

```json
{"id":"range-pork-001","query":"肉","quantity":{"amount":100,"unit":"g","basis":"edible"},"truthId":"usda:168249","answers":[{"facet":"species","value":"pork"},{"facet":"cut","value":"tenderloin"}]}
```

`evaluateLocalFoodMatcher`依次应用答案，计算：两次内得到点值或范围的比例、真值营养是否落入每项范围、能量相对区间宽度`(max-min)/((max+min)/2)`、第一次澄清前后宽度收窄比例。真值必须来自同一版本目录；这只能证明目录内覆盖，报告中明确不冒充现实家庭烹饪误差。

- [ ] **Step 6: 加入评估命令和门禁**

在`package.json`加入：

```json
{
  "scripts": {
    "eval:catalog": "vitest run src/features/nutrition/evaluation/localFoodBenchmark.test.ts --reporter=verbose"
  }
}
```

测试对heldout分区断言点估计：自动精确率≥0.99、错误自动匹配率<0.01、Recall@3≥0.95、两次内得到点值或范围的比例为1、单个基础食材能量相对区间中位宽度≤0.30。区间覆盖率和澄清收窄比例必须报告，但不通过扩大候选集合来单独优化覆盖率。性能单独循环全部查询，记录p50/p95和运行环境到报告；普通CI只断言1000次查询在10秒内完成，防止机器波动制造假失败。

- [ ] **Step 7: 运行评估并记录真实结果**

Run: `npm.cmd run eval:catalog`

Expected: 输出样本量、分区、auto precision、wrong auto-match rate、Recall@3、MRR、abstention correctness、95% Wilson区间、两次澄清完成率、营养范围覆盖率、能量相对区间中位宽度和澄清收窄比例。若门禁失败，保留失败样本并调整别名、属性或自动采用策略；不得删除困难样本来通过。

将真实命令、提交、目录版本、机器环境、结果和失败样本写入`docs/evaluation/local-food-baseline.md`。没有测量的营养MAE/MAPE和真机指标写“未测量”。

- [ ] **Step 8: 提交评估基线**

```powershell
git add -- package.json data/nutrition/evaluation/entity-matching.v1.jsonl data/nutrition/evaluation/nutrition-range.v1.jsonl src/features/nutrition/evaluation/localFoodBenchmark.ts src/features/nutrition/evaluation/localFoodBenchmark.test.ts docs/evaluation/local-food-baseline.md
git commit -m "test: 建立本地食材匹配评估基线"
```

---

### Task 8: 接入高置信自动参考并保护历史记录

**Files:**
- Modify: `src/features/nutrition/domain/food.ts`
- Modify: `src/features/nutrition/domain/foodValidation.ts`
- Modify: `src/features/nutrition/domain/foodParser.ts`
- Modify: `src/features/nutrition/domain/foodCalculation.ts`
- Modify: `src/features/nutrition/domain/dishSuggestion.ts`
- Modify: `src/features/nutrition/domain/food.test.ts`
- Modify: `src/features/nutrition/domain/naturalFoodText.test.ts`
- Modify: `src/features/nutrition/domain/dishSuggestion.test.ts`

**Interfaces:**
- Consumes: `matchLocalFood`、`catalogEntryById`、`localFoodCatalogSnapshot.version`。
- Produces: new references with optional `catalogSnapshot` and `matchMethod`; old references remain valid.

- [ ] **Step 1: 写端到端领域失败测试**

```ts
it("auto-calculates explicit apple grams and preserves ambiguous meat", () => {
  const apple = parseFoodText("苹果200g").items[0];
  expect(apple.reference).toMatchObject({
    catalogId: "usda:171688",
    preparationConfirmed: true,
    portionConfirmed: true,
    matchMethod: "alias",
  });
  expect(calculateFoodItem(apple).nutrients.energy.value).toBe(104);

  const meat = parseFoodText("肉100g").items[0];
  expect(meat.reference).toBeNull();
  expect(calculateFoodItem(meat).nutrients.energy.value).toBeNull();
});

it("accepts a historical reference without new metadata", () => {
  const historical = newFoodItem("水煮全蛋");
  historical.reference = {
    catalogId: "usda:173424",
    preparationConfirmed: true,
    portionConfirmed: true,
    gramsPerUnit: 50,
  };
  expect(() => validateFoodItem(historical)).not.toThrow();
});
```

- [ ] **Step 2: 运行测试并确认RED**

Run: `npm.cmd test -- src/features/nutrition/domain/naturalFoodText.test.ts src/features/nutrition/domain/food.test.ts`

Expected: 苹果没有自动参考或新增字段类型不存在。

- [ ] **Step 3: 扩展引用元数据且保持向后兼容**

```ts
export interface FoodReference {
  catalogId: string;
  preparationConfirmed: boolean;
  portionConfirmed: boolean;
  gramsPerUnit: number | null;
  gramsPerUnitUnit?: "piece" | "serving" | "package";
  catalogSnapshot?: string;
  matchMethod?: "canonical" | "alias" | "manual";
}
```

`foodValidation.ts`仅在字段存在时校验枚举和值；旧记录字段缺失仍合法。

- [ ] **Step 4: 只接入高置信、量纲兼容的自动引用**

在`foodParser.ts`中，数量解析后调用`matchLocalFood(foodText)`。只有`automaticId`存在且目录basis与数量单位兼容时建立引用：g/ml用量直接确认；piece只有目录存在可食克重范围且点值唯一时才可确认，范围转换留给后续UI计划，不能把范围中点静默写入`gramsPerUnit`。

```ts
const match = matchLocalFood(foodText);
const entry = match.automaticId ? catalogEntryById(match.automaticId) : undefined;
if (entry && quantityCompatible(entry, item.quantity)) {
  item.reference = {
    catalogId: entry.id,
    preparationConfirmed: true,
    portionConfirmed: true,
    gramsPerUnit: null,
    catalogSnapshot: localFoodCatalogSnapshot.version,
    matchMethod: match.candidates[0].method === "canonical" ? "canonical" : "alias",
  };
}
```

- [ ] **Step 5: 保持包装、手动和AI边界**

验证：包装标签与本人手动值继续覆盖本地参考；`dishSuggestion.ts`只采用`automaticId`，绝不把前三模糊候选当作营养；完整菜名不经过本地食材自动绑定；旧AI营养仍只兼容历史读取。

- [ ] **Step 6: 运行定向和完整应用测试**

Run: `npm.cmd test -- src/features/nutrition/domain/naturalFoodText.test.ts src/features/nutrition/domain/food.test.ts src/features/nutrition/domain/dishSuggestion.test.ts src/features/nutrition/domain/ingredientNutritionReference.test.ts`

Expected: PASS。

Run: `npm.cmd test`

Expected: 完整应用PASS；记录实际文件数与测试数，不复制旧统计。

Run: `npm.cmd run typecheck`

Expected: PASS。

- [ ] **Step 7: 提交安全接入**

```powershell
git add -- src/features/nutrition/domain/food.ts src/features/nutrition/domain/foodValidation.ts src/features/nutrition/domain/foodParser.ts src/features/nutrition/domain/foodCalculation.ts src/features/nutrition/domain/dishSuggestion.ts src/features/nutrition/domain/food.test.ts src/features/nutrition/domain/naturalFoodText.test.ts src/features/nutrition/domain/dishSuggestion.test.ts
git commit -m "feat: 自动匹配高置信基础食材"
```

---

### Task 9: 完整门禁、文档对齐与阶段交接

**Files:**
- Modify: `docs/evaluation/README.md`
- Modify: `docs/architecture/overview.md`
- Modify: `docs/handoff/CURRENT.md`
- Modify: `docs/evaluation/local-food-baseline.md`

**Interfaces:**
- Consumes: Tasks 1–8的真实命令结果和提交。
- Produces: 下一份“轻量匹配UI接入计划”可以直接引用的稳定领域接口与事实交接。

- [ ] **Step 1: 运行目录生成一致性门禁**

Run: `npm.cmd run catalog:build`

Run: `git diff --exit-code -- src/features/nutrition/data/localFoodCatalog.generated.ts`

Expected: 生成文件无漂移。

- [ ] **Step 2: 运行脚本、评估、应用和服务端测试**

Run: `npm.cmd run test:scripts`

Expected: PASS。

Run: `npm.cmd run eval:catalog`

Expected: 指标与报告一致；失败样本没有被删除或改为易例。

Run: `npm.cmd test`

Expected: PASS。

Run: `npm.cmd run test:server`

Expected: PASS。

- [ ] **Step 3: 运行类型、构建和差异门禁**

Run: `npm.cmd run typecheck`

Expected: PASS。

Run: `npm.cmd run build`

Expected: PASS。

Run: `git diff --check`

Expected: 无输出。

- [ ] **Step 4: 更新权威文档**

`docs/evaluation/README.md`加入区间覆盖率、区间宽度和澄清后收窄比例；`docs/architecture/overview.md`记录统一目录、确定性召回和区间模块；`CURRENT.md`明确：

- Phase 1已实现或尚未实现的真实边界；
- 目录版本、条目数和评估样本量；
- 实际指标与未测量项；
- 三段式UI和本地语义召回仍未实施；
- 没有读取、迁移或删除真实餐食，没有部署、推送或打tag。

- [ ] **Step 5: 提交阶段交接**

```powershell
git add -- docs/evaluation/README.md docs/architecture/overview.md docs/handoff/CURRENT.md docs/evaluation/local-food-baseline.md
git commit -m "docs: 记录本地营养基础阶段结果"
```

- [ ] **Step 6: 核对最终状态**

Run: `git status --short --branch`

Expected: 工作树干净；当前分支仅包含计划内本地提交，未自动推送。

Run: `git log --oneline --decorate -12`

Expected: 每个任务对应独立提交，顺序与本计划一致。

---

## 完成定义

- 版本化目录包含300–500种高频基础食材，现有稳定ID和值未被重定义。
- `苹果200g`等高置信基础食材可在现有领域流程中自动得到确定性营养。
- 泛称肉、生熟冲突和骨壳冲突不会被自动绑定。
- 区间模块可独立计算候选、可食部、整餐和本人份额上下限，但尚不改变默认手机UI。
- 匹配评估使用独立分区数据，报告样本量、点估计、Wilson区间和失败样本。
- 完整应用、服务端、类型、构建、脚本和目录生成一致性门禁通过。
- 真实餐食未被读取、迁移、重算或删除；未推送、部署、收费或打tag。
