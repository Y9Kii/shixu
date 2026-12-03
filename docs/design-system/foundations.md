# 视觉基础

参数来源：1.0.0 中 tokens.css、app.css、dishCookbook.css 的最终生效规则。概念示例色不覆盖已成立参数。新主题显式 data-design="editorial"，历史 :has(.cookbook-dish) 保持兼容；普通页面暂保留原主题。

## 颜色与语义

统一来源 src/design-system/foundations.css：基础值 --sx-palette-* → --sx-* 语义 → --c-* 兼容与组件局部参数。禁止模块自行发明主题。未经迁移的常规主题仍以 tokens.css 为兼容快照。

| 语义 | 浅色 | 暗色 | 用途 |
| --- | --- | --- | --- |
| background | #f8f4e9 | #202922 | 页面 |
| surface | #fffaf0 | #263329 | 必要浮层/输入背景 |
| surface-soft | #f0e9da | #303a2e | 弱分组 |
| text-primary | #193327 | #f2eee0 | 正文 |
| text-secondary | #566457 | #c2ccbd | 辅助信息、单位 |
| border-subtle | #cfcdbd | #465548 | 分隔而非文字 |
| brand-primary / focus | #21553e | #b6d9bf | 操作、焦点 |
| warning | #984629 | #f1ac86 | 缺项/待处理边注 |

兼容继承：text-muted #748078/#a0afa5，error #a33c30/#f0ada0，error-soft #fcf0eb/#392a25，on-brand #fff/#213b2a。它们来自既有全局主题，非重新声称由 V5.1 独立设计。弱文字不得承担必要说明而不验对比度。

brand-secondary、border-strong 可由既有 secondary/focus 语义派生，避免无用新色。disabled 使用既有禁用交互与状态，不仅降低透明度；success 采用明确成功文案而非新增成功绿；chart-series、训练辅助色仍无已验证方案，未投入使用。

暗色显式与跟随系统走同一语义映射，非反色。已知缺项与输入错误可同属暖色家族，但必须通过位置、文案、aria-invalid 区分。hover/focus 不把正常食材染成缺项。

## 字体、数字与单位

- Body/Label/Caption：Geist Variable、PingFang SC、Microsoft YaHei UI、system-ui；数字常用 Geist tabular-nums。
- Display：Songti SC、Noto Serif CJK SC、SimSun、宋体、serif。系统回退，尚未捆绑中文字体；跨平台字形差异列入验收。
- Heading/Section：根据任务采用衬线或无衬线；不将所有正文和高频操作宋体化。
- V5.1 标题 clamp(40px,29px + 5.4vw,52px)，行高1.08；重量64px/1.15，最小84px输入高；完整热量 clamp(64px,18vw,78px)/1.2，400字重。
- 这些是成熟组件参数，不是全站所有数字的统一字号。普通营养素以正文数字/小单位形成层级。
- 单位靠近数值，基线对齐；等宽数字减少更新抖动，长小数和四位数允许结构重排。只格式化展示，不改变保存精度、不将未知格式化为0。
- 不随意省略有意义的小数；部分/范围/估算同时保留可见说明。核心大数字只服务当前主要任务。

## 间距、边界与布局

复用8/12px组内、20/24/28px组间、32/36px主要功能区节奏，作为基础尺度而非强制等距。V5.1页边 clamp(16px,6vw - 3px,20px)，输入宽最大19rem，compose最大30rem。按真实内容允许有据偏离。

按钮圆角约.55rem；选择器12px；菜单18px；移动选择面板22px；浮层按其现有层级。没有“所有容器必须同圆角”规则。优先间距分组，细线只表达必要关系。

框架现有断点767/1199px，选择器600，营养网格480，cookbook350。新设计按内容决定换行，不仅按设备名。最窄320、200%字号和长文本时改纵向结构，不能整体缩字。大屏应改变信息组织而非放大手机。

## 交互、图标与动效

- 操作目标项目标准44×44 CSS px；可见标签之外的真实hit area同样要测。
- focus-visible2px高对比轮廓，保留组件2/3/4px偏移；hover仅辅助，选中与错误有独立语义。
- 图标沿用 Lucide，常用20px/stroke1.6，菜品箭头1.5；纯装饰aria-hidden，单独图标按钮有中文名称。
- 控件反馈约150ms；状态/重排初始180–260ms，成熟菜品FLIP220ms。只在信息变化有意义时使用opacity/transform，不加永久循环。
- 更新顺序：确认选择 → 计算成功 → 更新状态与缺项 → 布局连续变化 → 实际结果与主动作。不要制造假中间值、延迟错误或提前显示保存成功。
- prefers-reduced-motion 下移除空间/数值过渡，结果立即成立。真机减少动态偏好仍未验证，不用CSS代码存在代替实测。

## 第二轮首页的局部数字例外

饮食B/B+的核心热量使用Georgia、Times New Roman、既有display回退栈，比例衬线数字、-0.025em字距、1.08行高。它是改善小数与单位关系的局部光学选择，不修改中文标题或V5.1重量/核对数字，不增加字体资源。

小屏先释放完整横向数字区、把单位与说明另行、营养列重排。320px且根字号32px时，三位核心数值96px，四位局部80px；正文仍32px。极长数值有明确横向浏览提示、键盘焦点与原值展开，不以nowrap掩盖裁切。详见[第二轮决策与实际字符验证](decisions/2026-12-01-第二轮验收与页面状态.md)。

## 信息密度

组距/段距依任务选择spacious24/32、standard16/24、compact8/16px，见[密度规范](information-density.md)。改变分组和构图，不改变正文、数据语义或44px目标；成熟V5.1参数优先。
