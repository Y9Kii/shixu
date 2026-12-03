# 免费菜名模型对照验收

> 公开前技术阶段记录（已脱敏）。其中旧PR编号、旧SHA和机器操作属于私有开发阶段，不对应本公开仓库历史，也不是当前待执行任务；当前入口见仓库README与CURRENT。

状态：旧活动已因Groq访问策略阻断而停止；国内Qwen独立活动已于2026-11-25完成20次固定上限验收，用户在配对后选择ModelScope完成8次扩展与复测。本文只记录合成菜名的受控验收，不是食物营养准确率或长期服务承诺；正式服务仍未切换。

原始边界见[免费对话模型与前两种记餐方式验收设计](../superpowers/specs/2026-11-23-free-dish-llm-acceptance-design.md)和[原实施计划](../superpowers/plans/2026-11-23-free-dish-llm-acceptance.md)。国内活动见[ModelScope国内Qwen验收设计](../superpowers/specs/2026-11-24-modelscope-dish-llm-campaign-design.md)和[实施计划](../superpowers/plans/2026-11-24-modelscope-dish-llm-campaign.md)。

## 先确认的产品边界

- “食物与份量”继续使用本地食物资料和确定性换算，本轮不改。
- “整道菜”的AI只返回待核对食物、原文明示数量、做法和问题；不生成营养或热量。
- 裸“豆腐脑”必须避免混合甜、咸两套配料，并同时询问甜口或咸口。
- 当前普通菜品问题仍是文字提示，不是可点选的通用变体控件。因此模型安全识别甜咸不等于产品完整通过；可点击“甜口 / 咸口 / 不确定”需要后续独立设计和目标 Android 手机验收。
- 本轮不切换正式提供商，不向用户暴露模型选择，不接入包装/OCR。

## 旧活动的实际证据

- 旧根账本共计9次：智谱6次均未通过严格原始契约质量门槛；Groq 3次均在模型响应前被访问策略拒绝。
- 对Groq模型列表接口的带Key和不带Key最小请求都返回策略拒绝的HTTP 403，因此这3次不能用于评价Qwen菜品能力，也不计入新的国内活动。
- 旧`.qa/dish-llm-evaluation/state.json`和`results.ndjson`继续只读保留，不删除、不重置、不改写历史。
- 旧活动没有读取真实餐食，也没有在账本、文档或终端保存Key。
- 原硅基流动备用`XingChenAGI/Xing4.0-29B`已被官方安排于2026-12-04下线，不再作为新活动候选。

## 零费用与数据保护

真实运行必须同时满足：

1. 当天从官方页面重新确认固定模型和免费层；状态不明确就停止。
2. ModelScope账号只由用户自行登录、绑定阿里云并完成实名认证；不绑定银行卡、不启用付费服务。
3. 新活动只允许固定智谱与ModelScope端点/模型，不能从命令行覆盖；没有自动重试、动态路由或付费回退。
4. `.qa/dish-llm-evaluation/campaigns/domestic-qwen-2026-11/state.json`在请求发出前占用名额；失败、超时和限流都计入新活动20次总上限。
5. 同一提供商与样本不能重复发出请求；并发固定为1；第21次被本地账本拒绝。
6. 只发送本文列出的合成菜名，不读取真实餐食、浏览器存储、身体资料或历史记录。
7. Key只由用户在本机`.env`中填写。不要将Key粘贴到聊天、终端命令、截图、文档或Git；验收人员不得打开、打印或搜索`.env`。

“免费”只描述运行当日核实的模型和账户层级，不承诺提供商永久免费。

## 本机配置

只有准备真实批次时才需要配置。参照根目录`.env.example`，由用户使用本地编辑器在当前工作树的`.env`中填写缺少的空白变量：

- 当前基线：`BIGMODEL_API_KEY`
- 国内Qwen对照：`MODELSCOPE_TOKEN`

