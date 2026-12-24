# 食序系统架构

状态：当前
更新日期：2026-12-24（Asia/Shanghai）

## 系统范围

当前食序是本地或同一局域网使用的Web产品原型。React页面负责记餐、历史、设置和汇总；领域层负责食物、份量、标注、来源和营养计算；FastAPI 统一处理业务请求，SQLite 保存私人记录，浏览器继续本地 OCR。见[部署与回退](fastapi-sqlite.md)。

系统当前没有公众账户、云端数据库、跨设备同步、图片上传和公网AI认证。源码远端备份与用户餐食云保存是两件不同的事情。

## 组件

| 位置 | 当前职责 |
| --- | --- |
| `src/app` | 应用外壳、导航、日期与页面调度 |
| `src/features/nutrition/components` | 记餐编辑、菜谱、包装、营养显示、历史与设置界面 |
| `src/features/nutrition/domain` | 食物模型、文字整理、参考匹配、标注换算、有效值选择、验证与汇总 |
| `src/features/nutrition/data` | 餐食与个人常吃的服务适配器与旧版备份校验 |
| `src/services/ai` | 同源AI状态与拆菜请求客户端、取消、超时和错误映射 |
| `shared` | 浏览器与服务共同使用的AI契约、做法事实和有限校验规则 |
| `server` | 拆菜纯函数、提示词和 v1 测试夹具 |
| `backend` | Python FastAPI、SQLite、模型调用、超时与取消 |

前端技术栈为React 19、TypeScript和Vite；应用测试使用Vitest与Testing Library，服务端使用 Python unittest 和 Node 契约对照。共享模块采用ESM，前后端执行各自的输入校验，不能只依赖浏览器约束。

## 记餐数据流

```mermaid
flowchart LR
  A[用户输入食物、份量或包装事实] --> B[可编辑草稿]
  C[核验参考数据] --> B
  D[用户触发的AI候选] --> B
  B --> E[按字段选择有效来源]
  E --> F[确定性营养换算与汇总]
  F --> G[用户核对并保存]
  G --> H[FastAPI 与 SQLite]
  H --> I[按日期重新计算汇总]
```

普通记录先保留用户实际知道的食物、数量、单位和原话。参考数据、包装标注和AI候选进入同一份可编辑草稿，但来源和优先级不同。保存后的餐食是事实快照，日汇总从已保存记录重新计算，不累计旧编辑结果。

## AI拆菜数据流

1. 用户在当前菜品草稿中明确点击“AI辅助拆菜”。
2. 浏览器只整理当前菜名、数量、适用原文、本人说明和份额等必要内容。
3. 同源请求转发到本地 FastAPI 服务；服务端限制请求大小、来源、并发、时限和模型。
4. 提供商结果经过共享契约、菜名/主料、明确排除项和有限做法规则校验。
5. 浏览器收到可编辑候选；旧请求、迟到响应或与当前草稿不符的结果不能覆盖新编辑。
6. 用户采用候选后，领域层匹配参考或保留估算/未知，再使用确定性规则计算。
7. 服务端不保存餐食，模型失败也不阻止手动保存草稿。

## 本地营养基础接口

当前统一目录为 `local-food-catalog-v0.2-tfda-2026-10-05`，408条（392条TFDA与原有16条）。`data/localFoodCatalog.generated.ts`由 `scripts/build-local-food-catalog.mjs`生成，`domain/foodCatalog.ts`和`dishIngredientReferences.ts`通过兼容适配使用同一快照；原稳定ID和值保留。目录以每100g或100ml表示基准，当前实际条目均为g基准，不能推定密度换算。

`domain/localFoodKnowledge.ts`定义 `LocalFoodEntry`、`LocalFoodCatalogSnapshot`、可食部比例和piece重量区间。86条动物食材纤维0带有 `derivedNutrients.fiber`：`method=structuralZero`、`rule=single-animal-ingredient-fiber-v1`、`sourceValue=null`。这是用户批准的结构性推导，不是TFDA实测纤维；来源、版本和该推导依据必须一起保留。目录 `state=unknown`仍表示生熟未说明，显式生/熟查询不能把它作为通配符。

`parseFoodQuery`提取有限属性，`retrieveFoodCandidates`做标准名、别名与关键词排序及属性冲突过滤。`matchLocalFood(name, { selections?, limit? })`返回 `confidence`、`automaticId`、`candidates`和`clarification`；默认展示前三候选，最多采用两个具体澄清答案。`retrievalScore`只用于排序，不是概率；只有唯一、无冲突的精确身份允许自动采用，澄清答案本身不能建立自动身份。泛称肉、生熟和骨壳冲突不会自动绑定。尚无本地语义向量召回，繁简变体、错字和自然语言修饰覆盖有限。

`nutritionRange.ts`提供 `rangeForCandidates(entries, quantity)`、`sumNutritionRanges(rows)`和`scaleNutritionRange(range, factor)`，分别计算候选/可食部、整餐和本人份额上下限。每项返回 `min/max/complete/sourceIds`；单位不兼容、缺少可食部依据或候选时明确失败，不能填0冒充已知。piece依据已是可食克重，不重复乘可食比例。

高置信基础食材已接入文字解析与食物构建，如`苹果200g`可得到本地确定性参考；引用可携带 `catalogSnapshot/matchMethod`。未识别括号限定阻断自动绑定，手动选择新参考记录来源；无交互历史引用不补写元数据。包装和本人手动值维持原有优先级，AI仍不提供新营养值。区间模块与澄清接口目前可独立调用，尚未接入默认手机三段式范围UI。

## 数据与存储

- 餐食、目标、个人资料和常吃模板进入同一个 SQLite 库。手机和电脑使用同一受保护的服务时刷新可见。主题偏好保留在浏览器。
- 旧浏览器记录需在原地址手动导出、分域确认。新库支持停写与一致性快照。

- `null`表示未知，`0`表示明确为零。mL不自动换算成g，计数需要明确重量或份量依据。
- 营养换算、同源覆盖、配料去重和日汇总由确定性程序执行；引用参考需要稳定ID和数据版本。

## 失败和恢复

- 文字无法完整识别时保留原文和待补项，不静默丢弃。
- AI未配置、认证失败、限流、超时、结果不合法或菜品不匹配时显示有限错误，保留当前草稿。
- 用户修改草稿、取消或离开编辑器会使旧AI返回失效。
- 保存失败时输入不应提前清空或报告成功。
- 读取损坏数据应明确报错并保留原存储，不通过自动清空恢复。
- 当前多标签并发编辑和跨设备冲突尚未验证，不能描述为已解决。

## 当前未实现

- “本餐能量范围→营养范围→暖色追问”三段式UI及其轻量匹配交互；
- 本地语义向量召回与独立真实输入/烹饪真值评估；
- 餐食照片识别、分割、份量及油糖估算；
- 公众账户、用户隔离和云端持久化；
- 稳定公网部署、公开AI鉴权、配额和成本控制；
- 多设备离线同步与自动合并冲突；
- 面向公众的监控、SLO、压测和隐私删除流程。

## 相关文档

- [产品愿景](../product/vision.md)
- [AI能力、数据与确定性计算边界](ai-boundaries.md)
- [食物、标注与实际摄入](../food-model.md)
- [本地菜品建议服务](../../server/README.md)
- [产品与作品集定位决策](../decisions/ADR-0001-product-and-portfolio-positioning.md)
