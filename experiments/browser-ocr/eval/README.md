# OCR离线Eval v1

## 2026-12-19 网络包装首次整图评测

[完整报告](<../../../docs/ocr/2026-12-19-网络包装首次整图评测.md>)。桌面冻结版未调整识别策略。旧集核心 63/63，网络原图核心 120/194（61.9%），单表完整 18/48（37.5%），旋转单表完整 5/15（33.3%）。尚未通过 PoC。未做正式接入。 下文保留此前各轮记录。

## 2026-12-19 WASM 线程稳定性复测

[完整报告](<../../../docs/ocr/2026-12-19-WASM线程数与桌面运行波动.md>)。冻结识别逻辑，桌面完整开发集 1、4、6 线程各两轮均为 63/63，单表 15/15，多表正确重拍。各 30 次热运行的 P95 分别为 11.37、6.13、6.78 秒。4 线程合并 P95 最低，6 线程平均用时较短，尚未证明能改善长尾。 保留 4 线程冻结对照，未改默认值。 下文保留此前各轮记录。

## 2026-12-19 多表提前停止配对

[完整报告](<../../../docs/ocr/2026-12-19-多表提前停止与长尾对照.md>)。N06 两轮均在 76 框中读完 42 框后停止，文字识别阶段均值 11.20 → 5.64 秒，整图 16.85 → 10.96 秒。15 张单表各两轮均无误拒，核心 63/63，重拍 1/1。合并 P95 冻结版 16.91 秒，候选 16.90 秒。整体 P95 基本持平，未达到 8 秒。 保留冻结版，候选仅作桌面实验。 保持识别逻辑冻结，下文为历史记录。

## 2026-12-18 能量区域复检配对

[完整报告](<../../../docs/ocr/2026-12-18-能量区域复检与长尾对照.md>)。N02 区域推理两轮均值 2.40 → 1.06 秒，整图 13.22 → 12.33 秒。完整集两轮均为 63/63，原有字段和核对提示无退化。30 次热运行合并 P95 对照 16.58 秒，候选 15.01 秒。两组 P95 都超过 8 秒，不能将长尾变化归因于 N02。 保留冻结版，候选仅作桌面实验。 保持识别逻辑冻结，下文为历史记录。

## 2026-12-18 冻结版本与长尾复测

[完整报告](<../../../docs/ocr/2026-12-18-识别逻辑冻结与桌面长尾复测.md>)。冻结上轮桌面识别逻辑，5 轮完整开发集均为 63/63，15 张单表全对，多表正确重拍。75 次热运行合并 P95 为 8.51 秒，超过 8 秒 5 次。2/5 轮 P95 在 8 秒内。仅为桌面开发复测，正式验收未通过。 保持识别逻辑冻结，下文为历史记录。

## 2026-12-18 两项漏识别对照

[完整对照](<../../../docs/ocr/2026-12-18-S08脂肪与S10碳水漏识别.md>)。桌面完整开发集两轮均从 61/63 提至 63/63，单表从 13/15 提至 15/15，原有正确值与单位无退化。两轮平均 S08 7.93 → 4.99 秒，S10 2.92 → 2.89 秒，热均 6.56 → 6.41 秒。两轮 P95 方向不一致，单张速度未证实无退化。仅作待核对候选，正式验收未通过。 下文保留此前各轮记录。

默认 session.recognize(bitmap) 开启两项局部复识，可传 {missing:false} 对照原流程。

## 2026-12-18 旋转预检对照

[完整对照](<../../../docs/ocr/2026-12-18-S03旋转前检测与方向预检.md>)。桌面评测采用方向预检，S03 整图检测两次减至一次，两轮含预检的整图均值 6.47 → 4.76 秒，减少 26.5%。全集热均值 4.21 → 4.09 秒。四组均为 61/63，单表 13/15，最终文字、坐标、行分数及候选证据完全一致。仅限开发评测，正式验收未通过。 下文保留此前各轮记录。

默认 session.recognize(bitmap) 开启方向预检，可传 {preflight:false} 对照原流程。

## 2026-12-18 检测长尾对照

