# 最终页面与状态覆盖表

2026-12-03。覆盖正常产品四个hash与内部编辑/弹层状态；不把不存在的业务记作完成。源码证据、前批证据、最终自动门禁与本轮桌面浏览器运行分别说明。第三批静态审计原件保留，本表同步本轮补根结果。

正式入口src/main.tsx默认converged首页/editorial核心；FitnessApp自身默认legacy保留兼容调用。编辑/详情是内部状态，不支持刷新恢复未保存草稿；保存后的待补记录支持重进。

## 真实页面 / 路由 / 状态覆盖表

以下源码相对仓库根。测试位置为现有代码证据；“前批实测”来源为设计决策及 `.qa/batch3-20261203` 原件，不冒称本轮重测。

| 真实入口与状态 | 分类 | 实际组件/设计根与行为 | 现有证据与边界 |
| --- | --- | --- | --- |
| `/`、`#today` 空记录 | 已迁移、已冻结 | `DietHome.tsx`，`.sx-journal-final[data-state=empty]`；首餐、参考入口；不是营养全未知 | `RepresentativePreview.test.tsx`；首页前后图一致的前批证据；空态无“查看全部记录”按钮，`#meals`仍能直接进入 |
| 首页有餐食、能量与四宏量均未知 | 已迁移、已冻结 | 同组件 unknown；“餐食已记下，营养还待补”；不填0、不显示完整总数 | `RepresentativePreview.test.tsx`；`DietHome.tsx` |
| 首页部分已知 / 完整 | 已迁移、已冻结 | partial/complete；能量与宏量逐项判断，含估算、目标进度区分已知口径；“完整”只指能量与四宏量，不声称全部微量营养完整 | `EditorialDietHome.test.tsx`；`coreKeys`源码；前批四态及数值证据 |
| 首页四宏量覆盖一致 / 不一致 | 已迁移、已冻结 | `homeCoverage.ts:18-49`：按记录/食材路径证明集合一致才合并；同缺餐数量不够；父覆盖或无法证明则各自显示 | `DietHome.tsx`；`EditorialDietHome.test.tsx`；不能仅凭“都是部分”合并 |
| 首页目标空白/已有、过去日期、极长数字、汇总异常 | 已迁移、已冻结；部分未验证 | 日期与参考入口；完整值展开；长数字滚动与键盘聚焦；`summary===undefined`保留记录并提示编辑 | `dietHomeMigration.test.tsx`；`DietHome.tsx`；溢出异常只有源码及领域保护，不宣称人工触发 |
| `#meals` 有/无记录，所选日期切换 | 已迁移 | `HistoryView` `.history-journal`；大号年月日触发同一 DateField；单日汇总/列表，非跨期检索；非今天才显示今天 | `batch3Migration.test.tsx`；`reuseFlow.test.tsx`；前批history-date/末端/桌面截图 |
| 首页/历史→日期弹层→快速日期/月历/键盘选择/取消 | 已迁移、共享行为保留 | `FitnessApp.tsx` + `shared/DateField`；选择后更新所选日期；取消不改日期 | `DateField.test.tsx`；第三批大日期焦点证据 |
| 首页/历史→点击餐食→详情→关闭 | 已迁移 | `MealList.tsx` → `MealDetailSheet` `.core-overlay.meal-detail-editorial`；未知/已知/部分、真实份量与四宏量；关闭只读，不保存 | `coreMigration.test.tsx`；`batch3Migration.test.tsx`；前批320暗色200%三四位数及极长键盘滚动原件 |
| 详情→原文与营养依据、菜原料来源 | 已迁移；旧数据兼容 | `MealRecordDetails.tsx` + `LoggedRecipeDetails`；原始精度、来源URL/版本/ID、份额；没原文的普通食物仍可查看依据 | `coreMigration.test.tsx`；原值显示用String而非截短存储；外部来源页面可达性本轮未验证 |
| 餐食→更多→编辑/再记一次/存为常吃/删除 | 已迁移 | `MealActionSheet.tsx` `.core-overlay`；先关闭当前面板，再交接下一层焦点 | `MealList.test.tsx`；`reuseFlow.test.tsx`；前批有真实合成记录操作证据 |
| 更多→删除确认→取消/成功/错误/忙碌 | 已迁移、共享行为保留；错误视觉未验证 | `FitnessApp.tsx` + `ConfirmDialog`；带revision删除，成功后更新当日汇总；失败留确认层和错误；忙碌不可重复提交 | `flow.test.tsx`；`OverlaySurface.test.tsx`；前批取消/确认记录；删除写入失败组合的本轮浏览器证据缺失 |
| 记一餐→这餐怎么记（三方式） | 已迁移 | `RecordingModePicker` `.recording-mode-picker` 已由 `coreEditorial.css:2,91` 命中；共享选择，不新增hash | `recordingStageA.test.tsx`；不是遗漏设计根 |
| 记餐→整道菜→两种方式选择 | 已迁移（本轮补根） | MealRecordingShell传editorial/compact，DishPathPicker复用已有路径、切换确认；无新业务 | 390截图及320/200%布局核对、两路径进入/返回；初始静态缺口已处理，不重画V5.1本体 |
| 食物与份量→原话输入→整理→单项结果/多项核对 | 已迁移 | `FoodMealEditor.tsx` `.food-editor-journal`/`.nutrition-editor-journal`；空输入先整理再保存；未知整理后仍可保存；结果按实际算值 | `batch3Migration.test.tsx`；`foodFlow.test.tsx`；前批单项首屏/12项未知/末端/连续录像 |
| 单项结果→修改食物/澄清/来源/做法/单位picker | 已迁移、共享行为保留 | `FoodEditSheet`、`FoodClarificationSheet`、`SelectField`；完成修改只改草稿，返回后原保存事务；稍后再说保留未知 | `coreMigration.test.tsx`、`singleFoodMatchFlow.test.tsx`、`SelectField.test.tsx`；编辑根在背景，Portal重挂到app-frame，不要求每个弹层重复根 |
| 未识别/归属待定/重复整理/原话已变 | 已迁移；异常视觉未验证 | `FoodMealEditor` 的 replace/stale/attribution 等确认；明确替换当前草稿，不静默覆盖；非法数字定位字段 | `foodFlow.test.tsx`、`recordingStageA.test.tsx`；未逐一人工走过所有弹层叠加 |
| 待补保存→刷新→重进编辑→补全→同ID更新 | 已迁移、已冻结部分路径 | `FitnessApp`仓储更新；所有待补原料保存，不丢未知；`FoodMealEditor`恢复rows；V5.1 `dishReviewState`仅按有依据原料计算 | `dietHomeMigration.test.tsx`、`dishCookbookAppFlow.test.tsx`、`v5Scenarios.test.tsx`；前批普通食物/旧菜刷新证据；本轮不读取真实数据 |
| 整道菜→按菜名估算→菌菇输入/AI拆分→原料核对 | **已冻结 V5.1** | `DishCompose`、`RecipeEditor review`、`CookbookNutrition`；明确排除 editorial/compact，保留橙注、本人份额、局部过渡；不是迁移遗漏 | `v5Scenarios.test.tsx`、`dishCookbookAppFlow`；`frozen-verification.json`首页/待补相同；输入原图有光标差异，补同焦点图与参数相同 |
| AI未配置/加载/取消/超时/失败/过期返回/采用替换 | 已冻结/遗留兼容；真实服务本轮未验证 | `DishSuggestion.tsx`；abort/generation/context校验，失败可手动继续；不把AI营养写入新数据 | `dishSuggestionEntry.test.tsx`；这些为模拟调用，不是本轮真实模型或网络可靠性验收 |
| 整道菜→按食物详细计算 / 历史菜编辑 | 已迁移；V5.1 review除外 | `RecipeEditor !review` 位于 `.nutrition-editor-journal`；配料、来源、手动标注、原始量与本人比例独立；不是删除旧实现的理由 | `batch3Migration.test.tsx`、`recipeEntry`、`personalDishPortion`；前批旧菜半份同ID120.36与当日282.8实测记录 |
| 包装食品→手填→多项→保存→重进 | 已迁移 | `PackageFoodEditor`在紧凑祖先；原始基准/单位、实际食用、结果分组；未知基准可待补；0/μg/原精度保留 | `batch3Migration.test.tsx`、`packageFood.test.tsx`、`recordingStageA.test.tsx`；前批59.1234567×250g重进证据 |
| 食物/配料→手动营养标注、整餐覆盖 | 已迁移；专业输入保留 | `ItemAnnotations/FactsFields/NutrientFields`；原始kJ/kcal/g/mg/μg、来源/修改史、未知与0；不改变换算优先级 | `coreMigration.test.tsx`；`foodFlow.test.tsx`、`batch3Migration.test.tsx`；前批手动营养与微克截图 |
| 旧纯整餐（items未定义）→编辑 | 已迁移、遗留兼容 | `FitnessApp.tsx`选择 `MealEditor`，`.nutrition-editor-journal`；同ID更新；非新建主路径 | `batch3Migration.test.tsx`、`flow.test.tsx`；前批纯整餐精度、零/未知重进证据 |
| 混合历史记录（菜/包装/食物）→编辑 | 已迁移、遗留兼容；主要自动覆盖 | `recordingMode.ts:7-17`返回legacy；`preserveOriginal/buildRow`保护未改快照；显示“包含多种录入方式” | `recordingMode.test.ts`、`recordingStageA.test.tsx`、`foodFlow.test.tsx`；本轮没有人工逐形状矩阵 |
| 存为常吃→命名→取消/保存/失败重试 | 关联继承、旧专用样式保留 | `PersonalFoodPicker.tsx` `SavePersonalFood`；BottomSheet无core-overlay但背景首页/历史根仍在；明确保存整餐快照，同名分别保留；输入错误原位 | `reuseFlow.test.tsx`；不可因它未有独立设计根断言遗漏，需看背景继承；缺本轮窄屏命名错误截图 |
| 新记餐→从常吃选择→空/加载/错误重试/采用/删除确认 | 已迁移、遗留兼容；异常视觉未验证 | `PersonalFoodPicker.tsx`；选择不保存；非空草稿采用前确认；模板删除不删历史；编辑已有记录不提供采用入口 | `batch3Migration.test.tsx`、`reuseFlow.test.tsx`；V5.1内保留共享legacy文案与外观是冻结边界 |
| 更多→再记一次→草稿→保存 | 已迁移、遗留兼容 | `FitnessApp.tsx`、`copyMealForDate`，日期为今天、新ID；旧AI营养兼容字段不得变成新候选 | `reuseFlow.test.tsx`；修改新记录不改历史/常吃 |
| `#settings` 个人资料/特殊情况/参考预览/采用 | 已迁移 | `.settings-editorial`、`ProfileForm/ReferenceDisplay`；普通人条件判断、未知/特殊人群不自动套算法；预览与采用分开 | `settingsEditorial.test.tsx`、`profileConditionsFlow`、`personalReference.test.tsx`；前批预览采用/长页末端证据 |
| 设置→手动目标→非法/清空/失败/保存/生效日期 | 已迁移 | `TargetFields`、`SettingsView`；草稿保护、手动优先、保存资料不静默覆盖目标；生效日与来源保留 | `settingsEditorial.test.tsx`、`flow.test.tsx`；前批2000.75保存刷新、非法值证据 |
| 设置→外观浅色/深色/跟随系统→刷新 | 已迁移、共享行为保留 | `AppShell.tsx`；独立 `shixu.theme.v1`，写失败仍本次可用；自动依赖系统media | `foodFlow.test.tsx`；前批深色刷新证据；真实OS动态切换/跨系统字体本轮未验证 |
| 页面初始加载/读取失败→重新读取 | 已迁移（本轮补主题根）、异常实测 | core-status只继承原主题与标题字体，原加载/alert/重试逻辑保持 | 本轮隔离合成数据读取错误→恢复→重新读取连续运行；瞬时加载本身主要自动/源码覆盖，未冒称手机实测 |
| 脏草稿返回/换模块/hash返回→继续编辑/放弃 | 已迁移、共享行为保留；组合未验证 | `FitnessApp.tsx`；busy拒绝导航、脏状态恢复hash并确认；纯关闭无保存副作用 | `flow.test.tsx`、`recordingStageA.test.tsx`、`OverlaySurface.test.tsx`；没有beforeunload/刷新恢复草稿承诺 |
| #training 训练占位 | 保留占位、主题继承；未来业务未实现 | 原真实说明/后续功能不变，仅接core-status主题/标题字体，没有接实验训练适配器 | 原导航与自动覆盖；不宣称已实现训练B业务、记录、计划或计时 |
| `design-system.html#density` / `representatives.html` A/B/B+、训练探索 | 实验入口 | `src/design-system`；组件密度/代表性页面合成内存、网络阻断，不在正常导航；不能拿它们替代产品页验收 | `RepresentativePreview.test.tsx`；README/设计入口边界；本轮不打开、不改写演示 |
| 统计、趋势、独立日总结、训练组/计时/计划、撤销、账户/云同步、导出恢复、OCR/照片 | **未实现** | 页面档案、README及训练说明保留未来边界；hash不含对应页面；设置也没有伪操作入口 | 不是遗漏设计根，不加入迁移完成率，不自动新增 |


