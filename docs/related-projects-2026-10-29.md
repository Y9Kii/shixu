# 同类开源项目研究与方案调整

研究日期：2026-10-29。先完成本轮拆菜修复及复审，再通过互联网搜索、GitHub连接器读取项目原始文档/源码。没有运行这些项目、复制其代码或导入食品库，不能声称实测了它们的效果。下列“借鉴”是本项目的设计判断。

## 已阅读的直接依据

| 项目与核对版本 | 直接看到的机制 | 食序采用的方向 |
| --- | --- | --- |
| Mealie；b24e93124c4711a67d7ed2cf70e612901ec65810 | AI解析保留原文；数量与本地提取值比较；返回条数检查；食品/单位匹配现有数据。[解析器源码](https://github.com/mealie-recipes/mealie/blob/b24e93124c4711a67d7ed2cf70e612901ec65810/mealie/services/parser_services/openai/parser.py) | 模型之后仍做原文、主料和单位核对。对照结果提示核对，不能把字符串相似度称为营养准确率。 |
| OpenNutriTracker；1ab4940a65b5f4f61184175b29e0e83156ea0708 | AI模式仅给食物查询/量/单位/份量词，营养来自数据库；本地解析保留，模型为可选增强。[架构说明](https://github.com/simonoppowa/OpenNutriTracker/blob/1ab4940a65b5f4f61184175b29e0e83156ea0708/docs/ai-architecture.md)、[实际schema](https://github.com/simonoppowa/OpenNutriTracker/blob/1ab4940a65b5f4f61184175b29e0e83156ea0708/lib/features/add_meal/domain/meal_items_api.dart) | 将识别与营养取数逐步解耦，主流程不能因AI失败不可用。食序仍保留用户要求的显式估算，不立刻删除营养估算或照搬其算法。 |
| OpenNutriTracker的数据导出 | 明确版本与JSON导入格式，区分导出覆盖范围。[格式文档](https://github.com/simonoppowa/OpenNutriTracker/blob/1ab4940a65b5f4f61184175b29e0e83156ea0708/docs/export-format.md) | 云端前先设计本地备份/导入预览、字段覆盖与恢复。当前食序还没有用户导出入口，不把源码备份当个人数据备份。 |
| wger；e89cc17e56bcee07f89cdd5f5cf03c94da87acb6 | 食品有每100g营养、外部ID、来源名/URL；餐食项目另存食品关联、份量和单位。[食品模型](https://github.com/wger-project/wger/blob/e89cc17e56bcee07f89cdd5f5cf03c94da87acb6/wger/nutrition/models/ingredient.py)、[餐食项目](https://github.com/wger-project/wger/blob/e89cc17e56bcee07f89cdd5f5cf03c94da87acb6/wger/nutrition/models/meal_item.py) | 食品资料与“这次吃多少”分离；数据来源/版本进入记录依据。未来训练与营养继续独立模块，不照搬完整健身平台。 |

核对的主要代码blob SHA依次为Mealie parser c910efd018059e9748174a7aac4d75a83cbf86e1、OpenNutriTracker schema a1c3a5e8773ab961edaed65b0f190fe25bddbc21、wger ingredient 2861d8e4a90734972606e573da15a4dd105bee9f；固定提交读取与最初文件SHA一致。

## 对现有方案的实际调整

1. **先补“能复用、能查证”的食品数据。** 部分目标场景能够取得包装营养标签，优先设计单食品标签保存/复用、按原始基准换算，再补高频原料。现在是12条参考和整餐常吃，不能说已有单食品图鉴。每条保留来源、版本、生熟、可食部与单位；中国适用性需另核，不能直接把国外食品当实际餐食。
2. **逐步改为分阶段数据流程。** 原文/本地量词→AI候选食材→匹配核验食品/用户标签→确定性营养换算→缺项时显式估算→用户核对保存。模型并非每次同时生成全餐所有营养；有已确认资料先复用。本轮只是缩短请求与适配，完整分阶段服务还未实现。
3. **把小型质量样例库作为发布依据。** 覆盖常见菜、陌生菜、仅营销名、辣椒油/鲜椒、分数/范围/近似、g/ml、明确0、标签基准、失败取消与旧返回。分别记格式成功、主料覆盖、已知量保留、营养完整性与延迟；不能合成一个含糊“AI准确率”。先定少量可重复样例，再决定模型变化，不一味拉长超时或自动重试。
4. **个人常吃与本地备份优先于堆更多AI功能。** 已确认配方主动复用，避免每次相同菜重新问模型。下一阶段单独设计版本化JSON导出/导入和恢复，导入先预览、不自动清空或上传。
5. **公网/账户/云端继续做，但建立在可靠记餐流程上。** 复测阻塞问题后设计HTTPS、登录、仓储适配、隔离、幂等、断网/冲突与恢复；提前评估国内可达与免费上限。本轮没有据调研直接部署、计费或迁移用户记录。

## 不直接照搬的部分

这些项目的英文/其他语言食物解析、数据库覆盖、移动端密钥储存与部署条件不同。食序是浏览器项目，密钥仍放服务端，不仿照原生应用将长期Key交给浏览器。更多平台或服务不代表可靠性已提高；继续固定当前免费服务，新增服务先单独核实。

README声明：Mealie为AGPL，OpenNutriTracker为GPLv3，wger代码为AGPL-3.0-or-later且数据/文档另有许可。[Mealie README](https://github.com/mealie-recipes/mealie/blob/b24e93124c4711a67d7ed2cf70e612901ec65810/README.md)、[OpenNutriTracker README](https://github.com/simonoppowa/OpenNutriTracker/blob/1ab4940a65b5f4f61184175b29e0e83156ea0708/README.md)、[wger README](https://github.com/wger-project/wger/blob/e89cc17e56bcee07f89cdd5f5cf03c94da87acb6/README.md)。本次只学习机制；将来复制代码或导入数据须按具体来源另核许可、署名与分发条件。

不根据star数推断食品准确率，也不把别人的模型、数据库或算法当食序已接通。当前完成与限制以[本轮修复验收](dish-reliability-checks.md)为准。
