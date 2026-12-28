# 产品版本登记

更新于 2026-12-28。产品版本与界面、备份格式和模型版本分别维护。当前源码包为 1.5.1。版本与镜像状态以 [GitHub Releases](https://github.com/Y9Kii/shixu/releases) 和 [GHCR](https://github.com/Y9Kii/shixu/pkgs/container/shixu) 为准。

| 版本 | 日期（北京时间） | 变化与数据边界 |
| --- | --- | --- |
| [v1.5.1](1.5.1.md) | 2026-12-28 | [版本差异](https://github.com/Y9Kii/shixu/compare/v1.5.0...v1.5.1) · 轻量版与 RAG 版分开交付，问答资料独立于记录库 |
| [v1.5.0](1.5.0.md) | 2026-12-28 | [版本差异](https://github.com/Y9Kii/shixu/compare/v1.4.0...v1.5.0) · 问问小序、常吃复用、商品改选与微量缺项提示，沿用记录库结构 |
| [v1.4.0](1.4.0.md) | 2026-12-25 | [PR #14](https://github.com/Y9Kii/shixu/pull/14) · 商品区间估算与选品重算、拆菜查库、逐项小计和历史统计 |
| [v1.3.0](1.3.0.md) | 2026-12-25 | [PR #13](https://github.com/Y9Kii/shixu/pull/13) · 程序与营养库分离，保留历史快照，可选本机只读资料 |
| [v1.2.0](1.2.0.md) | 2026-12-25 | [PR #12](https://github.com/Y9Kii/shixu/pull/12) · 独立食材索引、可食重与生熟换算、日期统计与常吃候选，个人库结构不变 |
| [v1.1.0](1.1.0.md) | 2026-12-24 | [PR #11](https://github.com/Y9Kii/shixu/pull/11) · FastAPI 与 SQLite，受控多设备刷新，v1 文件分域导入，保留旧浏览器数据 |
| [v1.0.0](https://github.com/Y9Kii/shixu/releases/tag/v1.0.0) | 2026-12-24 | 公开静态镜像，基线 f6f00ff。含全局界面、备份、浏览器包装识别与 Docker 分发，记录在各浏览器本地 |
| [1.0.0 本地基线](1.0.0.md) | 2026-12-01 | 本地试用里程碑，早于公开 Docker 发行 |

0.2.0-alpha.1 是未发布的历史目标。原私有仓库历史不迁入公开仓库。后续变更见 [CHANGELOG](../../CHANGELOG.md)，版本与验收规则见 [Git 与发布规范](../standards/git-and-releases.md)。
