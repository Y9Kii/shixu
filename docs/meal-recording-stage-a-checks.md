# 三入口餐食记录阶段 A 验收

2026-11-20（Asia/Shanghai）。自动化门禁和桌面 Chrome 移动视口模拟已通过。目标 Android 手机 自带浏览器冷启动 **待用户确认**。

## 自动化门禁

| 命令 | 实测结果 |
| --- | --- |
| `npm.cmd test -- <六个定向文件>` | 6 个文件，66/66 |
| `npm.cmd test` | 52 个文件，1,255/1,255 |
| `npm.cmd run test:scripts` | 2 个文件，50/50 |
| `npm.cmd run eval:catalog` | 1 个文件，12/12 |
| `npm.cmd run test:server` | 5 个文件，63/63 |
| `npm.cmd run typecheck` | 退出码 0 |
| `npm.cmd run build` | Vite 8.3.5，2,016 个模块，退出码 0 |
| `git diff --check` | 退出码 0 |
| `npm.cmd run catalog:build`，随后对 `localFoodCatalog.generated.ts` 执行 `git diff --exit-code` | 均为 0，生成文件无内容差异 |

定向文件为 `recordingMode.test.ts`、`MealRecordingShell.test.tsx`、`BottomSheet.test.tsx`、`FoodResultView.test.tsx`、`recordingStageA.test.tsx` 和 `singleFoodMatchFlow.test.tsx`。Vite 报告打包压缩后有 chunk 超过 500 kB，主 JS 742.48 kB（gzip 165.25 kB），CSS 42.37 kB（gzip 8.75 kB）。

## 生产预览的移动视口模拟

Windows 桌面 Chrome 158.0.8127.36，Playwright 移动视口和触摸模拟，每组使用隔离浏览器上下文。200% 用根字号从 16px 调至 32px 模拟。每次均从“记一餐”进入，在取消时选择“放弃修改”。确认按钮通过位置及中心点命中检查验证，未点击保存。

| 输入 | 实测结果 |
| --- | --- |
| 苹果200g | 104 kcal |
| 猪里脊100g | 109–120 kcal。澄清小窗显示一个问题，选择“里脊（去除可分离脂肪）”后为 109 kcal |
| 苹果100ml | 显示“当前单位不能直接换算营养”，四项营养显示待补 |
| 未知食物100g | 保留“未知食物”名称，显示“暂时没有可核对的本地食材参考”，四项营养显示待补 |

下表以 CSS px 计。最后四列为从页面顶部到完整显示“确认记录”所需的最小纵向距离，按按钮底部文档坐标减视口高度计算，负值记为零，小数向上取整。每行覆盖上表全部输入，取澄清前的初始结果。200% 时浏览器为输入和整理操作产生的已有滚动计入了文档坐标。

| 视口 | 根字号 | 文档 scrollWidth | 整理后已有 scrollY | 苹果200g | 猪里脊100g | 苹果100ml | 未知食物100g |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 320×800 | 默认 | 320 | 0 | 0 | 0 | 0 | 0 |
| 360×720 | 默认 | 360 | 0 | 0 | 0 | 0 | 0 |
| 390×844 | 默认 | 390 | 0 | 0 | 0 | 0 | 0 |
| 320×800 | 200% | 320 | 231 | 726 | 1081 | 905 | 905 |
| 360×720 | 200% | 360 | 274 | 806 | 998 | 908 | 908 |
| 390×844 | 200% | 390 | 110 | 612 | 804 | 714 | 714 |

基线 360×720 的猪里脊结果中，确认按钮底部在 779.7px，调整后为 657.5px。三个默认视口均可直接看到日期、餐次、能量、蛋白质、脂肪、碳水、膳食纤维、“修改”、供能构成与食物依据的展开入口，以及同一表单内的“确认记录”。结果页未出现 AI、整道菜、包装或“更多记录方式”入口。

24 组均完成修改小窗打开与关闭，焦点回到“修改”。两项依据可展开和收起。200% 时对入口、修改小窗中的可见控件、取消与确认按钮逐个滚入视口并检查点击命中，无遮挡。三个视口下修改小窗内容宽与可视宽分别相等（318、358、388px）。200% 小窗可纵向滚动，可视高度分别为 654、588、690px，内容高度分别为 984、984、835px。

## 目标 Android 手机 冷启动

**待用户确认。** 手机连接运行预览的电脑所在 Wi-Fi，完全退出并重新打开自带浏览器，使用默认文字。每项只输入测试草稿，在结果页点击“取消”并选择“放弃修改”。

