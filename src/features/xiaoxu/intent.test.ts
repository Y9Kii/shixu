import { afterEach, expect, it, vi } from "vitest";
import { newMealInput } from "../nutrition/domain/defaults";
import { askXiaoxu } from "./ask";
import type { AskOptions } from "./types";

const empty = {
  today: "2028-03-01", selectedDate: "2027-10-06", records: [], settings: { dailyEnergyTarget: null },
};

function route(question: string, options: AskOptions | undefined = { mode: "cloud" }) {
  return askXiaoxu(question, new AbortController().signal, empty, options);
}

function stubSearch() {
  const search = vi.fn(async (_url: string, _init: RequestInit) =>
    Response.json({ kind: "unknown", text: "没有相应资料。", sources: [] }));
  vi.stubGlobal("fetch", search);
  return search;
}

afterEach(() => vi.unstubAllGlobals());

it.each([
  "我早餐应该怎么搭配？",
  "我吃全麦食品有什么好处？",
  "早餐吃面包合适吗？",
  "要喝了水再散步吗？",
  "晚餐忘保存了，我怎么补录？",
  "喝下去和慢慢咀嚼有什么区别？",
  "夜里散步后，喝一杯温水可以吗？",
  "用餐后吃点水果和直接喝果汁一样吗？",
  "一天吃两餐还是三餐合适？",
  "餐食录错了，如何撤销其中一笔？",
  "我想问一下，午饭吃什么比较好？",
  "假设我吃了半盒，怎么把每盒的标注换算成每份？",
  "我打算明早喝一杯饮品，应该先看包装上的哪一列？",
  "一天摄入多少膳食纤维比较合适？",
  "吃了东西以后为什么会犯困？",
  "在食序里，我怎么查看昨天的晚餐记录？",
  "我该怎么删除一条记录？",
  "我想补记昨天的午餐，要从哪里开始？",
  "我今天准备摄入一千八百千卡，怎么安排？",
  "假设我今天摄入1200千卡，怎么折算成千焦？",
  "我看到包装上每100克蛋白质12克，怎么换算？",
  "我想知道早餐吃面包合适吗？",
  "今天午餐应该吃豆腐还是鱼？",
  "喝一杯豆浆当早餐可以吗？",
  "吃半份意面作午餐还是晚餐比较好？",
])("不把通用问题、明确的假设和操作说明当成回查 %s", async question => {
  const search = stubSearch();
  await route(question);
  expect(search).toHaveBeenCalledTimes(1);
  expect(JSON.parse(String(search.mock.calls[0][1].body))).toEqual({ question, mode: "cloud" });
});

it.each([
  ["我昨天中午吃的是什么？", "2028-02-29"],
  ["昨晚有记过什么吗？", "2028-02-29"],
  ["昨天我都吃了什么？", "2028-02-29"],
  ["帮我查一下前天的早饭", "2028-02-28 早餐"],
  ["我今天喝过哪些？", "2028-03-01"],
  ["看看当天记了哪几餐", "2027-10-06"],
  ["2027年8月4号的午饭有记录吗？", "2027-08-04 午餐"],
  ["过去一个星期我平均每天摄入多少克蛋白质？", "2028-02-24 至 2028-03-01"],
  ["我最近三十天记了几天？", "2028-02-01 至 2028-03-01"],
])("明确的记录问题在本机报告缺少记录 %s", async (question, scope) => {
  const search = stubSearch();
  const reply = await route(question);
  expect(search).not.toHaveBeenCalled();
  expect(reply.kind).toBe("answer");
  expect(reply.text).toContain(scope);
  expect(reply.text).toContain("还没有餐食记录");
  expect(reply.sources[0].title).toBe("本机饮食记录");
});

