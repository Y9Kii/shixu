# 小序 RAG 镜像的资料来源

公开问答清单收录 **1,086 条正文**，另有 **47 条标准定位**。服务加载时再加入 21 条食序使用说明。问答资料与记餐使用的营养目录分开，查询结果不会自动填入餐食。

在小序展开出处，按题名、版本和具体位置核对。下表中的编号对应清单里的 `key`。网页可能更新，资料的查阅日期、文件签发日期和施行日期含义不同。链接供人查证，小序不会访问这些网页。

| 编号 | 数量 | 内容与来源 |
| --- | ---: | --- |
| `FDC`、`SV` | 528 | 美国农业部 FoodData Central 的食品样品和调查记录 |
| `H-`、`C-` | 71 | 健康中国行动、餐饮服务规范中的行政文件正文选段 |
| `CN`、`KI`、`DI`、`SH`、`HM`、`HS`、`NU` | 473 | 食序依据公开资料独立撰写的中文事实说明，下文按编号列出出处 |
| `MT001` 到 `MT014` | 14 | 食序撰写的日常估量与换算方法 |
| `L11-`、`L25-`、`N11-`、`N25-META` | 47 | 标准名称、编号、日期、查阅位置及自拟检索词，不含标准正文 |
| `APP-1` 到 `APP-21` | 21 | 食序内置的操作和记录说明 |

528 组数值字段沿用同编号的 USDA 样品。289 条关系由食序整理，分别回指 `CN`（245 条）和 `FDC`（44 条）。检索上下文、主题词、关系和位置只帮助查找，引用时应阅读对应正文并核对适用条件。

启用 DeepSeek 并选择本次对话使用云端后，服务按需提交当前问题、选中的公开问答资料和出处、定位信息，以及补查所需的本题内容。送出的中文事实说明由食序撰写。清单不包含供下载或转交的第三方原始出版物。项目代码许可不改变第三方资料的权利归属。

## 食物成分与份量

