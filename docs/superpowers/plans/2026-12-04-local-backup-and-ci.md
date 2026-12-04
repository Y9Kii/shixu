# 本地备份与CI实施计划

> 执行方式：当前隔离工作树内执行；备份与构建/CI是独立文件边界，可按dispatching-parallel-agents技能委派构建子任务。最终统一审查与回归。

**目标：** 可验证的本地数据导出/恢复，以及隔离实验产物的正式构建和公开仓库自动检查。

**架构：** 新备份适配器仅依赖KeyValueStorage和现有仓储/验证；不改领域计算。由main显式注入，设置组件通过接口调用。构建与CI通过独立脚本审计实际产物。

**全局约束：** 公网搁置；保留1.0.0与冻结UI；不访问真实记录、env或模型；不改数据模型、计算/ID/精度；不删除legacy；不抬500kB或测试超时；只在公开仓库安全分支；不自动合并。

## 任务1：备份数据边界

- [x] 在`src/features/nutrition/data/localBackup.test.ts`先写失败行为测试：真实仓储往返、同ID防重、冲突不写、资料策略、请求映射、格式/版本拒绝、合并后汇总校验、预览过期与空间失败。
- [x] 运行`npm test -- src/features/nutrition/data/localBackup.test.ts --maxWorkers=1`保存失败证据。
- [x] 新增`LocalBackup`接口/`localBackup.ts`，导出`createLocalBackup(storage)`；`exportFile():Promise<string>`、`preview(text):Promise<BackupPreview>`、`restore(preview,domain):Promise<void>`。domain为meals/personalFoods，preview提供统计、设置策略及领域冲突；使用不透明句柄保存目标原文与合并结果，不相信UI传回的计数或payload。
- [x] 各领域读取验证复用现有仓储，最终合并再次验证；一次单键setItem写入，任何await之后先重查快照。
- [x] 定向测试通过后核对旧仓储/计算源码不变。

## 任务2：设置入口与真实业务连续性

- [x] 在`src/features/nutrition/components/DataBackup.test.tsx`及应用集成测试先验证下载/预览/确认/取消、失败和草稿保护；再新增`DataBackup.tsx`及局部紧凑样式。
- [x] main创建适配器，FitnessApp新增可选backup属性；SettingsView仅在注入时渲染分组，恢复后reload状态；实验入口不注入。
- [x] 通过用户可见结果检查真实仓储内容和重新进入列表，不能只检查mock调用。确认失败不显示成功、已成功领域不会被另一失败回滚。
- [x] 浏览器使用隔离Origin和合成数据，拍摄390/320暗色200%及恢复结果，不接触日常5173真实存储。

## 任务3：正式构建与CI（独立文件边界）

- [x] 修改`vite.config.ts`、`package.json`区分build/build:lab与输出；基于实际构建manifest/产物实现`scripts/check-product-build.mjs`，配套Node行为测试。
- [x] 新增`.github/workflows/ci.yml`，第三方Action固定SHA，Node24固定版本，最小只读权限、超时/并发控制；分开串行门禁与并行风险检查，不部署/调用模型，不上传私人配置。
- [x] 类型/前端/服务端/脚本、两种构建和产物检查；记录包体、500kB与未解决并行风险，不修改其阈值。
- [x] 独立文档`docs/standards/build-and-ci.md`说明本机命令、产物边界、CI真实性及尚未部署。

## 任务4：最终集成与交付

- [x] 更新CHANGELOG Unreleased、README、docs/index与CURRENT、数据备份使用说明；记录设计继承、兼容及隐私边界。
- [x] 独立审查源码/差异与测试；修复真实问题后定向复测。
- [x] 最终运行文件指纹前后相同条件下运行完整前端、服务端、脚本、构建与产物检查；保留失败与重试证据，不将本地通过冒充远端CI。
- [x] 按明确清单提交并创建公开草稿PR；不合并、不切日常正式main、不部署/升版。更新私人固定总览与日期回执，保护旧工作树。

阶段验证：任务1—3与最终本地验证完成；新测试25项、审计17项，完整81/1479、70/126及两种构建通过。276指纹匹配，旧超时未作已解决声明。交付采用公开安全分支/草稿PR，远端CI状态与私人交接以实际收尾记录为准，不自动合并。
