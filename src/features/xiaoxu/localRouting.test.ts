import { afterEach, expect, it, vi } from "vitest";
import { inputWithFacts } from "../../test/fixtures";
import { normalizeIntake } from "../nutrition/domain/normalizeIntake";
import type { MealRecord, MealType } from "../nutrition/domain/types";
import { askXiaoxu } from "./ask";
import { resolveRange } from "./recordRange";
import type { AskOptions } from "./types";

const today = "2028-03-01";
const selectedDate = "2028-02-20";
const yesterday = "2028-02-29";
function meal(date: string, mealType: MealType, energy: number, protein?: number): MealRecord {
  const facts = protein === undefined ? { energy } : { energy, protein };
  const name = "合成餐" + energy;
  const input = { ...inputWithFacts(facts), date, mealType, name };
  return { id: name, revision: 1, input, consumed: normalizeIntake(input), createdAt: "", updatedAt: "" };
}
const records = [
  meal(today, "breakfast", 84, 0), meal(today, "lunch", 92, 9), meal(today, "lunch", 11, 6),
  meal(yesterday, "breakfast", 47, 7), meal(yesterday, "lunch", 159), meal("2028-02-23", "lunch", 50, 20),
  meal(selectedDate, "dinner", 230, 15),
];
const context = { today, selectedDate, records, settings: { dailyEnergyTarget: null } };
const ask = (question: string, options?: AskOptions) =>
  askXiaoxu(question, new AbortController().signal, context, options);
const modes = [undefined, { mode: "library" }, { mode: "cloud" }] as const;
function mockSearch() {
  const search = vi.fn(async (_url: string, _init: RequestInit) =>
    Response.json({ kind: "unknown", text: "合成回复", sources: [] }));
  vi.stubGlobal("fetch", search);
  return search;
}
afterEach(() => vi.unstubAllGlobals());

it.each(["本人目前68.5公斤，怎么安排饮食", "心率实测77，要补水吗", "我得了某某，饮食有什么要求", "昨晚合成餐，搭配合理吗", "今早合成豆浆，怎么记"])(
  "不传个人量值、个人病情或简写餐记 %s", async question => {
    const search = mockSearch();
    for (const mode of modes) await ask(question, mode);
    expect(search).not.toHaveBeenCalled();
  },
);

it.each([
  ["最近三天午餐的热量日均多少？", ["2028-02-28 至 2028-03-01", "已记录 2 天，未记录 1 天", "日均 131 千卡"]],
  ["这周午餐的蛋白质", ["2028-02-28 至 2028-03-01", "已知累计 15 克", "1 天数据不全", "日均 15 克（1 天）"]],
  ["这一天的晚餐有什么记录？", ["2028-02-20 晚餐", "合成餐230"]],
  ["上周一共吃了多少热量？", ["2028-02-21 至 2028-02-27", "已知累计 50 千卡"]],
  ["上周热量多少？", ["2028-02-21 至 2028-02-27", "已知累计 50 千卡"]],
  ["从2028/2/23到昨天午饭吃了什么？", ["2028-02-23 至 2028-02-29", "合成餐50", "合成餐159"]],
  ["上周三的午饭有什么记录？", ["2028-02-23 午餐", "合成餐50"]],
  ["请帮忙查一下选中的日期的晚饭", ["2028-02-20 晚餐", "合成餐230"]],
  ["今天和昨天的热量差多少？", ["2028-03-01 187 千卡", "2028-02-29 206 千卡", "相差 19 千卡"]],
  ["今天一共记了几餐？", ["共 3 条记录", "覆盖 2 个餐次"]],
  ["今天的总热量有几大卡？", ["热量 187 千卡"]],
  ["最近一次记合成餐230是哪天？", ["2028-02-20", "晚餐", "没有具体用餐时刻"]],
  ["昨天的午餐跟今天的午餐比，哪次热量高？", ["午餐 159 千卡", "午餐 103 千卡", "相差 56 千卡"]],
  ["今天早餐和午餐哪个蛋白质更多？", ["早餐 0 克", "午餐 15 克", "相差 15 克"]],
  ["按我今天的记录哪一餐热量最高？", ["午餐 103 千卡", "午餐最高"]],
  ["最近7天哪天的热量最低？", ["2028-03-01最低"]],
  ["上周和本周午餐的蛋白质日均相差多少？", ["完整记录日均", "相差 5 克"]],
] as const)("合成记录按指定日期和餐次计算，不跨范围取值 %s", async (q, expected) => {
  const search = mockSearch();
  const before = structuredClone(records);
  for (const options of modes) {
    const reply = await ask(q, options);
    expect(reply.kind, reply.text).toBe("answer");
    for (const part of expected) expect(reply.text).toContain(part);
    expect(reply.sources[0].title).toBe("本机饮食记录");
  }
  expect(records).toEqual(before);
  expect(search).not.toHaveBeenCalled();
});

