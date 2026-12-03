# ModelScope 国内 Qwen 菜名验收活动设计

> 公开前技术阶段记录（已脱敏）。其中旧PR编号、旧SHA和机器操作属于私有开发阶段，不对应本公开仓库历史，也不是当前待执行任务；当前入口见仓库README与CURRENT。

状态：已获用户确认，待实施计划。
确认日期：2026-11-24（Asia/Shanghai）。

## 目标

在不删除旧验收证据、不切换正式 AI 服务、不发送真实餐食数据的前提下，建立一个独立的国内模型验收活动，用相同的 6 个配对案例比较当前智谱免费模型与 ModelScope 托管的同款 Qwen 模型，再由用户选择一个提供商执行 8 个扩展与复测案例。

本设计同时修正现有验收适配层把 HTTP 401 和 403 都标为认证失败的问题。它不实现正式提供商切换、用户可见模型选择、菜品变体控件或包装/OCR。

## 已有证据与取舍

- 旧活动已完成 6 次智谱请求和 3 次 Groq 请求。Groq 的模型列表接口在带 Key 与不带 Key 时都返回由服务策略拒绝的 403，因此不能把失败归因于 Qwen 菜品能力。
- 旧 `.qa/dish-llm-evaluation/state.json` 必须只读保留；不删除、不重置，也不从记录中减去失败调用。
- 硅基流动 `XingChenAGI/Xing4.0-29B` 虽在 2026-11-24 仍标为免费，但官方已公告 2026-12-04 下线，不作为新的长期候选。
- ModelScope 的 `Qwen/Qwen3.8-27B` 页面明确提供 OpenAI 兼容 API-Inference。它与原 Groq 计划使用的 Qwen 型号相同，适合把“模型差异”和“托管平台差异”尽量分开。
- 用户接受后续自行登录 ModelScope、绑定阿里云账号并完成实名认证，但不绑定银行卡、不启用付费服务；Token 不进入聊天、文档、Git 或前端。

## 方案选择

采用固定命名的新活动，而不是重置或重解释旧账本：

- 活动 ID 固定为 `domestic-qwen-2026-11`。
- 新账本目录固定为 `.qa/dish-llm-evaluation/campaigns/domestic-qwen-2026-11/`。
- 旧账本继续保留在原位置，作为 Groq 访问策略阻断的历史证据。
- 命令行不能创建任意活动名，避免通过不断换名绕过请求上限。

未采用的方案：

1. 删除或重置旧账本：会破坏审计证据。
2. 继续使用旧账本但计算时排除 Groq：会让实际调用记录与报告口径分离。
3. 使用即将下线的硅基流动 Xing 模型：无法形成可持续的候选结论。

## 活动与预算边界

新活动拥有独立的 20 次硬上限，结构恢复为完整的 `6 + 6 + 8`：

1. 智谱 `glm-4-flash-250414` 运行 6 个配对案例。
2. ModelScope `Qwen/Qwen3.8-27B` 运行相同的 6 个配对案例。
3. 配对结束后必须停止，由用户从上述两个提供商中明确选择一个获胜者。
4. 获胜者运行既有 8 个扩展与复测案例。

失败、超时、限流和中断后已预占的请求仍计入新活动上限；并发固定为 1；无自动重试；同一活动内相同 `provider + caseId` 不得重复。第 21 次在网络调用前被拒绝。

活动规则固定为：

- 配对阶段只允许 `bigmodel`、`modelscope`。
- 复测阶段只允许用户选定的 `bigmodel` 或 `modelscope`。
- `groq` 与 `siliconflow` 在新活动中必须在预占和网络请求前被拒绝。
- dry-run 不检查 Key、不创建账本、不访问网络。

## ModelScope 固定适配边界

固定配置：

```text
provider: modelscope
endpoint: https://api-inference.modelscope.cn/v1/chat/completions
model: Qwen/Qwen3.8-27B
credential variable: MODELSCOPE_TOKEN
```

适配器继续复用生产菜品系统提示和现有 OpenAI 兼容响应信封，只接受一个停止完成的 assistant 文本结果。端点、模型、请求头、响应模式和重试策略均不能由命令行覆盖。

ModelScope 当前公开模型示例没有明确承诺其 API-Inference 支持 OpenAI `response_format`。为避免把未经确认的参数当作稳定契约，ModelScope 请求不发送 `response_format`；由系统提示要求只返回 JSON，并由食序现有严格契约与菜品规则评分器验证。

请求固定：

- `stream: false`；
- `max_tokens: 1600`；
- `temperature: 0.1`；
- `chat_template_kwargs.enable_thinking: false`，避免思考内容污染 JSON；
- 单次 20 秒时限；
- 响应上限 65,536 字节；
- 无自动重试、无动态回退。

若 ModelScope 实际拒绝已在模型页示例中出现的关闭思考参数，真实批次停止并记录为提供商兼容性问题，不在运行时改参数重试。

## 错误分类

验收适配层不读取或输出上游错误正文，稳定映射为：

