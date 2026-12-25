/// <reference types="node" />
import { render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { AppShell } from "./AppShell";

test.each(["应用导航", "手机应用导航"])("%s has three top-level links", (name) => {
  render(<AppShell active="today" onNavigate={() => {}}>内容</AppShell>);

  const navigation = within(screen.getByRole("navigation", { name }));
  expect(navigation.getAllByRole("link")).toHaveLength(3);
});

test.each(["应用导航", "手机应用导航"])("%s selects diet on the meal history route", (name) => {
  render(<AppShell active="meals" onNavigate={() => {}}>内容</AppShell>);

  const navigation = within(screen.getByRole("navigation", { name }));
  expect(navigation.getByRole("link", { name: "饮食" })).toHaveAttribute("aria-current", "page");
  expect(navigation.getByRole("link", { name: "饮食" })).toHaveAttribute("href", "#today");
});

test("mobile navigation and workspace reserve space for the scaled label and safe area", () => {
  const appStyles = readFileSync("src/styles/app.css", "utf8");
  expect(appStyles).toMatch(/--mobile-nav-label-line-height:\s*[\d.]+rem;/);
  expect(appStyles).toMatch(/--mobile-nav-height:[^;]*var\(--mobile-nav-label-line-height\)[^;]*env\(safe-area-inset-bottom\)/);
  expect(appStyles).toMatch(/\.mobile-nav a\s*\{[^}]*line-height:\s*var\(--mobile-nav-label-line-height\)/);
  expect(appStyles).toMatch(/\.mobile-nav\s*\{[^}]*min-height:\s*var\(--mobile-nav-height\)/);
  expect(appStyles).toMatch(/\.workspace\s*\{[^}]*padding-bottom:\s*var\(--mobile-nav-height\)/);
});
