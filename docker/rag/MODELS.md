# 小序 RAG 镜像中的模型

仅 RAG 镜像附带以下两个模型，均在容器内用 CPU 推理。构建时按固定修订下载，逐文件核对 SHA-256。运行时只读本地文件。分发的权重、配置和分词器均保持原样。

| 用途 | 上游模型卡与固定修订 | 随镜像分发的文件 | 许可全文 |
| --- | --- | --- | --- |
| 向量召回 | [BAAI/bge-small-zh-v1.5 · 7999e1d](https://huggingface.co/BAAI/bge-small-zh-v1.5/blob/7999e1d3359715c523056ef9478215996d62a620/README.md) | `config.json`、`tokenizer.json`、`model.safetensors` | [MIT](licenses/FlagEmbedding-MIT.txt) |
| 交叉编码重排 | [cross-encoder/mmarco-mMiniLMv2-L12-H384-v1 · 1427fd6](https://huggingface.co/cross-encoder/mmarco-mMiniLMv2-L12-H384-v1/blob/1427fd652930e4ba29e8149678df786c240d8825/README.md) | 同名的三项文件，另含 `special_tokens_map.json` 和 `tokenizer_config.json` | [Apache-2.0](licenses/Apache-2.0.txt) |

## 再分发依据

- BGE 模型卡明确引用 [FlagEmbedding 的 MIT 许可](https://github.com/FlagOpen/FlagEmbedding/blob/c086741f5e117b7b8ce1745ea00b6c262f281a01/LICENSE)。保留原版权声明和许可全文。
- 重排模型卡标注 Apache-2.0。按[第 4 条](https://www.apache.org/licenses/LICENSE-2.0.txt)附上许可全文。该修订没有单独的 NOTICE。若自行修改模型文件，须在相应文件中明确标注变更。
- 重排模型卡列出的[多语言 MiniLMv2 基座](https://huggingface.co/nreimers/mMiniLMv2-L12-H384-distilled-from-XLMR-Large)来自 [Microsoft UniLM](https://github.com/microsoft/unilm/tree/master/minilm)，由 [XLM-R Large](https://huggingface.co/FacebookAI/xlm-roberta-large) 蒸馏而来。随附 [UniLM](licenses/UniLM-MIT.txt) 和 [fairseq](licenses/fairseq-MIT.txt) 的 MIT 声明，分别取自 [Microsoft](https://github.com/microsoft/unilm/blob/0e31c7c09737df491e7ff74ded19614b884c52b4/LICENSE) 和 [Facebook](https://github.com/facebookresearch/fairseq/blob/e75cff5f2c1d62f12dc911e0bf420025eb1a4e33/LICENSE) 的原始许可文件。镜像不另行分发基座、教师模型或训练集。

镜像中的本文件与许可目录位于 `/usr/share/doc/shixu/rag/`。再次分发时请一并保留。模型许可不涵盖知识库内容或 DeepSeek 服务。
