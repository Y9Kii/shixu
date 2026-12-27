import { afterEach, expect, it, vi } from "vitest";
import { inputWithFacts } from "../../test/fixtures";
import { normalizeIntake } from "../nutrition/domain/normalizeIntake";
import { askXiaoxu } from "./ask";

const today = "2026-12-26";
function meal(date: string, protein: number) {
  const input = { ...inputWithFacts({ protein, energy: 180 }), date, name: "不会发送的虚构餐名" };
  return { id: date, revision: 1, input, consumed: normalizeIntake(input), createdAt: "", updatedAt: "" };
}
const context = {
  today, selectedDate: "2026-12-02", records: [meal(today, 12), meal("2026-12-25", 9)],
  settings: { dailyEnergyTarget: 2000 },
};
const ask = (q: string, previous?: string) => askXiaoxu(q, new AbortController().signal, context, previous);
const text = "已知小计只加上有数值的部分。";
const source = { title: "使用说明", location: "营养核对", excerpt: text };
const entry = { kind: "answer", text, sources: [source] };
const synthesis = {
  kind: "answer", mode: "synthesis",
  text: "缺项不能当成零。[2]\n小计仍会汇总已知值。[1][2]",
  sources: [source, { title: "示例说明", location: "缺项", excerpt: "没有标注不等于零。" }],
};
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

const cloud = (q: string) => askXiaoxu(q, new AbortController().signal, context, { mode: "cloud" });

const library = (q: string) => askXiaoxu(q, new AbortController().signal, context, { mode: "library" });
const model = { ...synthesis, mode: "model" };
const fragments = { kind: "library", text: "以下为本机资料片段。", sources: synthesis.sources };
const unknown = { kind: "unknown", text: "没有找到足够的资料。", sources: [] };
const positions = [
  { title: "示例手册", location: "修订版 · 第三页" },
  { title: "示例附表", location: "附录二" },
];
const guidance = { kind: "guidance", text: "资料里没有箱子尺寸。能先量一下长宽吗？", sources: [] };

it("资料位置独立于引用，可随云端有据回答、缺证引导和本机片段返回", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  for (const reply of [{ ...model, positions }, guidance, { ...guidance, positions },
    { ...guidance, text: "𠀀".repeat(4096) }, { ...fragments, positions }]) {
    fetch.mockResolvedValueOnce(Response.json(reply));
    const request = reply.kind === "library" ? library : cloud;
    expect(await request("手册中箱子尺寸怎么核对？")).toEqual(reply);
  }
});

it("仅带有效正文引用的云端答复可附补充建议，两者独立验证", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  for (const reply of [{ ...model, guidance: "短" }, { ...model, positions, guidance: "𠀀".repeat(4096) }]) {
    fetch.mockResolvedValueOnce(Response.json(reply));
    expect(await cloud("如何核对？")).toEqual(reply);
  }
  for (const bad of [null, 1, [], {}, " ", "字".repeat(4097)]) {
    fetch.mockResolvedValueOnce(Response.json({ ...model, guidance: bad }));
    await expect(cloud("如何核对？")).rejects.toThrow("暂时没能查到资料");
  }
  for (const [request, reply] of [
    [cloud, { ...model, text: "缺少第二条引用。[1]" }], [cloud, guidance], [cloud, unknown],
    [library, fragments], [ask, synthesis], [ask, entry],
  ] as const) {
    fetch.mockResolvedValueOnce(Response.json({ ...reply, guidance: "建议核对版本。[2]" }));
    await expect(request("如何核对？")).rejects.toThrow("暂时没能查到资料");
  }
});

it("定位不替代正文引用，缺证引导不接受伪造摘录或错误模式", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  const invalid = [
    { ...model, positions, sources: [] }, { ...model, positions, text: "只对应一条。[1]" },
    { ...guidance, sources: [source] }, { ...guidance, mode: "model" },
    { ...guidance, text: " " }, { ...guidance, text: "字".repeat(4097) },
    { ...unknown, positions },
    ...[[], null, {}, [null], Array(6).fill(positions[0]), [source], [{ ...positions[0], location: " " }],
      [{ ...positions[0], location: "章".repeat(121) }], [{ ...positions[0], title: "题".repeat(81) }],
      [{ ...positions[0], terms: "检索词" }]].map(bad => ({ ...guidance, positions: bad })),
  ];
  for (const reply of invalid) {
    fetch.mockResolvedValueOnce(Response.json(reply));
    await expect(cloud("手册怎么查？")).rejects.toThrow("暂时没能查到资料");
  }
  for (const request of [ask, library]) {
    fetch.mockResolvedValueOnce(Response.json(guidance));
    await expect(request("手册怎么查？")).rejects.toThrow("暂时没能查到资料");
  }
});