[完整对照](<../../../docs/ocr/2026-12-18-检测长尾与大图分辨率.md>)。桌面评测将检测长边上限从 2560 调到 2176。两轮配对中六张大图首轮检测均值 2.66 → 1.98 秒，整图热均值 4.46 → 4.20 秒。核心 61/63，单表 13/15，原正确字段无退化。1920 漏填 N04 脂肪，已排除。开发集结果不构成正式验收。 下文保留此前各轮记录。

默认 session.recognize(bitmap) 使用 2176，可传 {cap:2560} 复测原设置。

## 2026-12-17 文字识别分批对照

[完整对照](<../../../docs/ocr/2026-12-17-文字识别分批推理.md>)。桌面评测保留原图检测、宽度和补白，将每批已打包的识别输入按单框送入同一推理会话。两轮配对识别阶段均值（秒）3.93 → 3.17，整图热均值 6.89 → 6.27。五轮均为 61/63，单表 13/15，原正确字段无退化。正式验收未通过。 下文保留此前各轮记录。

桌面 session.recognize(bitmap) 默认单框推理。传 {sliceSize:6} 恢复原批次做对照。

## 2026-12-17 能量行复识对照

[完整对照](<../../../docs/ocr/2026-12-17-能量行局部复识耗时.md>)。桌面评测在仅需补能量行名且下方三个主字段已读出时，先复识表头到蛋白质行。两轮配对均为 61/63，单表 13/15，原正确字段无退化。整图两轮均值（秒）S07 6.91 → 5.32，N02 10.05 → 8.04，全体热均值 5.84 → 5.57。正式验收未通过。 下文保留此前各轮记录。

默认开启能量行局部复识，session.recognize(bitmap, {band:false}) 恢复原表区复识。

## 2026-12-17 图片方向复测

[完整对照](<../../../docs/ocr/2026-12-17-图片方向与重复识别.md>)。桌面评测在前 12 个文字框后判断方向。完整集五轮均为 61/63，单表 13/15，最终识别及候选证据无差异。三张旋转图首轮少读 77/113 个框，配对整图均值从 8.86 秒到 6.89 秒。全体热均值 6.79 → 6.44 秒，P95 11.53 → 10.04 秒。耗时有波动，正式验收未通过。 下文保留此前各轮记录。

默认 session.recognize(bitmap) 开启方向判断，session.recognize(bitmap, {probe:false}) 可关闭判断做配对。

## 2026-12-17 检测优化复测

[完整对照](<../../../docs/ocr/2026-12-17-整图检测耗时与行名复识.md>)。桌面评测入口保留四线程，将检测长边上限从 4000 调到 2560，并在缺失能量行名时补做原图复识。两轮均为 61/63、单表 13/15，原正确字段无退化。整图热均值从 7.49 秒降到 6.08 和 6.37 秒，P95 从 14.94 秒降至 10.08 和 10.53 秒，仍高于 8 秒目标。两轮最慢样本均为旋转重跑的 S03。完整验收未通过。 下文保留此前各轮记录。

评测入口 createDesktopSession() 默认四线程，检测长边上限 2560。通过 detectionCap: 4000 可只恢复原检测尺寸。精确复现旧流程需同时使用旧版行名复识逻辑。

## 2026-12-17 桌面速度复测

[完整对照与限制](<../../../docs/ocr/2026-12-17-桌面OCR速度与准确率回归.md>)。S03 膳食纤维已由用户确认 7.0 g。桌面评测入口默认采用四线程。12 月 12 日同环境对照，平均热耗时降低 52.8%，P95 降低 44.1%。17 日同入口六线程未稳定优于四线程。最终默认配置平均 7.23 秒，P95 为 12.73 秒，仍高于 8 秒参考线。 原尺寸核心 61/63，单表 13/15，保留多表重拍。缩小到 2048 导致两项退化，淘汰。独立验收仍未通过，手机暂停。 以下历史记录按各自日期解读。

