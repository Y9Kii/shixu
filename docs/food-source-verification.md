# 食材参考数据核验

## 2026-10-29 原料扩展

读取 [USDA 官方下载入口](https://fdc.nal.usda.gov/download-datasets/) 所列 [SR Legacy April 2018 CSV归档](https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_sr_legacy_food_csv_2018-04.zip) 的 food.csv、nutrient.csv、food_nutrient.csv，按FDC ID关联能量KCAL、蛋白质、总脂肪、碳水及膳食纤维。不是从模型记忆取得。归档SHA256：`B80817294B8850530AAEDF2E515C02593B1824F763A0FF356E5C2081643E6FD0`。本地核验文件 `.qa/research/recognition-reuse-foods.json` 与提取脚本 `.qa/extract-reuse-food-research.py` 不随网站发布。旧详情链接在本轮读取返回404，新增记录指向可核实的官方下载入口。

| FDC ID | 原文描述（每100g生可食部） | kcal | 蛋白质g | 脂肪g | 碳水g | 纤维g |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 168249 | Pork, fresh, loin, tenderloin, separable lean only, raw | 109 | 20.95 | 2.17 | 0 | 0 |
| 168312 | Pork, fresh, loin, tenderloin, separable lean and fat, raw | 120 | 20.65 | 3.53 | 0 | 0 |
| 170427 | Peppers, sweet, green, raw | 20 | 0.86 | 0.17 | 4.64 | 1.7 |
| 170497 | Peppers, hot chili, green, raw | 40 | 2 | 0.2 | 9.46 | 1.5 |

只新增不可变ID，原八项ID/数值/含义不变。泛称肉、未说明脂肪条件的里脊、熟肉、笼统辣椒都不能直接确认为上述精确生原料。AI给出的具体原料仍是候选假设，采用前显示待本人核对，采用后保留初始模型假设。无量纲映射时不换算mL或个数。核算向量：100g去脂生里脊+200g青甜椒=149kcal、蛋白质22.67g；这只是原料情景，未声明是250g熟菜的实测成分。

## 2026-10-28 原有核验

核验日期：2026-10-28。直接读取USDA FoodData Central官方API的SR Legacy条目（2018最终版），不是从模型记忆生成。每100g可食部；单位能量kcal，其他g。数据允许按官方CC0条件使用。原API响应仅保存在忽略的`.qa/usda-<id>.json`作本地核查。

| FDC ID | 原文描述 | 能量 | 蛋白质 | 脂肪 | 碳水 | 纤维 |
| --- | --- | --- | --- | --- | --- | --- |
| 170457 | Tomatoes, red, ripe, raw, year round average | 18 | 0.88 | 0.2 | 3.89 | 1.2 |
| 171287 | Egg, whole, raw, fresh | 143 | 12.56 | 9.51 | 0.72 | 0 |
| 171413 | Oil, olive, salad or cooking | 884 | 0 | 100 | 0 | 0 |
| 171411 | Oil, soybean, salad or cooking | 884 | 0 | 100 | 0 | 0 |
| 174205 | Crustaceans, crab, blue, cooked, moist heat | 83 | 17.88 | 0.74 | 0 | 0 |

来源页面：

- [番茄170457](https://fdc.nal.usda.gov/food-details/170457/nutrients)
- [生全蛋171287](https://fdc.nal.usda.gov/food-details/171287/nutrients)
- [橄榄油171413](https://fdc.nal.usda.gov/food-details/171413/nutrients)
- [大豆油171411](https://fdc.nal.usda.gov/food-details/171411/nutrients)
- [熟蓝蟹肉174205](https://fdc.nal.usda.gov/food-details/174205/nutrients)
- [数据使用与接口说明](https://fdc.nal.usda.gov/api-guide/)

匹配约束：原料生重不能冒充熟菜成品重；橄榄油不能自动冒充所有食用油；蟹肉要匹配蟹种与可食部，不能套带壳重量。没有适用做法的精确数据时保留未知/展示近似候选供主动选用。原有3条已保存数据与ID不改变。
