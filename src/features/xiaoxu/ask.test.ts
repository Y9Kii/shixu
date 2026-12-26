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
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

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