1. 输入“苹果200g”，核对 104 kcal。
2. 输入“猪里脊100g”，核对 109–120 kcal，再选择“里脊（去除可分离脂肪）”，核对 109 kcal。
3. 输入“苹果100ml”，核对单位不兼容提示，能量应显示待补原因，无 0 kcal。
4. 输入“未知食物100g”，核对名称保留、能量未知，无 0 kcal。
5. 默认文字下整理普通食物后，核对修改和确认是否直接可见。若需要滚动，请记录当时的可用视口高度和确认按钮完整露出所需的纵向距离（CSS px）。

## Stage 1 simulated browser

2026-11-21（Asia/Shanghai）。使用 Windows 桌面 Chrome 158.0.8127.36 和 Playwright 移动视口、触摸模拟检查最终 Stage 1 构建的本地 Vite 生产预览。每组使用隔离浏览器上下文与内存合成数据。三餐数据含两条已知热量和一条未知热量。视口、空与三餐状态、浅色与深色、默认与 200% 文字共 24 组。200% 以根字号从 16px 调至 32px 模拟。

| 视口宽 × 高 | 根字号 | 空状态文档高度 / 最大滚动 | 三餐文档高度 / 最大滚动 | 三餐末行最少滚动 | 全部记录入口最少滚动（空 / 三餐） |
| --- | --- | ---: | ---: | ---: | ---: |
| 320 × 640 | 16px | 671 / 31 | 852 / 212 | 135 | 7 / 189 |
| 360 × 720 | 16px | 720 / 0 | 806 / 86 | 9 | 0 / 63 |
| 390 × 844 | 16px | 844 / 0 | 844 / 0 | 0 | 0 / 0 |
| 320 × 640 | 32px | 1465 / 825 | 2183 / 1543 | 1412 | 777 / 1496 |
| 360 × 720 | 32px | 1424 / 704 | 1890 / 1170 | 1039 | 656 / 1123 |
| 390 × 844 | 32px | 1339 / 495 | 1805 / 961 | 830 | 447 / 913 |

尺寸和滚动距离均为 CSS px，浅色与深色数据相同。最大滚动取滚动到底时的 `scrollY`。最少滚动以控件底部完全移到导航上缘之上为准，差值向上取整。全部空状态与三餐状态的文档宽度均等于视口宽度。

- 底栏固定在视口底部，三个入口“饮食”“训练”“我的”均可命中。各尺寸滚动到底时，末餐与“查看全部记录”都完整露出。390×844 默认字号下，日期、今日摄入、“记一餐”、三条紧凑记录、“查看全部记录”与底栏均在首屏，`scrollY` 为 0。第三条记录底部为 664.47px，底栏上缘为 780px。
- 200% 时，三种视口均可纵向滚动。检查了首页日期、设置营养参考、记一餐、每条记录的详情和更多操作、查看全部记录、历史页操作以及弹层内的可见可用控件。逐一滚入视口后，中心点均可命中。展开日期日历后的弹层可视高度分别为 523、588、690px，内容高度均为 837px。
- 三餐的 12 组完整走查覆盖首页日期切换、“今日摄入”与“当日摄入”、未知热量和已知部分合计。通过“查看全部记录”打开 `#meals` 时“饮食”仍选中，“返回饮食”回到 `#today`。
- 历史页日期、记录详情与更多操作使用主题底部弹层，删除确认使用主题对话框。两种主题均核对弹层背景、可点击控件和横向尺寸。打开详情后展开原文，关闭后焦点回到该记录。取消删除后原记录保留、焦点回到更多操作。确认删除移除一条合成记录并显示更新提示。

### Stage 1 自动化门禁

| 命令 | 实测结果 |
| --- | --- |
| `npm.cmd test -- src/shared/OverlaySurface.test.tsx src/shared/DateField.test.tsx src/app/AppShell.test.tsx src/features/nutrition/components/DailyOverview.test.tsx src/features/nutrition/components/MealList.test.tsx src/features/nutrition/dietHomeStage.test.tsx` | 退出码 0，6 个文件，25/25 |
| `npm.cmd test` | 退出码 0，60 个文件，1,290/1,290 |
| `npm.cmd run typecheck` | 退出码 0 |
| `npm.cmd run build` | 退出码 0，Vite 8.3.5，2,025 个模块。主 JS 747.56 kB（gzip 167.04 kB），CSS 46.83 kB（gzip 9.50 kB） |
| `git diff --check` | 退出码 0 |

```text
[plugin builtin:vite-reporter]
(!) Some chunks are larger than 500 kB after minification. Consider:
- Using dynamic import() to code-split the application
- Use build.rolldownOptions.output.codeSplitting to improve chunking: https://rolldown.rs/reference/OutputOptions.codeSplitting
- Adjust chunk size limit for this warning via build.chunkSizeWarningLimit.
```

本节为桌面浏览器生产预览模拟。目标 Android 手机 实机结果待确认，记录导航与插画分别留待 Stage 2 和 Stage 3。