来源为 U.S. Department of Agriculture, Agricultural Research Service, Beltsville Human Nutrition Research Center, [FoodData Central](https://fdc.nal.usda.gov/)，2026-12-28 核对。USDA 在首页 Licensing 一节明确以 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) 发布数据。

- `FDC` 后接 FoodData Central ID，对应 [Foundation Foods](https://fdc.nal.usda.gov/Foundation_Foods_Documentation/) 2026 年 10 月数据中的 424 个样品。卡片保留样品自己的发布日期。
- `SV` 后接同一系统的 ID，对应 [FNDDS 2021–2023](https://fdc.nal.usda.gov/download-datasets/) 中 104 条膳食调查记录。份量与做法仅适用于对应调查描述。

可按编号中的数字回查，例如 `FDC1104647` 对应 [1104647](https://fdc.nal.usda.gov/food-details/1104647/nutrients)，`SV2707152` 对应 [2707152](https://fdc.nal.usda.gov/food-details/2707152/nutrients)。中文名、字段选取和检索分类由食序整理。请核对可食部、加工状态和单位，缺失数值不能按零计算。

## 行政文件

本组依据[《中华人民共和国著作权法》第五条](https://ipc.court.gov.cn/zh-cn/news/view-6244.html)选取具有行政性质的文件正文，保留文件、章节和人群信息，未收录网站版式、配图、第三方解读或其他附录作品。

- `H-` 的 13 条来自健康中国行动推进委员会印发的[《健康中国行动（2019—2030年）》](https://www.ggj.gov.cn/shswgl/zcfg/201907/t20190729_28575.htm)，涉及合理膳食、中小学和老年健康。制发职责见[国办发〔2019〕32 号](https://app.www.gov.cn/govdata/gov/201907/15/446058/article.html)。编号末尾是整理时的行号，核对时以章节为准。
- `C-` 的 58 条来自[国家市场监督管理总局 2018 年第 12 号公告及附件《餐饮服务食品安全操作规范》](https://www.samr.gov.cn/zw/zfxxgk/zc/xzgfxwj/art/2023/art_2f6fadd3be844359be6a0e7fece23bcf.html)。[公开文本](https://scjgj.cq.gov.cn/zz/jjq/zwgk/fdzdgknr_146781/jdjc_146793/spyp/202104/t20210409_9112102.html)按条号回查。餐饮经营者和单位食堂的要求有特定适用范围。

## 食品标准定位

[《国家标准管理办法》第十条](https://www.samr.gov.cn/zw/zfxxgk/fdzdgknr/fgs/art/2023/art_49eccc4e3ee4480a970d239500fae513.html)和[《标准出版管理办法》第七条](https://www.samr.gov.cn/zw/zfxxgk/zc/xzgfxwj/art/2023/art_90ed8d36366f4183b32167dde8feef39.html)涉及标准版权及网络传播。未取得标准正文的网络传播书面许可，镜像不分发条文、表格、PDF 或由标准正文生成的向量。下列自拟索引用于引导查阅，不能据此推断某项商品是否合规。

| 编号 | 条数 | 文件及查阅地址 | 实施日 |
| --- | ---: | --- | --- |
| `L11-` | 12 | [GB 7718—2011 预包装食品标签通则](https://www.nhc.gov.cn/sps/c100088/201105/d436870f8e624dc582f66819b8b34850/files/1732844519076_86167.pdf) | 2012-04-20 |
| `L25-` | 15 | [GB 7718—2025 预包装食品标签通则](https://cdcp.gd.gov.cn/attachment/0/593/593527/4773893.pdf) | 2027-03-16 |
| `N11-` | 19 | [GB 28050—2011 预包装食品营养标签通则](https://www.nhc.gov.cn/sps/c100088/201111/714fdca49f15450580fc03a2ee3163f9/files/1732844863395_24655.pdf) | 2013-01-01 |
| `N25-META` | 1 | [GB 28050—2025 预包装食品营养标签通则](https://cdcp.gd.gov.cn/attachment/0/593/593529/4773905.pdf)，只定位题名、版本和生效时间 | 2027-03-16 |

2011 版由原卫生部发布，2025 版由国家卫生健康委和国家市场监督管理总局发布。PDF 页码从文件首页起算。对具体商品请核对生产日期、实际采用的版本和适用条件。

## 中文事实说明的使用范围

食序从下列 168 个来源页面或文件提取独立事实、方法、数量关系和研究结果，按使用场景重新撰写。资料表中的名称可为主题简写，部分外文主题由食序译写。依据[《世界知识产权组织版权条约》第二、五条](https://www.wipo.int/wipolex/en/text/295166)区分事实、方法和受保护的表达与编排。未再版文章、教材、食谱、表格、图片、论文摘要或逐段译文。原作和商标仍归相应权利人所有。下列链接不授予转载原作、收集整站或使用标志的许可。

> **来源与独立性**　标注 CDC 的原始资料由美国疾病控制与预防中心制作，可在 [CDC 官网](https://www.cdc.gov/)免费查阅。引用或链接不表示 CDC、ATSDR、美国卫生与公众服务部（HHS）或美国政府对食序、任何公司、产品或服务的认可或推荐。其他机构与作者也未为食序背书。请在独立窗口查阅 CDC 原页，详见[机构材料使用说明](https://www.cdc.gov/other/agencymaterials.html)。

- 日本农林水产省资料按[网站说明](https://www.maff.go.jp/j/use/link.html)和[公共数据使用条款 PDL 1.0](https://www.digital.go.jp/resources/open_data/public_data_license_v1.0)标明原页。相关中文主题与事实说明由食序根据原页编辑，该省未参与中文编辑或审定。第三方享有权利的内容不因上述条款自动获准使用。
- `NU027` 到 `NU052` 参考香港特别行政区政府卫生署家庭健康服务的公开资料。食序独立陈述事实和估量方法。根据[重要告示](https://www.fhs.gov.hk/sc_chi/notice/notice.html)，复制或分发该站资料作非商业用途须注明来源，商业用途须事先取得书面授权。原餐单、资料表和图示未随包分发。
- 美国机构资料保留作者和原始链接。原作另见 [NIDDK](https://www.niddk.nih.gov/copyright)、[NIH ODS](https://ods.od.nih.gov/About/Site_Policies/)、[NHLBI](https://www.nhlbi.nih.gov/about/contact/trademark-branding-and-logo)、[FDA](https://www.fda.gov/about-fda/about-website/website-policies)、[VA](https://department.va.gov/copyright-policy/) 的使用说明。论文记录保留第一作者、DOI 和 [PubMed](https://pubmed.ncbi.nlm.nih.gov/disclaimer/) 索引。研究结果仅对应其样本和条件。
- `NU020` 到 `NU026` 依[福建省卫生健康委员会网站声明](https://wjw.fj.gov.cn/bzzx/mzsm/)提供两部门文件的题名、文号或附件号供查找。其他转载页按原稿署名和所见页面标注。地方性供餐要求、国外食品安全建议和特定人群示例应按各自适用范围阅读。

### CN · 中国居民膳食与食品标识

| 条目编号 | 机构、作者与资料 |
| --- | --- |
| `CNA01` | [健康中国《学会看食品营养标签，掌握健康密码！现在知道还不晚》](https://wjw.shanxi.gov.cn/zfxxgk/fdzdgknr/jkzx/202512/t20251223_10018164.shtml) |
| `CNB01` | [《中华人民共和国食品安全法实施条例》](https://scjgj.yantai.gov.cn/art/2025/9/2/art_34463_2903889.html) |
| `CNF01` 到 `CNF03` | [深圳市场监管《食品标签到底应该怎么看？》](https://www.fuzhou.gov.cn/zgfzzt/spypaq/bjspxfjs/202601/t20260128_5277810.htm) |
| `CNG01` 到 `CNG02` | [国家粮食和物资储备局《粗粮、杂粮不等于全谷物，一文讲清主食区别》](https://czt.xinjiang.gov.cn/xjczt/c115021/202609/b817f5bc89ff4e5593d994487f0ff875.shtml) |
| `CNH01` 到 `CNH20` | [国家卫生健康委办公厅《中国公民健康素养——基本知识与技能释义》](https://www.nhc.gov.cn/xcs/c100122/202405/f251e896a50a49ff8c632b4b3da93126/files/1734001844015_12363.pdf) |
| `CNK01` 到 `CNK03` | [淄博市疾病预防控制中心《校园营养餐 健康助成长》](https://zbcdc.zibo.gov.cn/art/2026/5/20/art_19936_3002044.html) |
| `CNL01` | [国家市场监督管理总局《食品标识监督管理办法》实施问答](https://www.huining.gov.cn/xxgk/bmxxgk/scjgj/fdzdgknr/zczxwdk/art/2026/art_3bc8ac6cf02d42359a28bffd7fe0aad2.html) |
| `CNN01` 到 `CNN11` | [国民营养健康指导委员会办公室《“健康饮食、合理膳食”核心信息》（稿件来源为中华人民共和国国家卫生健康委员会，福建省卫健委转载）](https://wjw.fj.gov.cn/xxgk/fgwj/gjwj/202505/t20250519_6915462.htm) |
| `CNP01` 到 `CNP16` | [国家卫生健康委“食品安全与营养健康”发布会](https://ws.zibo.gov.cn/art/2026/5/26/art_812_3002183.html) |
| `CNR01` | [郑州市市场监督管理局《关于实施包装类食品营养成分分级标准建议的答复》](https://public.zhengzhou.gov.cn/D1101X/8459804.jhtml) |
| `CNS01` 到 `CNS04` | [包头市12315消费者投诉举报中心《2026马年春节饮食安全消费提示》](https://scjg.baotou.gov.cn/xwdt/xfts/202602/t20260212_799260.html) |
| `CNW01` 到 `CNW11` | [国家卫生健康委办公厅《体重管理指导原则》](https://www.nhc.gov.cn/wjw/c100378/202412/f3f58b54fbeb4c87b14164fac898bf08/files/1736390749000_59785.pdf) |
| `CNY01` 到 `CNY09` | [国家卫生健康委“食品安全和营养助力健康中国建设”发布会（稿件来源为国家卫生健康委官网、健康中国，福建省卫健委转载）](https://wjw.fj.gov.cn/ztzl/jkjy/jksh/202411/t20241115_6566511.htm) |
| `CNZ01` 到 `CNZ02` | [盘锦市市场监管局提示食品生产企业落实GB 7718-2025新规](https://scjgj.panjin.gov.cn/2026_08/14_15/content-572108.html) |

### KI · 厨房操作与食品安全

| 条目编号 | 机构、作者与资料 |
| --- | --- |
| `KI001` 到 `KI004` | [VA · Setting up Your Kitchen for Cooking](https://www.nutrition.va.gov/NUTRITION/docs/UpdatedPatientEd/SettingUpKitchenforCookingJun2023.pdf) |
| `KI005` 到 `KI009` | [VA · Knife Safety](https://www.va.gov/files/2023-10/Knife%20Safety.pdf) |
| `KI010` 到 `KI015` | [美国国立卫生研究院 NHLBI · Keep the Beat Recipes, Deliciously Healthy Dinners](https://www.nhlbi.nih.gov/sites/default/files/publications/10-2921.pdf) |
| `KI016` 到 `KI017` | [VA · Hearty Stir-Fry](https://www.nutrition.va.gov/docs/Recipes/MainDishes/Hearty-Stir-Fry-May2021.pdf) |
| `KI018` 到 `KI020` | [VA · Simple Guide to Vegetable Preparation](https://www.va.gov/files/2023-10/Simple%20Guide%20to%20Vegetable%20Preparation.pdf) |
| `KI021` 到 `KI024` | [VA · Cooking Whole Grains](https://www.nutrition.va.gov/NUTRITION/docs/UpdatedPatientEd/CookingWholeGrainsJun2024.pdf) |
| `KI025`、`KI046` 到 `KI047` | [VA · One-Pot Meals Cookbook](https://www.nutrition.va.gov/NUTRITION/docs/Cookbooks/OnePotMealsCookbookNOV2022.pdf) |
| `KI026` 到 `KI029` | [VA · Low Sodium Cooking](https://www.nutrition.va.gov/NUTRITION/docs/UpdatedPatientEd/LowSodiumCookingJun2025.pdf) |
| `KI030` 到 `KI031` | [VA · Vegetable Egg Scramble](https://www.nutrition.va.gov/docs/Recipes/Breakfast/VegetableEggScrambleMAY2022.pdf) |
| `KI032` 到 `KI033` | [VA · Avocado Deviled Eggs](https://www.nutrition.va.gov/NUTRITION/docs/Recipes/Breakfast/AvocadoDeviledEggsOCT2022.pdf) |
| `KI034` 到 `KI035` | [美国农业部 AMS · Understanding USDA Beef Grades](https://www.ams.usda.gov/sites/default/files/media/beefgradesinfog2026.pdf) |
| `KI036` 到 `KI037` | [VA · Weekly Meal Planner](https://www.nutrition.va.gov/NUTRITION/docs/UpdatedPatientEd/WeeklyMealPlannerGroceryListAndRecipesNov2024.pdf) |
| `KI038` 到 `KI040` | [VA · Tips for Meal Planning Success](https://www.nutrition.va.gov/NUTRITION/docs/UpdatedPatientEd/TipsformealplanningsuccessMay2024.pdf) |
| `KI041` 到 `KI042` | [VA · Cost-Friendly Cooking](https://www.nutrition.va.gov/NUTRITION/docs/Cookbooks/CostFriendlyCookingDEC2024.pdf) |
| `KI043` 到 `KI044` | [保山市卫生健康委员会 · 如何留住蔬菜和水果中的营养？](https://www.baoshan.gov.cn/info/5712/2659294.htm) |
| `KI045` | [国家粮食和物资储备局 · 2025 全国粮食和物资储备科技活动周科普宣传册，食用油篇](https://www.lswz.gov.cn/html/zt/lswzcbkjhdz2025/2025-06/13/288651/files/e753326d90484dd8886aefa6551687f8.pdf) |
| `KI048` 到 `KI051` | [美国 FDA · Selecting and Serving Produce Safely](https://www.fda.gov/food/buy-store-serve-safe-food/selecting-and-serving-produce-safely) |
| `KI052` 到 `KI055` | [美国 FDA · Selecting and Serving Fresh and Frozen Seafood Safely](https://www.fda.gov/food/buy-store-serve-safe-food/selecting-and-serving-fresh-and-frozen-seafood-safely) |
| `KI056` 到 `KI059` | [美国 FDA · What You Need to Know About Egg Safety](https://www.fda.gov/food/buy-store-serve-safe-food/what-you-need-know-about-egg-safety) |
| `KI060` 到 `KI063` | [美国 FoodSafety.gov · 4 Steps to Food Safety](https://www.foodsafety.gov/keep-food-safe/4-steps-to-food-safety) |
| `KI064` 到 `KI065` | [美国 FoodSafety.gov · Safe Minimum Internal Temperature Chart for Cooking](https://www.foodsafety.gov/print/pdf/node/10) |
| `KI066` 到 `KI067` | [雄安新区综合执法局 · 肉及肉制品消费提示](https://www.xiongan.gov.cn/20260713/6149f97a47124d50bb79e6e62584937b/c.html) |
| `KI068` 到 `KI069` | [北京市市场监督管理局 · 年“味”里那些容易被忽视的小讲究！](https://scjgj.beijing.gov.cn/zwxx/scjgdt/202602/t20260218_4525227.html) |
| `KI070` | [湖北省卫生健康委员会 · 一般营养健康知识，食物的储存和解冻，你了解吗？](https://wjw.hubei.gov.cn/bmdt/jkhb/spyy/202004/t20200430_2256697.shtml) |
| `KI071` 到 `KI073` | [湖北省卫生健康委员会 · 端午“粽”点须知——6月食品安全与营养健康提示](https://wjw.hubei.gov.cn/bmdt/jkhb/spyy/202606/t20260616_5958648.shtml) |
| `KI074` 到 `KI075` | [北京市人民政府 · 如何预防常见植物性食物中毒？](https://www.beijing.gov.cn/hudong/bmwd/jsjbmyyt/2022jmwd/spaq2022/spaqwt2022/202210/t20221027_2845879.html) |
| `KI076` | [市场监管总局 · 关于酵米面等食物中毒的风险解析](https://www.samr.gov.cn/xw/zj/art/2023/art_7587ef80ec2f4e8bab850b7e3d69ec30.html) |
| `KI077` | [市场监管总局刊载，中国食品科学技术学会 · 发芽的马铃薯还能吃吗？](https://www.samr.gov.cn/spcjs/yjjl/art/2022/art_d958ba4998c94acda15b72b195c62e4d.html) |
| `KI078` | [市场监管总局 · 关于菜籽油的消费提示](https://www.samr.gov.cn/spcjs/yjjl/art/2023/art_062d638b781c45c7aac0949a8bd4e3e1.html) |

### DI · 日常饮食与运动

| 条目编号 | 机构、作者与资料 |
| --- | --- |
| `DI001` 到 `DI003` | [Defense Commissary Agency · Eat to perform every day: fueling bodies for exercise](https://www.army.mil/article/253300/eat_to_perform_every_day_fueling_bodies_for_exercise) |
| `DI004` 到 `DI007` | [Loretta Rust · 运动前后的饮食](https://www.army.mil/article-amp/201341/nutrition_fuel_for_workouts) |
| `DI008` 到 `DI011` | [USU CHAMP / HPRC · Guide to nutrient timing: The basics](https://home.army.mil/lewis-mcchord/3317/4370/2635/HPRC_Nutrient_Timing_Basics_011620.pdf) |
| `DI012` 到 `DI015` | [NIH ODS · Dietary Supplements for Exercise and Athletic Performance, Health Professional Fact Sheet](https://ods.od.nih.gov/factsheets/ExerciseAndAthleticPerformance-HealthProfessional/) |
| `DI016` 到 `DI018` | [NIH ODS · Dietary Supplements for Exercise and Athletic Performance, Consumer](https://ods.od.nih.gov/factsheets/ExerciseAndAthleticPerformance-Consumer/) |
| `DI019` 到 `DI023` | [NIH NIDDK · Some Myths about Nutrition & Physical Activity](https://www.niddk.nih.gov/health-information/weight-management/myths-nutrition-physical-activity) |
| `DI024` 到 `DI026` | [CDC · About Water and Healthier Drinks](https://www.cdc.gov/healthy-weight-growth/water-healthy-drinks/index.html) |
| `DI027` 到 `DI030` | [FDA · Spilling the Beans: How Much Caffeine is Too Much?](https://www.fda.gov/consumers/consumer-updates/spilling-beans-how-much-caffeine-too-much) |
| `DI031` 到 `DI033` | [FDA · Milk and Plant-Based Milk Alternatives: Know the Nutrient Difference](https://www.fda.gov/consumers/consumer-updates/milk-and-plant-based-milk-alternatives-know-nutrient-difference) |
| `DI034` 到 `DI036` | [CDC · Rethink Your Drink](https://www.cdc.gov/healthy-weight-growth/rethink-your-drink/) |
| `DI037` 到 `DI041` | [CDC · Tips for Increasing Vegetables and Fruits in Your Diet: Healthy Eating for Healthy Weight](https://www.cdc.gov/healthy-weight-growth/healthy-eating/fruits-vegetables.html) |
| `DI042` 到 `DI045` | [NIH NIDDK · Food Portions: Choosing Just Enough for You](https://www.niddk.nih.gov/health-information/weight-management/just-enough-food-portions) |
| `DI046` 到 `DI049` | [NIH NIDDK · Take Charge of Your Health: A Guide for Teenagers](https://www.niddk.nih.gov/health-information/weight-management/take-charge-health-guide-teenagers) |
| `DI050` 到 `DI053` | [NIH NIDDK · Health Tips for Older Adults](https://www.niddk.nih.gov/health-information/weight-management/healthy-eating-physical-activity-for-life/health-tips-for-older-adults) |
| `DI054` 到 `DI058` | [NIH NIDDK · Health Tips for Adults](https://www.niddk.nih.gov/health-information/weight-management/healthy-eating-physical-activity-for-life/health-tips-for-adults) |
| `DI059` 到 `DI061` | [NIH NIDDK · Eating, Diet, & Nutrition for Lactose Intolerance](https://www.niddk.nih.gov/health-information/digestive-diseases/lactose-intolerance/eating-diet-nutrition) |
| `DI062` 到 `DI063` | [NIH ODS · Iron, Consumer](https://ods.od.nih.gov/factsheets/Iron-Consumer/) |
| `DI064` 到 `DI066` | [NIH ODS · Vitamin B12, Consumer](https://ods.od.nih.gov/factsheets/VitaminB12-Consumer/) |
| `DI067` 到 `DI068` | [NIH NIDDK · Eating, Diet, & Nutrition for Constipation](https://www.niddk.nih.gov/health-information/digestive-diseases/constipation/eating-diet-nutrition) |

### SH · 食品选购

| 条目编号 | 机构、作者与资料 |
| --- | --- |
| `SH001` 到 `SH002` | [长乐区市场监督管理局《液体乳还是含乳饮料，傻傻分不清楚？》](https://www.fzcl.gov.cn/xjwz/zwgk/zfxxgkzdgz/spypaq/spypxfjs/202106/t20210622_4125049.htm) |
| `SH003` | [湖北省卫生健康委员会《乳制品和乳饮料的区别》](https://wjw.hubei.gov.cn/bmdt/jkhb/spyy/201910/t20191030_153191.shtml) |
| `SH004` 到 `SH006` | [市场监管总局《关于饮料的消费提示》](https://www.samr.gov.cn/zt/ndzt/2021n/splyyxkpzpzbpt/azspplhfcjpljqt/yl/art/2023/art_69d42d1ee44b40d89cd8d451c6aeb0a6.html) |
| `SH007` 到 `SH008` | [中国食品科学技术学会《关于现制饮料的消费提示》，市场监管总局发布](https://www.samr.gov.cn/spcjs/yjjl/art/2023/art_da5490e8dcdc446e85313878b3ba8f69.html) |
| `SH009` 到 `SH010` | [重庆市市场监督管理局《无糖饮料消费提示》](https://scjgj.cq.gov.cn/bkzs/xfts/202104/t20210427_9225018.html) |
| `SH011` 到 `SH013` | [中国食品科学技术学会《全麦面包的消费提示》，市场监管总局发布](https://www.samr.gov.cn/spcjs/yjjl/art/2024/art_18732bcce5e44c1e8d2dcae2a8aa9ea7.html) |
| `SH014` 到 `SH015` | [中国食品科学技术学会《火锅底料的消费提示》，市场监管总局发布](https://www.samr.gov.cn/spcjs/yjjl/art/2024/art_0de788817e744c3cb76771fd75578710.html) |
| `SH016` 到 `SH018` | [深圳市市场监督管理局《情人节巧克力饮食提醒》](https://amr.sz.gov.cn/xxgk/qt/ztlm/spaq/kpxt/content/post_7831122.html) |
| `SH019` 到 `SH021` | [市场监管总局《坚果炒货食品的消费提示》，平川区政府网站刊载](https://www.bypc.gov.cn/zfxxgk/fdzdgknr/jczwgk/spyp/spaqyjxx/art/2021/art_b3ceed4e2e634ef59f9e1f2413a80076.html) |
| `SH022` 到 `SH024` | [汕尾市科技局刊载中日友好医院营养科于永超《“非油炸”与健康能否完全画等号》](https://www.shanwei.gov.cn/swkjj/zhuanti/kpzl/content/post_975400.html) |
| `SH025` | [市场监管总局《自热食品的消费提示》](https://www.samr.gov.cn/zt/ndzt/2021n/splyyxkpzpzbpt/azspplhfcjpljqt/fbsp/art/2021/art_28f9d2f8edad43e6a9418dc903dc9779.html) |
| `SH026` 到 `SH027` | [中国食品科学技术学会《防疫期间速冻面米制品的消费提示》，市场监管总局发布](https://www.samr.gov.cn/spcjs/yjjl/art/2020/art_5ff3d40ae22c4a7eb4215fd7b41ebb56.html) |
| `SH028` | [北京市市场监督管理局《中秋月饼消费提示》](https://scjgj.beijing.gov.cn/hdjl/xfts/202309/t20230922_3264938.html) |
| `SH029` 到 `SH030` | [中国食品科学技术学会《油炸食品消费提示》，市场监管总局发布](https://www.samr.gov.cn/spcjs/yjjl/art/2026/art_278d543d4dcc431684430a047101498d.html) |
| `SH031` 到 `SH032` | [中国食品科学技术学会《2023年端午节食用粽子消费提示》，市场监管总局发布](https://www.samr.gov.cn/zt/ndzt/2021n/splyyxkpzpzbpt/azzpjjhf/xfts/art/2023/art_708d91472e2f4edca21a11185cdf70a4.html) |

### HM · 家庭餐桌

| 条目编号 | 机构、作者与资料 |
| --- | --- |
| `HM001` 到 `HM002` | [上海市虹口区人民政府 · 煮饭时一个小改变，帮你降脂控糖！](https://www.shhk.gov.cn/xwzx/002008/002008040/20230320/b9828ce7-087f-4f40-be89-48f0b5a9a740.html) |
| `HM003` 到 `HM004` | [福建省商务厅 · 三明风味·沙县拌面](https://swt.fujian.gov.cn/xxgk/jgzn/jgcs/fwyfzc/mcpx/202209/t20220912_5990890.htm) |
| `HM005` | [福建省商务厅 · 三明风味·沙县扁肉](https://swt.fujian.gov.cn/xxgk/jgzn/jgcs/fwyfzc/mcpx/202209/t20220912_5990889.htm) |
| `HM006` | [福建省商务厅 · 南平风味·建瓯芋饺](https://swt.fujian.gov.cn/xxgk/jgzn/jgcs/fwyfzc/mcpx/202209/t20220912_5990916.htm) |
| `HM007` 到 `HM009` | [北京市市场监督管理局 · 冬至食用饺子的消费提示](https://scjgj.beijing.gov.cn/hdjl/xfts/202112/t20211221_2565968.html) |
| `HM010` | [湖南省粮食和物资储备局 · 家中大米应该怎样保存？ 怎样为家里的粮食驱虫？](https://lshwzcbj.hunan.gov.cn/lshwzcbj/zxts/cjwt/201802/t20180205_4940291.html) |
| `HM011` | [福建省商务厅 · 莆田风味·炝肉](https://swt.fujian.gov.cn/xxgk/jgzn/jgcs/fwyfzc/mcpx/202209/t20220912_5990804.htm) |
| `HM012` 到 `HM013` | [福建省商务厅 · 厦门风味·海鲜酱油水](https://swt.fujian.gov.cn/xxgk/jgzn/jgcs/fwyfzc/mcpx/202209/t20220909_5990265.htm) |
| `HM014` | [福建省商务厅 · 莆田风味·焖豆腐](https://swt.fujian.gov.cn/xxgk/jgzn/jgcs/fwyfzc/mcpx/202209/t20220912_5990795.htm) |
| `HM015` 到 `HM016` | [福建省商务厅 · 三明风味·干煸笋丝](https://swt.fujian.gov.cn/xxgk/jgzn/jgcs/fwyfzc/mcpx/202209/t20220912_5990880.htm) |
| `HM017` | [福建省商务厅 · 三明风味·剑津笋燕](https://swt.fujian.gov.cn/xxgk/jgzn/jgcs/fwyfzc/mcpx/202209/t20220912_5990900.htm) |
| `HM018` 到 `HM022` | [湖北省卫生健康委员会 · 揭秘“鸡蛋最佳烹饪法”，让你成为“最会吃”鸡蛋的人](https://wjw.hubei.gov.cn/bmdt/jkhb/spyy/202010/t20201023_2970327.shtml) |
| `HM023` | [福建省商务厅 · 厦门海蛎煎](https://swt.fujian.gov.cn/xxgk/jgzn/jgcs/fwyfzc/mcpx/202309/t20230928_6267113.htm) |
| `HM024` | [福建省商务厅 · 宁德风味·太姥挂霜芋](https://swt.fujian.gov.cn/xxgk/jgzn/jgcs/fwyfzc/mcpx/202209/t20220912_5990871.htm) |
| `HM025` 到 `HM026` | [张家港市人民政府 · 日常生活中有哪些实用的减盐技巧](https://www.zjg.gov.cn/zjg/ylws_jbfk/202609/205f749a867c418798094cbbba2b60d4.shtml) |
| `HM027` 到 `HM030` | [广州市教育局 · 广州市儿童青少年膳食健康手册](https://jyj.gz.gov.cn/attachment/7/7151/7151444/8532594.pdf) |
| `HM031` 到 `HM033` | [江苏省教育厅 · 江苏省中小学校膳食营养与食品安全指南（试行）](https://jyt.jiangsu.gov.cn/module/download/downfile.jsp?classid=0&filename=74496a57be7b40ac95a969671505f8a6.pdf) |

### HS · 烹调、储藏与备餐

| 条目编号 | 机构、作者与资料 |
| --- | --- |
| `HS001` 到 `HS002` | [日本农林水产省 · 白米的烹煮和保存方法](https://www.maff.go.jp/j/keikaku/syokubunka/culture/wagohan/articles/2111/spe3_01.html) |
| `HS003` 到 `HS007` | [日本农林水产省 · aff 2020年11月号 白米烹调要点](https://www.maff.go.jp/j/pr/aff/2011/spe1_04.html) |
| `HS008` | [日本农林水产省 · 精米与米饭的重量差异](https://www.maff.go.jp/j/heya/kodomo_sodan/0103/01.html) |
| `HS009` | [日本农林水产省 · 木瓜与肉的软化原理](https://www.maff.go.jp/j/heya/sodan/1612/01.html) |
| `HS010` | [日本农林水产省 · 消费者通讯 2017年1月号](https://www.maff.go.jp/j/heya/annai/tusin/attach/pdf/index-7.pdf#page=8) |
| `HS011` 到 `HS014` | [日本农林水产省 · aff 2017年9月号 鱼的挑选与烹调](https://www.maff.go.jp/j/pr/aff/1709/characterinformation.html) |
| `HS015` 到 `HS017` | [伊利诺伊大学推广部 · Simple Sauces](https://extension.illinois.edu/blogs/know-how-know-more/2016-04-06-simple-sauces) |
| `HS018` 到 `HS019` | [得州农工大学推广部 · Thickening your Sauces](https://dinnertonight.tamu.edu/thickening-your-sauces/) |
| `HS020` 到 `HS021` | [美国探索博物馆 · Science of Cooking 玉米淀粉专题](https://annex.exploratorium.edu/cooking/icooks/10-06-03.html) |
| `HS022` | [福克斯谷技术学院 · Stocking Up](https://news.fvtc.edu/news/story/stocking-up/) |
| `HS023` | [日本农林水产省 · 食育教材 白萝卜各部位](https://www.maff.go.jp/j/syokuiku/s_edufarm/kyouzai/pdf/sai_c_03.pdf#page=1) |
| `HS024` | [日本农林水产省 · 消费者通讯 胡萝卜的保存](https://www.maff.go.jp/j/heya/annai/tusin/attach/pdf/index-139.pdf#page=5) |
| `HS025` 到 `HS026` | [日本农林水产省 · 消费者通讯 茄籽变色与保存](https://www.maff.go.jp/j/heya/annai/tusin/attach/pdf/index-79.pdf#page=6) |
| `HS027` | [食农教育资讯整合平台 · 洋葱选购保存教材](https://fae.moa.gov.tw/files/topics/1155/A02_2.pdf#page=2) |
| `HS028` 到 `HS029` | [食农教育资讯整合平台 · 胡瓜选购保存教材](https://fae.moa.gov.tw/files/topics/1161/A02_2.pdf#page=2) |
| `HS030` | [食农教育资讯整合平台 · 竹笋选购教材](https://fae.moa.gov.tw/files/topics/3011/A02_2.pdf#page=2) |
| `HS031` 到 `HS032` | [食农教育资讯整合平台 · 南瓜挑选与保存教材](https://fae.moa.gov.tw/files/kids_edu_material/2100/A001_1.pdf#page=2) |
| `HS033` | [食农教育资讯整合平台 · 甘蓝的清洗与加工](https://fae.moa.gov.tw/map/food_item.php?id=81&type=AS07) |
| `HS034` 到 `HS037` | [济南高新区市场监管部 · 关于蘑菇的食品安全消费提示](https://innovation.jinan.gov.cn/col/col115562/art/2026/art_539311735e554692852d6e95fe771c00.html) |
| `HS038` | [广州市花都区市场监管局 · 食品安全温馨提示](https://www.huadu.gov.cn/zdlyxxgk/spypaq/aqxf/content/mpost_10694486.html) |
| `HS039` 到 `HS040` | [市场监管总局 · 关于芝麻油的消费提示](https://www.samr.gov.cn/zt/ndzt/2021n/splyyxkpzpzbpt/azspplhfcjpljqt/syy/art/2023/art_09e5fde1c57749fca53f2f367eb587bf.html) |
| `HS041` 到 `HS042` | [市场监管总局 · 关于自制和食用腊八蒜的消费提示](https://www.samr.gov.cn/zt/ndzt/2021n/splyyxkpzpzbpt/azspplhfcjpljqt/dwp/art/2021/art_9cb5735e4d234385bc5f0dd9350a6b2c.html) |
| `HS043` 到 `HS046` | [市场监管总局质量监督司 · 食品相关产品选购和使用提示 金属、橡胶、玻璃及洗涤剂](https://www.samr.gov.cn/zljds/xfzn/art/2023/art_a07d4830f9b14af7bff1835eaa5c02a6.html) |
| `HS047` 到 `HS050` | [市场监管总局质量监督司 · 食品相关产品选购和使用提示 塑料类](https://www.samr.gov.cn/zljds/xfzn/art/2023/art_cf41732ce0de46f7af4e5abe3b18a339.html) |
| `HS051` | [市场监管总局 · 春节期间餐饮具等产品消费提示](https://www.samr.gov.cn/xw/sj/art/2026/art_f621102bf5b14032aff1f8491237fdad.html) |
| `HS052` 到 `HS053` | [农业知识入口网 · 小麦用途](https://kmweb.moa.gov.tw/redirect_files.php?id=698628&theme=knowledgebase#page=1) |
| `HS054` 到 `HS055` | [伊利诺伊大学推广部 · 酵母面包的面团处理](https://extension.illinois.edu/blogs/simply-nutritious-quick-and-delicious/2023-09-29-no-knead-stress-when-making-yeast-bread) |
| `HS056` 到 `HS057` | [日本农林水产省 · 家庭油炸操作咨询](https://www.maff.go.jp/j/heya/sodan/1503/01.html) |
| `HS058` 到 `HS059` | [日本农林水产省 · 家庭制作炸薯条的提示](https://www.maff.go.jp/j/syouan/seisaku/acryl_amide/a_kiso/potato.html) |
| `HS060` 到 `HS063` | [日本农林水产省 · 家庭烹调减少丙烯酰胺的做法](https://www.maff.go.jp/j/syouan/seisaku/acryl_amide/a_syosai/teigen/syohisya/katei_chori.html) |
| `HS064` 到 `HS067` | [明尼苏达大学推广部 · Preserving food at home, Blanching vegetables](https://extension.umn.edu/food/preparing/cooking-at-home/food-preservation/blanching-vegetables) |
| `HS068` 到 `HS071` | [明尼苏达大学推广部 · Preserving food at home, Freezing](https://extension.umn.edu/food/preparing/cooking-at-home/food-preservation/freezing) |
| `HS072` 到 `HS075` | [美国 FoodSafety.gov · Back to School Meal Prep as Easy as 1, 2, 3, 4](https://www.foodsafety.gov/blog/back-school-meal-prep-easy-1-2-3-4) |
| `HS076` 到 `HS077` | [美国 FoodSafety.gov · Keep Food Cool for the Summer to Avoid Foodborne Illness](https://www.foodsafety.gov/blog/keep-food-cool-summer-avoid-foodborne-illness) |
| `HS078` 到 `HS081` | [美国 FDA · Handling Food Safely While Eating Outdoors](https://www.fda.gov/food/buy-store-serve-safe-food/handling-food-safely-while-eating-outdoors) |
| `HS082` 到 `HS083` | [美国 FoodSafety.gov · Warm Up with a Safely Slow-Cooked Meal](https://www.foodsafety.gov/blog/warm-safely-slow-cooked-meal) |
| `HS084` 到 `HS085` | [美国 FoodSafety.gov · Thanksgiving Leftovers for Safe Keeping, Weekend Grazing](https://www.foodsafety.gov/blog/thanksgiving-leftovers-safe-keeping-weekend-grazing) |
| `HS086`、`HS094` | [美国农业部 FSIS · The Big Thaw 安全解冻方法](https://www.govinfo.gov/content/pkg/GOVPUB-A110-PURL-gpo127393/pdf/GOVPUB-A110-PURL-gpo127393.pdf#page=1) |
| `HS087` | [美国 FDA · Refrigerator Thermometers, Cold Facts about Food Safety](https://www.fda.gov/food/buy-store-serve-safe-food/refrigerator-thermometers-cold-facts-about-food-safety) |
| `HS088` 到 `HS091` | [美国 FDA · Are You Storing Food Safely?](https://www.fda.gov/consumers/consumer-updates/are-you-storing-food-safely) |
| `HS092` 到 `HS093` | [美国 FDA · Power Outages, Key Tips for Consumers About Food Safety](https://www.fda.gov/food/food-safety-during-emergencies/power-outages-key-tips-consumers-about-food-safety) |
| `HS095` 到 `HS097` | [美国 FDA · Handling Flour Safely, What You Need to Know](https://www.fda.gov/food/buy-store-serve-safe-food/handling-flour-safely-what-you-need-know) |

### NU · 营养、餐食份量与研究结果

| 条目编号 | 机构、作者与资料 |
| --- | --- |
| `NU001` 到 `NU005` | [国家卫生健康委办公厅 · 成人肥胖食养指南（2024年版）](https://www.nhc.gov.cn/cms-search/downFiles/cbd48e38de3d4b8bb3e2093c9fbd43a5.pdf) |
| `NU006` 到 `NU011` | [国家卫生健康委 · 体重管理指导原则（2024年版）](https://www.nhc.gov.cn/wjw/ylyjs/202412/b3d40e0141834897808ce6c9dce76a60/files/1736390749000_59785.pdf) |
| `NU012` 到 `NU014` | [国家卫生健康委 · 居民体重管理核心知识（2024年版）释义](https://www.nhc.gov.cn/cms-search/downFiles/5e20de34c0fe45bb9fcac0636b21ad98.pdf) |
| `NU015` 到 `NU019` | [国家卫生健康委 · 中国公民健康素养——基本知识与技能释义](https://www.nhc.gov.cn/xcs/c100123/202404/c30d31cb877749ce94ce23d2c55ad973/files/1733220375762_77083.pdf) |
| `NU020` 到 `NU023` | 福建省卫生健康委员会、福建省教育厅 · 福建省中小学生营养食谱（试行） · 闽卫政法〔2025〕55号 · 索引号 FJ00123-0901-2025-00119 |
| `NU024` 到 `NU026` | 福建省卫生健康委员会、福建省教育厅 · 福建省中小学生营养食谱（试行）附件4《学生餐减油、减盐、减糖指南》 · 闽卫政法〔2025〕55号 附件 4 |
| `NU027` 到 `NU030` | [香港卫生署家庭健康服务 · 摄取足够钙质](https://www.fhs.gov.hk/sc_chi/health_info/woman/30120.html) |
| `NU031` 到 `NU035` | [香港卫生署家庭健康服务 · 选择素食 配搭得宜](https://www.fhs.gov.hk/sc_chi/health_info/woman/30123.html) |
| `NU036` 到 `NU040` | [香港卫生署家庭健康服务 · 成年女士健康饮食建议](https://www.fhs.gov.hk/sc_chi/health_info/woman/30053.html) |
| `NU041` 到 `NU043` | [香港卫生署家庭健康服务 · 幼童的饮食（二至五岁）](https://www.fhs.gov.hk/sc_chi/health_info/child/12185.html) |
| `NU044` 到 `NU046` | [香港卫生署家庭健康服务 · 孩子「偏食」怎么办？](https://www.fhs.gov.hk/sc_chi/health_info/child/20033.html) |
| `NU047` 到 `NU049` | [香港卫生署家庭健康服务 · 「控制胆固醇：吃出心脏健康」改善贴士提提你](https://www.fhs.gov.hk/sc_chi/health_info/woman/30105.html) |
| `NU050` | [香港卫生署家庭健康服务 · 增加饱足感的饮食方式](https://www.fhs.gov.hk/sc_chi/health_info/woman/30088.html) |
| `NU051` 到 `NU052` | [香港卫生署家庭健康服务 · 精挑细选补充铁质 齐来做个精明的有「营」食家](https://www.fhs.gov.hk/sc_chi/health_info/woman/30070.html) |
| `NU053` 到 `NU055` | [美国国立卫生研究院膳食补充剂办公室（NIH ODS） · Vitamin C · Consumer](https://ods.od.nih.gov/factsheets/VitaminC-consumer/) |
| `NU056` 到 `NU059` | [美国国立卫生研究院膳食补充剂办公室（NIH ODS） · Vitamin D · Consumer](https://ods.od.nih.gov/factsheets/VitaminD-Consumer/) |
| `NU060` 到 `NU061` | [美国国立卫生研究院膳食补充剂办公室（NIH ODS） · Iodine · Consumer](https://ods.od.nih.gov/factsheets/Iodine-Consumer/) |
| `NU062` 到 `NU063` | [美国国立卫生研究院膳食补充剂办公室（NIH ODS） · Vitamin A and Carotenoids · Consumer](https://ods.od.nih.gov/factsheets/VitaminA-Consumer/) |
| `NU064` 到 `NU067` | [美国国立卫生研究院膳食补充剂办公室（NIH ODS） · Probiotics · Consumer](https://ods.od.nih.gov/factsheets/probiotics-consumer/) |
| `NU068` | [T P Aird 等，DOI 10.1111/sms.13054 · PMID 29315892 · 空腹与吃过东西后进行耐力运动](https://pubmed.ncbi.nlm.nih.gov/29315892/) |
| `NU069` | [Brad Jon Schoenfeld 等，DOI 10.1186/s12970-014-0054-7 · PMID 25429252 · 空腹晨练与实际体脂变化](https://pubmed.ncbi.nlm.nih.gov/25429252/) |
| `NU070` | [Ahmad Binmahfoz 等，DOI 10.1136/bmjsem-2024-002363 · PMID 40909191 · 控制饮食时加力量训练能否保留瘦体重](https://pubmed.ncbi.nlm.nih.gov/40909191/) |
| `NU071` | [Alessio Bellini 等，DOI 10.1249/MSS.0000000000002607 · PMID 33481486 · 饭前与饭后快走对这一餐的影响](https://pubmed.ncbi.nlm.nih.gov/33481486/) |
| `NU072` | [Mubai Han 等，DOI 10.1016/j.puhe.2026.106449 · PMID 42594545 · 分段活动打断久坐与餐后反应](https://pubmed.ncbi.nlm.nih.gov/42594545/) |
| `NU073` | [Moritz Schumann 等，DOI 10.1007/s40279-021-01587-7 · PMID 34757594 · 跑步和力量训练放一起对增肌的影响](https://pubmed.ncbi.nlm.nih.gov/34757594/) |
| `NU074` | [James Steele 等，DOI 10.3390/sports9110155 · PMID 34822354 · 间歇训练和持续有氧的体脂效果](https://pubmed.ncbi.nlm.nih.gov/34822354/) |
| `NU075` | [Eric Robinson 等，DOI 10.3945/ajcn.113.081745 · PMID 24847856 · 吃慢一点对食量和饥饿感的不同影响](https://pubmed.ncbi.nlm.nih.gov/24847856/) |
| `NU076` | [Esra Tasali 等，DOI 10.1001/jamainternmed.2021.8098 · PMID 35129580 · 长期睡不够时延长睡眠与食量](https://pubmed.ncbi.nlm.nih.gov/35129580/) |
| `NU077` | [Nisa M Maruthur 等，DOI 10.7326/M23-3132 · PMID 38639542 · 热量相同时提前限时进食的体重效果](https://pubmed.ncbi.nlm.nih.gov/38639542/) |
| `NU078` | [R P Heaney 等，DOI 10.1093/ajcn/47.4.707 · PMID 3354496 · 菠菜中的钙为什么不能按牛奶等量估吸收](https://pubmed.ncbi.nlm.nih.gov/3354496/) |
| `NU079` | [R P Heaney 等，DOI 10.1093/ajcn/51.4.656 · PMID 2321572 · 不同绿叶菜的钙吸收差别](https://pubmed.ncbi.nlm.nih.gov/2321572/) |
| `NU080` | [Wendy S White 等，DOI 10.3945/ajcn.117.153635 · PMID 28814399 · 沙拉配油对类胡萝卜素吸收的影响](https://pubmed.ncbi.nlm.nih.gov/28814399/) |
