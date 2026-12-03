# 本地食材目录合成评估基线 v1

> 公开前技术阶段记录（已脱敏）。其中旧PR编号、旧SHA和机器操作属于私有开发阶段，不对应本公开仓库历史，也不是当前待执行任务；当前入口见仓库README与CURRENT。

测量日期：2026-11-12。评估对象是目录内身份词检索与确定性营养区间，不是家庭烹饪的营养准确率。没有读取真实餐食、用户记录或密钥。

## 版本和标注来源

- 目录：`local-food-catalog-v0.2-tfda-2026-10-05`，408 条。
- 目录 sourceDigest：`sha256:18d9ab304ca445aee1504a1dc26ae6b10bf073ef48171f78e391ff39a174d76c`。
- 实体 JSONL：`sha256:916da55b12eb4bc9fdbb0ea4fbac96a2d5d1d1089db695f2d6a6fb0f6b260749`。
- 区间 JSONL：`sha256:ad1385518e286e2be7d144d2df32865f35be9a00ff991e34055bc93810a95692`。
- 数据摘要按 UTF-8、LF 规范字节计算；Git 存储该形式，Windows 工作副本的 CRLF 应先规范化再复核摘要。
- Task 7代码快照：`<private-stage-commit>`（起点 `<private-stage-commit>`）。Task 9领域接入代码基线为`<private-stage-commit>`；Task 9只改文档，不调样本、目录或匹配策略。此处的历史测试数不代表最终修复后的套件数。
- 408条目录由392条TFDA与原有16条组成。86条动物食材纤维0带`derivedNutrients.fiber`结构性推导依据（`structuralZero`、`single-animal-ingredient-fiber-v1`、`sourceValue=null`）；是用户批准推导，不是TFDA实测纤维。其余来源状态与unknown生熟含义保持，未将未知填成生或熟。

所有行都有 `synthetic: true` 和标注依据。实体集纳入全部 408 个标准名、873 个不同别名，共 1,281 个目录身份词，再加入 71 个手工合成挑战；没有根据预测结果选择样本。目录身份词的 acceptableIds 取同词全部目录拥有者，唯一拥有者允许自动采用，多个拥有者要求澄清。挑战的标注来自输入语义，错字即使意图明确也不允许自动采用。未知、单位冲突、复合菜和拒绝输入没有合法的直接实体答案。

分区使用 NFKC 并去空白、标点、符号后的 query 计算固定 FNV-1a（初始值 2166136261，逐 Unicode 码点异或并乘 16777619、截断为 uint32）；余数 0 为 development，1 为 calibration，2/3 为 heldout。分区不依赖预测；同一规范化 query 不跨分区。不同别名可能对应相同食材 ID，因此这是 query 独立的词汇保留集，不是食材家族独立的泛化评估。

挑战覆盖错别字、品种、部位、生熟、皮脂、骨壳、单位冲突、多候选、未知和拒绝输入。标签计数可重叠：错字 16、品种 1、部位 3、生熟 11、皮 5、脂肪 2、骨壳 5、物种 2、单位冲突 5、未知 8、拒绝 13；全体多合法候选 124。

## 指标定义

- 自动精确率：安全且 ID 合法的自动决策数 / 实际自动决策数。shouldAutoMatch=false 的自动选择即使 ID 在合法集合内，也记为错误。
- 错误自动匹配率：错误或不安全的自动决策数 / 全部实体 query 数；同时给出自动精确率，避免拒绝率掩盖风险。
- Recall@3：有合法目录 ID 的输入中，前三候选至少命中一个合法 ID 的比例。未知/拒绝输入不定义检索召回，排除于该分母，仍参与自动安全指标。
- MRR：同一检索分母上，第一个合法候选完整排名的倒数均值；未召回为 0。完整排名只用于此指标，不用于扩大区间候选。
- 拒绝正确率：实际未自动采用的输入中，标注也要求不自动采用的比例。
- 自动精确率 95% Wilson：z=1.96。任一零分母以及没有有效样本的中位数均为 null（未测量），不伪装成 0。

