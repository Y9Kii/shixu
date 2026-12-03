# 首次菜名识别：免费API核查

首次核查日期：2026-10-29（Asia/Shanghai）；国内对照运行日核查日期：2026-11-25。官方公开文档与本机合成描述集成测试共同决定：正式服务当前仍仅固定使用`glm-4-flash-250414`，不自动切换模型或提供商；ModelScope候选只进入下一阶段正式切换设计。

| 方案 | 官方可确认条件 | 本项目取舍 |
| --- | --- | --- |
| 智谱GLM-4-Flash-250414 | 当前官方价格页及模型概览列为FREE输入/输出；账户并发按控制台限额 | 当前唯一固定型号；使用普通标准 API Key，不发送thinking参数，保留20秒总时限 |
| 智谱GLM-4.7-Flash | 官方免费调用文档可访问，但本次实测遇到20秒超时及429过载 | 原首个试验候选；基于当前集成证据改用上述较旧免费型号，不作运行时自动回退 |
| ModelScope Qwen/Qwen3.8-27B | 官方模型页提供OpenAI兼容API-Inference，免费资源页说明平台免费调用资源 | 仅作为独立验收候选；不接入正式服务，不发送未经公开确认的`response_format` |
| 阿里云百炼 | 北京地域有新人额度，有效期90天；已认证账号用完默认可能转按量计费，可开启用完即停 | 作为候选，当前不优先使用有到期限制的赠送额度 |
| 硅基流动 | `XingChenAGI/Xing4.0-29B`在2026-11-24仍标为免费，但官方公告2026-12-04下线 | 不再作为本轮备用；短期免费且即将下线，不能形成持续方案 |

默认仅使用上述一个智谱免费型号的服务端调用；没有Key时明确返回未配置。免费也有速率/并发限制，遇限流或超时保留草稿，由用户手动重试，不自动换成付费型号或无限重试。不购买服务或开通自动扣费，不承诺政策永不改变。

## 国内Qwen独立验收活动

2026-11-25追加的[智谱通用提示词独立实验](evaluation/bigmodel-general-prompt-results.md)已完成26次：旧例6/6、未见例12/16、复测3/4通过预定自动门槛；结构25/26有效，耗时中位数3.18秒、最大6.36秒。提示词与`do_sample:false`共同变更，说明智谱表现仍有优化空间，但生熟事实擅自补写、近似数量与歧义波动尚未解决；正式服务配置未变。此新证据补充下方原对照，不能将不同提示版本的成绩直接作为提供商优劣结论。

旧对照活动共记录9次：智谱6次未通过严格原始契约质量门槛；Groq 3次在模型运行前被访问策略拒绝。Groq模型列表接口在带Key和不带Key时均返回策略拒绝的HTTP 403，因此这不是Qwen模型质量证据。旧账本只读保留，不删除或改写。

固定活动`domestic-qwen-2026-11`已在2026-11-25用满独立20次账本：智谱6例、ModelScope Qwen6例配对，再由用户选定ModelScope完成8例扩展与复测。ModelScope固定端点为`https://api-inference.modelscope.cn/v1/chat/completions`，固定模型为`Qwen/Qwen3.8-27B`，固定本机变量为`MODELSCOPE_TOKEN`。模型页示例明确提供API-Inference，但公开材料没有确认该服务支持OpenAI结构化`response_format`，所以验收请求只关闭思考模式并依赖提示词与食序严格解析器，不发送该参数。

智谱6例全部因原始契约或内容门槛失败。ModelScope共14次计数，其中首次只读令牌被HTTP 403拒绝，重新配置访问权限后13次实际返回候选：6次通过严格门槛；四个新增扩展菜品全部通过，四个重复样本全部失败。重复失败包括三项稳定可定位问题（含糊豆腐脑提前列原料、鱼香肉丝核心词未规范、鸡胸肉做法字段不完整）和一次宫保鸡丁原始格式波动。13次有耗时响应的中位数为4.96秒、最大9.05秒；没有超时或429。这些逐例结果不换算准确率，完整证据见[免费菜名模型对照验收](evaluation/dish-llm-acceptance.md)。

ModelScope登录、绑定阿里云和实名认证只由用户自行操作；不绑定银行卡、不启用付费服务。该适配器只用于合成菜名验收，不代表正式切换。任何正式切换都需要新的服务设计、失败降级与目标 Android 手机真机验收。

## 本轮可靠性修复后的运行方式

保持同一固定免费型号与20秒单次期限，无自动重试。缩短提示、1600输出token、temperature0.1；提供商边界允许可确定的null未知量，失效可选营养留空，主料/原文明示简单数量另核对。应用共享契约仍严格。仅含糊自创名无组成信息可本地立即追问，不请求模型。错误分类、最新35服务端检查和真实样例见[可靠性验收](dish-reliability-checks.md)；下方长提示/结构错误等是历史诊断，不要求用户再次配置Key。

