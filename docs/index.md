# 食序文档导航

状态：当前
更新日期：2026-12-28（Asia/Shanghai）

本版记餐食材目录为空。小序的[公开问答资料](../docker/rag/SOURCES.md)只在 RAG 镜像启用。历史版本说明及设计文档只记录原阶段的范围，安装与使用以 README 和[导入说明](../data/nutrition/大陆食材来源与隔离验证.md)为准。

## 首先阅读

1. [README](../README.md)：项目入口、本地运行和当前能力概览。
2. [产品愿景](product/vision.md)：目标用户、问题、原则、差异化假设和非目标。
3. [当前交接](handoff/CURRENT.md)：当前主线、实现、限制、验证边界和下一步。
4. [产品路线图](product/roadmap.md)：版本目标和进入条件。
5. [系统架构](architecture/overview.md)：组件、数据流、存储和失败边界。

## 当前权威文档

- [小序只读问答、来源、本机模式与可选 DeepSeek 配置](architecture/小序问答.md)
- [个人营养库与历史恢复](../data/nutrition/大陆食材来源与隔离验证.md)
- [食材称重、日期统计、常吃候选与回退复验](architecture/食材称重与历史查询.md)
- [FastAPI、SQLite 与 v1 停写回退](architecture/fastapi-sqlite.md)

