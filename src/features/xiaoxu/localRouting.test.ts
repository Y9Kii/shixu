import { afterEach, expect, it, vi } from "vitest";
import { inputWithFacts } from "../../test/fixtures";
import { normalizeIntake } from "../nutrition/domain/normalizeIntake";
import { askXiaoxu } from "./ask";

const today = "2026-12-01";
const input = { ...inputWithFacts({ energy: 111 }), date: today, name: "仅本机可见的合成记录" };
const context = { today, selectedDate: today, settings: { dailyEnergyTarget: 2222 },
  records: [{ id: "local", revision: 1, input, consumed: normalizeIntake(input), createdAt: "", updatedAt: "" }] };
const spec = { action: "total", ranges: ["today"], meals: [], nutrients: ["energy"] };
const cloud = (q: string) => askXiaoxu(q, new AbortController().signal, context, { mode: "cloud" });

afterEach(() => vi.unstubAllGlobals());

it.each(["我昨天吃了一个合成餐，今天可以怎么改？", "周末给朋友聚餐怎么安排？",
  "帮我查询记录", "我这次只喝一半，每份怎么填？", "不读取昨天的记录，什么是热量？", "帮我删除今天的餐食"])(
  "原问由模型判断，本机不重写或代办 %#", async question => {
    const reply = { kind: "clarify", text: "模型要求补充信息", sources: [] };
    const fetch = vi.fn(async () => Response.json(reply));
    vi.stubGlobal("fetch", fetch);
    expect(await cloud(question)).toEqual(reply);
    expect(fetch).toHaveBeenCalledExactlyOnceWith("/api/xiaoxu", expect.objectContaining({
      body: JSON.stringify({ question, mode: "cloud" }),
    }));
  });

it("模型只返回读取参数，统计和快照均不回传", async () => {
  const fetch = vi.fn(async () => Response.json({ kind: "records", spec }));
  vi.stubGlobal("fetch", fetch);
  const question = "今天的能量";
  const result = await cloud(question);
  expect(result.text).toContain("111 千卡");
  expect(fetch).toHaveBeenCalledExactlyOnceWith("/api/xiaoxu", expect.objectContaining({
    body: JSON.stringify({ question, mode: "cloud" }),
  }));
});

it("云端的自然月比较只在本机执行，未记录的月份不作零值", async () => {
  const comparison = { ...spec, action: "compare", ranges: ["lastMonth", "thisMonth"] };
  const fetch = vi.fn(async () => Response.json({ kind: "records", spec: comparison }));
  vi.stubGlobal("fetch", fetch);
  const question = "合成比较请求";
  const result = await cloud(question);
  expect(result.text).toContain("2026-11-01 至 2026-11-30没有餐食记录");
  expect(result.text).toContain("111 千卡（完整记录日均，计 1 天）");
  expect(result.text).not.toContain("相差");
  expect(fetch).toHaveBeenCalledExactlyOnceWith("/api/xiaoxu", expect.objectContaining({
    body: JSON.stringify({ question, mode: "cloud" }),
  }));
});

it("快捷按钮按参数查询，不从文字推断", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  const reply = await askXiaoxu("合成按钮", new AbortController().signal, context,
    { local: { action: "total", ranges: ["today"], meals: [], nutrients: ["energy"] } });
  expect(reply.text).toContain("111 千卡");
  expect(fetch).not.toHaveBeenCalled();
});

it("无权限的操作不能读写，非云端协议不接受读参数", async () => {
  const before = structuredClone(context);
  const fetch = vi.fn().mockResolvedValueOnce(Response.json({ kind: "records", spec: { ...spec, action: "delete" } }))
    .mockResolvedValueOnce(Response.json({ kind: "records", spec }))
    .mockResolvedValueOnce(Response.json({ kind: "records", spec, text: "外部冒充统计" }));
  vi.stubGlobal("fetch", fetch);
  expect((await cloud("删除所有记录")).kind).toBe("clarify");
  await expect(askXiaoxu("合成统计", new AbortController().signal, context)).rejects.toThrow();
  await expect(cloud("合成统计")).rejects.toThrow();
  expect(context).toEqual(before);
  expect(fetch).toHaveBeenCalledTimes(3);
});
