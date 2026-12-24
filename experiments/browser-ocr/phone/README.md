# 包装记餐 · 个人手机试用

食序新建包装记餐已通过 `reader.mjs` 复用本目录的识别与核对逻辑。使用[产品本地构建](../../../docs/standards/build-and-ci.md#包装食品本地识别)进入食序原有表单与历史。以下命令仅用于复现独立演示。

OCR-012 独立演示一笔一食品，本机存储键带 `phone-demo.` 前缀。无云端图片处理。手填和选中候选不计入自动识别。技术门槛保持，禁止使用内验和盲测材料。

## 启动和停止

公开克隆安装根目录锁定依赖后，可以在仓库根目录运行以下两组测试。CI 的 OCR 离线任务和前端任务分别执行它们。页面测试注入合成识别结果，复用实际编辑器、换算和存储逻辑。

```sh
node --test experiments/browser-ocr/phone/review.node-test.mjs
npm test -- --pool=threads --maxWorkers=1 experiments/browser-ocr/phone/phone.test.jsx
```

完整预览另需本机冻结的 `.qa/web50/trial-P11/browser-ocr`、对应依赖和原回归环境锁。公开仓库不包含该快照、私有证据和模型。仅在具备这些文件的工作树根目录执行以下命令。

```sh
node experiments/browser-ocr/phone/build.mjs "<P11 回归目录>/environment.json"
node experiments/browser-ocr/phone/serve.mjs <本机局域网IPv4>
```

构建先核对冻结文件、Worker 指纹，再仅将浏览器应用和模型写入 `.qa/ocr012/dist`。每次重建后重启临时静态服务。仅在可信局域网使用，手机浏览器访问电脑对应地址的 5187 端口。HTTP 预览沿用单线程 WASM，为本地 OpenCV 的动态函数构造放行 eval。仅同网段读静态文件，不开启上传、目录浏览或代理。用完停止当前服务。更换地址、端口、浏览器或清理站点数据会影响历史可见性。

## 验证

- W03 真实开发图按 50 g 检查预填、换算、二次点击、刷新后历史唯一，未标注膳食纤维必须未知。
- D205 左右列独立选择，换列撤回旧食用量与换算，手填值待核。候选未确认前保持空白。N06 整表拒绝后可重拍或手填。
- 损坏图片、延迟解码和模拟超时后检查草稿不被旧结果改写。真机需另用自选真实包装完成一笔并回查，不以桌面脚本代替。