- [Docker 离线安装、局域网共享与镜像发布](standards/build-and-ci.md#docker-镜像)

- [包装食品本地识别](standards/build-and-ci.md#包装食品本地识别) 提供新电脑首次启动、模型来源、离线准备和局域网使用说明。

| 主题 | 权威入口 | 用途 |
| --- | --- | --- |
| OCR专项 | [OCR管理入口](ocr/README.md) | 固定评测集、硬门槛、当前缺口；OCR任务接续必读 |
| 产品定位 | [产品愿景](product/vision.md) | 用户、场景、原则、差异化假设和成功指标 |
| 产品与作品集决策 | [ADR-0001](decisions/ADR-0001-product-and-portfolio-positioning.md) | 最高层原则、替代方案与后果 |
| 版本路线 | [产品路线图](product/roadmap.md) | 版本目标、进入条件与非承诺事项 |
| 当前状态 | [CURRENT](handoff/CURRENT.md) | 当前事实快照和下一步 |
| 系统结构 | [系统架构](architecture/overview.md) | 前端、领域、存储、Node服务和数据流 |
| AI分工 | [AI能力与边界](architecture/ai-boundaries.md) | AI、知识库、计算、用户确认和隐私边界 |
| 食物计算 | [食物、标注与实际摄入](food-model.md) | 有效值、量纲、覆盖、部分已知和汇总规则 |
| 营养参考 | [营养参考方法](nutrition-reference-methods.md) | 个人目标和参考范围的来源与适用性 |
| 食物来源 | [食品来源核验](food-source-verification.md) | 食材参考、份量假设和版本稳定性 |
| 产品改动流程 | [产品改动前检查](product-change-checklist.md) | 需求、数据、移动端和验收检查 |
| 全局设计 | [设计系统](design-system/README.md) | 品牌、参数、组件、页面档案、验证与继承规则 |
| 评估 | [评估规范](evaluation/README.md) | 产品、抽取、检索、OCR、营养与性能指标 |
| 公开主线 | [独立公开交接](decisions/2026-12-03-public-source-cutover.md) | 干净历史、冻结旧私库与唯一开发/发布源 |
| 公开源码 | [公开准备与边界](public-source-readiness.md) / [许可及素材](../THIRD_PARTY_NOTICES.md) | 历史审计、隐私、MIT与第三方来源 |
| Git与发布 | [Git与发布规范](standards/git-and-releases.md) | 身份、分支、提交、版本、远端与回退 |
| 本地备份 | [备份与恢复](local-data-backup.md) | 下载、预览、重复/冲突、资料策略、分域保存与隐私 |
| 构建与CI | [正式构建与自动检查](standards/build-and-ci.md) | 正式/实验产物隔离、实际字节、门禁与并行风险 |
| Docker 双镜像 | [1.5.1 发布说明](releases/1.5.1.md) | [部署](../README.md#小序-rag-版)、[模型和许可](../docker/rag/MODELS.md)、资料边界与切换 |
| 小序问答与记餐核对 | [1.5.0 发布说明](releases/1.5.0.md) | 默认能力、可选检索与云端授权、容器验证和回退 |
| 记餐估算与历史统计 | [1.4.0 发布说明](releases/1.4.0.md) | 选品、拆菜、缺项与历史统计、验收和回退 |
| 营养库分离与旧餐恢复 | [1.3.0 发布说明](releases/1.3.0.md) | 空库启动、可选个人资料、历史核验与回退 |
| 食材称重与历史查询 | [1.2.0 发布说明](releases/1.2.0.md) | 可食重量、生熟换算、日期统计与常吃复用 |
| 多设备记餐与持久化 | [1.1.0 发布说明](releases/1.1.0.md) | 安装、旧数据保护、验收及回退 |
| 本地试用基线 | [1.0.0发布说明](releases/1.0.0.md) | 本版范围、限制、兼容与恢复边界 |
| 产品版本登记 | [产品版本登记](releases/version-register.md) | 包版本、未发布范围与历史目标 |
| 版本变化 | [CHANGELOG](../CHANGELOG.md) | 用户可感知变化、兼容和限制 |
| 本地AI服务 | [服务端说明](../server/README.md) | 本地安全配置、API、超时和验证 |

同一主题出现冲突时，以上权威入口优先；历史验收仍保留当时的真实证据，不能反过来覆盖当前规则。

AI 拆菜候选只提供食材、原文明示数量、单位、做法和澄清。正式营养计算使用有来源的本机资料、包装标注、手填值和确定性程序。小序可显示模型答复或估算，不能将回答直接写入餐食。详细边界见[小序问答](architecture/小序问答.md)。

## 验收证据

- [第三批迁移与密度验收](design-system/decisions/2026-12-03-第三批迁移与密度验收.md)：最终全量、首屏/单位修正、资料设置及全局验收边界。

- [第二批核心页面迁移与字体调查](design-system/decisions/2026-12-02-第二批核心迁移与字体调查.md)：实际路由、共享边界、回退、验证与已知限制。

这些文件记录特定日期、版本、命令或操作的结果。它们证明当时执行过什么，不代表永久当前状态。

- [食序 V5.1 记餐界面与真机验收](evaluation/dish-ui-review-v5.1-2026-12-01.md)
- [V5 方案与微交互验证](evaluation/dish-ui-review-v5-2026-11-30.md)
- [V4 核对页排版验证](evaluation/dish-ui-review-v4-2026-11-30.md)

- [第一阶段检查](phase-1-checks.md)
- [食物优先检查](food-first-checks.md)
- [识别与复用检查](recognition-reuse-checks.md)
- [拆菜可靠性检查](dish-reliability-checks.md)
- [菜品上下文检查](dish-context-checks.md)
- [A阶段记餐检查](recording-stage-a-checks.md)
- [轻量拆菜检查](lightweight-dish-checks.md)
- [菜品营养显示检查](dish-nutrition-checks.md)
- [标准化前工作区基线](handoff/2026-11-02-pre-standardization.md)
- [本地食材匹配与区间评估基线](evaluation/local-food-baseline.md)

新增测试数字必须同时记录执行日期、命令、提交或工作区状态。README不保存会快速过期的总数。

## 独立实验检查点

- [浏览器本地OCR进度与接手顺序](evaluation/2026-12-06-浏览器本地OCR进度检查点.md)、[原型运行说明](../experiments/browser-ocr/README.md)：独立分支保存，未接入正式产品；模型与私人样本不随仓库上传。

## 历史设计与计划

以下材料保留决策过程。标题中的“当前”只对原日期有效，后续方向以权威文档为准。

- [旧产品设计快照](design.md)
- [旧项目路线快照](roadmap.md)
- [旧扩展与发布说明](extension-and-release.md)
- [AI服务选项研究](ai-service-options.md)
- [已停用的AI候选营养复核规则](ai-nutrition-quality.md)：历史营养候选处理证据，不适用于新AI候选。
- [相关开源项目研究](related-projects-2026-10-29.md)
- [历史实施计划](superpowers/plans/)
- [历史设计规范](superpowers/specs/)

## 待归档材料

首轮标准化不移动或删除历史文件。旧`design.md`、`roadmap.md`和`extension-and-release.md`已经由新权威入口取代，待所有引用检查完成后，再在独立提交中移动到`docs/archive/`。验收文档只有在对应版本形成稳定发布记录后才评估归档。

## 私人资料边界

私人过程材料保存在仓库外的`<private-notes>`，不会上传到产品Git。私人文档可以帮助恢复上下文，但不能成为实现规则的唯一来源；已确认且影响产品的决定需要去除私人信息后进入愿景、ADR、架构或验收文档。

仓库不应包含密钥、令牌、真实餐食、身体数据、私人对话全文或临时进程号。

- [全局设计专项最终验收与冻结](design-system/decisions/2026-12-03-全局设计最终验收与冻结.md)：本地78/1454及构建、日期/提示修复、完整覆盖、长期基线和发布边界。

- [OCR专项Phase 0审计与Eval建设方案](evaluation/2026-12-06-OCR专项审计与Eval建设方案.md)：当前代码边界、五层评测规格、数据分组与阶段门槛；工程待实施，不是识别通过结论。

- [OCR离线Eval基础实施](evaluation/2026-12-06-OCR离线Eval基础实施记录.md)、[离线入口与契约](../experiments/browser-ocr/eval/README.md)：显式分组/哈希及逐字段重放；开发诊断基础，不是OCR验收。

- [OCR桌面单变量与旋转回归](evaluation/2026-12-06-OCR桌面单变量对照.md)：9次真实浏览器推理、3张既有开发图，固定旋转存在退化，不采用为正式修复。

- [OCR配对证据与倾斜行改进](evaluation/2026-12-09-OCR配对证据与倾斜行改进.md)：旧输出离线重放与来源索引，非新识字或手机验收。

- [OCR反色识字对照](evaluation/2026-12-09-OCR反色识字对照.md)：三张开发图九次新桌面推理，反色未解决g/9，不采用为修复。

- [g/9归因与专项回归](evaluation/2026-12-09-g9字符混淆归因与专项回归.md)：真实裁片/采样与局部识字、歧义证据及18项合成案例，尚无安全自动纠错收益。

- [E01邻行碎片实验](evaluation/2026-12-09-E01邻行碎片单变量实验.md)：原批次Worker Replay逐张量一致；手工局部遮盖恢复3/5，建议扩大手工验证，未建设自动清理。

- [E01跨包装扩展](evaluation/2026-12-09-E01跨包装扩展验证.md)：新增19个真实裁片、7个实际遮盖，正确对照未退化；未新增g/9失败，不宣称泛化，需补素材。

- [E01六张新照片](evaluation/2026-12-09-E01六张新照片验证.md)：54裁片对照、8个实际遮盖，52正确结果保持；无新g/9失败或精度收益，暂不建设自动清理。

- [E02缩放采样与只读CTC](evaluation/2026-12-10-E02缩放采样与CTC诊断.md)：最近邻恢复旧同图3/5，52新正确对照保持，未接正式业务。

- [E03手机固定对照入口](evaluation/2026-12-10-E03真机对照入口.md)：私人入口及桌面118条验证完成；真实手机结果待回传，不作验收。