| HTTP / 情况 | 本地错误码 | 批次行为 |
| --- | --- | --- |
| 401 | `authentication_failed` | 立即停止 |
| 403 | `access_forbidden` | 立即停止 |
| 429 | `rate_limited` | 立即停止 |
| 超时 | `timeout` | 计数后按既有规则处理 |
| 非法响应 | `invalid_response` | 计数后按既有规则处理 |
| 其他上游失败 | `provider_error` | 计数后按既有规则处理 |

生产智谱服务当前的错误分类不在本阶段修改；本阶段只修正菜名模型验收工具。若后续需要让用户界面区分正式服务的 401/403，另开小阶段设计。

## 命令与状态流

新活动命令必须显式带固定参数：

```powershell
npm.cmd run eval:dish-llm -- --campaign domestic-qwen-2026-11 --dry-run --batch paired --provider bigmodel
npm.cmd run eval:dish-llm -- --campaign domestic-qwen-2026-11 --dry-run --batch paired --provider modelscope
npm.cmd run eval:dish-llm -- --campaign domestic-qwen-2026-11 --dry-run --batch followup --provider modelscope --paired-reviewed
```

真实运行仍要求当日官方免费状态核对和对应 `--pricing-checked` 日期。命令行解析顺序为：参数合法性 → 固定活动规则 → 当日免费状态门禁 → 本地凭据存在性 → 打开对应活动账本 → 跳过同活动已计数案例或预占新请求 → 单次网络调用 → 严格评分 → 脱敏落盘。

新活动状态只保存批准字段，不保存请求头、Token、账号资料、上游错误正文或不合规原始响应。`.qa/` 继续被 Git 忽略。

## 文件与文档影响

预计修改范围：

- `scripts/dish-llm-providers.mjs`：新增固定 ModelScope 配置与无 `response_format` 请求模式；区分 401/403。
- `scripts/dish-llm-providers.node-test.mjs`：锁定端点、模型、关闭思考参数、无 `response_format`、错误脱敏。
- `scripts/run-dish-llm-evaluation.mjs`：增加固定活动参数、活动提供商门禁和 `access_forbidden` 停止码。
- `scripts/run-dish-llm-evaluation.node-test.mjs`：验证新旧账本隔离、Groq/SiliconFlow 在新活动中零调用拒绝、dry-run 与安全续跑。
- `scripts/dish-llm-run-state.mjs` 及测试：仅在需要表达固定活动元数据时最小扩展；不得削弱 20 次上限和重复请求保护。
- `.env.example`：只增加空白 `MODELSCOPE_TOKEN=` 说明。
- `docs/evaluation/dish-llm-acceptance.md`、`docs/ai-service-options.md`：记录旧活动阻断原因、新活动命令、官方免费入口与新的人工停点。

若实现可通过调用 runner 时传入固定活动目录完成隔离，就不修改账本文件格式，避免不必要迁移。

## 测试策略

实施采用测试驱动：先增加失败测试并确认失败原因，再写最小实现。

离线测试至少证明：

1. ModelScope 始终使用固定端点、模型和 `MODELSCOPE_TOKEN`。
2. ModelScope 请求包含关闭思考参数且不包含 `response_format`。
3. 401 映射为 `authentication_failed`，403 映射为 `access_forbidden`，且均不泄露上游正文和 Key。
4. `access_forbidden` 在一次已计数请求后立即停止批次。
5. 新活动无法使用 Groq 或 SiliconFlow，且拒绝发生在账本预占与网络之前。
6. 新活动账本与旧账本互不读取、覆盖或合并。
7. 新活动同一案例安全续跑时不重复调用，第 21 次仍被拒绝。
8. 三个 dry-run 分别列出 6、6、8 个案例且不创建状态文件。
9. 旧命令、旧提供商适配测试和生产智谱服务保持兼容。

完成实现后的离线验证：

```powershell
npm.cmd run test:scripts
npm.cmd run test:server
npm.cmd test -- --maxWorkers=2
npm.cmd run typecheck
npm.cmd run build
git diff --check
```

## 完成标准与停点

本实施阶段完成仅表示：固定候选、活动隔离、错误分类、文档和离线测试就绪。它必须满足：

- 未发出真实 ModelScope 请求；
- 未创建或修改真实餐食数据；
- 未读取、输出或提交任何 Key；
- 未注册账号、绑卡、部署、发布或切换正式提供商；
- 新活动 dry-run 正确；
- 所有规定测试通过。

离线实现完成后先向用户报告并等待。只有用户本地配置 `MODELSCOPE_TOKEN`、执行日再次确认官方免费状态并明确继续，才能开始新的 12 次配对批次。配对结果产生后再次停止，未经用户选择不得运行 8 次复测。

## 官方依据

- ModelScope `Qwen/Qwen3.8-27B` 模型与 API-Inference 示例：<https://www.modelscope.cn/models/Qwen/Qwen3.8-27B>
- ModelScope 免费资源说明：<https://modelscope.cn/posts/1409>
- 智谱固定模型价格：<https://docs.bigmodel.cn/cn/guide/start/pricing>
- Groq HTTP 错误含义：<https://console.groq.com/docs/errors>
- 硅基流动 Xing4.0-29B 下线公告：<https://api-docs.siliconflow.cn/docs/release-notes/overview>
