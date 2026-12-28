# FastAPI、SQLite 与 v1 回退

2026-12-24 · [1.1.0](../releases/1.1.0.md) 已用临时库完成真机双向回查，真实数据切换需单独核对。冻结基线为 v1.0.0（f6f00ff）。[架构总览](overview.md) · [备份与恢复](../local-data-backup.md) · [构建与 CI](../standards/build-and-ci.md)

可选[个人营养库的离线导入与回退](../../data/nutrition/大陆食材来源与隔离验证.md)。数据单独保管，运行时仅通过已有服务单项查询。未配置时使用空目录，保留手填和包装标注。

## 运行

使用 Node 24、npm 11 和 Python 3.12 至 3.14。Windows PowerShell 在仓库根执行以下命令。Linux 将 Python 换成 python3，虚拟环境的解释器换成 .venv/bin/python。

```powershell
npm ci
python -m venv .venv
.venv/Scripts/python -m pip install --only-binary=:all: -r backend/requirements.txt
npm run dev
```

- 开发默认打开 http://127.0.0.1:5173/ 。首次自动准备模型。手填用 npm run dev:manual。预览用 npm run build 后 npm run preview。前端启动器创建独立的回环 FastAPI 子进程，按实际端口转发 /api，网页端口冲突直接退出。参数示例为 npm run dev -- --port 5174。
- 单独跑 API 用 npm run api。构建完前端和规则后，.venv/Scripts/python -m backend --web --port 5173 可直接运行，无需 Node。事先执行 npm run build:local-ocr 和 npm run rules:build。业务规则变化后重新构建、重启。
- 本机默认库为 .shixu/data.sqlite，可在服务环境配置 SHIXU_DB 绝对路径。不要放在网页目录、共享网络盘、公共仓库或同步文件夹。程序不读取任何旧浏览器记录。服务停止时保留编辑输入，恢复连接后先核对保存状态，勿刷新未提交草稿。
- Docker 源码一键启动用 docker compose up -d --build --wait。容器内非 root Nginx 只将已声明的 API 路径转发到回环 FastAPI。SQLite 在 records 卷 /data/shixu.sqlite。重建时保持项目名和卷不变，停止用 docker compose down，不加 -v。单容器使用 docker run -d --name shixu --restart unless-stopped -p 127.0.0.1:5173:80 -e AI_ALLOWED_ORIGINS=http://127.0.0.1:5173 -v shixu-records:/data shixu:local 。注意单容器与 Compose 的默认卷名不同，切换方式前先核对卷。
- npm、Docker 和单独指定路径的进程可能使用不同的库。不要把一个空库误认为原库丢失。服务从本机环境读取可选 BIGMODEL_API_KEY，Compose 默认不传入。没有密钥也能记餐。禁止将密钥写入镜像、前端、日志和备份。
- 手机试用仅限可信内网，优先使用独立测试库和合成记录。个人营养查询还须满足[本人手机核对](../../data/nutrition/大陆食材来源与隔离验证.md#本人手机核对)的来源条件和专用开关。先设 SHIXU_PASSWORD 为独立随机口令（至少 16 位），提供设备信任且匹配本机地址的证书和私钥，再运行 npm run serve:local-ocr -- <内网IPv4> 5173 --cert <证书> --key <私钥> 。用户名 shixu。两端经同一 HTTPS 地址访问，刷新读取同一个库。不要直接对外绑定 Vite、转发裸 HTTP 或开放公网。没有账号隔离，任何获准访问者均可读写全库。停止试用后关闭服务。

## 写入与验证

[食材索引、称重与历史查询](食材称重与历史查询.md)沿用记录库 schema 1 和同源接口。v1.5.0 从 v1.4.0 升级无需重写旧餐。

| 数据位置 | 访问方式 | 保存内容 |
| --- | --- | --- |
| SHIXU_DB | 服务端事务读写 | state 保存设置与版本，meals 保存日期、修订与快照，personalFoods 保存个人模板，requests 和 template_requests 区分两类防重请求 |
| SHIXU_NUTRITION_DB | 单独导入，运行时只读 | metadata 记录用途和有效期，foods 组织食材与父类，lookup 建立检索关联，food_nutrition 保存来源、样品及可选商品信息 |
| 随包目录与索引 | 构建时生成 | 空结构和名称规则，不附带真实参考 |

POST /api/nutrition 按名称查询，指定样品与份量后按本次条件预览。商品选择带版本摘要。保存时对变化的选择重新查验，旧快照和重复请求不依赖当前样品。外部库整批替换先在临时文件中完成校验，已有编号缺失或归属冲突时拒绝切换。关闭外部库后仍能回读旧餐。

FastAPI 统一处理 AI、读取、写入和备份。GET /api/meals 可加 day=YYYY-MM-DD，GET /api/personal-foods 读取模板，GET /api/backup 获取当前 v1 及两域版本。POST /api/write 接收限定的创建、修改、删除、设置与分域恢复命令。Python 负责请求边界、SQLite 事务、防重、并发修订、备份停写、模型调用和取消。Pydantic 约束命令。构建阶段用 Vite 打包既有 TypeScript 营养算法、v1 校验与拆菜纯函数。Python 通过 quickjs-ng 在无文件和网络接口的上下文中执行这些规则，输入只作为 JSON 参数传递。运行镜像不带 Node、评估入口或测试数据。

每次写入均使用短事务。餐食原始输入与 consumed 一并保存，按 ID 和修订检查更新。创建时保留请求签名，删除后重试原请求不能复活记录。恢复预览只在浏览器内比对，确认时仅发送所选领域，服务复检版本、记录、营养快照与日汇总。目标设置有并发版本号。旧版备份不含模板请求表，模板以持久 ID 去重。当前每次提交检查完整 v1 导出大小，超过 10 MiB 拒绝写入。大库性能及旧浏览器实际配额需单独验证。旧餐按已保存的摄入快照读取，重记时须重新核对依据。恢复含旧参考的 v1 记录前，按[历史核验步骤](../../data/nutrition/大陆食材来源与隔离验证.md)准备停写副本。

## 迁移与停写回退

1. 保存旧应用、访问地址和版本号。在每个原浏览器原地址运行旧版，经“我的 → 数据备份”下载 v1，核对文件可预览。不要清空浏览器。
2. 在新库分别预览餐食与资料目标、个人常吃。核对数量、跳过项和目标处理方式后逐域确认。同 ID 内容冲突立即停止该域。已有目标保留。保存备份后删除过的记录可能在手工补入旧备份时再次出现，切勿盲目混合多份旧文件。
3. 核对原 ID、修订、来源、单位、摄入精度、零与未知、本人份额、目标版本和日汇总。失败时保留新旧两侧，继续用原版，勿开始新库写入。
4. 新库有变更后，先让所有页面暂停编辑。以下命令二选一，在服务所在环境停写并生成一致性快照。目标必须是新文件，不能覆盖旧副本。

```powershell
.venv/Scripts/python -m backend.maintenance .shixu/data.sqlite freeze .shixu/recovery-01.sqlite
docker compose exec -T shixu python -m backend.maintenance /data/shixu.sqlite freeze /data/recovery-01.sqlite
```

5. 若使用容器，将快照复制到受保护的卷外位置并核对完整性。停写标志会持久化，读取仍可用。经新网页下载最新 v1。用干净独立的浏览器配置运行 v1.0.0，例如已固定的旧镜像 docker run --rm -p 127.0.0.1:5179:80 ghcr.io/y9kii/shixu:v1.0.0 。分别恢复两域并核对新增、改动、删除、目标历史和日汇总，确认相符后才能切回。不要把最新备份直接合并回仍含已删除记录的旧浏览器。
6. 空间不足、损坏、来源不兼容、结果不一致时保持停写并保存所有副本，禁止切换。确认继续使用新库时以相同解释器和路径执行 python -m backend.maintenance <库路径> resume。切回旧版后保持新库停写，避免双写。

## 复验

```powershell
npm run rules:build
.venv/Scripts/python -m unittest discover -s backend -t .
node scripts/check-migration.mjs
npm run typecheck
npm test -- --pool=threads --maxWorkers=2
npm run test:server
npm run test:scripts
npm run build:local-ocr
```

迁移脚本只对临时 SQLite 使用合成数据，逐项核对 v1 双向恢复。旧 Node HTTP 夹具仅用于历史契约对照，不提供产品启动命令。Docker 工作流验证匿名本地启动、离线 OCR 冒烟和重建后记录留存。上述步骤均不证明真机可用、实际数据已迁移或独立 OCR 验收通过。
