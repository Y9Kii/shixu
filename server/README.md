# 本地菜品建议服务

当前后端只负责AI拆配料建议，不上传个人身体资料或饮食历史，不保存餐食，也不提供云端账户。页面由用户点击后请求，预览候选，采用后仍可编辑。

当前新AI候选不生成、保存或参与计算模型营养。营养来自本地参考、包装和本人手动值，由确定性程序换算；知识库匹配不到时保持未知。共享契约的营养字段只兼容旧响应和旧记录，不作为新候选营养来源。

## 本机安全配置入口

需要Node 24（本机已核验24.18.0）与已安装的项目依赖。在项目根目录执行以下PowerShell命令：

```powershell
# 仅在 .env 不存在时复制；不覆盖已有配置。
if (-not (Test-Path -LiteralPath .env)) { Copy-Item -LiteralPath .env.example -Destination .env }
```

用本地编辑器打开项目根目录`.env`。在用户自己的智谱API账号准备好后，只将Key填入`BIGMODEL_API_KEY=`后面并保存。不要将Key粘贴到聊天、终端命令、Git或截图。`.env`已被Git忽略；`.env.example`只包含空白示例。不要给Key加`VITE_`前缀，不要把Key写入网页代码。暂时没有账号时可以留空启动，接口明确返回未配置，不会生成假建议。