区间集独立于三个实体分区，包含 122 条固定单食材场景：每隔四条目录记录选取一个标准名，共 102 条；另外 20 条手工澄清/模糊词路径。用量 50/100/150/200 目录单位可食部，手工路径为 100g；量纲冲突、piece 换算和不可用答案另有固定指标单元测试。

每个场景使用同版本目录 truthId 的五项营养作为目录真值，逐次验证回答属于当前澄清 facet 的已提供选项，最多应用两次回答。自动采用时只使用自动 ID；否则只使用正常显示的前三候选，没有为覆盖率增加候选数。两次内得到有效点值或范围即记为解决；不要求必须自动采用，也不代表答案唯一或真实菜品正确。

区间覆盖率按最终五项区间对目录真值的覆盖计数，无法形成范围的场景计为五项均不覆盖。能量相对宽度为 `(max-min)/((max+min)/2)`，中点为 0 时未测量。澄清收窄为第一次回答前后能量绝对宽度 `(before-after)/before`；初始宽度为 0、无初始范围或没有回答时未测量，扩大区间允许为负值。不是把第二次回答的收窄冒充第一次。

## 实测结果

| 指标 | development | calibration | heldout |
| --- | ---: | ---: | ---: |
| 全部实体样本 | 362 | 315 | 675 |
| 有合法 ID 的检索样本 | 348 | 305 | 659 |
| 无合法直接实体 ID | 14 | 10 | 16 |
| 实际自动决策 | 307 | 265 | 587 |
| 自动精确率 | 1.000000 | 1.000000 | 1.000000 |
| 错误自动匹配率 | 0 | 0 | 0 |
| Recall@3 | 0.994252874 | 0.993442623 | 0.998482549 |
| MRR | 0.994252874 | 0.993442623 | 0.998735458 |
| 拒绝正确率 | 1.000000 | 1.000000 | 1.000000 |
| 95% Wilson 自动精确率 | [0.987641294, 1] | [0.985710545, 1] | [0.993498088, 1] |

heldout 自动采用 587/587 正确，来自 300 个不同目录 ID。自动精确率 ≥0.99、错误自动匹配率 <0.01、Recall@3 ≥0.95 均通过。Wilson 对本合成 query 样本的自动错误率上界约为 0.6502%；词汇相关性及与目录共源使其不能外推为真实用户错误率低于 1% 的证明。

| 独立区间集指标 | 实测 |
| --- | ---: |
| 场景数 | 122 |
| 两次内获得点值或范围 | 122/122 = 1 |
| 最终五项营养区间覆盖 | 610/610 = 1 |
| 单食材能量相对宽度中位数 | 0（122 个可测场景） |
| 第一次澄清宽度收窄中位数 | 1（16 个可测路径） |

区间完成率 =1、相对宽度中位数 ≤0.30 通过。development/calibration 没有单独运行区间集，相关字段输出 null。零宽度多数来自明确目录身份，不表示现实食材和家常菜没有误差。覆盖率和收窄比例只报告，不以扩大候选集合优化。

## 保留的失败样本

| 样本 ID | 分区 | query | 合法目标 | 当前失败 |
| --- | --- | --- | --- | --- |
| synthetic-challenge-1287 | development | 红暑 | usda:168484 / usda:168483 | 无候选 |
| synthetic-challenge-1288 | development | 水煮鸡旦 | usda:173424 | 无候选 |
| synthetic-challenge-1282 | calibration | 苹菓 | usda:171688 | 无候选 |
| synthetic-challenge-1297 | calibration | 青江莱 | tfda:E3201201 | 无候选 |
| synthetic-challenge-1285 | heldout | 大豆由 | usda:171411 | 第 6 名，前三为 tfda:H1100101 / tfda:H1105102 / tfda:E7700401 |

