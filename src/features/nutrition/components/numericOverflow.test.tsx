import "../../../test/fictionalCatalog";
import { act, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { NutritionAmounts } from "./NutritionAmounts";
import { ChineseNutritionPresentation } from "./NutritionPresentation";
import { LightweightNutritionCard } from "./LightweightNutritionCard";
import { newFoodItem } from "../domain/food";
import { buildLocalFoodMatchPresentation } from "../domain/localFoodMatchPresentation";
import { newFact, newMealInput } from "../domain/defaults";

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
const hint = "数值较长，可左右滑动核对";
function amount(value: number) {
  return <ChineseNutritionPresentation value={true}><NutritionAmounts title="预览" nutrients={{...newMealInput("2026-12-03").nutrients,energy:{...newFact("energy"),value,source:"manual"}}}/></ChineseNutritionPresentation>;
}
it("does not suggest horizontal scrolling for a long value that fits", () => {
  vi.spyOn(HTMLElement.prototype,"clientWidth","get").mockReturnValue(300);
  vi.spyOn(HTMLElement.prototype,"scrollWidth","get").mockReturnValue(160);
  render(amount(9999000.1));
  expect(screen.queryByText(hint)).not.toBeInTheDocument();
  expect(screen.getByText("9,999,000.1")).not.toHaveAttribute("tabindex");
});
it("adds keyboard scrolling only for actual overflow and removes it after resizing", () => {
  let width=90; let notify=()=>{};
  vi.spyOn(HTMLElement.prototype,"clientWidth","get").mockImplementation(()=>width);
  vi.spyOn(HTMLElement.prototype,"scrollWidth","get").mockReturnValue(130);
  vi.stubGlobal("ResizeObserver",class { constructor(callback:()=>void){notify=callback;} observe(){} disconnect(){} });
  render(amount(1428.7));
  expect(screen.getByText(hint)).toBeVisible();
  expect(screen.getByText("1,428.7")).toHaveAttribute("tabindex","0");
  width=200;act(()=>notify());
  expect(screen.queryByText(hint)).not.toBeInTheDocument();
  expect(screen.getByText("1,428.7")).not.toHaveAttribute("tabindex");
});


it("measures an interval when presentation changes without changing its amount", () => {
  vi.spyOn(HTMLElement.prototype,"clientWidth","get").mockReturnValue(90);
  vi.spyOn(HTMLElement.prototype,"scrollWidth","get").mockReturnValue(130);
  const item = newFoodItem("虚构云片","overflow-reference"); item.quantity={amount:100,unit:"g"};
  const presentation=buildLocalFoodMatchPresentation(item,[]);
  if(presentation.status!=="ready") throw Error("Expected test interval");
  const view=render(<ChineseNutritionPresentation value={false}><LightweightNutritionCard presentation={presentation}/></ChineseNutritionPresentation>);
  expect(screen.queryByText(hint)).not.toBeInTheDocument();
  view.rerender(<ChineseNutritionPresentation value={true}><LightweightNutritionCard presentation={presentation}/></ChineseNutritionPresentation>);
  expect(screen.getAllByText(hint).length).toBeGreaterThan(0);
  expect(screen.getByText("71–82")).toHaveAttribute("tabindex","0");
});