## Key类型与本次集成证据

从[普通标准 API Key 管理页](https://bigmodel.cn/usercenter/proj-mgmt/apikeys)创建标准 Key；Coding Plan Key 与标准 Key 独立，见[官方Key分类说明](https://docs.bigmodel.cn/cn/coding-plan/notice/api-key-management)。首次凭据返回401，换用标准 Key 后，较旧免费模型最小JSON请求成功约0.934秒。这仅证明当时该请求成功，不代表所有请求都可用。

`glm-4.7-flash`菜品请求达到20秒时限，最小请求也出现429/1305平台过载。`glm-4-flash-250414`的一次菜品请求约7.1秒，但错误地把营养放到根对象、理由放进营养对象，被严格解析器拒绝。QA补上完整嵌套示例后，一次三项原料菜品请求约6.48秒并通过结构校验，下一次请求仍达到20秒时限。因此改为固定较旧免费型号、完整嵌套提示、短输出目标，保留20秒时限；这些有限样本不是稳定延迟或准确率保证，改动后仍需再次实测。

提示词要求最多8项主要食材（含油）、80字摘要、60字理由和3个必要问题；`estimatedPer100g`与`nutritionReason`仅是各项原料的可选同级字段，不接受根级营养或整菜分摊。模型可能把猜测量误标为provided，故界面及保存说明写作“AI候选分量，需核对原文”；已有本人实际数量、手动营养和标注仍优先。没有自动验证模型原文来源的算法。

正式智谱服务仍把上游401/403统一映射为本地401、`authentication_failed`，安全中文提示检查标准 Key 类型、状态及模型权限，绝不返回上游原文；本地Origin拒绝仍为403、`forbidden_origin`。验收工具已单独区分401 `authentication_failed`与403 `access_forbidden`，两者都会停止批次。`configured:true`仅是非空Key存在，不能证明认证、模型权限或速度。

## 公开依据

- [智谱模型价格](https://docs.bigmodel.cn/cn/guide/start/pricing)与[模型概览](https://docs.bigmodel.cn/cn/guide/start/model-overview)：核查时`glm-4-flash-250414`输入/输出列为FREE。
- [GLM-4模型文档](https://docs.bigmodel.cn/cn/guide/models/text/glm-4)：当前选用型号的官方说明。
- [智谱GLM-4.7-Flash官方发布](https://www.zhipuai.cn/zh/news/148)：2026-01-19；原候选免费调用的依据。
- [免费模型使用文档](https://docs.bigmodel.cn/cn/guide/models/free/glm-4.7-flash)：模型编码glm-4.7-flash；国内endpoint为https://open.bigmodel.cn/api/paas/v4/chat/completions。
- [对话补全API](https://docs.bigmodel.cn/api-reference/模型-api/对话补全)：Bearer鉴权、JSON响应形式；最终字段必须应用端校验。
- [智谱速率限制](https://docs.bigmodel.cn/cn/api/rate-limit)：通用API用户到控制台查看本人各模型并发，不能把第三方声称的“固定1并发”当所有账户事实。
- [百炼新人额度与用完即停](https://help.aliyun.com/zh/model-studio/new-free-quota)：核对地域、90天有效期与耗尽/到期后的行为。
- [ModelScope Qwen3.8-27B模型页](https://www.modelscope.cn/models/Qwen/Qwen3.8-27B)：模型ID与API-Inference示例。
- [ModelScope免费资源说明](https://modelscope.cn/posts/1409)：平台免费调用资源与可用模型入口。
- [Groq错误码](https://console.groq.com/docs/errors)：401与403的官方含义，仅作旧活动诊断依据。
- [硅基流动Xing下线公告](https://api-docs.siliconflow.cn/docs/release-notes/overview)：`XingChenAGI/Xing4.0-29B`将于2026-12-04下线。

## 使用数据与评估

点击AI拆配料仅发送当前菜名/描述，网页先显示说明；不提交身体资料或全部日志。模型只生成待核对候选与有理由的估算，不是查询权威食物数据库。是否保存餐食、是否存入个人常吃由用户操作决定。

国内活动只使用了已批准的合成描述；20次硬上限已耗尽，不再追加或重置请求。结论是ModelScope免费候选值得进入正式切换设计，但尚未切换。下一阶段必须单独设计固定接入、契约规范化、含糊菜名门禁、失败降级与目标 Android 手机验收；自动化fixture只能证明应用处理正确，不能作为模型准确率或真实响应速度的证据。
