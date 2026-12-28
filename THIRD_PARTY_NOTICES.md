# 第三方许可与素材说明

项目自行维护的代码与文档按根目录[MIT许可](LICENSE)提供。依赖、字体和原始数据保留各自的许可与版权声明，不能因为本仓库采用MIT就统一改授为MIT。项目名称与标识不构成第三方商标授权。

| 内容 | 原始来源与许可 | 仓库中的声明 |
| --- | --- | --- |
| React / React DOM | Meta与贡献者，MIT | [软件许可全文](public/software-licenses.txt)；依赖版本由package-lock.json固定 |
| Lucide图标 | Lucide贡献者，ISC；部分Feather衍生图标保留原MIT声明 | 同上，保留安装包的完整复合声明；[官方许可](https://lucide.dev/license) |
| Geist字体 | The Geist Project Authors，SIL OFL 1.1 | [原字体版权及许可全文](public/geist-OFL.txt)；不重授为MIT |
| USDA FoodData Central / SR Legacy 历史来源（不含数据） | 美国农业部；公开数据按其原始公共领域/CC0说明使用 | [食品来源及使用声明](public/food-sources.md)、[核验记录](docs/food-source-verification.md)；[官方API指南](https://fdc.nal.usda.gov/api-guide/) |
| 食品營養成分資料集 | 衛生福利部食品藥物管理署，政府資料開放授權條款第1版 | 仅保留历史来源声明，本版不含数据；[显名声明](public/food-sources.md)、[原许可](https://data.gov.tw/license) |

## 项目视觉资源

`src/assets/illustrations/`中的碗与苹果、稻穗、叶片、谷粒和菌菇来自本项目开发过程中的生成与处理，不宣称纯人工绘制。生成与接入记录保留在公开前私有归档，技术范围见[公开交接记录](docs/decisions/2026-12-03-public-source-cutover.md)；确定性缩放脚本为`scripts/prepare-illustration.ps1`。生成原图与私人过程资料不随仓库发布；现有记录不足以逐项重建每张素材的完整生成参数，也不作可独占性或无第三方权利的额外保证。维护者有权授权的项目内容遵循MIT，第三方原有权利不因本声明改变。

`docs/screenshots/`是项目界面示例与合成验收场景，不是用户真实餐食、身体资料或手机私录。历史截图不代表当前默认布局，当前示例在README单独注明。

其他开发依赖遵循各安装包的原许可；分发额外依赖、修改字体或替换素材时，应一并检查并保留对应声明。MIT授权不改变外部模型提供商的API服务条款，也不提供其密钥或付费额度。

## 小序 RAG 版

[公开知识清单及来源](docker/rag/SOURCES.md)包含 USDA FoodData Central 公开样品、行政文件和项目自行整理的事实说明及定位。仅用于只读问答。历史食材目录与本清单分开管理。RAG 版含[向量模型和重排器的上游说明及许可](docker/rag/MODELS.md)，镜像内位于 `/usr/share/doc/shixu/rag/`。Python 包保留各自的授权文件。用户自行向 DeepSeek 申请密钥并承担用量费用。

## 独立浏览器OCR实验

experiments/browser-ocr为独立包，依赖不进入产品根package。SDK/OpenCV发布包声明Apache-2.0，ONNX Runtime Web声明MIT；以各安装包完整版权、NOTICE及许可为准。上游为[PaddleOCR](https://github.com/PaddlePaddle/PaddleOCR)、[OpenCV.js打包项目](https://github.com/TechStark/opencv-js)、[ONNX Runtime](https://github.com/microsoft/onnxruntime)。固定版本见该目录package-lock.json。

模型权重、字典、WASM、依赖源码和私人照片未包含在该检查点提交；model-manifest.json仅保存官方模型来源/体积/哈希。下载使用及以后分发需继续核查模型/字典和运行时各自完整许可与声明，不能因项目MIT重授上游资源。原型具备本地推理能力不表示完整分发审查已完成，也不表示拥有照片中包装商标授权。
