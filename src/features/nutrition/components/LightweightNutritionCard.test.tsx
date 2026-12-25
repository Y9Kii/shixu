import "../../../test/fictionalCatalog";
import { render, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";
import { newFoodItem, type FoodUnit } from "../domain/food";
import { buildLocalFoodMatchPresentation } from "../domain/localFoodMatchPresentation";
import { LightweightNutritionCard } from "./LightweightNutritionCard";

function presentationFor(name: string, amount: number | null, unit: FoodUnit = "g") {
  const item = newFoodItem(name, "food-fixture");
  item.quantity = { amount, unit };
  const presentation = buildLocalFoodMatchPresentation(item, []);
  if (presentation.status === "superseded") throw new Error("Expected a local match presentation");
  return presentation;
}

it("presents energy before the four nutrients without inline clarification", () => {
  render(<LightweightNutritionCard presentation={presentationFor("虚构云片", 100)} />);

  const card = within(screen.getByRole("region", { name: "本餐营养" }));
  expect(screen.getAllByRole("region")).toHaveLength(1);
  const energy = card.getByText("71–82 kcal");
  const nutrients = card.getByText("营养物质");
  expect(energy).toBeVisible();
  expect(energy.compareDocumentPosition(nutrients) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(card.getByText("蛋白质")).toBeVisible();
  expect(card.getByText("3.2–4 g")).toBeVisible();
  expect(card.getByText("脂肪")).toBeVisible();
  expect(card.getByText("1.1–2.4 g")).toBeVisible();
  expect(card.getByText("碳水")).toBeVisible();
  expect(card.getByText("膳食纤维")).toBeVisible();
  expect(card.getAllByText("0 g")).toHaveLength(2);
  expect(card.queryByText("已知范围")).not.toBeInTheDocument();

  expect(card.queryAllByRole("button")).toHaveLength(0);
});

it("formats point values with at most one decimal and omits an unnecessary question", () => {
  render(<LightweightNutritionCard presentation={presentationFor("虚构星粒", 200)} />);

  expect(screen.getByText("160 kcal")).toBeVisible();
  expect(screen.getByText("2.4 g")).toBeVisible();
  expect(screen.getByText("0.6 g")).toBeVisible();
  expect(screen.getByText("5.2 g")).toBeVisible();
  expect(screen.getByText("3.6 g")).toBeVisible();
  expect(screen.queryByText("帮助算得更准")).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "不确定" })).not.toBeInTheDocument();
});

it("keeps a known zero visible", () => {
  render(<LightweightNutritionCard presentation={presentationFor("虚构星粒", 0)} />);

  expect(screen.getByText("0 kcal")).toBeVisible();
  expect(screen.getAllByText("0 g")).toHaveLength(4);
  expect(screen.queryByText("待补")).not.toBeInTheDocument();
});

it("marks each partial interval as a known range", () => {
  const presentation = presentationFor("虚构云片", 100);
  if (presentation.status !== "ready") throw new Error("Expected a ready presentation");
  // The adapter currently supplies complete intervals. Exercise the card's partial-interval contract.
  const range = {
    ...presentation.range,
    energy: { ...presentation.range.energy, complete: false },
    protein: { ...presentation.range.protein, complete: false },
  };
  render(<LightweightNutritionCard presentation={{ ...presentation, range }} />);

  expect(screen.getByText("71–82 kcal")).toBeVisible();
  expect(screen.getByText("3.2–4 g")).toBeVisible();
  expect(screen.getAllByText("已知范围")).toHaveLength(2);
  expect(screen.queryByText("完整")).not.toBeInTheDocument();
});

it.each([
  ["虚构星粒", null, "g", "补充实际食用量后可计算"],
  ["虚构星粒", 100, "serving", "当前份量单位还不能换算营养"],
  ["虚构星粒", 100, "ml", "当前单位不能直接换算营养"],
  ["虚构星粒", 1, "piece", "还缺少可食部或每个重量依据"],
  ["未收录食物xyz", 100, "g", "暂时没有可核对的本地食材参考"],
  ["番茄炒蛋", 100, "g", "暂时没有可核对的本地食材参考"],
] as const)("shows an honest message for %s with %s %s", (name, amount, unit, message) => {
  render(<LightweightNutritionCard presentation={presentationFor(name, amount, unit)} />);

  const card = within(screen.getByRole("region", { name: "本餐营养" }));
  expect(card.getByText(message)).toBeVisible();
  expect(card.getAllByText("待补")).toHaveLength(4);
  expect(card.queryByText(/\d\s*(?:kcal|g)$/)).not.toBeInTheDocument();
});

it("leaves reference details to the food result view", () => {
  const presentation = presentationFor("虚构云片", 100);
  render(<LightweightNutritionCard presentation={presentation} />);
  expect(screen.queryByText("查看参考食材")).not.toBeInTheDocument();
  for (const name of presentation.candidateNames) expect(screen.queryByText(name)).not.toBeInTheDocument();
});
