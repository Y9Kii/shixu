import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ProfileForm } from "./ProfileForm";
import { DailySummary } from "./DailySummary";
import { sumDay } from "../domain/sumDay";
import { createLocalRepository } from "../data/localRepository";
import { recommend, targetsForDate, type PersonalSettings } from "../domain/recommendations";

const adult = { ageYears: 30, sex: "male" as const, heightCm: 175, weightKg: 65, healthyAdult: true, pregnantOrLactating: false };
describe("special conditions and complete reference flow", () => {
  it("shows explicit none only for new profiles, opens one entry and saves compatible multi-selection", async () => {
    const repo = createLocalRepository({ getItem: () => null, setItem: () => {} });
    let saved: PersonalSettings | undefined;
    render(<ProfileForm target={null} today="2026-10-28" onDirty={() => {}} onSave={async (value) => { saved = value; await repo.savePersonalSettings(value, "2026-10-28"); }} />);
    expect(screen.queryByLabelText("我是一般健康成人")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /特殊情况.*无特殊情况/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: "孕期" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "有疾病或需遵医嘱饮食" }));
    expect(screen.getByRole("checkbox", { name: "无特殊情况（默认）" })).not.toBeChecked();
    expect(saved).toBeUndefined();
    fireEvent.click(screen.getByRole("button", { name: "完成选择" }));
    fireEvent.click(screen.getByRole("button", { name: "仅保存资料" }));
    await waitFor(() => expect(saved?.profile).toMatchObject({ specialConditions: ["pregnancy", "medicalDiet"], healthyAdult: false, pregnantOrLactating: true }));
  });
  it("keeps loaded unknown uncertain and none/unsure mutually exclusive with special states", () => {
    render(<ProfileForm personal={{ profile: {}, versions: [] }} target={null} today="2026-10-28" onDirty={() => {}} onSave={async () => {}} />);
    fireEvent.click(screen.getByRole("button", { name: /特殊情况.*暂不确定/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: "哺乳期" }));
    expect(screen.getByRole("checkbox", { name: "暂不确定" })).not.toBeChecked();
    fireEvent.click(screen.getByRole("checkbox", { name: "暂不确定" }));
    expect(screen.getByRole("checkbox", { name: "哺乳期" })).not.toBeChecked();
    fireEvent.click(screen.getByRole("checkbox", { name: "无特殊情况（默认）" }));
    expect(screen.getByRole("checkbox", { name: "暂不确定" })).not.toBeChecked();
    fireEvent.keyDown(screen.getByRole("checkbox", { name: "无特殊情况（默认）" }), { key: "Escape" });
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
    expect(screen.getByRole("button", { name: /特殊情况.*无特殊情况/ })).toHaveFocus();
  });
  it("previews ordered complete nutrients with ratios when auto energy is unavailable", () => {
    render(<ProfileForm personal={{ profile: adult, versions: [] }} target={null} today="2026-10-28" onDirty={() => {}} onSave={async () => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "预览维持体重参考" }));
    const preview = screen.getByRole("heading", { name: "参考预览" }).parentElement!;
    expect(preview.textContent).toMatch(/蛋白质.*碳水.*脂肪.*膳食纤维/);
    expect(within(preview).getByText(/20–30%E.*补充能量基准后可换算为g/)).toBeInTheDocument();
    expect(within(preview).getByText(/50–65%E/)).toBeInTheDocument();
    expect(within(preview).getByText(/维生素 C/)).toBeInTheDocument();
  });
  it("shows manual energy basis in preview while keeping stored recommendation inputs unchanged", () => {
    render(<ProfileForm personal={{ profile: adult, versions: [], legacyTarget: 2250 }} target={2250} today="2026-10-28" onDirty={() => {}} onSave={async () => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "预览维持体重参考" }));
    expect(screen.getByText(/能量基准：手动目标.*2,250/)).toBeInTheDocument();
    expect(screen.getByText(/脂肪：50–75 g/)).toBeInTheDocument();
  });
  it.each([
    { name: "manual grams", fat: 80, carbs: 150 },
    { name: "explicit null clears", fat: null, carbs: null },
  ])("previews the actual retained $name and adoption/reload agrees", async ({ fat, carbs }) => {
    const memory = new Map<string, string>();
    const storage = {
      getItem: (key: string) => memory.get(key) ?? null,
      setItem: (key: string, value: string) => { memory.set(key, value); },
    };
    const repo = createLocalRepository(storage);
    await repo.savePersonalSettings({
      profile: adult,
      versions: [{ effectiveDate: "2026-10-27", origin: "manual", manualOverrides: { energy: 2250, fat, carbs } }],
    }, "2026-10-28");
    const before = (await repo.load()).settings.personal!;
    const view = render(<ProfileForm personal={before} target={2250} today="2026-10-28" onDirty={() => {}} onSave={(value) => repo.savePersonalSettings(value, "2026-10-28")} />);
    fireEvent.click(screen.getByRole("button", { name: "预览维持体重参考" }));
    if (fat === null) {
      expect(screen.getAllByText(/已手动清除.*采用后保持为空/)).toHaveLength(2);
    } else {
      expect(screen.getByText(/脂肪：80 g.*自定义目标/)).toBeInTheDocument();
      expect(screen.getByText(/碳水：150 g.*自定义目标/)).toBeInTheDocument();
    }
    expect(screen.queryByText(/脂肪：50–75 g/)).not.toBeInTheDocument();
    expect(screen.queryByText(/碳水：281.3–365.6 g/)).not.toBeInTheDocument();
    expect((await repo.load()).settings.personal?.versions).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "采用这份参考" }));
    await screen.findByText("参考已采用，从今天生效。");
    const reloaded = (await createLocalRepository(storage).load()).settings;
    const effective = targetsForDate(reloaded, "2026-10-28");
    expect(effective.fat?.value).toBe(fat ?? undefined);
    expect(effective.carbs?.value).toBe(carbs ?? undefined);
    expect(reloaded.personal?.versions).toHaveLength(2);
    expect(reloaded.personal?.versions[0]).toEqual(before.versions[0]);
    view.unmount();
    render(<ProfileForm personal={reloaded.personal} target={2250} today="2026-10-28" onDirty={() => {}} onSave={(value) => repo.savePersonalSettings(value, "2026-10-28")} />);
    fireEvent.click(screen.getByRole("button", { name: "预览维持体重参考" }));
    if (fat === null) expect(screen.getAllByText(/已手动清除.*采用后保持为空/)).toHaveLength(2);
    else expect(screen.getByText(/脂肪：80 g.*自定义目标/)).toBeInTheDocument();
  });
  it.each([
    { ...adult, ageYears: 50, activity: "light" as const },
    { ...adult, weightKg: 90, activity: "light" as const },
  ])("keeps ordinary nutrition ratios when profile exceeds the energy study ($ageYears years, $weightKg kg)", (profile) => {
    render(<ProfileForm personal={{ profile, versions: [] }} target={null} today="2026-10-28" onDirty={() => {}} onSave={async () => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "预览维持体重参考" }));
    expect(screen.getByText(/20–30%E/)).toBeInTheDocument();
    expect(screen.getByText(/50–65%E/)).toBeInTheDocument();
    expect(screen.getByText(/蛋白质：65 g/)).toBeInTheDocument();
    expect(screen.queryByText(/能量基准：个人估算/)).not.toBeInTheDocument();
  });
  it("labels a retained adopted energy baseline as estimated instead of calling it manual", () => {
    const reference = recommend({ ...adult, activity: "light" });
    render(<ProfileForm personal={{ profile: { ...adult, ageYears: 50 }, versions: [{ effectiveDate: "2026-10-27", origin: "reference", reference, manualOverrides: {} }] }} target={2250} today="2026-10-28" onDirty={() => {}} onSave={async () => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "预览维持体重参考" }));
    expect(screen.getByText(/能量基准：个人估算.*2,250/)).toBeInTheDocument();
  });
  it("shows every daily core reference or an action and uses only adopted nutrient snapshots for ratio explanations", () => {
    const ref = recommend(adult);
    const view = render(<DailySummary summary={sumDay([], "2026-10-28")} count={0} target={null} references={ref.nutrients} onTarget={() => {}} />);
    expect(screen.getByText(/20–30%E/)).toBeInTheDocument();
    expect(screen.getByText(/50–65%E/)).toBeInTheDocument();
    const cards = screen.getByRole("region", { name: "当日营养摄入" });
    expect(cards.textContent).toMatch(/蛋白质.*碳水.*脂肪.*膳食纤维/);
    view.rerender(<DailySummary summary={sumDay([], "2026-10-28")} count={0} target={2250} references={targetsForDate({ dailyEnergyTarget: 2250 }, "2026-10-28")} onTarget={() => {}} />);
    expect(screen.queryByText(/20–30%E/)).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "设置营养参考或目标" })).toHaveLength(4);
    expect(screen.getAllByText(/尚无已采用的普通成人营养参考/)).toHaveLength(4);
  });
  it("out of scope preview explains every absent macro and offers manual targets", () => {
    const reference = recommend({ ...adult, activity: "light" });
    render(<ProfileForm personal={{ profile: { ...adult, healthyAdult: false }, versions: [{ effectiveDate: "2026-10-27", origin: "reference", reference, manualOverrides: {} }] }} target={2250} today="2026-10-28" onDirty={() => {}} onSave={async () => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "预览维持体重参考" }));
    expect(screen.queryByText(/20–30%E/)).not.toBeInTheDocument();
    const preview = screen.getByRole("heading", { name: "参考预览" }).parentElement!;
    expect(preview.textContent).toMatch(/蛋白质.*碳水.*脂肪.*膳食纤维/);
    expect(within(preview).getAllByText(/不适用普通成人参考.*手动目标/)).toHaveLength(4);
    expect(within(preview).queryByText(/脂肪：50–75 g/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "采用这份参考" })).not.toBeInTheDocument();
  });
});

it("shares special-condition dismissal with the single chooser and never submits while selecting", () => {
  render(<ProfileForm target={null} today="2026-10-28" onDirty={() => {}} onSave={async () => { throw Error("unexpected save"); }} />);
  fireEvent.click(screen.getByRole("button", { name: /特殊情况.*无特殊情况/ }));
  const trigger = screen.getByRole("button", { name: /特殊情况.*无特殊情况/ });
  expect(document.getElementById(trigger.getAttribute("aria-controls")!)).toHaveAttribute("role", "dialog");
  fireEvent.pointerDown(screen.getByRole("button", { name: "仅保存资料" }));
  expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
  fireEvent.click(screen.getByRole("button", { name: /特殊情况.*无特殊情况/ }));
  fireEvent.click(screen.getByRole("combobox", { name: "公式使用的性别" }));
  expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
  expect(screen.getByRole("listbox")).toBeInTheDocument();
});