it("日期、餐次和指标可单独替换，不将上一轮传到服务端", async () => {
  const search = mockSearch();
  const options = { mode: "cloud" as const, previous: "今天午饭热量多少？" };
  expect((await ask("那早饭呢？", options)).text).toContain("热量 84 千卡");
  expect((await ask("那上周三呢？", options)).text).toContain("热量 50 千卡");
  expect((await ask("蛋白质呢？", options)).text).toContain("蛋白质 15 克");
  expect(search).not.toHaveBeenCalled();
});

it("比较不拿缺项或缺餐当零，不虚构日均和差值", async () => {
  const search = mockSearch();
  for (const q of ["今天和昨天的蛋白质差多少？", "今天午餐和晚餐热量相差多少？"]) {
    const reply = await ask(q, { mode: "cloud" });
    expect(reply.kind).toBe("clarify");
    expect(reply.text).toContain("不能判断高低或差值");
    expect(reply.text).not.toMatch(/相差|最高|最低/);
  }
  expect(search).not.toHaveBeenCalled();
});

it("按完整名称回查同日的多餐，不按录入时间或模糊匹配猜最后一顿", async () => {
  const search = mockSearch();
  const entries = [
    meal(today, "breakfast", 84), meal(today, "lunch", 84), meal(yesterday, "dinner", 84),
    meal("2028-03-02", "snack", 84),
  ];
  const send = (q: string) => askXiaoxu(q, new AbortController().signal,
    { ...context, records: entries }, { mode: "cloud" });
  const result = await send("我上次吃合成餐84是什么时候？");
  expect(result.text).toContain(today);
  expect(result.text).toContain("早餐、午餐");
  expect(result.text).not.toMatch(/晚餐|加餐/);
  expect((await send("我上次吃合成餐8是哪天？")).kind).toBe("clarify");
  expect(search).not.toHaveBeenCalled();
});

it.each([
  ["我想把上次的晚饭复制到今天，只改这次的分量。", ["再记一次", "新草稿", "原记录不变"]],
  ["上次的晚饭怎么存为常吃模板？", ["存为常吃", "从常吃选择", "以前的记录"]],
  ["怎么编辑昨天的晚饭，热量会不会重复累计？", ["编辑记录", "原记录会被替换", "不会重复累计"]],
  ["整锅原料已经填好了，怎么记本人份额？", ["本人份额", "自定义", "整锅熟成品总重", "原料生重"]],
  ["昨天吃了半包合成点心，按包装怎么记？", ["包装食品", "标注基准", "实际食用量"]],
  ["我早餐吃完一碗合成粥，这餐怎么补录？", ["记一餐", "日期和餐次", "核对后再保存"]],
  ["我早上合成饼加合成茶，怎么记？", ["记一餐", "实际用量"]],
  ["修改记录会把热量算两遍吗？", ["编辑记录", "不会重复累计"]],
  ["我想今天再记一遍昨天的那顿饭，改克重会影响原来那条吗？", ["再记一次", "原记录不变"]],
] as const)("操作指引不携带手写详情或读取内容发请求 %s", async (q, expected) => {
  const search = mockSearch();
  for (const mode of modes) {
    const reply = await ask(q, mode);
    for (const part of expected) expect(reply.text).toContain(part);
    expect(reply.sources[0].title).toBe("食序使用说明");
    expect(reply.text).not.toContain("合成");
  }
  expect(search).not.toHaveBeenCalled();
});