桌面性能对照独立于离线 CLI。Node 从实验目录导入 Vite 的 createServer 和 eval/desktop-server.mjs 的 desktopServerOptions，以 await createServer(desktopServerOptions()) 建立隔离服务再调用 listen()。同源页面从 /eval/desktop-runtime.mjs 导入 createDesktopSession，按轮指定 threads 为 1、4 或 6。每轮复用一个会话，依固定清单顺序逐图 await session.recognize(bitmap)，结束后释放位图、会话和服务器。每组独立新页面。对照时用 compareDesktop 传入清单 samples、基线与候选数组，每条含 imageSHA、elapsed（毫秒）、record。仍须用原评分器核验真值及安全。

OCR候选推进必须遵守[评测硬门槛](../../../docs/ocr/评测硬门槛.md)及[固定集登记](../../../docs/ocr/评测集登记与当前缺口.md)。本CLI成功只说明执行完成，不代表阈值判定；完整桌面集缺失时不得用局部token报告推进设备或正式接入。

这是独立实验的Phase 1评估基础，不运行模型、不联网、不调用LLM、不写正式仓储。只需Node24；真实照片、标注、导出、manifest和报告均应放私人目录或仓库忽略的`.qa/`/实验`results/`。不得将真实素材搬入公开fixture。

```powershell
npm.cmd run test:eval --prefix experiments/browser-ocr
node experiments/browser-ocr/eval/run.mjs --dataset <dataset.json> --runs <runs.json> --output <尚不存在的报告目录>
```

三个参数必须全部显式传入；dataset/runs内相对路径分别相对于各自manifest。输出目录父目录需已存在；目标目录必须不存在，不覆盖已有报告。输出report.json保留逐字段expected/observed/status/reason、原值字符串是否一致、额外项、整图结果、正式可映射子集、分层统计、原始运行元数据及评估器及实际重放Parser依赖的文件哈希。CLI退出0表示评估执行完成，**不表示OCR通过**，acceptance始终not-assessed。

## 数据契约

- dataset.schema.json：datasetId及samples；每项sampleId、imagePath/imageSHA256、groupId、split、主类别clear/layout/lighting/geometry/units/invalid、tags、readability、annotationStatus、truthPath/truthSHA256。图片/真值实际字节必须与SHA一致。样本ID不得重复，同包装组/同图哈希不能跨split。
- truth.schema.json：manual标注及draft/reviewed状态（不是自动认证）、样本/图/组身份、显式columns与fields。每列独立columnId+basis，每项保留fieldId、labelRaw、valueRaw、unitRaw、relation、upperRaw、expectedAction。真值身份/复核状态须与dataset一致。
- run.schema.json：evaluationId、显式selection和runs，每个选中样本必须且只能有一条run，同一次evaluation禁止混合real和synthetic。重复识别或不同条件分别建立evaluation，避免同一张好图多次重复抬高总成绩。run必填recordIndex、columnId、transform、model+SDK/ORT/权重哈希、code commit/dirty/diffSHA256、environment、cacheState、状态与真实/合成标记。元数据由执行者如实登记；本程序验证结构/文件身份，不能证明自报环境或模型来源真实性。
- output.schema.json：normalized-v1输出结构；显式列基准和字段，action为candidate/reject/unknown。范围上下限保留，拒绝可保留原值。unknown不是0。未支持的糖/矿物质等采用label:*作为**评估身份**，不是新增正式领域键。

基础字段标识为energy/protein/fat/carbs/fiber；维生素采用当前正式vitamin:*白名单；扩展标签如label:sugar、label:sodium、label:calcium。正式核心及可映射统计分别输出，不能把扩展标签塞入正式维生素字段。

schema.mjs只实现相邻受控JSON Schema文件实际使用的校验词汇（type/enum/const/anyOf/required/properties/additionalProperties/pattern/minLength/minItems/minimum/exclusiveMinimum）；不解析远端schema，不是通用JSON Schema引擎。schema变动需同步回归。单输入文件上限32MiB。

## 适配与计分

paddle-v1读取原始version1导出的**显式recordIndex**，用当前tableCandidates重放原始items，不从文件名猜样本。只支持一个显式列；多列必须提供normalized-v1，不以单列假设偷偷评分。旋转/裁剪元数据不一致、坏多边形或缺少真实metrics会拒绝执行。旧evaluate.mjs的前10条及第12条历史补记完全不复用，旧证据保留。

