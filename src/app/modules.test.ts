import { expect, test } from "vitest";
import { modules, topLevelModule } from "./modules";

test("maps meal history to the diet top-level section", () => {
  expect(modules.map(module => module.label)).toEqual(["饮食", "训练", "我的"]);
  expect(topLevelModule("meals")).toBe("today");
});
