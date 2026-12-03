# 拆菜可靠性修复计划

> 公开前技术阶段记录（已脱敏）。其中旧PR编号、旧SHA和机器操作属于私有开发阶段，不对应本公开仓库历史，也不是当前待执行任务；当前入口见仓库README与CURRENT。

日期2026-10-29。使用writing-plans梳理；在现有预览分支顺序执行，用户已明确要求修复及后续网上调研，不另开功能范围。

- [x] 最小回归RED：server/dishReliability.node-test.mjs漏辣椒/null/营养/覆盖4失败；客户端错误映射2失败。真实旧版辣椒成功14.964s、宫保超时；短提示三例均因数量依据格式被拒。
- [x] 提供商适配：server/dishProviderResult.mjs只做有界兼容与主料补漏；server/dishAi.mjs缩短输出，不改严格shared契约或旧存储。
- [x] 客户端：src/services/ai/dishClient.ts有界读取已知错误code，保留本地中文说明与取消/超时。
- [x] 定向回归→全量Vitest/Node/typecheck/build→实际生产Chrome合成流程与有限真实样例；比较错误和主料，不只看HTTP200。
- [x] 修复完成后网上查阅同类项目的直接源码/文档；记录适用经验、限制、许可证，不导入无依据食谱/营养。
- [x] 更新README、roadmap、验收/服务说明、私人总览/交接/进度/手机台账；提交并按已有授权私有备份。

业务提交<private-stage-commit>，边界修复<private-stage-commit>；定向复审通过。429应用/35服务端检查，受控与真实生产Chrome保存刷新通过；网上研究3个开源项目并固定源码版本。最终文档提交/私有备份回执写私人交接，避免文档自引用提交SHA。