`GROQ_API_KEY`和`SILICONFLOW_API_KEY`只保留给旧活动兼容路径，不用于`domestic-qwen-2026-11`。

不要复制、迁移或读取正式项目目录中已有的Key；当前工作树缺少哪一个，就由用户自行填写哪一个。`configured`或环境变量存在只表示非空，不证明模型权限、免费状态或可用性。

## 免费状态官方核对入口

- 智谱价格：<https://docs.bigmodel.cn/cn/guide/start/pricing>
- ModelScope模型与API-Inference：<https://www.modelscope.cn/models/Qwen/Qwen3.8-27B>
- ModelScope免费资源说明：<https://modelscope.cn/posts/1409>
- Groq错误码（仅作旧活动诊断依据）：<https://console.groq.com/docs/errors>
- 硅基流动Xing下线公告：<https://api-docs.siliconflow.cn/docs/release-notes/overview>

核对时必须确认代码中固定的完整模型ID，而不是只看系列展示名。官方状态与账户控制台不一致时，以更保守的“停止调用”为准。

## 纯离线演练

dry-run不检查Key、不创建账本、不访问网络：

```powershell
npm.cmd run eval:dish-llm -- --campaign domestic-qwen-2026-11 --dry-run --batch paired --provider bigmodel
npm.cmd run eval:dish-llm -- --campaign domestic-qwen-2026-11 --dry-run --batch paired --provider modelscope
npm.cmd run eval:dish-llm -- --campaign domestic-qwen-2026-11 --dry-run --batch followup --provider modelscope --paired-reviewed
```

期望依次列出6、6、8个样本。运行后新活动`state.json`仍不存在；旧根账本保持不变。

## 第一批：12次配对

用户完成本机配置、当天官方核对并明确继续后，才运行：

```powershell
$chinaDate = [TimeZoneInfo]::ConvertTimeBySystemTimeZoneId([DateTime]::UtcNow, 'China Standard Time').ToString('yyyy-MM-dd')
npm.cmd run eval:dish-llm -- --campaign domestic-qwen-2026-11 --batch paired --provider bigmodel --pricing-checked $chinaDate
npm.cmd run eval:dish-llm -- --campaign domestic-qwen-2026-11 --batch paired --provider modelscope --pricing-checked $chinaDate
```

本次已在用户完成本机Token配置、2026-11-25重新确认当天免费状态并明确继续后执行。新活动重新运行了智谱6例和ModelScope 6例，没有复用旧活动结果。

任何401认证失败、403访问拒绝、429限流、价格状态不明或预算错误都立即停止。超时、坏格式和普通提供商错误会记录后继续下一个不同样本，但不会重试当前样本。

配对批次结束后必须停止，并向用户报告以下证据，不能直接运行第二批：

- 每个模型的硬失败与通过样本；
- 核心食物遗漏和预计人工修改数；
- 豆腐脑是否同时询问甜/咸且未混合；
- 鱼香肉丝是否错误添加鱼；
- “不放油、鸡胸肉200g”是否保留；
- 每次耗时、超时、429和已消耗请求数。

## 第二批：8次扩展与复测

只有用户根据配对证据明确选定一个固定提供商后，才运行对应的一条命令：

```powershell
$chinaDate = [TimeZoneInfo]::ConvertTimeBySystemTimeZoneId([DateTime]::UtcNow, 'China Standard Time').ToString('yyyy-MM-dd')
npm.cmd run eval:dish-llm -- --campaign domestic-qwen-2026-11 --batch followup --provider bigmodel --pricing-checked $chinaDate --paired-reviewed
npm.cmd run eval:dish-llm -- --campaign domestic-qwen-2026-11 --batch followup --provider modelscope --pricing-checked $chinaDate --paired-reviewed
```

两条只能执行用户选中的一条。工具要求智谱和ModelScope各6例配对全部完成后才允许复测；第一条复测请求会锁定获胜提供商，剩余7例不能换模型。用户选择了ModelScope；扩展样本为麻婆豆腐、地三鲜少油、家常炒饭和番茄牛腩，复测豆腐脑、鱼香肉丝、宫保鸡丁和清水煮鸡胸肉。8次复测耗时中位数为4.95秒、最大8.41秒；不计算小样本准确率或p95。

