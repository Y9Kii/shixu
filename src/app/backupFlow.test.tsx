import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { expect, it } from "vitest";
import { FitnessApp } from "./FitnessApp";
import { createLocalBackup } from "../features/nutrition/data/localBackup";
import { createLocalRepository } from "../features/nutrition/data/localRepository";
import { createLocalPersonalFoodRepository } from "../features/nutrition/data/localPersonalFoodRepository";
import { inputWithFacts, memoryStorage } from "../test/fixtures";

it("restores through settings then reloads profile fields and renders recovered meals through the production app", async () => {
  window.history.replaceState(null, "", "#settings");
  const source = memoryStorage(), sourceRepo = createLocalRepository(source);
  const input = { ...inputWithFacts({ energy: 241.123456 }), date: "2026-12-04", name: "隔离恢复测试餐" };
  const original = await sourceRepo.create(input, "fixture");
  await sourceRepo.setTarget(2100.25, { effectiveDate: "2026-12-04", personal: { profile: { ageYears: 33, heightCm: 170.25 }, versions: [] } });
  const file = new File([await createLocalBackup(source).exportFile()], "isolated.json", { type: "application/json" });
  const target = memoryStorage(), repository = createLocalRepository(target);
  render(<FitnessApp repository={repository} personalRepository={createLocalPersonalFoodRepository(target)} backup={createLocalBackup(target)} today="2026-12-04" homeDesign="converged" coreDesign="editorial" />);
  fireEvent.change(await screen.findByLabelText("选择食序备份"), { target: { files: [file] } });
  await screen.findByText("备份预览");
  fireEvent.click(screen.getByRole("button", { name: "恢复餐食与资料目标" }));
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "确认恢复" }));
  await waitFor(() => expect(screen.getByLabelText("年龄 · 周岁")).toHaveValue("33"));
  await waitFor(() => expect(screen.getByLabelText("每日热量目标")).toHaveValue("2100.25"));
  fireEvent.click(screen.getAllByRole("link", { name: "饮食" })[0]);
  expect(await screen.findByRole("button", { name: "查看隔离恢复测试餐" })).toBeInTheDocument();
  expect((await repository.load()).records[0]).toEqual(original);
});

it("does not expose real storage backup in an app instance without explicit injection", async () => {
  window.history.replaceState(null, "", "#settings");
  render(<FitnessApp repository={createLocalRepository(memoryStorage())} personalRepository={createLocalPersonalFoodRepository(memoryStorage())} today="2026-12-04" />);
  await screen.findByRole("button", { name: "保存目标" });
  expect(screen.queryByLabelText("选择食序备份")).not.toBeInTheDocument();
});