it.each([
  "昨晚喝了两瓶星光茶，我该怎么记？",
  "我刚吃过烤菜，想知道有多少热量。",
  "如果要查看标签，我中午喝的星光茶怎么算？",
  "我每天早饭都吃风车面，蛋白质够吗？",
  "我有个习惯，每天都喝星光茶；为什么喝完会饿？",
  "我的早餐，能不能给一些搭配建议？",
  "昨天的晚饭和前天相比，能量哪次高？",
  "我上周的记录和这周相比，能否给个建议？",
  "喝了半瓶星光茶，怎样换算份额？",
  "吃了风车面，怎么在食序里记录？",
  "我昨天吃烤菜，包装标签怎么看？",
  "帮我查一下最近一次喝星光茶的时间",
  "我上次吃烤菜是哪天？",
  "今天午饭吃了烤菜，怎么在饮食记录里编辑？",
  "我血压偏高，早餐该怎么吃？",
  "我最近血糖很高，能不能少吃一些？",
  "昨晚喝了饮品，假设我明天吃半盒点心，怎么换算？",
  "我记了午饭和晚饭，能查一下我的记录并说说如何搭配吗？",
  "我今天的餐食记录里，哪一餐能量最多？",
  "能不能看看我上周记过哪些餐？",
  "我记录过什么？顺便说说怎么修改记录。",
  "帮我保存昨天的晚饭。",
  "我昨天的蛋白质摄入只有30克，怎么补记？",
  "我今天摄入1200千卡合适吗？",
  "我昨天热量2160千卡，今天热量1870千卡，应该怎么看总量？",
  "昨天的碳水只有八十克，怎么改？",
  "中午吃一盒包子，怎么记？",
  "我午餐在单位食堂吃肉包怎么记录？",
  "我今天早餐只吃豆腐怎么补记？",
  "我早餐只喝白粥怎么记？",
  "我今天摄入１４００千卡，包装上的热量怎么换算？",
  "假设明天喝一杯豆浆，我昨天脂肪总共20克，怎么补录？",
  "我今天总共30克蛋白质，怎么改？",
  "昨天饮食记录里，蛋白质只有20g，怎么补录？",
  "我晚餐只有一碗麦片怎么记？",
  "我今天喝了一杯豆浆当早餐，怎么记？",
  "我今天蛋白质只有30克想吃面怎么补记？",
  "我今天热量900千卡如果再喝豆浆可以吗？",
])("真实细节、未支持的回查和写入请求都留在本机 %s", async question => {
  const search = stubSearch();
  for (const mode of ["cloud", "library"] as const) {
    const reply = await route(question, { mode });
    expect(["clarify", "unknown"]).toContain(reply.kind);
  }
  expect(search).not.toHaveBeenCalled();
});

it("单日有记录时不把时段当成餐次，不把全天记录当作饮品", async () => {
  const search = stubSearch();
  const input = { ...newMealInput("2028-02-29"), name: "虚构午饭" };
  const context = {
    ...empty,
    records: [{ input, consumed: input.nutrients, id: "local", revision: 1, createdAt: "", updatedAt: "" }],
  };
  const ask = (q: string, previous?: string) =>
    askXiaoxu(q, new AbortController().signal, context, { mode: "cloud", previous });
  const query = "昨天午饭吃的是什么？";
  expect((await ask(query)).text).toContain("虚构午饭");
  expect((await ask("那今天呢？", query)).text).toContain("2028-03-01 午餐还没有餐食记录");
  expect((await ask("我最近一个星期记了几天？")).text).toContain("已记录 1 天，未记录 6 天");
  for (const q of ["昨天中午吃了啥？", "昨晚喝了什么？", "昨天喝过哪些？"]) {
    const reply = await ask(q);
    expect(reply.kind).toBe("clarify");
    expect(reply.text).not.toContain("虚构午饭");
  }
  expect(search).not.toHaveBeenCalled();
});

it("默认模式也能查阅操作说明，并且拦住描述实际用餐的提问", async () => {
  const search = stubSearch();
  const ask = (q: string) => askXiaoxu(q, new AbortController().signal, empty);
  const question = "我想补记昨天的午餐，要从哪里开始？";
  await ask(question);
  await ask("刚刚喝了两瓶星光茶，我怎么记？");
  expect(search).toHaveBeenCalledTimes(1);
  expect(JSON.parse(String(search.mock.calls[0][1].body))).toEqual({ question });
});
