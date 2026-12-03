import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FitnessApp } from "../../app/FitnessApp";
import { inputWithFacts, memoryStorage } from "../../test/fixtures";
import { createLocalRepository } from "./data/localRepository";

test("diet home opens nested history and keeps the diet nav selected", async () => {
  window.history.replaceState(null, "", "#today");
  const user = userEvent.setup();
  const repository = createLocalRepository(memoryStorage());
  await repository.create({ ...inputWithFacts({ energy: 104 }), date: "2026-11-20", name: "苹果" }, "diet-home-apple");
  render(<FitnessApp repository={repository} today="2026-11-20" />);

  const navigation = within(screen.getByRole("navigation", { name: "手机应用导航" }));
  const links = navigation.getAllByRole("link");
  expect(links).toHaveLength(3);
  expect(links[0]).toHaveAccessibleName("饮食");
  expect(links[1]).toHaveAccessibleName("训练");
  expect(links[2]).toHaveAccessibleName("我的");
  await user.click(await screen.findByRole("button", { name: "查看全部记录" }));
  expect(screen.getByRole("heading", { name: "饮食记录" })).toBeInTheDocument();
  expect(navigation.getByRole("link", { name: "饮食" })).toHaveAttribute("aria-current", "page");
  await user.click(screen.getByRole("button", { name: "返回饮食" }));
  expect(screen.getByRole("button", { name: "记一餐" })).toBeInTheDocument();
});