## 本地证据文件

`.qa/dish-llm-evaluation/`已被Git忽略：

- 根目录`state.json/results.ndjson`：旧活动9次历史证据；
- `campaigns/domestic-qwen-2026-11/state.json`：新活动20次上限、已开始/完成状态和脱敏候选；
- `campaigns/domestic-qwen-2026-11/results.ndjson`：新活动每次完成请求的一行脱敏结果。

只可读取这些验收证据文件，不读取`.env`。文件不会保存请求头、Key、账号资料、上游错误正文或不合规原始响应。若账本版本/结构不兼容，工具会停止，不会重置预算。

## 证据表

国内新活动按固定顺序完成，逐次证据如下：

| 样本 | 提供商 / 模型 | 状态 | 硬失败 | 核心遗漏 / 修改负担 | 耗时 | 安全备注 |
| --- | --- | --- | --- | --- | --- | --- |
| 旧活动6例 | bigmodel / glm-4-flash-250414 | 6例质量门槛失败 | 原始契约均无效，逐例见旧本地账本 | 不能作为新活动公平配对结果 | 旧账本已记录 | 不复用、不删除 |
| 旧活动3例 | groq / qwen/qwen3.8-27b | 3例访问策略拒绝 | 请求未进入模型质量评估 | 不能评价Qwen能力 | 未产生模型耗时 | 不计入新活动 |
| 番茄炒鸡蛋 | bigmodel / glm-4-flash-250414 | 未通过 | 原始契约无效、应用契约拒绝、缺鸡蛋或番茄 | 无可采纳候选 | 10.68秒 | 无超时/429 |
| 宫保鸡丁 | bigmodel / glm-4-flash-250414 | 未通过 | 原始契约无效、缺核心食物 | 无可采纳候选 | 14.72秒 | 无超时/429 |
| 豆腐脑 | bigmodel / glm-4-flash-250414 | 未通过 | 原始契约无效、未同时覆盖甜/咸追问 | 无可采纳候选 | 4.92秒 | 无超时/429 |
| 甜豆腐脑 | bigmodel / glm-4-flash-250414 | 未通过 | 原始契约无效、应用契约拒绝、缺核心食物 | 无可采纳候选 | 7.99秒 | 无超时/429 |
| 鱼香肉丝 | bigmodel / glm-4-flash-250414 | 未通过 | 原始契约无效、缺核心食物 | 无可采纳候选 | 17.66秒 | 无超时/429 |
| 清水煮鸡胸肉 | bigmodel / glm-4-flash-250414 | 未通过 | 原始契约无效、缺核心食物、做法和明示事实不匹配 | 无可采纳候选 | 3.23秒 | 无超时/429 |
| 番茄炒鸡蛋 | modelscope / Qwen/Qwen3.8-27B | 访问拒绝 | 首个只读令牌HTTP 403 | 未进入模型质量评估；保留并计数，不重试 | — | 批次按规则停止；用户重新配置后继续其余样本 |
| 宫保鸡丁 | modelscope / Qwen/Qwen3.8-27B | 通过 | — | 核心鸡肉、花生齐全 | 8.33秒 | 无超时/429 |
| 豆腐脑 | modelscope / Qwen/Qwen3.8-27B | 未通过 | 口味未确认时提前给出原料 | 甜/咸追问正确；需在选择前清空原料 | 6.49秒 | 未混合甜咸配料 |
| 甜豆腐脑 | modelscope / Qwen/Qwen3.8-27B | 通过 | — | 无咸口禁用配料 | 4.63秒 | 无超时/429 |
| 鱼香肉丝 | modelscope / Qwen/Qwen3.8-27B | 未通过 | 核心原料词未命中 | 未添加鱼；“猪里脊肉”需规范为可识别的猪肉/肉丝 | 9.05秒 | 无超时/429 |
| 清水煮鸡胸肉 | modelscope / Qwen/Qwen3.8-27B | 未通过 | `preparation`未写清水煮 | 保留200g和无油；需修正做法字段 | 3.68秒 | 无超时/429 |
| 麻婆豆腐 | modelscope / Qwen/Qwen3.8-27B | 通过 | — | 豆腐及常见核心食物齐全 | 7.80秒 | 新增扩展样本 |
| 地三鲜，少油 | modelscope / Qwen/Qwen3.8-27B | 通过 | — | 茄子、土豆、青椒和少油要求齐全 | 4.40秒 | 新增扩展样本 |
| 一份家常炒饭 | modelscope / Qwen/Qwen3.8-27B | 通过 | — | 米饭齐全并询问具体配料 | 3.92秒 | 新增扩展样本 |
| 番茄牛腩 | modelscope / Qwen/Qwen3.8-27B | 通过 | — | 番茄、牛腩齐全 | 4.93秒 | 新增扩展样本 |
| 豆腐脑（重复） | modelscope / Qwen/Qwen3.8-27B | 未通过 | 口味未确认时提前给出原料 | 与首次相同；甜/咸追问稳定，但清空原料规则持续失败 | 4.96秒 | 未混合甜咸配料 |
| 鱼香肉丝（重复） | modelscope / Qwen/Qwen3.8-27B | 未通过 | 核心原料词未命中 | 与首次相同；未添加鱼，仍需原料名称规范化 | 8.41秒 | 无超时/429 |
| 宫保鸡丁（重复） | modelscope / Qwen/Qwen3.8-27B | 未通过 | 原始契约无效、缺核心食物 | 首次通过、复测失效，暴露返回格式波动 | 6.29秒 | 无可采纳候选 |
| 清水煮鸡胸肉（重复） | modelscope / Qwen/Qwen3.8-27B | 未通过 | `preparation`未写清水煮 | 与首次相同；200g和无油稳定保留 | 3.46秒 | 无超时/429 |

