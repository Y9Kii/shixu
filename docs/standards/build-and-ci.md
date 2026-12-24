# 正式构建与自动检查

## Docker 镜像

**离线安装**　适用于 Linux/amd64，Windows 使用 Docker Desktop 的 Linux 容器模式。登录 GitHub，在 [Docker OCR 工作流](https://github.com/Y9Kii/shixu/actions/workflows/docker.yml) 中选定可信提交的成功运行，下载 `shixu-linux-amd64` 产物（保存 7 天）。解压最外层 ZIP，保留里面的 tar.gz。Windows 可双击 `start-shixu.cmd`，或在解压目录执行以下命令。

```sh
docker load -i shixu-linux-amd64.tar.gz
docker compose -p shixu-local -f compose.yaml up -d --wait --no-build --pull never
```

可先用 `sha256sum -c SHA256SUMS` 核对文件。Windows 启动脚本自动校验。该摘要用于检查传输完整性，只使用自己信任的来源。容器健康后打开 http://127.0.0.1:5173/ 。同目录运行 `docker compose -p shixu-local -f compose.yaml down` 停止并移除该容器。再次启动可重复执行上述命令。加载新包会更新本地 `shixu:local` 标签，回退时加载之前保存的包并再次执行 up。

**端口与手机**　默认只绑定回环地址。若 5173 已被占用，手动运行 Compose 前可在 PowerShell 设置 `$env:SHIXU_PORT='5174'`。同一可信局域网共享时，另设 `$env:SHIXU_BIND='<电脑当前局域网 IPv4>'`（替换为实际地址），再手动执行上面的 Compose 命令。两台设备打开同一 `http://电脑局域网IPv4:端口/` 地址。脚本固定仅本机 5173。限制入站访问范围，不将此无认证 HTTP 服务暴露到公网。地址、端口、浏览器或设备改变后本地记录不会自动共享，迁移前请[备份并核对恢复](../local-data-backup.md)。

**源码构建**　仓库根目录执行 `docker compose up -d --build --wait`。首次需要 Docker Hub、npm 仓库及下列模型源。镜像固定基础镜像摘要，更新时需复验。只把白名单构建输入发送到构建器，在 Node 阶段按锁文件安装、下载并校验，断网执行 `build:local-ocr`。最终阶段使用非 root Nginx，仅提供审核过的静态产物。内置模型、WASM、Worker 与许可声明，不带开发依赖、个人配置、评测材料或可选 AI 服务。OCR 在访问者浏览器内执行。容器断网可用，浏览器仍需连接该容器。

**发布边界**　[Docker OCR 工作流](../../.github/workflows/docker.yml) 在 PR、main 更新、手动运行或发布 Release 时构建，导出、重新加载、使用只读文件系统启动，并用 Chrome 对合成纯外语表执行本地安全拒绝检查。另测无网络容器启动。此检查不代表真实图片准确率。只有本仓库正式发布非预览 `v主.次.修订` Release、目标仍是 main 最新提交且对应 Product checks 通过，才将已测试的同一镜像推送为版本号、完整 SHA 和 latest 三个标签。PR 和普通合并不写 GHCR，不创建 tag、Release 或对外服务。首次推送后需核对[包可见性](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-container-registry)，默认私有，匿名下载需仓库所有者另行决定是否公开。

## 包装食品本地识别

使用 Node 24 和 npm 11，在仓库根目录安装依赖后运行 `npm run dev`。首次准备需要访问 npm 仓库和 PaddlePaddle 官方模型源。启动脚本自动运行 `npm run ocr:prepare`，仅在缺少 SDK 时通过子项目锁文件安装 OCR 依赖，禁用依赖安装脚本。校验通过后将独立识别模块打包到 `.qa/ocr-reader/dist`。浏览器选图前不加载模型。识别过程在浏览器内完成，下载资源无需 API 密钥。

**离线准备与校验**　首次安装依赖后，可预先运行 `npm run ocr:prepare`。缓存放在 `experiments/browser-ocr/public/assets`。下载受阻时可参照[官方模型清单](../../experiments/browser-ocr/model-manifest.json)下载两份原始 tar，分别保存为 `det.tar` 和 `rec.tar`，无需解压。也可从已验证机器复制这两个文件。缺失或损坏时自动重新下载，大小和 SHA-256 均正确才替换。WASM 由锁定的 ONNX Runtime Web 提供。依赖校验失败时运行 `npm ci --prefix experiments/browser-ocr --ignore-scripts`。源码或 Worker 校验失败时先检查检出版本及本机修改，不能绕过指纹检查。

**授权与归属**　PaddlePaddle 发布的 [PP-OCRv5 mobile 检测模型](https://huggingface.co/PaddlePaddle/PP-OCRv5_mobile_det_onnx)与[识别模型](https://huggingface.co/PaddlePaddle/PP-OCRv5_mobile_rec_onnx)的官方模型卡和两份 tar 内的 README 均标注 Apache-2.0。保留原始包，不在 Git 或 Release 托管副本。带识别的产物提供 [ocr-licenses.txt](../../experiments/browser-ocr/phone/ocr-licenses.txt)，保留上游许可与声明并说明 Worker 修改。再次分发时须保留这些材料并遵守[许可第 4 条](https://www.apache.org/licenses/LICENSE-2.0#redistribution)。

**同网段手机试用**　使用下列命令，最后一个参数换成本机实际局域网 IPv4。

```powershell
npm run build:local-ocr
npm run serve:local-ocr -- <本机局域网IPv4>
```

构建先执行默认产品检查，再核对冻结文件、Worker 指纹，组合成独立产物 `.qa/package-app/dist`。启动时只向同网段提供这个静态目录的应用与资源。重建后需重新启动。仅在可信局域网使用，电脑与手机均打开终端打印的同一地址，默认端口 5173。此服务没有后端代理。识别在客户端执行，照片不写入记餐库。HTTP 下使用单线程 WASM，OpenCV 绑定需要允许动态函数构造。

默认 `npm run build` 的 `dist` 与 `npm run dev:manual` 不带模型且不启用识别入口。CI 离线验证源码、Worker、缓存错误处理和合成表单输入。真实下载、模型推理与设备成绩另计。

状态：本地实现；公网部署搁置，产品版本仍为1.0.0。远端运行结果以GitHub实际检查为准，增加工作流文件不等于CI已通过。

## 入口与输出

| 命令 | 行为 |
| --- | --- |
| `npm ci` | 按锁文件安装依赖；本轮使用Node 24.18.0 |
| `npm run typecheck` | TypeScript项目检查 |
| `npm run build` | 类型检查、仅构建产品`index.html`至`dist/`，随后审计实际产物 |
| `npm run check:product-build` | 重新审计现有`dist/`，输出JSON资源报告，失败返回非零退出码 |
| `npm run build:lab` | 类型检查、仅构建`design-system.html`和`representatives.html`至独立`dist-lab/` |
| `npm run dev` | 保留产品与两种实验页面的开发访问 |

Windows可以使用`npm.cmd`。实验构建不会清空或覆盖正式目录，正式构建也不依赖实验构建。只将`dist/`视为产品候选；`dist-lab/`含合成种子、实验组件与网络拦截，不作为正式产物。没有删除legacy源码或改变产品回退机制。

## 产物隔离检查

Vite生成`.vite/manifest.json`；自有构建插件通过`generateBundle`读取实际`chunk.modules`，生成`.vite/chunk-modules.json`，模块路径相对项目根目录，不包含本机绝对目录。

检查从`index.html`递归遍历manifest的静态`imports`和`dynamicImports`，核查JS/CSS及关联资产实际存在；额外入口、额外HTML、闭包之外的JS/CSS、断裂引用或模块元数据缺失均失败。对每个实际JS块检查模块来源，禁止`src/design-system/preview/`（含合成仓储种子与入口网络拦截）、测试和fixture模块，并检查已知网络覆盖代码/拦截提示。检查不能代替代码审查，也不声称能识别任意形式的恶意代码。

输出每个JS/CSS文件的实际未压缩字节数、两类总字节，以及超过500000字节的JS列表。Vite默认500kB告警保持原值；超限如实报告，当前仍需后续性能优化。本轮不通过分块、改阈值或容错消除告警。gzip数值参考Vite构建日志，不能与原始字节混为一谈。

可单独运行`node --test scripts/check-product-build.node-test.mjs`。测试使用临时合成构建目录，覆盖静态/动态闭包、实验模块/入口、网络覆盖、遗漏资源、额外输出、非法路径和500kB报告；不读取浏览器记录或模型配置。

## GitHub Actions

工作流为`.github/workflows/ci.yml`，触发仓库的所有分支/标签push以及PR的创建、重新打开和更新（使用GitHub默认pull_request活动类型），运行环境固定`ubuntu-24.04`与Node `24.18.0`，令牌仅`contents: read`且checkout不保存Git凭据。相同引用的新运行取消旧运行；每个job限定15分钟，这是工作流总时长上限，不改变Vitest用例超时。

前端矩阵独立报告单worker门禁和2worker并行风险检查，`fail-fast: false`确保其中失败不会取消另一份证据；两项均保留失败状态，没有`continue-on-error`、自动重试、跳过用例或增大用例超时。另一个job执行锁文件安装、类型检查、服务端测试、脚本测试、OCR原型9项合成离线测试、正式构建/审计、实验构建及再次正式审计。命令失败直接失败，日志管道启用`pipefail`。仓库是否设置分支保护需要另行确认；仅编写workflow不会自动启用保护规则。

日志artifact只收集CI临时`ci-logs/*.log`，保留7天，不上传工作区、环境文件、浏览器存储或整个`.qa/`。没有模型密钥、模型评估、部署步骤或发布权限。安装依赖与下载Action仍需联网。

2026-12-04通过GitHub官方仓库API核对并固定：

| Action | 版本 | 提交SHA |
| --- | --- | --- |
| checkout | v7.0.1 | `3d3c42e5aac5ba805825da76410c181273ba90b1` |
| setup-node | v7.2.0 | `8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce` |
| upload-artifact | v7.0.2 | `cf430e030ddbb5b0abf93d22962f4752f3646cd9` |

升级Action时重新核对官方release/tag的精确SHA和运行要求，再单独验证。实现依据：[Vite manifest与依赖字段](https://vite.dev/guide/backend-integration)、[Vite构建配置](https://vite.dev/config/build-options)、[GitHub最小权限与固定提交指南](https://docs.github.com/en/actions/reference/security/secure-use)、[checkout](https://github.com/actions/checkout)、[setup-node](https://github.com/actions/setup-node)、[upload-artifact](https://github.com/actions/upload-artifact)。

本机全量前端单worker通过、2worker通过以及远端Linux通过是不同证据，不能互相替代；任一未运行或失败必须在交付中明确说明。

## Product checks 与 Docker OCR 的边界

README徽章固定展示ci.yml在main分支push事件的实际结果，点击进入main运行列表；它不反映尚未合并的PR分支。采用GitHub动态badge.svg，不使用手写绿色passing图片。草稿PR也运行检查；合并前看PR本身的head检查，合并后再核查main的新运行。

去掉push分支限制后，包含本配置的分支每次push都会触发，创建/更新PR还会独立运行合并视图检查。已开PR的分支推送可能产生push和pull_request两次运行，这是预期行为；原有concurrency只取消相同引用的旧运行，保留最新提交检查，不以此冒充每个中间提交均完成。配置合入main后，后续从main建立的分支默认继承。

Product checks 的 OCR 步骤安装锁定的 SDK，离线验证代码、Worker 指纹、缓存及合成坐标和文本，不下载模型或读取真实照片。Docker OCR 另行验证镜像与本地推理。

镜像发布不部署服务器，不配置分支保护或改变仓库权限。CI 触发范围以[官方触发规则](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#push)为准。