这五条均未自动采用，标注与样本原样保留。没有修改别名、属性、匹配器或自动策略来改善结果；Task 7合成评估指标门禁已通过，这不代表 Task 9 的默认完整测试通过。未来如根据 heldout 失败例调优，应另建保留集再检验，不能继续声称原 heldout 未被观察。

## 性能和复现

2026-11-12 12:01（Asia/Shanghai），Windows win32 10.0.22631，Intel i5-11260H @2.60GHz，12 逻辑 CPU，Node v24.18.0，Vitest 5.0.5、jsdom 30.1.3。本次为模块已加载、此前有查询遍历的暖态；不包括应用启动、打包下载和目录导入。冷进程 p50/p95：未测量。

单独遍历全部 1,352 条 query 的单次延迟：p50 **2.9850ms**、p95 **5.8710ms**。另外 1,000 次连续查询 **3165.8257ms**，普通 CI 只断言 <10 秒，不对 100ms 或单 query 波动设断言。这里是开发机 jsdom 进程结果，真机 UI、移动设备和端到端延迟：未测量。

Task 7历史命令与结果：

```powershell
npm.cmd test -- src/features/nutrition/evaluation/localFoodBenchmark.test.ts
# RED：评估模块不存在；最小指标实现后 3 tests 通过。
# 后续 API/边界 RED→GREEN；绝对宽度收窄 RED：0.5731589 != 110/167，修复后通过。
npm.cmd run eval:catalog
# 最终 11 tests 通过，16.37s；逐分区、区间指标、失败样本、环境和性能均输出。
npm.cmd run typecheck
# 最终通过。
npm.cmd test -- src/features/nutrition/domain/foodMatcher.test.ts src/features/nutrition/domain/nutritionRange.test.ts src/features/nutrition/domain/foodQuery.test.ts src/features/nutrition/domain/localFoodKnowledge.test.ts
# 4 files / 539 tests 通过。
npm.cmd test -- --maxWorkers=2
# Task 7代码快照：44 files / 1073 tests 通过，107.39s。
# 前一轮 44 files / 1072 tests 通过，119.19s；新增绝对宽度回归后重跑了全套。
git diff --check
# 通过。
```

独立只读复核未发现重要缺陷：复核了 1,281 个目录身份词的拥有者标注、固定哈希分区、两个文件摘要，并直接重算 122 条区间得到相同结果。规范化 query 共 1,351 个，空串和纯空白两个拒绝输入只在同一个 calibration 分区重复，不存在跨分区重复。

## Task 9 历史复核（2026-11-12）

领域接入代码`<private-stage-commit>`上重新执行`eval:catalog`：11/11通过，18.07s，三个实体分区、122区间指标和五个失败样本与上表一致。该次暖态p50=2.8523ms、p95=5.1955ms，1,000次查询3524.6554ms；初始测量值保留在上节，不把两次运行合并为一个分位数。冷态和真机仍未测量。

| 门禁原命令 | 真实结果 |
| --- | --- |
| `npm.cmd run catalog:build` | 退出0 |
| `git diff --exit-code -- src/features/nutrition/data/localFoodCatalog.generated.ts` | 退出0，无漂移 |
| `npm.cmd run test:scripts` | 29/29，退出0 |
| `npm.cmd run eval:catalog` | 11/11，退出0 |
| `npm.cmd test` | 44文件通过、1失败；1094通过、1失败，53.66s，退出1 |
| `npm.cmd test -- --maxWorkers=2` | 45文件、1095/1095通过，106.37s，退出0；仅作为诊断 |
| `npm.cmd run test:server` | 62/62，退出0 |
| `npm.cmd run typecheck` | 退出0 |
| `npm.cmd run build` | 退出0；主JS 708.44kB、gzip 155.34kB，超过500kB警告保留 |
| `git diff --check` | 退出0，无空白错误；工作副本LF→CRLF提示保留 |