## 最终受控结论

- 新活动严格停在20次：智谱6次、ModelScope配对6次、用户选定ModelScope后的扩展/复测8次；没有第21次请求、自动重试或付费回退。
- 智谱6次均无法形成可采纳候选。ModelScope首次令牌访问拒绝不评价模型质量；其余13次产生脱敏候选，其中6次通过严格门槛。这里只报告逐例计数，不换算小样本准确率。
- ModelScope四个新扩展菜品全部通过；四个重复样本均未通过。豆腐脑、鱼香肉丝和清水煮鸡胸肉重复了相同的可定位契约问题，宫保鸡丁则从通过变为原始格式无效，说明仍需确定性后处理、严格失败降级和稳定性设计。
- 裸“豆腐脑”两次都正确询问甜口/咸口且没有混合两套配料，但都在选择前提前列出基础原料。当前问题仍是文字，不是可点击的通用变体控件；后者需单独设计并在目标 Android 手机验收。
- 鱼香肉丝两次都没有加入鱼；清水煮鸡胸肉两次都保留200g与无油事实。失败来自核心词规范和做法字段，而不是这些用户明示事实丢失。
- 13次有模型耗时的ModelScope响应中位数4.96秒、最大9.05秒；第二批8次中位数4.95秒、最大8.41秒。全活动没有超时或429。
- 所有请求只使用批准的合成菜名，没有读取真实餐食或`.env`，没有记录或输出Key，没有开通收费、部署、发布或切换正式提供商。

最终选择：**该免费候选值得进入正式切换设计，但尚未切换**。下一阶段应先设计固定ModelScope接入、输出规范化、含糊菜名本地门禁、失败降级和目标 Android 手机验收；不能把本次有限样本直接当作生产可用证明。

上述结论不会自动授权正式切换。若进入下一阶段，必须另行确认设计和验收标准。
