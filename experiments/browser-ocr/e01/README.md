# E01 Recognition Replay 与邻行碎片实验

只用于独立开发实验，不进入产品或现有实验app。结果见[2026-12-09 E01报告](../../../docs/evaluation/2026-12-09-E01邻行碎片单变量实验.md)。已有私人图像不随仓库提供，不能用合成图片冒充复现质量结果。

`worker-patch.mjs`为Node侧版本锁定生成器：读取安装的SDK0.4.2 `dist/assets/worker-entry-C9UNuyOJ.js`原文，SHA符合预期时返回开发专用Worker源码。输出到忽略的私人实验目录，原安装包不改。生成副本保留原SDK内容/许可，只新增只读裁片、实际预处理参数/张量捕获和`e01-rec-replay`消息；不修改模型、CTC或预处理算法。

开发页仍用原PaddleOCR.create，通过`worker:{createWorker:()=>new Worker(私人副本同源URL,{type:'module'})}`指定副本，并沿用固定模型/ORT/WASM参数。完整predict后可通过内部`transportClient.request('e01-rec-replay',{action:'capture'})`取得裁片、实际元数据和按原批次排列的张量字节。内部对象不是公开稳定API，只用于锁定版本的实验。

回放用同一transport发`{action:'replay',crops:[{width,height,rgba},...]}`，**传入原始Recognition批次的完整成员、顺序及像素**；当前模型配置批大小6，不能把单线程误解为单样本。目标原框索引由调用方映射，保留最后不足6个样本的实际N。A必须与完整链路的像素、文本、分数、实际整批输入张量维度/SHA完全一致；失败先停，不运行B。

`mask.mjs`只接受人工视觉标注的局部矩形、目标保护区及明确RGB背景色；没有自动检测/增强/清理。返回不改alpha的RGBA副本与实际像素差分mask，拒绝越界、目标重叠、单矩形或矩形并集覆盖整条边。调用方仍须核对人工保护区是否覆盖了所有目标文字及抗锯齿边缘，不能靠代码证明标注正确。

B只替换目标裁片，批次其他成员、尺寸、内容位置、48高LINEAR、Padding、归一化与CTC保持。冻结标注再运行，原图/A/B/差分mask/真值/原始结果/分数/参数/耗时/源码指纹保存私人目录；空mask、人工构造及未独立复核状态单列。不以行分数判正确，不接正式Parser/UI/保存。

```powershell
node --test experiments/browser-ocr/e01/*.node-test.mjs
```

离线测试不调用模型；SDK未安装时三项依赖实际锁定源码的测试显式skip。真实浏览器张量一致性及A/B推理由私人实验运行验证，不能由这些单元测试代替。

后续[跨包装扩展](../../../docs/evaluation/2026-12-09-E01跨包装扩展验证.md)补充过滤前recResults的原框index/poly/text/score捕获，包含空text；不要把最终items数组下标直接当原cropIndex。此次19个新真实裁片维持18个正确结果，7个实际遮盖，无新增g/9失败，不能外推首轮3/5收益。素材缺口未补足前暂停自动清理开发。