默认套件唯一失败为`foodFlow.test.tsx:111`的`mixed foods require attribution and portion review, persist details and replace the same item energy after reload`，耗时5200ms触发5000ms超时。没有功能断言失败；同一代码降低并发后全套通过，支持已有UI负载时序风险判断，未完整定位所有调度因素。没有修改测试超时、Vitest配置或实现来绕过失败；默认完整门禁本轮**未通过**。

高置信基础食材已接入；三段式范围UI与本地语义向量召回仍未实施，简体和自然语言覆盖有限。下一份工作应为轻量匹配UI接入计划。本轮仅改四份文档，未读取、迁移、重算或删除真实餐食，未部署、推送或打tag。

## 最终修复复核（2026-11-13）

领域层现在把“不确定”计作一次回答，两次后返回 `clarification: null`，无有效新问题也返回 null，保留候选且不自动绑定。评估器不再自行截断答案来掩盖第三问；模拟领域回归的测试会明确判为未解决。固定合成样本、门槛、408 条目录及其 sourceDigest 均未改变，上述实体和 122 场景区间指标保持一致。结构性零由生成器和运行时共用的固定 86 条批准证据清单校验，详见数据来源 README。

本机原默认并发再次复现 26/1095 失败：24 个 5000ms 超时、一个后续输入断言收到多余前缀 `0`、一个 1000 查询性能断言为 10208.76ms。前缀断言发生在前一条输入测试超时后，与未取消的输入尾部污染后续测试一致；这是基于执行顺序的判断，未独立追踪每个事件。单独运行原 foodFlow 文件 20/20 通过；两 worker 全套 1118/1118 通过。12 个可用逻辑 CPU 下 Vitest 原默认开 11 worker，45 次 jsdom 初始化累计 422.01s；最终两 worker 累计 97.87s。PreparationFields 仅渲染已筛选候选，没有把 408 条全目录作为选项渲染。证据支持并发资源争用，未发现可复现的产品功能失败。

`vitest.config.ts` 因此明确设置 `maxWorkers: 2`；未增加 5000ms 超时、跳过断言、改测试隔离或放宽性能门槛。以下为包括新增评估器回归在内的最终结果，而非 Task 7 的 1073 或 Task 9 的 1095 历史快照：

| 最终命令 | 结果 |
| --- | --- |
| `npm.cmd test` | 45 文件、1119/1119，141.22s，退出 0；命令无额外 worker 参数 |
| `npm.cmd run eval:catalog` | 12/12，指标和五个保留失败样本不变 |
| `npm.cmd run test:scripts` / `npm.cmd run test:server` | 50/50、62/62 |
| `npm.cmd run catalog:build` 连续两次 | 无漂移；官方证据、408 条源数据和生成目录未改 |
| `npm.cmd run typecheck` / `npm.cmd run build` | 均退出 0；主 JS 721.75kB / gzip 158.65kB，500kB 提醒保留 |
| `git diff --check` | 退出 0 |

## 解释边界与后续工作

本基线证明的是**目录内覆盖**：词汇标注与目录共源，多数区间是真值目录记录自身或其候选集合，无法验证源数据本身、错误食材身份、未收录食物、真实称量、可食部误差、吸油吸水、烹饪损失或分餐差异。营养 MAE/MAPE：**未测量**；现实家庭烹饪误差：**未测量**；真机指标：**未测量**。

122 个区间场景中，25 个场景的真值包含 Task 6 的 `derivedNutrients.fiber` structuralZero，39 个场景的真值 state=unknown。structuralZero 仍是批准的推导值，不是实测纤维值；覆盖统计只按目录数值比较，不把它升级成观测值。目录 state=unknown 仍保持 unknown；显式生/熟与其冲突的挑战不允许自动采用，没有把 unknown 当通配符。后续需要不同来源、独立人工核验的实际输入及家庭烹饪称量真值，才能讨论现实营养误差和真实用户安全目标。