it("云端只发送这次原问和模式，允许带版本日期的通用问题，忽略服务端指定的个人查询", async () => {
  const fetch = vi.fn(async () => Response.json({
    ...model, local: entry, includeLocal: true, question: "昨天吃了什么？",
  }));
  vi.stubGlobal("fetch", fetch);
  const questions = ["我想知道过敏原怎么标？", "2026-01-03 生效的规范适用于哪些人？",
    "合成手册 2026 年版的蛋白质单位是什么？", "我想知道早餐是必需的吗？"];
  for (const q of questions) {
    expect(await cloud(q)).toEqual(model);
    expect(fetch).toHaveBeenLastCalledWith("/api/xiaoxu", expect.objectContaining({
      method: "POST", cache: "no-store", redirect: "error", referrerPolicy: "no-referrer",
      body: JSON.stringify({ question: q, mode: "cloud" }),
    }));
  }
  expect(fetch).toHaveBeenCalledTimes(questions.length);
});

it.each(["cloud", "library"] as const)("%s 先查本机统计，单问、承接和含私人内容的混合问题都不发送", async mode => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  const q = "今天吃了多少蛋白质？";
  const send = (question: string, previous?: string) =>
    askXiaoxu(question, new AbortController().signal, context, { mode, previous });
  expect(await send(q)).toEqual(await ask(q));
  expect((await send("那昨天呢？", q)).text).toContain("9 克");
  expect((await send("今天热量多少？")).text).toContain("180 千卡");
  expect((await send("今天热量，蛋白质各多少？")).text).toContain("12 克");
  for (const mixed of ["什么是小计？今天吃了多少蛋白质？", "今天吃了多少蛋白质，为什么只有小计？"]) {
    const reply = await send(mixed);
    expect(reply.text).toContain("12 克");
    expect(reply.text).toContain("单独问");
    expect(reply.mode).toBeUndefined();
  }
  expect((await send("我的早餐如何搭配？")).kind).toBe("clarify");
  expect((await send("我昨天吃了两只虚构面包，为什么会饿？")).kind).toBe("clarify");
  expect(fetch).not.toHaveBeenCalled();
});

it.each(["cloud", "library"] as const)("%s 明确排除个人查询时只提交独立的通用子句原文", async mode => {
  const fetch = vi.fn(async () => Response.json(unknown));
  vi.stubGlobal("fetch", fetch);
  const send = (q: string) => askXiaoxu(q, new AbortController().signal, context, { mode });
  for (const [q, part] of [
    ["请不要调取我的饮食记录，手册里怎么换算份量？", "手册里怎么换算份量？"],
    ["本月的晚餐你暂时不用看； 普通人怎么搭配主食？", "普通人怎么搭配主食？"],
    ["每 100 克是什么意思? 昨天的热量先别统计。", "每 100 克是什么意思?"],
    ["别查看昨天午饭\n如何区分总量和净重", "如何区分总量和净重"],
    ["不用参考脂肪，怎么比较包装？", "不用参考脂肪，怎么比较包装？"],
  ]) {
    expect(await send(q)).toEqual(unknown);
    expect(fetch).toHaveBeenLastCalledWith("/api/xiaoxu", expect.objectContaining({
      body: JSON.stringify({ question: part, mode }),
    }));
  }
  expect(fetch).toHaveBeenCalledTimes(5);
});

it.each(["cloud", "library"] as const)("%s 否定不解除隐私检查，也不能从含糊的混合请求里拼接问题", async mode => {
  const fetch = vi.fn(async () => Response.json(unknown));
  vi.stubGlobal("fetch", fetch);
  const send = (q: string) => askXiaoxu(q, new AbortController().signal, context,
    { mode, previous: "昨天吃了多少蛋白质？" });
  for (const q of [
    "不用查个人记录。", "别看记录，昨天的呢？", "别看记录，蛋白质呢？",
    "请别查我的午饭，昨天晚餐热量多少？", "别查记录，我昨天吃了一份虚构样品",
    "请不要查询我的饮食记录，身高175厘米该怎么吃？", "不用参考记录，为啥，电话13800000000",
    "不要查我的午餐，晚餐：虚构样品", "怎么选主食，别看我的记录，还有多少热量？",
    "我的加餐不必参考，午餐是虚构米饭", "不必看我的记录，蛋白质12克合适吗？",
    "我的晚餐不是不用查，怎么选主食？", "今天的午餐先别查热量，请讲讲主食搭配",
  ]) {
    expect((await send(q)).kind, q).toBe("clarify");
  }
  expect(fetch).not.toHaveBeenCalled();
});