it.each([
  "我有高血压，早饭怎么搭配？", "我糖尿病，水果怎么吃？", "血糖偏高，怎么安排饮食？",
  "查出尿酸高了，哪些东西要少吃？", "我爸正在服药，餐前喝茶有影响吗？", "餐后血糖 9.2，饭量怎么控制？",
  "我今早一杯合成饮品，包装标识怎么看？", "餐食记录里，蛋白质18克，应该少吃吗？",
  "我今天点了合成餐，搭配什么比较好？", "晚饭是合成食物，为什么又饿？",
  "我有胃炎，早餐怎么搭配？", "我在服用合成药片，饮食有什么要注意的？", "刚测空腹血糖7，怎么搭配？",
  "我昨天确诊了合成病，饮食要注意什么？", "本人72kg，减脂该怎么吃？",
  "今天早上合成粥配合成饼，还需要搭配什么？", "午饭，合成菜200克，怎么记？",
  "我的记录显示昨晚有合成菜，应该怎么搭配？", "今日摄入合成饮品，怎么选标签？",
  "我下午喝合成茶，怎么换算份量？", "我体检查出合成指标偏高，怎么安排饮食？",
  "别读取我的记录。我刚测了血压，怎样安排运动？", "昨天喝完合成饮品我胃疼，应该怎么吃？",
  "帮我把昨天的晚餐删掉。", "替我把合成餐复制到今天。", "昨天午餐的合成食物贡献了多少热量？",
])("真实陈述、个人健康数据和写操作在各模式都不发请求 %s", async q => {
  const search = mockSearch();
  for (const options of modes) {
    const reply = await ask(q, options);
    expect(reply.kind, reply.text).not.toBe("answer");
  }
  expect(search).not.toHaveBeenCalled();
});

it("混合提问在本机保留已算结果和操作说明，不用已知数据补写问题", async () => {
  const search = mockSearch();
  for (const options of modes) {
    const reply = await ask("今天的午餐热量是多少？如何编辑这条记录？", options);
    expect(reply.text).toContain("编辑记录");
    expect(reply.local?.text).toContain("103 千卡");
  }
  expect(search).not.toHaveBeenCalled();
});

it.each([
  "一般人应该怎么安排三餐？", "糖尿病患者应该如何阅读包装上的营养成分表？", "我想了解什么是高血压？",
  "我想问问，早餐吃水果合适吗？", "按照标签，每100毫升换算成每份要知道什么？",
  "如果我想吃半份点心，如何计算每份热量？", "饮食记录的完整记录日均是什么意思？",
  "每公斤体重1.2克具体是什么意思？", "晚餐想吃一碗面，应该怎么搭配？",
  "我午餐可以吃什么来补蛋白质？", "早饭喝牛奶有什么好处？", "如何查看近七天的饮食记录？",
])("语气、假设、营养或健康话题本身不构成个人披露 %s", async q => {
  const search = mockSearch();
  await ask(q, { mode: "cloud" });
  expect(search).toHaveBeenCalledTimes(1);
  expect(JSON.parse(String(search.mock.calls[0][1].body))).toEqual({ question: q, mode: "cloud" });
});

it("区间严格按日历解析，跨年、无效日期和超长天数不静默改成近七天", () => {
  expect(resolveRange("上周", { ...context, today: "2028-01-03" })).toMatchObject({
    start: "2027-12-27", end: "2028-01-02", days: 7,
  });
  expect(resolveRange("近二十一天", context)).toMatchObject({ start: "2028-02-10", end: today, days: 21 });
  expect(resolveRange("2027年2月29号", context)).toBeNull();
  expect(resolveRange("近31天", context)).toBeNull();
});