normalized-v1直接读标准输出文件，recordIndex必须0；不自动执行Parser。两种模式报告candidateSource，禁止混称模型结果一致。模型失败/取消仍保留原始输出文件哈希、状态与字段分母，延时缺失写null。

字段正确需要列身份、基准、relation、数值及单位均正确；basis错误时相应值即使正确也计错。十进制按字符串精确语义比较，不用Number吞掉大整数或小数点错误；1.20与1.2可数值正确，但rawValuePreserved为false。单位仅做明确别名（克/g等），不自动把g/mg或kJ/kcal换算为同一原标注；%不可替代营养单位。原始输入文件不改写。

预登记expectedAction=candidate字段进入数值正确/错误/未填分母；未填计失败，重复候选计错误并保留全部observed，额外项单列并使整表失败。expectedAction=reject/unknown单独计safety，要求显式拒绝/未知结果；reject还必须保留预登记的比较符、数值、单位和上限语义，抹值不能算安全通过。缺少记录不能算安全通过。零、范围/不等式与未知分开，不能把区间端点当精确量。整图需全部预声明字段及基准正确、无额外项、安全条件满足。

## 边界

这是L2字段/基准重放和显式L3拒绝计分工具：L1字符CER/坐标评估未实现；L3不等于完整Validator认证或严重错误全检；L4只保留实际单次metrics，不推断内存/冷启动/P95；L5正式核对保存未接入。thresholds.json保存用户原POC/MVP目标，未降低；没有独立样本、足够性能观测及业务证据时不自动评定达标。

holdout在读取图/真值/输出前被锁定拒绝；本工具不承担最终盲测解锁。已有用于诊断的照片只能标development；manifest不能自动识别图片是否曾参与开发，人工分组/标注审核仍必要。draft真值的成绩只能作诊断，不能通过改状态字符串冒充独立审核。

测试全部合成，覆盖数据身份/泄漏、哈希篡改、不覆盖、命令行失败、精度、单位/基准、缺失/重复/额外项、范围/零/未知与手机格式适配。真实样本只可用于私人重放，不能将合成测试通过写成识别准确率通过。

历史Paddle version1导出没有绑定输入图片SHA256；manifest中的图片与所选record由执行者人工关联。程序能验证文件字节/显式索引/变换，不能据此证明旧导出的文字一定来自该图片；此关联必须在私人验收中核对。

受控预处理对照可在transformation中显式填写colorMode（original/grayscale）；Paddle导出的record.preprocessing.colorMode必须一致，省略按历史原图处理，不能将灰度结果误记作原图。
# g/9专项补充（2026-12-09）

`g9-run.mjs`为独立token诊断入口，不替代上述完整字段runner。公开合成集`fixtures/g9-synthetic.json`共18例；真实图像/裁片与7个真实token只留私人开发证据，不能混入合成准确率。运行时先创建报告父目录，报告文件必须不存在，例如在仓库根执行：

```powershell
node experiments/browser-ocr/eval/g9-run.mjs --cases experiments/browser-ocr/eval/fixtures/g9-synthetic.json --report .qa/g9-synthetic-report.json
```

单位策略由调用者显式提供；缺单位的12.59同时保留12.59g/12.5g未采用假设。高行分数、同表单位和局部识别不触发数字修改。报告含原文/来源/二次识别证据、输入及代码SHA，拒绝覆盖/重复ID/真实合成混算；图像来源SHA需由实验调用方验证，CLI不宣称已核验图片或独立真值。零分母为null。

真实数字9保留率指数值中的9，不暗示合成集是真实图片。格式合法但错值的479g、12.59g仍是未提示风险，合成专项显式计2项；此工具不是完整Validator。字段/整表准确率应另用完整字段评估，局部识字收益和主线程耗时不能冒充端到端/手机指标。详细结果见[专项报告](../../../docs/evaluation/2026-12-09-g9字符混淆归因与专项回归.md)。