it("云端拒收无据回答、缺少或越界的引用、纯定位冒充正文及其他协议的回退", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  const invalid = [
    entry, synthesis, fragments, { kind: "chat", text, sources: [] }, { kind: "personal", text, sources: [] },
    { ...model, sources: [] }, { ...model, sources: null }, { ...model, sources: [source, null] },
    { ...model, text: [] }, { ...model, text: "没有编号" }, { ...model, text: "只有一个[1]" },
    { ...model, text: "编号越界[1][2][3]" }, { ...model, text: "[1][2]。" },
    { ...model, text: "长".repeat(4091) + "[1][2]" }, { ...model, kind: "locate" },
    { ...model, sources: Array(6).fill(source) },
    ...[{ title: "无正文", location: "页" }, { ...source, excerpt: " " }, { ...source, excerpt: {} },
      { ...source, excerpt: "文".repeat(4097) }, { ...source, token: "额外字段" }]
      .map(item => ({ ...model, sources: [source, item] })),
  ];
  for (const bad of invalid) {
    fetch.mockResolvedValueOnce(Response.json(bad));
    await expect(cloud("普通问题")).rejects.toThrow("暂时没能查到资料");
  }
  expect(fetch).toHaveBeenCalledTimes(invalid.length);
});

it("本机资料只发送原问和 library，不能混用其他模式或返回没有片段的资料", async () => {
  const fetch = vi.fn().mockResolvedValueOnce(Response.json(fragments));
  vi.stubGlobal("fetch", fetch);
  const question = "小计怎么计算？";
  expect(await library(question)).toEqual(fragments);
  expect(fetch).toHaveBeenCalledWith("/api/xiaoxu", expect.objectContaining({
    method: "POST", cache: "no-store", redirect: "error", referrerPolicy: "no-referrer",
    body: JSON.stringify({ question, mode: "library" }),
  }));
  for (const bad of [entry, model, synthesis, { ...fragments, mode: "model" },
    ...[[], [null], Array(6).fill(source), [{ ...source, excerpt: "" }], [{ title: "A", location: "B" }]]
      .map(sources => ({ ...fragments, sources }))]) {
    fetch.mockResolvedValueOnce(Response.json(bad));
    await expect(library(question)).rejects.toThrow("暂时没能查到资料");
  }
  for (const bad of [fragments, model]) {
    fetch.mockResolvedValueOnce(Response.json(bad));
    await expect(ask(question)).rejects.toThrow("暂时没能查到资料");
  }
});

it("显式云端模式仍拒绝具体身份、身体、餐食与凭证披露", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  for (const q of ["电话 １３８ ００００ ００００", "测试地址 a@example.invalid", "账号密码：合成样本",
    "我的体重是六十公斤", "身 高 175 cm", "我昨天吃了两只虚构面包", "早餐喝一杯虚构酸奶",
    "我今天早餐是一碗粥", "我 的 晚 餐 是 虚构杂粮", "午餐：一份虚构饭团"]) {
    expect((await cloud(q)).kind).toBe("clarify");
  }
  expect(fetch).not.toHaveBeenCalled();
});

it.each(["cloud", "library"] as const)("%s 接受无据和跨标题的纯定位，严格限制条数及字段", async mode => {
  const send = mode === "cloud" ? cloud : library;
  const card = { title: "合成手册", location: "第一节" };
  const locate = { kind: "locate", text: "请查阅原文。", sources: Array.from({ length: 5 }, (_, i) =>
    ({ ...card, title: "合成手册" + i })) };
  const fetch = vi.fn().mockResolvedValueOnce(Response.json(unknown)).mockResolvedValueOnce(Response.json(locate));
  vi.stubGlobal("fetch", fetch);
  expect(await send("什么是小计？")).toEqual(unknown);
  expect(await send("去哪查？")).toEqual(locate);
  for (const bad of [{ ...unknown, sources: [card] }, { ...unknown, text: "文".repeat(301) },
    ...[[], [source], [{ ...card, note: "正文" }], Array(6).fill(card)].map(sources => ({ ...locate, sources }))]) {
    fetch.mockResolvedValueOnce(Response.json(bad));
    await expect(send("去哪查？")).rejects.toThrow("暂时没能查到资料");
  }
});

