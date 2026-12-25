import { chooseElementOption } from "../../../test/chooseOption";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { FitnessApp } from "../../../app/FitnessApp";
import { createLocalRepository } from "../data/localRepository";
describe("personal reference settings", () => {
  it("previews before adopting, reloads, and profile edits retain custom goals", async () => {
    window.location.hash = "#settings";
    const data = new Map<string, string>();
    const repo = createLocalRepository({
      getItem: (k) => data.get(k) ?? null,
      setItem: (k, v) => {
        data.set(k, v);
      },
    });
    const view = render(<FitnessApp repository={repo} today="2026-10-28" />);
    await screen.findByLabelText("年龄 · 周岁");
    fireEvent.change(screen.getByLabelText("年龄 · 周岁"), {
      target: { value: "30" },
    });
    chooseElementOption(screen.getByLabelText("公式使用的性别"), "male");
    fireEvent.change(screen.getByLabelText("身高 · cm"), {
      target: { value: "175" },
    });
    fireEvent.change(screen.getByLabelText("体重 · kg"), {
      target: { value: "65" },
    });
    chooseElementOption(screen.getByLabelText("日常总体活动"), "light");
    expect(screen.getByRole("button", { name: /特殊情况.*无特殊情况/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "预览维持体重参考" }));
    expect(await screen.findByText(/2,250 kcal/)).toBeInTheDocument();
    expect((await repo.load()).settings.dailyEnergyTarget).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "采用这份参考" }));
    await waitFor(async () =>
      expect((await repo.load()).settings.dailyEnergyTarget).toBe(2250),
    );
    await screen.findByText("参考已采用，从今天生效。");
    fireEvent.change(screen.getByLabelText("每日热量目标"), {
      target: { value: "2100" },
    });
    fireEvent.click(screen.getByRole("button", { name: "保存目标" }));
    await waitFor(async () =>
      expect((await repo.load()).settings.dailyEnergyTarget).toBe(2100),
    );
    fireEvent.change(screen.getByLabelText("体重 · kg"), {
      target: { value: "66" },
    });
    fireEvent.click(screen.getByRole("button", { name: "仅保存资料" }));
    await waitFor(async () =>
      expect((await repo.load()).settings.personal?.profile?.weightKg).toBe(66),
    );
    expect((await repo.load()).settings.dailyEnergyTarget).toBe(2100);
    view.unmount();
    render(<FitnessApp repository={repo} today="2026-10-28" />);
    expect(await screen.findByLabelText("每日热量目标")).toHaveValue("2100");
  });
});

it("shows partial intake honestly beside a range without a precise deficit", async () => {
  window.location.hash = "#today";
  const { DailySummary } = await import("./DailySummary");
  const { sumDay } = await import("../domain/sumDay");
  const { recommend } = await import("../domain/recommendations");
  const summary = sumDay([], "2026-10-28");
  summary.protein = {
    label: "蛋白质",
    unit: "g",
    knownTotal: 10,
    knownMeals: 1,
    missingMeals: 1,
    hasEstimate: false,
  };
  const ref = recommend({
    ageYears: 30,
    sex: "male",
    heightCm: 175,
    weightKg: 65,
    activity: "light",
    healthyAdult: true,
    pregnantOrLactating: false,
  });
  render(
    <DailySummary
      summary={summary}
      count={2}
      target={2250}
      references={ref.nutrients}
      onTarget={() => {}}
    />,
  );
  expect(screen.getByText("已知小计 · 1 餐数据不全")).toBeInTheDocument();
  expect(screen.getByText(/50–75 g/)).toBeInTheDocument();
  expect(screen.queryByText(/还差|你缺乏/)).not.toBeInTheDocument();
});

it("saving targets does not discard unsaved profile edits on navigation", async () => {
  window.location.hash = "#settings";
  const memory = new Map<string, string>();
  const repo = createLocalRepository({
    getItem: (k) => memory.get(k) ?? null,
    setItem: (k, v) => {
      memory.set(k, v);
    },
  });
  render(<FitnessApp repository={repo} today="2026-10-28" />);
  fireEvent.change(await screen.findByLabelText("体重 · kg"), {
    target: { value: "66" },
  });
  fireEvent.change(screen.getByLabelText("每日热量目标"), {
    target: { value: "2100" },
  });
  fireEvent.click(screen.getByRole("button", { name: "保存目标" }));
  await screen.findByText("目标已保存");
  fireEvent.click(screen.getAllByRole("link", { name: "饮食" })[0]);
  expect(await screen.findByText("放弃尚未保存的修改？")).toBeInTheDocument();
  expect(screen.getByLabelText("体重 · kg")).toHaveValue("66");
});

it("adopting a nutrient-only preview keeps manual energy and absent custom macros", async () => {
  window.location.hash = "#settings";
  const { targetsForDate } = await import("../domain/recommendations");
  const data = new Map<string, string>();
  const repo = createLocalRepository({
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => {
      data.set(k, v);
    },
  });
  const profile = {
    ageYears: 50,
    sex: "male" as const,
    heightCm: 175,
    weightKg: 65,
    activity: "light" as const,
    healthyAdult: true,
    pregnantOrLactating: false,
  };
  await repo.setTarget(2100, {
    personal: {
      profile,
      versions: [
        {
          effectiveDate: "2026-10-27",
          origin: "manual",
          manualOverrides: { energy: 2100, protein: 80, fat: 60, carbs: 250 },
        },
      ],
    },
    effectiveDate: "2026-10-27",
  });
  const view = render(<FitnessApp repository={repo} today="2026-10-28" />);
  await screen.findByLabelText("年龄 · 周岁");
  fireEvent.click(screen.getByRole("button", { name: "预览维持体重参考" }));
  fireEvent.click(screen.getByRole("button", { name: "采用这份参考" }));
  await screen.findByText("参考已采用，从今天生效。");
  const settings = (await repo.load()).settings;
  expect(settings.dailyEnergyTarget).toBe(2100);
  expect(targetsForDate(settings, "2026-10-28").energy?.value).toBe(2100);
  expect(targetsForDate(settings, "2026-10-28").fat?.value).toBe(60);
  expect(targetsForDate(settings, "2026-10-28").carbs?.value).toBe(250);
  expect(targetsForDate(settings, "2026-10-28").protein?.value).toBe(65);
  expect(targetsForDate(settings, "2026-10-27").protein?.value).toBe(80);
  view.unmount();
  render(<FitnessApp repository={repo} today="2026-10-28" />);
  expect(await screen.findByLabelText("每日热量目标")).toHaveValue("2100");
});

it("expands original energy inputs and labels older references without a recorded snapshot", async () => {
  const { ReferenceDisplay } = await import("./ReferenceDisplay");
  const { recommend } = await import("../domain/recommendations");
  const reference = recommend({
    ageYears: 30,
    sex: "male",
    heightCm: 175,
    weightKg: 65,
    activity: "light",
    healthyAdult: true,
    pregnantOrLactating: false,
  }).energy!;
  const view = render(<ReferenceDisplay reference={reference} />);
  fireEvent.click(screen.getByText("来源"));
  expect(
    screen.getByText(/当时估能资料.*30 周岁.*175 cm.*65 kg/),
  ).toBeInTheDocument();
  view.unmount();
  delete reference.profileSnapshot;
  render(<ReferenceDisplay reference={reference} />);
  expect(screen.getByText(/当时资料未记录/)).toBeInTheDocument();
});