## 本轮新增实际运行证据

普通燕麦40g→修改60g→保存243.6及来源；V5.1三原料120/80/8待补保存、刷新、重进详细编辑选择参考、更新240.72；历史日期/详情/来源/旧菜明确一半120.36与同一记录revision更新；删除取消、确认、刷新；常吃快照采用创建不同ID的新记录；包装59.1234567每100g×250g、0蛋白质、25.1234567μg保存与重进；资料30/175/65、预览并采用，非法目标-2与2000.75保存，跟随系统持久化。均为隔离合成数据，非营养建议或用户真实记录。

读取错误与恢复由QA控制页仅在已标记的验收Origin制造；写入失败由QA配置对一次原生Storage.setItem抛错，真实产品异常处理/重试仍运行。自动用例另通过内存适配器注入同路径错误，两种证据不混称。只读关闭不提交；删除失败保留确认与记录。故障注入不进入src或正式构建。

最终布局矩阵覆盖320/360/390/430、桌面1280、浅暗、200%、四种首页与覆盖不同、长中文/长名单、普通三四位与极长值、详情/录入/兼容编辑/设置/方式页。记录字符行数、单位和局部滚动边界、动作可达与焦点归还，不仅检查文档宽度。样本数量和最终测试结果见当次验收记录，不把这张覆盖表当永久保证。

## 继续未验证

真实手机键盘、系统字号/跨系统中文字体、读屏、全控件对比度/触控和低性能trace未完整覆盖；真实模型及远端服务可靠性不在本轮。系统跟随模式已测选择与刷新，未实测所有OS切换。混合旧记录/常吃异常的完整组合矩阵主要自动/源码证据；新真实业务应按风险补测。用户跳过项不重新索取，不宣布认证/正式发布通过。

## 最终证据修订

外部设计9.0通过，限定QA补证完成并结项。旧56例全部390×844，撤回其多宽度验收效力；新56例真实覆盖320/360/390/430/1280，17条独立日期证据保留。保存失败原录像保留修复前文案，最终单前缀另有截图。详见[补正与结项记录](decisions/2026-12-03-响应式证据补正与结项.md)，本表的浏览器覆盖以该新矩阵为准，仍不代表真机或正式发布通过。
