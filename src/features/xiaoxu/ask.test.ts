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

it("云端 model 可直接回答，保留没有引用、可选编号和多版本混排的资料", async () => {
  const plain = { kind: "answer", mode: "model", text: "𠀀".repeat(4096), sources: [] };
  const materials = [
    { title: "合成手册", location: "第一节", excerpt: "合成原文。" },
    ...Array.from({ length: 10 }, (_, i) => ({ title: "示例说明 " + (2010 + i) + " 版", location: "第二节" })),
  ];
  const mixed = { ...plain, text: "这是没有编号的回答。", sources: materials };
  const numbered = { ...mixed, text: "还可以选择性标注。[11]" };
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json(plain))
    .mockResolvedValueOnce(Response.json(mixed))
    .mockResolvedValueOnce(Response.json({ ...numbered, includeLocal: true, local: entry, question: "昨天吃了什么？" }));
  vi.stubGlobal("fetch", fetch);
  expect(await cloud("请直接说明。")).toEqual(plain);
  expect(await cloud("可以比较不同版次吗？")).toEqual(mixed);
  const local = await ask("今天热量多少？");
  expect(await cloud("今天热量多少？再说说不同版次。")).toEqual({ ...numbered, local });
  expect(fetch).toHaveBeenCalledTimes(3);
});

it("新模型协议仅限显式云端，仍检查文字长度与资料字段类型", async () => {
  const model = { kind: "answer", mode: "model", text: "直接作答。", sources: [] };
  const fetch = vi.fn().mockResolvedValueOnce(Response.json(model));
  vi.stubGlobal("fetch", fetch);
  await expect(ask("普通问题")).rejects.toThrow("暂时没能查到资料");
  for (const bad of [{ text: "长".repeat(4097) }, { text: [] }, { kind: "locate" },
    { sources: null }, { sources: [null] }, { sources: [{ title: "无位置" }] }, { sources: [{ ...source, excerpt: {} }] }]) {
    fetch.mockResolvedValueOnce(Response.json({ ...model, ...bad }));
    await expect(cloud("普通问题")).rejects.toThrow("暂时没能查到资料");
  }
});

it("云端模式只向同源发送当前确认的原问和模式，交给模型理解日期、通用安全和第一人称", async () => {
  const fetch = vi.fn(async () => Response.json(synthesis));
  vi.stubGlobal("fetch", fetch);
  const questions = ["我想知道过敏原怎么标？", "2026-01-03 生效的规范适用于哪些人？", "今天热量多少？", "治疗方案可以由标签决定吗？",
    "我今天早餐是什么？", "我早餐吃了什么？", "我想知道早餐是必需的吗？"];
  for (const q of questions) {
    expect(await cloud(q)).toEqual(synthesis);
    expect(fetch).toHaveBeenLastCalledWith("/api/xiaoxu", expect.objectContaining({
      method: "POST", cache: "no-store", redirect: "error", referrerPolicy: "no-referrer",
      body: JSON.stringify({ question: q, mode: "cloud" }),
    }));
  }
  expect(fetch).toHaveBeenCalledTimes(questions.length);
  expect((await ask("今天热量多少？", "cloud")).text).toContain("180 千卡");
  expect(fetch).toHaveBeenCalledTimes(questions.length);
});

it("云端个人与混合问题只从原问在本机取数，忽略服务端指定日期、问题和伪造结果", async () => {
  const personal = { kind: "personal", text: "查询昨天", sources: [], question: "昨天吃了什么？", local: entry };
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json(personal))
    .mockResolvedValueOnce(Response.json(personal))
    .mockResolvedValueOnce(Response.json({ ...synthesis, local: entry, includeLocal: true }))
    .mockResolvedValueOnce(Response.json({ ...personal, kind: "mixed" }));
  vi.stubGlobal("fetch", fetch);
  const q = "今天吃了多少蛋白质？";
  const local = await ask(q);
  expect(await cloud(q)).toEqual(local);
  expect((await cloud("你好")).kind).toBe("clarify");
  expect(await cloud("什么是小计？今天吃了多少蛋白质？")).toEqual({ ...synthesis, local });
  expect((await cloud("今天吃了多少蛋白质，什么是小计？")).text).toContain("12 克");
  expect(fetch).toHaveBeenCalledTimes(4);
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

it.each([
  { kind: "locate", text: "请查原文。", sources: [{ title: "合成手册", location: "第二章" }] },
  { kind: "clarify", text: "想核对哪个版本？", sources: [] },
  { kind: "safety", text: "无法保证食用安全。", sources: [] },
])("混合结果 $kind 同时保留本机统计和原答复，只有显式布尔值可以请求本机统计", async reply => {
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json({ ...reply, includeLocal: true, local: entry, question: "昨天吃了什么？" }))
    .mockResolvedValueOnce(Response.json({ ...reply, includeLocal: "true", local: entry }));
  vi.stubGlobal("fetch", fetch);
  const local = await ask("今天热量多少？");
  const q = "今天热量多少？再帮我查一下相关资料。";
  expect(await cloud(q)).toEqual({ ...reply, local });
  expect(await cloud(q)).toEqual(reply);
  expect(fetch).toHaveBeenCalledTimes(2);
});

it("云端混合提问查不到通用资料时保留本机结果，取消时不能展示迟到的统计", async () => {
  const q = "今天吃了多少蛋白质，为什么只有小计？";
  const controller = new AbortController();
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json({ ...synthesis, includeLocal: true, text: "无来源" }))
    .mockResolvedValueOnce(Response.json({ kind: "unknown", text: "无据", sources: [], includeLocal: true }))
    .mockRejectedValueOnce(new Error("中断"))
    .mockImplementationOnce(async () => { controller.abort(); return Response.json(synthesis); });
  vi.stubGlobal("fetch", fetch);
  for (let i = 0; i < 3; i++) {
    const result = await cloud(q);
    expect(result.text).toContain("12 克");
    expect(result.text).toContain("没有足够的依据");
    expect(result.sources.map(source => source.title)).toEqual(["本机饮食记录"]);
  }
  await expect(askXiaoxu(q, controller.signal, context, { mode: "cloud" })).rejects.toMatchObject({ name: "AbortError" });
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

it("云端允许简短闲聊和同版多处定位，不接受跨标题、正文或附加字段", async () => {
  const chat = { kind: "chat", text: "你好。", sources: [] };
  const card = { title: "合成指引 2026 版", location: "第一节" };
  const locate = { kind: "locate", text: "请查阅原文。", sources: Array.from({ length: 5 }, (_, i) =>
    ({ ...card, location: "P" + i })) };
  const fetch = vi.fn().mockResolvedValueOnce(Response.json(chat)).mockResolvedValueOnce(Response.json(locate));
  vi.stubGlobal("fetch", fetch);
  expect(await cloud("你好")).toEqual(chat);
  expect(await cloud("去哪查？")).toEqual(locate);
  for (const bad of [{ ...chat, sources: [card] }, { ...chat, text: "文".repeat(301) },
    ...[[], [card, { ...card, title: "另一版" }], [source], [{ ...card, note: "正文" }], Array(6).fill(card)]
      .map(sources => ({ ...locate, sources }))]) {
    fetch.mockResolvedValueOnce(Response.json(bad));
    await expect(cloud("去哪查？")).rejects.toThrow("暂时没能查到资料");
  }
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
