# 文档、Git与版本标准化核验

状态：验收证据
日期：2026-11-02（Asia/Shanghai）

## 已完成

- 建立产品愿景、产品路线图、系统架构、AI边界、评估规范和Git/发布规范；
- 建立ADR-0001，记录“用户价值＋AI技术亮点＋产品型全栈交付”的最高层原则；
- 建立README、`docs/index.md`、`docs/handoff/CURRENT.md`三个稳定入口；
- 建立CHANGELOG，明确`0.1.0`是未打tag的历史本地基线；
- 给旧`docs/design.md`、`docs/roadmap.md`和`docs/extension-and-release.md`增加历史状态，不移动或删除正文；
- 保存标准化前57项业务改动基线，并建立逐文件批次与依赖地图；
- 配置仅当前仓库的Git作者身份，未修改全局配置。

## 未改变

- 原57项业务修改和新增文件全部保留，暂存区为0；
- 没有修改这些业务文件的内容，也没有批量格式化源码；
- `package.json`仍为`0.1.0`；
- 没有创建tag、推送、合并、重命名仓库或建立上游；
- 没有读取/输出密钥、修改`.env`、清理真实餐食或身体数据；
- 没有开通收费、部署、公网服务或云端存储。

## Git证据

标准化形成以下本地提交：

| 提交 | 内容 |
| --- | --- |
| `<private-stage-commit>` | 标准化设计、实施计划和前置基线 |
| `<private-stage-commit>` | 产品愿景和作品集定位 |
| `<private-stage-commit>` | 系统架构和AI边界 |
| `<private-stage-commit>` | 评估、Git和发布规范 |
| `<private-stage-commit>` | 版本路线和CHANGELOG |
| `<private-stage-commit>` | 链接检查忽略代码块示例的计划修正 |
| `<private-stage-commit>` | README、文档导航、CURRENT和旧入口状态 |
| `<private-stage-commit>` | 原57项业务改动地图 |

核验时分支为`implementation/phase-1`，HEAD为`<private-stage-commit>`。原业务基线为`<private-stage-commit>`，上述提交只包含标准化文档和入口改动。

## 链接与格式检查

- 全仓库README、CHANGELOG和`docs/**/*.md`的本地Markdown链接检查通过；检查器排除围栏代码中的示例链接。
- `git diff --check`退出码为0，没有空白错误。
- Git报告部分既有源码在未来写入时可能由LF转换为CRLF；本轮未为消除提示而格式化或重写这些业务文件。
- 2026-11-02基线重新运行`npm.cmd test -- --maxWorkers=2 --reporter=dot`：39个测试文件、515项测试通过。
- 同日运行`npm.cmd run test:server`：60项服务端检查通过。
- 本轮只改文档，尚未为原57项业务批次重新运行类型检查、构建和实际手机验收；这些属于后续业务提交计划。

## 原57项业务改动

基线文件记录57个路径；最终`git status --porcelain=v1 --untracked-files=all`仍返回相同57个路径，集合差异为0，暂存为0。

[工作区地图](working-tree-map-2026-11-02.md)的结论是：

- 服务端与共享做法规则的10个`server`/`shared`文件有候选独立提交边界；
- 自然输入、包装、食材参考、营养显示和轻量UI共享`FoodMealEditor`、`RecipeEditor`、`food.ts`与样式，不能按文件名机械拆分；
- 后续应先规划服务端规则提交，再规划前端/领域集成提交，最后提交对应历史设计和验收证据。

## 远端状态

远端地址仍配置为GitHub仓库。2026-11-02两次本机`git ls-remote --heads origin`均因无法连接`github.com:443`失败；随后使用已授权GitHub连接器只读确认：仓库`<private-archive>`为private，默认且唯一分支为`main`，指针为`<private-stage-commit>`，最近推送时间仍停留在2026-10-29。

本地仓库没有`origin/main`引用，也没有完成该远端提交与本地`implementation/phase-1`的祖先/内容比较。因此只能确认远端当前指针，不能声称本地提交已经备份、两端可以直接快进或已经同步。本轮没有推送。

下一步应先取得并比较远端提交图。若本地与远端历史不同，推送新的安全分支供比较，不force push或reset覆盖任一端。

## 下一步

1. 为服务端与共享做法规则编写独立提交计划，验证60项服务端检查和前后端共享契约。
2. 为轻量记录与菜品营养闭环编写集成提交计划，运行直接测试、515项全量测试、类型检查、构建和真实界面流程。
3. 代码提交可复现后，再提交相应设计、计划和验收证据。
4. 全部验证通过后评估是否更新为`v0.2.0-alpha.1`；当前没有发布该版本。