使用[普通标准 API Key 管理入口](https://bigmodel.cn/usercenter/proj-mgmt/apikeys)，不是 Coding Plan 专用 Key；两类 Key 独立管理，见[官方分类说明](https://docs.bigmodel.cn/cn/coding-plan/notice/api-key-management)。认证或权限失败时检查类型、有效状态及当前模型权限，不要在网页或聊天中展示 Key。

```powershell
npm.cmd run ai:server
# 另一个终端启动网页开发，或构建后启动预览：
npm.cmd run dev
# 生产预览使用既有默认4173端口：
npm.cmd run build
npm.cmd run preview -- --host 0.0.0.0 --port 4173 --strictPort
```

Node默认只监听`127.0.0.1:8787`，网页dev和preview都将`/api`转发到此地址。配置文件仅在启动时加载，编辑后重启AI服务；修改Vite配置后也需重启网页进程。保留8787；若修改`AI_PORT`，需同时修改Vite代理目标。

默认使用原版拆菜提示。开发者可用进程环境变量 `DISH_PROMPT_PROFILE=general-v2` 启动一份本机后端试用通用版。有效值为 `baseline` 与 `general-v2`，浏览器请求不能选择版本。两版共用固定智谱模型、请求参数和校验流程。合成对照使用 `node scripts/run-dish-backend-prompt.mjs --dry-run` 查看清单。实际运行需先核实当日免费状态，再运行 `node --env-file-if-exists=.env scripts/run-dish-backend-prompt.mjs --pricing-checked YYYY-MM-DD`，固定八个样本、两种提示，共十六个预占名额，无自动重试。

手机访问局域网预览时，在`.env`的`AI_ALLOWED_ORIGINS`中填写网页实际Origin，如`http://192.0.2.10:4173`（文档示例地址，须替换为自己的局域网地址），多个地址用逗号分隔，无末尾斜杠或路径；然后重启AI服务。也可由启动方设置进程级环境变量，不涉及Key。服务考虑了Vite的`changeOrigin`，不会因代理重写Host误拒绝已允许的Origin。

`GET /api/ai-status`只返回`{"configured":false}`或`{"configured":true}`。`true`仅表示本机配置了非空Key，**不代表凭据有效、已认证或真实模型调用成功**。2026-10-29集成测试发现免费服务仍可能超时或过载，详见[实测边界](../docs/ai-service-options.md)。不要把自动化合成fixture视为识别质量证据。

## API与限制

- `POST /api/dish-suggestions`只接受`{"text":"本次菜名/描述"}`，原始字符串最多1000个JavaScript字符；拒绝个人资料、历史记录、模型和URL等额外字段。浏览器客户端导出`getAiStatus`、`requestDishSuggestion`、`AiDishClientError`，均支持`AbortSignal`；共享类型与解析器在根目录`shared/aiDishContract.mjs`及相邻声明文件。
- 结果为`{suggestion, provider, model}`，外部调用型号固定为`glm-4-flash-250414`。未说明口味的豆腐脑、可识别的同一食物添加冲突及部分自创菜名可在本地追问。澄清结果保留空食物列表，用户可返回编辑草稿。
- 整道菜预览和采用都以本人当前输入核对同名原料数量。“约200g”按200g计算并保留近似来源。区间、冲突、整道菜总重及模型推测的数量保留未知。称重时未说明生熟则默认生重，可在食物详情调整营养参考。明确熟重以本人描述为准，缺少匹配参考时营养待补。毫升仍按毫升处理。
- 固定智谱国内端点`https://open.bigmodel.cn/api/paas/v4/chat/completions`与当前官方列为免费的`glm-4-flash-250414`，不发送thinking参数，`stream:false`、JSON对象响应、`max_tokens:1600`、`temperature:0.1`；不接受请求指定URL/模型，不自动重试、切换提供商或切换到付费模型。没有Key时503；上游401/403统一返回本地401与`authentication_failed`，提示检查普通标准 API Key 类型、状态与模型权限；本地Origin拒绝仍为403与`forbidden_origin`；限流429；其他上游失败502；超时504。错误不包含上游原文或Key。免费政策与账户限额以官方控制台为准，不能承诺永久免费。不要选择FlashX或Coding Plan替代。
- 提示词要求最多8项主要原料（含油）、30字摘要、25字数量理由和2个必要问题，只请求食材、原文明示数量、单位、做法及澄清，不请求模型营养。提供商适配层不向浏览器返回模型营养；共享契约保留的营养字段仅兼容旧响应和旧记录。适配层可统一null数量的依据；非法核心、未知字段和截断仍拒收。菜名主料补漏和原文简单同名数量核对有明确边界，不是通用语义证明。
- 默认请求体8192字节、响应体65536字节、并发1、连接16、请求头8192字节，读入描述超时10秒，上游请求及响应读入共20秒。浏览器请求默认25秒、状态查询5秒；调用方可取消或指定不超过60秒的客户端时限。超限、坏JSON、非法单位、无限/负数等坏核心拒绝；可确定的未知量做有限兼容，不丢有效食材。断开响应连接会取消上游；正常完整请求体不会错误取消。
- Host/Origin只接受本机默认网页地址和显式允许项，不开放CORS。该服务无公网认证能力，仅用于受信任的本地/局域网预览；不监听公网，不提供通用代理或静态文件服务。Vite的5173/4173页面通过同源API路径访问它。

## 验证与官方依据

```powershell
npm.cmd run test:server
npm.cmd run test -- --maxWorkers=2
npm.cmd run typecheck
npm.cmd run build
```

Node测试建立真实本机HTTP连接，只有外部提供商fetch边界使用合成Response；浏览器测试也使用合成网络边界，不提交真实饮食数据，不需要Key。测试不会加载`.env`。

- [已核实的免费服务取舍](../docs/ai-service-options.md)
- [智谱GLM-4模型文档](https://docs.bigmodel.cn/cn/guide/models/text/glm-4)、[当前模型价格](https://docs.bigmodel.cn/cn/guide/start/pricing)、[模型概览](https://docs.bigmodel.cn/cn/guide/start/model-overview)与[对话补全API](https://docs.bigmodel.cn/api-reference/模型-api/对话补全)
- [Node 24 HTTP事件](https://nodejs.org/docs/latest-v24.x/api/http.html)：请求`close`也会在正常收完请求时触发，取消绑定于未完成响应的断连。
- [Node环境文件参数](https://nodejs.org/api/cli.html#--env-file-if-existsfile)：`--env-file-if-exists`允许未创建本地配置时启动。
- [Vite dev代理](https://vite.dev/config/server-options#server-proxy)与[preview代理](https://vite.dev/config/preview-options#preview-proxy)。

最新修复、真实样本及边界见[拆菜可靠性验收](../docs/dish-reliability-checks.md)。前端按HTTP状态与已知code展示错误，不采用上游message；502格式失败不再误提示检查密钥。

## 错菜结果拦截

请求中的结构化当前菜名是目标；服务端在主料补漏前核对返回名与有限主要蛋白类别。错菜返回502/dish_mismatch，前端显示当前菜品不符，保留草稿不自动重试。鱼香等调味名与鱼主料分开，其他地方名/做法/营养不保证语义全审。前端不再把旧原文/旧AI假设沿用到改名后的新请求；本人说明独立绑定菜名。详见[连续换菜验收](../docs/dish-context-checks.md)。
