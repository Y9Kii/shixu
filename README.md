# 食序 · 轻盈日常

食序是一款本地优先的饮食记录应用。用户记录吃了什么、吃了多少，应用根据可核对的资料计算营养。某种食材缺少蛋白质数据时，其他食材的蛋白质仍计入已知小计，整餐可以直接保存。

**[食序 v1.5.1](docs/releases/1.5.1.md)** · [GitHub Release](https://github.com/Y9Kii/shixu/releases/tag/v1.5.1) · [小序 RAG 版](#小序-rag-版) · [Docker 即用版](#docker-即用版) · [问问小序](#问问小序) · [数据来源与下载](#小序的数据来源与下载) · [升级与回退](docs/local-data-backup.md)

**本版新增独立的 [RAG 镜像](#小序-rag-版)**。准备好自己的 DeepSeek 密钥即可使用小序检索问答。轻量版沿用原来的启动方式。在饮食首页或饮食记录页，可以查看今天的蛋白质、近七天的热量，或查阅食序的使用说明。记餐时可以直接选用常吃模板，包装识别漏掉的数值也能在核对时补填。

| 使用场景 | 应用如何处理 | 代码入口 |
| --- | --- | --- |
| 记下一餐 | React 草稿保留原话、用量和份额。包装照片由浏览器本地识别，用户确认后保存 | [记餐编辑器](src/features/nutrition/components/FoodMealEditor.tsx) |
| 拆分一道菜 | 用户主动请求 AI 候选，按原文核对用量，再按食材查询可选个人库 | [拆菜](src/features/nutrition/components/DishSuggestion.tsx) |
| 暂时不知道品牌 | 同类样品足够且口径一致时显示区间。确认估算后可改选具体商品，只替换这一项 | [查询与分组](backend/private_food.py) · [份量与选品](src/features/nutrition/domain/privateNutrition.ts) |
| 回查历史 | FastAPI 校验保存请求，SQLite 留存本次依据。7 天和 30 天统计分别展示已知累计与完整记录日均 | [记录与事务](backend/store.py) · [区间统计](src/features/nutrition/domain/mealWindow.ts) |
| 问问小序 | 快捷按钮在浏览器中统计，输入文字可查应用说明。小序只读，不会替你保存、修改或删除餐食 | [从问题到证据](docs/architecture/小序问答.md#从问题到证据) |

默认使用空营养目录，可直接手填、按包装标注计算、保存和回查。自动查库与商品区间需要自行配置有权使用的资料。个人库保存在电脑上，默认仅限本机。满足资料许可等条件时可[显式开启本人手机核对](data/nutrition/大陆食材来源与隔离验证.md#本人手机核对)。

**版本边界**　自 [v1.3.0](docs/releases/1.3.0.md) 起，食序将程序与营养数据库分开。两个镜像的记餐食材目录均为空。源码和 RAG 镜像另含小序的公开问答资料，其中的样品数值只供问答参考，不参与记餐计算。[v1.2.0](https://github.com/Y9Kii/shixu/tree/v1.2.0) 等历史版本仍保留当时使用的第三方营养参考，适用各版本的来源与许可说明。完整 Git 历史仍可访问这些文件。只需要本版源码时，请下载对应提交的源码归档。

> **数据使用声明**
>
> 本项目的原创代码和技术文档采用 MIT 许可证。第三方组件及数据各自适用其原有许可。
>
> 测试样例使用虚构数据。小序的[公开问答资料](docker/rag/SOURCES.md)独立管理，样品有特定产地、状态及基准，不代表用户实际摄入。
>
> 如需真实营养数据，请自行取得允许相应用途的数据，按来源条款在本机导入和使用。请将个人数据库、原始文件和备份保存在仓库及 Docker 构建目录之外，勿提交至 GitHub 或打包进镜像。

## 问问小序

在饮食首页或饮食记录页打开「问问小序」。默认安装和 Docker 轻量版均可试用以下功能，无需模型密钥。

| 想了解什么 | 怎么试 |
| --- | --- |
| 今天吃了多少蛋白质 | 点「今天吃了多少蛋白质？」。若今天没有记录，小序会说明暂无记录，未记餐不会按零摄入计算 |
| 近七天摄入了多少热量 | 点「近7天的热量怎么样？」。统计来自页面已加载的餐食，计算在浏览器内完成 |
| 怎样复用昨天的早餐 | 输入「历史餐食能再记一次吗？」。小序从食序使用说明中检索步骤，可展开核对出处。要实际复用，请在原餐的「更多操作」中选择「再记一次」，核对草稿后保存 |

**电脑端可选扩展**　默认手写问题发往自己的食序服务查说明。可直接使用 [RAG 镜像](#小序-rag-版)，或在源码安装中配置有权使用的资料和本机检索模型。另行启用 DeepSeek 后，才能用自然语言规划记录查询、改写检索问题或生成回答。记录查询由浏览器执行，不向模型回传已存餐食或统计结果。小序不联网搜索，模型回答和计算仍需核实。详见[配置、资料许可与调用流程](docs/architecture/小序问答.md)。

> 勾选「本次对话使用 DeepSeek」后，当前问题全文会发给服务商，包括你输入的用餐细节。按需还会发送获准的资料和出处、本题草稿，以及另行授权的定位索引。每题可能调用 1～3 次，即使资料不足也可能计费。请勿在问题里填写个人身份、密钥或敏感健康信息。

## 小序的数据来源与下载

**使用 RAG 镜像无需另行下载资料。** 如需核对小序的回答，可展开引用，按样品编号、文件名或标准版本查找原始资料。

| 资料 | 小序使用的内容 | 查询与下载 |
| --- | --- | --- |
| 美国农业部 FoodData Central | Foundation Foods 和 FNDDS 的 528 份食物样品，保留 FDC ID | [按食物查询](https://fdc.nal.usda.gov/food-search/) · [下载数据集](https://fdc.nal.usda.gov/download-datasets/) |
| 合理膳食与餐饮安全 | 相关行政文件选段 | [《健康中国行动（2019—2030年）》](https://www.ggj.gov.cn/shswgl/zcfg/201907/t20190729_28575.htm) · [《餐饮服务食品安全操作规范》](https://www.samr.gov.cn/zw/zfxxgk/zc/xzgfxwj/art/2023/art_2f6fadd3be844359be6a0e7fece23bcf.html) |
| 日常营养、选购与烹调 | 食序依据国家卫健委、美国 CDC 等机构资料和研究文献撰写的中文说明，以及自编计量方法 | [按主题查阅出处](docker/rag/SOURCES.md#中文事实说明的使用范围) |
| 预包装食品标签与营养标签 | GB 7718、GB 28050 的版本、位置和检索词，镜像不含标准正文 | [查看实施日期及 2011、2025 版官方 PDF](docker/rag/SOURCES.md#食品标准定位) |

[完整来源与使用范围](docker/rag/SOURCES.md) · [小序公开语料清单（JSON）](docker/rag/corpus.json)

下载和使用原始资料时，请遵守各来源的许可。小序的问答资料不会自动填入记餐记录。如需配置个人记餐营养库，请参阅[本机导入说明](data/nutrition/大陆食材来源与隔离验证.md)。

## 从空库开始

使用 Node 24、npm 11 和 Python 3.12 至 3.14。在新的 PowerShell 窗口中进入解压后的源码目录，使用未配置个人数据库的独立环境。下面的示例创建临时记录库，关闭窗口后请保留该目录以便回查。默认开发服务和包装识别的安装说明见下文。

```powershell
npm ci
python -m venv .venv
.venv/Scripts/python -m pip install --only-binary=:all: -r backend/requirements.txt
$env:PYTHON_DOTENV_DISABLED="1"
$trial = New-Item -ItemType Directory -Path (Join-Path $env:TEMP ([guid]::NewGuid().ToString()))
$env:SHIXU_DB = Join-Path $trial.FullName "records.sqlite"
Remove-Item Env:SHIXU_NUTRITION_DB -ErrorAction SilentlyContinue
npm run dev:manual -- --port 5173 --strictPort
```

打开 [本机食序](http://127.0.0.1:5173/)。输入食物和克重，缺少营养依据时显示未知，仍可保存。Ctrl+C 停止服务。正常使用时请配置自己的持久记录路径并做好备份。

### 显式运行虚构示例

下列命令在仓库外新建临时合成库，验证别名、部位、缺失、带骨实扣及生熟换算。示例使用独立测试编号，不会自动填进日常草稿。无需密钥。

```powershell
npm run rules:build
.venv/Scripts/python -m unittest -v backend.test_private_food backend.test_product_ranges backend.test_window
node scripts/check-migration.mjs
```

### 可选的个人营养文件

先阅读[本地导入、停用与旧餐恢复](data/nutrition/大陆食材来源与隔离验证.md)。确认数据允许本人离线整理、计算及备份，按文档准备 JSON。以下命令使用你指定的仓库外目录。实际材料、授权及文件名由本人核对。合成测试使用单独的 `--synthetic` 开关，不能用真实来源开关代替。

```powershell
$external = Read-Host "仓库外的资料目录绝对路径"
$env:SHIXU_NUTRITION_DB = Join-Path $external "nutrition.sqlite"
npm run rules:build
.venv/Scripts/python -m backend.private_food (Join-Path $external "source.shixu-nutrition.json") --confirmed-personal-use
if ($LASTEXITCODE -eq 0) { npm run dev:manual }
```

## 项目阅读入口

| 可以核查的能力 | 对应实现与说明 |
| --- | --- |
| 从输入、核对到保存与历史编辑的完整产品流程 | [系统架构](docs/architecture/overview.md)、[页面与状态覆盖](docs/design-system/page-state-coverage.md) |
| 未知、零值、单位与营养来源的精确建模 | [食物计算模型](docs/food-model.md)、[食材来源核验](docs/food-source-verification.md) |
| 跨页面设计系统、三种信息密度与响应式边界 | [设计系统](docs/design-system/README.md)、[最终基线](docs/design-system/final-design-baseline.md) |
| 保存失败、历史兼容与回退的工程验证 | [整合与公开边界](docs/public-source-readiness.md)、[Git流程](docs/standards/git-and-releases.md) |

本项目使用AI协助需求整理、代码实现、测试和审查；实现行为与限制以代码、可复现测试和决策记录为准。当前没有公网账户或云同步。本地试用与镜像分发均不代表已部署线上服务。


**包装食品识别** 随 `npm run dev` 启用。首次启动需联网安装锁定的 OCR 依赖、下载并校验两份官方模型。后续启动复用本地缓存。进入「记一餐 → 包装食品」，选图后本机预填，核对并保存后进入原有历史。手机和电脑可使用同一[局域网地址](docs/standards/build-and-ci.md#包装食品本地识别)，通过受保护的服务共享同一记录库。识别质量结论见[评测硬门槛](docs/ocr/评测硬门槛.md)。

项目定位、当前实现和版本条件分别见[文档导航](docs/index.md)、[当前交接](docs/handoff/CURRENT.md)、[产品愿景](docs/product/vision.md)和[产品路线图](docs/product/roadmap.md)。特定日期的测试数字与实际操作保留在验收证据中，不在README中冒充永久当前状态。

## Docker 即用版

两种镜像均支持 Linux/amd64，默认绑定 [127.0.0.1:5173](http://127.0.0.1:5173/)。首次安装可在空目录使用下面的命令。已有记录请先[备份并验证恢复](docs/local-data-backup.md)，切换版本时沿用原 Compose 项目名、目录和数据卷。

| 选择 | 固定标签 | 滚动标签 | 启动所需 |
| --- | --- | --- | --- |
| 轻量版 | `v1.5.1` | `latest` | 无需密钥。记餐、快捷统计、应用说明和本地包装识别 |
| 小序 RAG 版 | `v1.5.1-rag` | `rag` | 自备 DeepSeek API Key。在轻量版基础上增加公开资料、BGE、交叉编码重排和 CPU 推理依赖 |

### 轻量版

下载本版 [compose.yaml](compose.yaml)，用 PowerShell 运行以下命令。

```powershell
$env:SHIXU_IMAGE = "ghcr.io/y9kii/shixu:v1.5.1"
docker compose pull
docker compose up -d --no-build --wait
```

### 小序 RAG 版

**新安装**可以直接用 Docker。先用自己的密钥管理工具把 Key 放进当前终端的 `DEEPSEEK_API_KEY` 环境变量。下面的命令只传变量名，不在命令行写密钥。容器会保留记录卷，勿把端口暴露到公网。

```sh
docker run -d --name shixu-rag -p 127.0.0.1:5173:80 -v shixu-rag-records:/data --read-only --tmpfs /tmp:rw,noexec,nosuid,size=16m --cap-drop ALL --security-opt no-new-privileges -e DEEPSEEK_API_KEY ghcr.io/y9kii/shixu:v1.5.1-rag
docker ps --filter name=shixu-rag
```

**使用 Compose** 时，请把 [compose.rag.yaml](compose.rag.yaml) 放在 [compose.yaml](compose.yaml) 同一目录。两种启动方式任选一种。已有 Compose 安装切换版本请选此方式，避免创建另一份空记录卷。PowerShell 7 可在当前窗口临时输入密钥，已设置环境变量则跳过第一行。

```powershell
$env:DEEPSEEK_API_KEY = Read-Host "DeepSeek API Key" -MaskInput
docker compose -f compose.yaml -f compose.rag.yaml pull
docker compose -f compose.yaml -f compose.rag.yaml up -d --no-build --wait --wait-timeout 600
```

- 启动时在内存构建索引，**等容器显示 healthy** 后打开 [本机食序](http://127.0.0.1:5173/)。重启会重新构建，不需另下模型。检查 [小序能力](http://127.0.0.1:5173/api/xiaoxu/capabilities) 返回 `{"cloud":true}`，这仅表示已配置，不能证明密钥有效或账户有余额。
- 在饮食首页打开「问问小序」，勾选「本次对话使用 DeepSeek」，试问“每 100 克成熟香蕉含多少钾？”，展开出处核对样品。关闭面板会取消勾选。未勾选时手写问题只查内置说明。
- 本机用 BM25 和 BGE 召回，按需查样品、扩展关系并用 MiniLM 重排。DeepSeek 负责理解问题、改写、分流、生成及按需复核，不联网搜索。每题可能收费 1～3 次。当前原问、入选资料、出处、定位及本题草稿可能发送给 DeepSeek，个人记录库不会自动附送。
- 镜像含 [1,086 条正文和 47 条标准定位](docker/rag/SOURCES.md)，另有 21 条应用说明。标准位置仅供查阅，不含国标原文。公开资料的覆盖范围与另行授权的资料库不同。[模型版本及许可](docker/rag/MODELS.md)随镜像提供。
- RAG 版缺少密钥会退出。请勿在网页、仓库或镜像构建参数填写 Key。拥有 Docker 管理权限的人可以查看容器环境变量，不要分享配置展开结果和容器检查输出。仅在可信电脑使用。换密钥后重新创建容器并沿用原卷。回到轻量版请在原 Compose 项目按上面的轻量版命令运行。

## Docker 本机构建（当前源码）

在全新的本机环境执行 `docker compose up -d --build --wait`。首次构建需要联网安装依赖和 OCR 模型，不下载营养数据。记录保存在独立卷，升级前先核对卷名与[备份和回退](docs/architecture/fastapi-sqlite.md)。历史镜像和安装归档仍按原版本提供。检查本版请从对应提交构建，构建与发布条件见[构建与 CI](docs/standards/build-and-ci.md)。

源码构建 RAG 版先在仓库根目录运行 `docker build -t shixu:local .`，再运行 `docker build -f docker/Dockerfile.rag -t shixu:rag-local .`。第二步从官方源下载 CPU 依赖和[固定模型](docker/rag/MODELS.md)，不需要密钥。用上面的 Docker 命令将镜像名换为 `shixu:rag-local` 即可。

## 本地运行

页面与组件修改先读[食序设计系统](docs/design-system/README.md)。开发服务启动后，独立组件展示入口为 `/design-system.html`，使用合成内存状态，不保存餐食或调用模型；默认产品导航保持现状。

现有饮食与设置的全局UI专项已完成验收并接入默认主入口，迁移范围、回退与未验证项见[全局最终验收](docs/design-system/decisions/2026-12-03-全局设计最终验收与冻结.md)。当前无公网部署。

本版使用 Node 24、npm 11 与 Python 3.12 至 3.14。Windows 在克隆仓库后执行以下命令，其他系统见[安装说明](docs/architecture/fastapi-sqlite.md)。

```powershell
npm ci
python -m venv .venv
.venv/Scripts/python -m pip install --only-binary=:all: -r backend/requirements.txt
npm run dev
```

开发和预览均自动启动回环 FastAPI，并代理 /api。手填用 npm run dev:manual。模型资源的[离线准备与校验](docs/standards/build-and-ci.md#包装食品本地识别)保持不变。可选 AI 的密钥只配置到服务端，见[拆菜接口说明](server/README.md)。

本地链接依赖开发服务保持运行。服务停止或电脑重启后，需要在项目目录重新执行上述启动命令；刷新链接本身不会启动服务。`127.0.0.1` 指向正在打开链接的那台设备，因此手机或其他电脑上的同一地址不能访问开发电脑。固定端口并启用 `--strictPort`，可避免端口被占用时自动换地址。

```powershell
npm.cmd test
npm.cmd run test:server
npm.cmd run test:scripts
npm.cmd run eval:catalog
npm.cmd run typecheck
npm.cmd run build
npm.cmd run preview -- --host 127.0.0.1
```

默认 `npm run build` 仅生成并审计 `dist`。设计展示和代表性实验使用 `npm run build:lab` 输出到 `dist-lab`。Product checks 负责单、双 worker 前端测试、类型、服务端、脚本、OCR 离线测试及构建隔离。Docker OCR 单独用合成图执行本地推理。见[构建与自动检查](docs/standards/build-and-ci.md)。

## 可以检查什么

- 首页以可信摄入数字与餐次手记组织阅读，电脑左侧摘要、右侧餐食，手机单列；旧首页可通过VITE_DIET_HOME=legacy构建回退，见[首批迁移说明](docs/design-system/decisions/2026-12-01-首批首页迁移与回退.md)。
- 已保存餐食可“再记一次”生成今天的新草稿，确认后创建新记录；“存为常吃”明确命名，下一次从记餐页选择，修改本餐不改模板或历史，同名配方分别保留。
- 首次菜名可点“AI 辅助拆菜”，先看当前菜品候选、来源和待补问题，再采用到可改配方。分量、说明或草稿改变后旧返回失效；已有标注与手动值优先。[实际模型与质量边界](docs/recognition-reuse-checks.md)说明免费服务超时、来源不明和数值核对限制。
- 普通记餐保留原始输入。未配置个人库时不附加食物参考，个人库中存在歧义或缺少计量依据时保持待确认。
- 随手写“三个鸡蛋、两个红薯”或“20g蛋白质、1个鸡蛋、50g红薯”，整理为可修改食物行；原话与无法识别的内容保留。
- “1鸡蛋 / 鸡蛋1 / 一鸡蛋 / 鸡蛋一”按1个鸡蛋整理并提示省略单位；只对明确可计数的食品推断。“米饭100”“油10”仍提示补单位，不擅自视为g或mL。
- 生熟、可食部和份额分开确认。没有实测或相应用途证据时不套用默认个重。
- 可选“按食材算一道菜”：番茄炒蛋及西红柿炒鸡蛋等同义菜名可一键拆出原料，数量和用油待本人补充；也可一行输入配料。配料默认简洁显示，详情中可改来源、标注和可食重量；整份/一半直接选择，自定义时再展开份数比例或熟成品重量。子食材只在菜内计入一次，原料生重不冒充熟菜克重，参考数据见 [来源核验](docs/food-source-verification.md)。
- 一餐同时记录食物、食品标注和明确的整餐覆盖；未提供参考时可手填或保留未知。
- 每项“补充营养标注”一次点击展开，只填看得到的字段；支持本次、每100g、每100mL、每份、每包，份/包可补对应重量或体积。
- kJ／kcal、g／mg／μg与实际食用量换算；营养项保留来源、原值与修改历史。
- 指定日期、历史、编辑删除；含旧目录引用的历史餐保留快照，使用再记功能创建新草稿。
- 可选填写个人资料，预览并采用维持体重参考，也可直接自定义能量和宏量营养目标；新目标记录生效日期，修改资料不静默覆盖已有目标。
- 身体资料的“特殊情况”集中选择，可多选；新资料显示无特殊情况默认值，旧资料的未知状态不自动改成健康。特殊人群继续使用手动目标，不外推普通成人算法。
- 首页与预览完整呈现蛋白质、碳水、脂肪、纤维；符合普通成人营养参考范围但缺能量基准时，解释脂肪/碳水供能比例。已采用的适用资料与有效能量可换算克数，手动值与明确清空优先，预览和采用结果保持一致。
- 首页显示已知摄入与参考值/范围，维生素参考优先覆盖C/D；缺失不视为零，不根据一天记录诊断营养缺乏。[算法来源与适用范围](docs/nutrition-reference-methods.md)明确区分2023基础代谢研究和2017/2018营养标准，不冒称新版DRIs完整表。
- 默认浅色，深色与跟随系统可选并记住选择；训练模块保留后续入口。
- 做法、来源、单位和其他选择使用统一主题菜单，支持键盘操作；手机为可滚动底部面板，电脑为字段旁菜单。

例如输入“20g蛋白质”后，需要确认它属于已有食品还是额外摄入。独立20g蛋白质对应约80kcal的**已知贡献**，其余成分未知；同份食品后来补120kcal，就替换为120，不加成200。输入“20g蛋白粉”则是食品重量，不能自动当作20g蛋白质。

有包装数据时，填原始基准，再填实际吃了多少；改变份量从原标注重算。mL不直接当作g。整餐数值只覆盖填写的项目，食物行仍会保留。

不知道的值留空，明确的零填写 `0`。部分食材缺少数据时，按指标显示已知小计，微量和估算单独标明；不会生成笼统的“维生素总量”。

餐食记录是保存的事实，汇总是按日期从记录重新计算的结果。修改同一条记录会替换原值，不把修改前后的热量重复加总。保存失败时保留输入，不提前报告成功。

## 升级与恢复

从 v1.4.0 或 v1.5.0 升级到 v1.5.1 沿用记录库结构与 v1 备份格式，无需批量重算旧餐。先保存备份并验证能恢复，保留原程序、外部营养库和记录卷，前后端一起更新。回退前先停写并保存**最新记录**，按[备份与回退步骤](docs/local-data-backup.md)在隔离副本核对新旧餐、模板和统计。不要删除原卷或用升级前的旧副本覆盖新餐。

## 当前数据边界

当前服务只写 SQLite。旧版两个 localStorage 键保持原状，需在每个原地址的原浏览器分别导出。请先使用合成数据[演练停写及回退](docs/architecture/fastapi-sqlite.md)，服务断连时不会改写浏览器记录。

“我的 → 数据备份”可下载本机JSON，在另一食序浏览器预览、分别确认恢复餐食/资料目标与个人常吃。同ID内容一致跳过、冲突停止，已有资料目标优先保留，不改变数值精度、来源、份额或ID。文件未加密、不含草稿/外观/服务端密钥，请妥善保管。见[备份恢复说明](docs/local-data-backup.md)。

同一服务刷新可见更新，旧修订不能覆盖新记录。没有账户隔离、跨设备同步、云保存或图片上传。[可选的小序云端问答](docs/architecture/小序问答.md)在用户选择后提交问题和获准的精选资料，依据不足时也可请求澄清建议。拆菜 AI 按明确操作仅提交当前菜品必要描述，不默认发送身体资料和全部日志。新AI候选只提供食材、原文明示数量、单位、做法与澄清，不生成、保存或参与计算模型营养。营养来自本地参考、包装与本人手动值，由确定性程序换算；知识库匹配不到或量纲不足时保持未知或部分已知。共享契约中的旧营养字段只为旧响应和旧记录保留兼容。未来云端导入需明确操作。私有源码备份不等于餐食云端保存。

## 代码与文档

- [文档导航](docs/index.md)：当前权威文档、验收证据、历史方案和私人边界的统一入口。
- `src/app`：共享导航、外观、日历日期与页面调度。
- `src/features/nutrition/domain`：食物与归属、有限文字解析、单份参考快照、原始标注／份量换算、完整性与按日汇总。
- `src/features/nutrition/data`：记录接口、服务适配器与 v1 兼容校验；页面通过接口访问记录。
- `src/features/nutrition/components`：餐食编辑、营养汇总、历史和设置。
- [食物与计算模型](docs/food-model.md)、[食品来源](public/food-sources.md)及[评估规范](docs/evaluation/README.md)说明当前规则与证据口径；历史验证记录由文档导航统一索引。
- `src/services/ai`与`backend`：已实现同源客户端、受限模型中转、取消/超时与共享契约；训练计划/记录继续保留说明目录。[扩展与更新约定](docs/extension-and-release.md)解释云端/发布边界。
- [当前产品路线](docs/product/roadmap.md)按版本说明完成条件；旧路线和历史计划保留决策过程，不作为当前权威入口。
- [产品改动前的检查约定](docs/product-change-checklist.md)：先推演使用任务、核实依赖与数据，再实施并检查真实界面。

字体从本地包随构建发布，中文使用系统无衬线字体，数字使用 Geist；许可见 `public/geist-OFL.txt`。设计展示中的演示数值不代表营养建议或真实食物标准。

## 许可

项目代码与文档采用[MIT许可](LICENSE)，允许在保留许可和版权声明的条件下修改、分发和商用。字体、图标、数据与视觉资源另见[第三方许可及素材说明](THIRD_PARTY_NOTICES.md)。`package.json`的`private: true`用于避免误发布npm包，与GitHub仓库是否公开无关。
