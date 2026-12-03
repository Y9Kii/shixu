import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SettingsView } from "./SettingsView";
import type { PersonalSettings } from "../domain/recommendations";

const profile = { ageYears: 30, heightCm: 175, weightKg: 65, sex: "male" as const, activity: "light" as const, healthyAdult: true, pregnantOrLactating: false, specialConditions: [] };
const personal: PersonalSettings = { profile, versions: [] };
function setup(editorial = true, onSave = vi.fn().mockResolvedValue(undefined), value = personal) {
  const onPersonal = vi.fn().mockResolvedValue(undefined);
  render(<SettingsView {...{ editorial, onSave, personal: value, onPersonal }} target={null} today="2026-12-03" onDirty={() => {}} />);
  return { onSave, onPersonal };
}
describe("settings editorial presentation", () => {
  it("shows Chinese everyday units and explicit effective date without changing numeric target values", async () => {
    const { onSave } = setup();
    expect(screen.getByText("每日热量目标 · 千卡")).toBeInTheDocument();
    expect(screen.queryByText(/AI 识别与估算将在后续阶段接入/)).not.toBeInTheDocument();
    expect(screen.getByText("身高 · 厘米")).toBeInTheDocument();
    expect(screen.getByText("体重 · 千克")).toBeInTheDocument();
    expect(screen.getByText("生效日期：2026-12-03")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("每日热量目标"), { target: { value: "2100.25" } });
    fireEvent.change(screen.getByLabelText("蛋白质目标"), { target: { value: "65.5" } });
    fireEvent.click(screen.getByRole("button", { name: "保存目标" }));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith(2100.25, expect.objectContaining({ versions: [expect.objectContaining({ effectiveDate: "2026-12-03", origin: "manual", manualOverrides: { energy: 2100.25, protein: 65.5 } })] })));
  });
  it("keeps preview separate from adoption and professional source units intact", async () => {
    const { onPersonal } = setup();
    fireEvent.click(screen.getByRole("button", { name: "预览维持体重参考" }));
    expect(screen.getByText(/2,250 千卡/)).toBeInTheDocument();
    expect(screen.getByText(/50–75 克/)).toBeInTheDocument();
    expect(screen.getByText(/kcal舍入/)).toBeInTheDocument();
    expect(onPersonal).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "采用这份参考" }));
    await waitFor(() => expect(onPersonal).toHaveBeenCalledWith(expect.objectContaining({ versions: [expect.objectContaining({ effectiveDate: "2026-12-03", origin: "reference" })] })));
  });
  it("preserves legacy unit labels by default", () => {
    render(<SettingsView personal={personal} target={null} today="2026-12-03" onPersonal={async () => {}} onSave={async () => {}} onDirty={() => {}} />);
    expect(screen.getByLabelText("身高 · cm")).toBeInTheDocument();
    expect(screen.getByLabelText("体重 · kg")).toBeInTheDocument();
    expect(screen.getByText("每日热量目标 · kcal")).toBeInTheDocument();
    expect(screen.queryByText("生效日期：2026-12-03")).not.toBeInTheDocument();
  });
  it("retains target drafts and reports the real save failure", async () => {
    const onSave = vi.fn().mockRejectedValue(new Error("测试保存失败"));
    setup(true, onSave);
    fireEvent.change(screen.getByLabelText("每日热量目标"), { target: { value: "2000.75" } });
    fireEvent.click(screen.getByRole("button", { name: "保存目标" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("测试保存失败");
    expect(screen.getByLabelText("每日热量目标")).toHaveValue("2000.75");
    expect(screen.queryByText("目标已保存")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "保存目标" })).toBeEnabled();
  });
  it("retains the ratio and unknown energy explanation when activity is missing", () => {
    setup(true, undefined, { profile: { ...profile, activity: undefined }, versions: [] });
    fireEvent.click(screen.getByRole("button", { name: "预览维持体重参考" }));
    expect(screen.getByText(/20–30%E.*换算为克/)).toBeInTheDocument();
    expect(screen.getByText(/50–65%E.*换算为克/)).toBeInTheDocument();
    expect(screen.getByText(/暂无能量基准/)).toBeInTheDocument();
  });
  it("keeps special conditions excluded from ordinary reference adoption", () => {
    setup(true, undefined, { profile: { ...profile, specialConditions: ["pregnancy"], pregnantOrLactating: true }, versions: [] });
    expect(screen.getByRole("button", { name: /特殊情况.*孕期/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "预览维持体重参考" }));
    expect(screen.getAllByText(/不适用普通成人参考/).length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: "采用这份参考" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "保存目标" })).toBeInTheDocument();
  });

});