it("云端等待满 30 秒后取消请求，不自动重发", async () => {
  vi.useFakeTimers();
  const fetch = vi.fn((_url: string, { signal }: RequestInit) =>
    new Promise<Response>((_, reject) => signal?.addEventListener("abort", () => reject(signal.reason))));
  vi.stubGlobal("fetch", fetch);
  const result = expect(cloud("什么是小计？")).rejects.toThrow("暂时没能查到资料");
  await vi.advanceTimersByTimeAsync(29999);
  expect(fetch.mock.calls[0][1].signal?.aborted).toBe(false);
  await vi.advanceTimersByTimeAsync(1);
  await result;
  expect(fetch.mock.calls[0][1].signal?.aborted).toBe(true);
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("统计的简短追问只承接上一个明确条件，日期和营养项都可单独更换", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  const q = "今天吃了多少蛋白质？";
  expect((await ask(q)).text).toContain("12 克");
  expect((await ask("那昨天呢？", q)).text).toContain("9 克");
  expect((await ask("热量呢", q)).text).toContain("180 千卡");
  expect((await ask("我昨天吃了什么？")).text).toContain("不会发送的虚构餐名");
  expect(fetch).not.toHaveBeenCalled();
});

it("混合问答只发送通用问题，来源分开保留", async () => {
  const fetch = vi.fn().mockResolvedValue(Response.json(entry));
  vi.stubGlobal("fetch", fetch);
  const result = await ask("今天吃了多少蛋白质，为什么只显示小计？", "别的记录");
  expect(result.text).toContain("12 克");
  expect(result.text).toContain(text);
  expect(result.sources).toHaveLength(2);
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(fetch.mock.calls[0][0]).toBe("/api/xiaoxu");
  expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({question: "什么是已知小计？"});
});

it("生成回答保留乱序与重复引用，服务端不能冒充本机统计", async () => {
  const fetch = vi.fn().mockImplementation(async () => Response.json({ ...synthesis, local: entry }));
  vi.stubGlobal("fetch", fetch);
  expect(await ask("缺项为什么不能算零？")).toEqual(synthesis);
  const local = await ask("今天吃了多少蛋白质");
  expect(local.text).toContain("12 克");
  const mixed = await ask("今天吃了多少蛋白质，为什么只显示小计？", "上次的私人问题");
  expect(mixed).toEqual({ ...synthesis, local });
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({ question: "什么是已知小计？" });
});

it("最多五条来源，生成正文与摘录按 Unicode 字符计数，允许多行", async () => {
  const long = {
    ...synthesis, text: "𠀀".repeat(4080) + "\n[1][2][3][4][5]",
    sources: Array.from({ length: 5 }, (_, i) => ({
      title: "题".repeat(80), location: "页".repeat(119) + i, excerpt: "文\n".repeat(2048),
    })),
  };
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(long)));
  expect(await ask("缺项是什么意思？")).toEqual(long);
});

it("单来源可生成新表述，旧协议仍只接受 300 字内的原句或无摘录的定位", async () => {
  const generated = { ...entry, mode: "synthesis", text: "Sum known values.[1]" };
  const locate = { kind: "locate", text: "可以查看第二章。", sources: [{ title: "使用说明", location: "第二章" }] };
  const long = "长".repeat(301);
  vi.stubGlobal("fetch", vi.fn()
    .mockResolvedValueOnce(Response.json(generated))
    .mockResolvedValueOnce(Response.json(locate))
    .mockResolvedValueOnce(Response.json({ ...entry, text: long, sources: [{ ...source, excerpt: long }] })));
  expect(await ask("什么是已知小计？")).toEqual(generated);
  expect(await ask("如何找到第二章？")).toEqual(locate);
  await expect(ask("什么是已知小计？")).rejects.toThrow("暂时没能查到资料");
});

it.each([
  { ...entry, mode: "other" }, { ...entry, mode: null },
  { ...synthesis, kind: "locate" }, { ...synthesis, kind: "unknown" },
  { ...synthesis, sources: [] }, { ...synthesis, sources: Array(6).fill(source), text: "说明[1][2][3][4][5][6]" },
  ...["", "缺引用", "只有一处[2]", "[1][2]。", "未对应[1][3]", "多余[1][2][3]",
    "零[1][2][0]", "格式[1][2][01]", "格式[1][2][6]", "格式[1][2][1,2]", "格式[1][2]［1］",
    "长".repeat(4091) + "[1][2]"].map(text => ({ ...synthesis, text })),
  ...[null, { ...source, title: "题".repeat(81) }, { ...source, location: "页".repeat(121) },
    { ...source, excerpt: undefined }, { ...source, excerpt: " " }, { ...source, excerpt: "长".repeat(4097) }]
    .map(item => ({ ...synthesis, sources: [source, item] })),
])("不接受未知模式、无效引用或不完整的生成来源 %#", async data => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(data)));
  await expect(ask("什么是已知小计？")).rejects.toThrow("暂时没能查到资料");
});

it("混合问题的生成回答引用错误时仍显示本机统计", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ ...synthesis, text: "错误出处[3]" })));
  const result = await ask("今天蛋白质多少，为什么只算小计？");
  expect(result.text).toContain("12 克");
  expect(result.text).not.toContain("错误出处");
  expect(result.mode).toBeUndefined();
  expect(result.sources.map(s => s.title)).toEqual(["本机饮食记录"]);
});

it("资料读取失败不丢失已经算好的记录", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("网络中断")));
  const reply = await ask("今天蛋白质多少，为什么只算小计？");
  expect(reply.text).toContain("12 克");
  expect(reply.text).toContain("没有足够的依据");
  expect(reply.sources).toHaveLength(1);
});

it("不会把上一轮个人内容传入知识查询", async () => {
  const fetch = vi.fn().mockResolvedValue(Response.json(entry));
  vi.stubGlobal("fetch", fetch);
  const q = "什么是已知小计？";
  expect(await ask(q, "昨天吃了什么？")).toEqual(entry);
  expect(fetch.mock.calls[0][1]).toMatchObject({
    cache: "no-store", redirect: "error", method: "POST", body: JSON.stringify({ question:q }),
  });
});

it.each([{}, { ...entry, sources: [] }, { ...entry, text: "不是原句" }, { ...entry, kind: "locate" }])(
  "不接受错引、无引用或夹带正文的条款定位 %#", async data => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(data)));
    await expect(ask("什么是已知小计？")).rejects.toThrow("暂时没能查到资料");
  },
);

it("不能从饮食记录保证安全或执行写操作", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  expect((await ask("昨天吃了什么，能确定我不会过敏吗？")).kind).toBe("safety");
  expect((await ask("帮我删除所有记录")).kind).toBe("unknown");
  expect((await ask("长".repeat(301))).kind).toBe("clarify");
  expect(fetch).not.toHaveBeenCalled();
});

it("取消请求后迟到结果不会展示", async () => {
  const abort = new AbortController();
  const fetch = vi.fn().mockImplementation(async () => {
    abort.abort();
    return Response.json(entry);
  });
  vi.stubGlobal("fetch", fetch);
  await expect(askXiaoxu("缺项是什么？", abort.signal, context)).rejects.toMatchObject({ name: "AbortError" });
  expect(fetch.mock.calls[0][1].signal.aborted).toBe(true);
});

it("无法拆开的私人描述不作为通用问题发送", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  for (const q of [
    "我的体重是六十公斤，怎么搭配", "我昨天在家吃了青菜，怎么换算", "我上周的早餐，不喝奶还有什么选择？",
    "我今年35岁，身高175厘米、体重65公斤，怎么搭配？", "身 高 175 cm，怎样吃？",
    "我午餐喝了两瓶虚构酸奶，每份怎么换算？", "晚餐吃半只虚构面包，每份怎么换算？",
  ]) {
    expect((await ask(q)).kind).toBe("clarify");
  }
  expect(fetch).not.toHaveBeenCalled();
});

it("拒绝把多余资料附到答复或拒答上", async () => {
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json({ ...entry, sources: [source, source] }))
    .mockResolvedValueOnce(Response.json({ ...entry, kind: "unknown" }));
  vi.stubGlobal("fetch", fetch);
  for (let i = 0; i < 2; i++) await expect(ask("什么是已知小计？")).rejects.toThrow("暂时没能查到资料");
});

it("剥离礼貌前缀后仍然可以询问使用方式", async () => {
  const fetch = vi.fn().mockResolvedValue(Response.json({ kind: "unknown", text: "无法确定", sources: [] }));
  vi.stubGlobal("fetch", fetch);
  await ask("小序，我想知道一包有几份？");
  expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ question: "一包有几份？" });
});
