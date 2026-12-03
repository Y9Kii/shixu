import userEvent from "@testing-library/user-event";
import { chooseRecordingMode } from "../../test/chooseRecordingMode";
import { chooseElementOption, expectSelectedOption } from "../../test/chooseOption";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { it, expect, vi } from "vitest";
import { FoodMealEditor } from "./components/FoodMealEditor";
async function openManualRecipe() {
  await chooseRecordingMode(userEvent.setup(), "整道菜");
  fireEvent.click(screen.getByRole("button", { name: /按食物详细计算/ }));
}
function openIngredientDetails() {
  screen.getAllByRole("button", { name: "详情" }).filter(button => button.getAttribute("aria-expanded") === "false").forEach(button => fireEvent.click(button));
}
function customShare() {
  chooseElementOption(screen.getByLabelText("本人份额"), "custom");
}
it("offers optional recipe entry, editable ingredient and share with sources", async () => {
  render(
    <FoodMealEditor
      date="2026-10-28"
      onDirty={() => {}}
      onSave={async () => {}}
      onCancel={() => {}}
    />,
  );
  await openManualRecipe();
  customShare();
  expect(screen.getByLabelText("本人食用份数")).toHaveValue("1");
  fireEvent.click(screen.getByRole("button", { name: "添加原料 / 油 / 配料" }));
  expect(screen.getAllByLabelText("食物名称").length).toBeGreaterThan(0);
  expect(screen.getByText(/未调整烹饪损耗/)).toBeInTheDocument();
});
import { createLocalRepository } from "./data/localRepository";
import { memoryStorage } from "../../test/fixtures";
import { newMealInput } from "./domain/defaults";
import { newFoodItem } from "./domain/food";
import { newRecipe } from "./domain/recipe";
import { sumDay } from "./domain/sumDay";
import { waitFor } from "@testing-library/react";

it.each(["saved", "reused"] as const)("keeps the %s dish editor after its only row is removed", async source => {
  const repository = createLocalRepository(memoryStorage());
  const dish = { ...newFoodItem("炒番茄"), recipe: { ...newRecipe(), ingredients: [newFoodItem("番茄")] } };
  const input = { ...newMealInput("2026-10-28"), name: "午餐", items: [dish] };
  await repository.create(input, "existing-dish");
  const record = (await repository.load()).records[0];
  const existing = source === "saved" ? { record } : { seed: record.input };
  render(<FoodMealEditor {...existing} date="2026-10-28" onDirty={() => {}} onSave={async () => {}} onCancel={() => {}} />);

  expect(screen.getByLabelText("菜名")).toHaveValue("炒番茄");
  fireEvent.click(screen.getByRole("button", { name: "移除这道菜" }));
  expect(screen.getByLabelText(/用餐日期/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "整餐标注" })).toBeVisible();
  expect(screen.getByRole("button", { name: "确认记录" })).toBeVisible();
});

it("saves, reloads and edits a recipe with raw source, notes and one day total", async () => {
  const storage = memoryStorage();
  const repository = createLocalRepository(storage);
  const ingredient = {
    ...newFoodItem("番茄"),
    quantity: { amount: 200, unit: "g" as const },
    reference: {
      catalogId: "usda:170457",
      preparationConfirmed: true,
      portionConfirmed: true,
      gramsPerUnit: null,
    },
  };
  const dish = {
    ...newFoodItem("炒番茄"),
    recipe: { ...newRecipe(), ingredients: [ingredient] },
    preparation: { method: "炒", note: "少盐" },
  };
  const input = { ...newMealInput("2026-10-28"), name: "午餐", items: [dish] };
  await repository.create(input, "recipe-save");
  const loaded = await createLocalRepository(storage).load();
  expect(sumDay(loaded.records, "2026-10-28").energy?.knownTotal).toBe(36);
  const record = loaded.records[0];
  const save = async (next: import("./domain/types").MealInput) => {
    await repository.update(record.id, next, record.revision);
  };
  render(
    <FoodMealEditor
      record={record}
      date="2026-10-28"
      onDirty={() => {}}
      onSave={save}
      onCancel={() => {}}
    />,
  );
  const dishPreparation = screen.getByText("菜品做法与说明", { selector: "summary" }).closest("details")!;
  expect(within(dishPreparation).getByLabelText("特殊菜名/做法")).toHaveValue("少盐");
  customShare();
  fireEvent.change(screen.getByLabelText("本人食用份数"), {
    target: { value: "1" },
  });
  fireEvent.change(screen.getByLabelText("整锅总份数"), {
    target: { value: "2" },
  });
  fireEvent.click(screen.getByRole("button", { name: "确认记录" }));
  await waitFor(async () =>
    expect((await repository.load()).records[0].revision).toBe(2),
  );
  expect(
    sumDay((await repository.load()).records, "2026-10-28").energy?.knownTotal,
  ).toBe(18);
});
it("blocks cooked weight without total and keeps blank new ingredients editable", async () => {
  const save = vi.fn();
  render(
    <FoodMealEditor
      date="2026-10-28"
      onDirty={() => {}}
      onSave={save}
      onCancel={() => {}}
    />,
  );
  await openManualRecipe();
  customShare();
  chooseElementOption(screen.getByLabelText("本人份量方式"), "cookedWeight");
  fireEvent.click(screen.getByRole("button", { name: "确认记录" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("成品");
  expect(save).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "添加原料 / 油 / 配料" }));
  expect(screen.getAllByLabelText("食物名称")).toHaveLength(2);
});
it("calculates the literal recipe through ingredient source choices and half share", async () => {
  render(
    <FoodMealEditor
      date="2026-10-28"
      onDirty={() => {}}
      onSave={async () => {}}
      onCancel={() => {}}
    />,
  );
  await openManualRecipe();
  for (const [i, name, id, grams] of [
    [0, "番茄", "usda:170457", "200"],
    [1, "鸡蛋", "usda:171287", "100"],
    [2, "橄榄油", "usda:171413", "10"],
  ] as const) {
    if (i > 0)
      fireEvent.click(
        screen.getByRole("button", { name: "添加原料 / 油 / 配料" }),
      );
    fireEvent.change(screen.getAllByLabelText("食物名称")[i], {
      target: { value: name },
    });
    fireEvent.change(screen.getAllByLabelText("食用数量")[i], {
      target: { value: grams },
    });
    openIngredientDetails();
    chooseElementOption(screen.getAllByLabelText("营养参考来源")[i], id);
  }
  expect(screen.getByTestId("meal-preview")).toHaveTextContent("267.4 kcal");
  customShare();
  fireEvent.change(screen.getByLabelText("整锅总份数"), {
    target: { value: "2" },
  });
  expect(screen.getByTestId("meal-preview")).toHaveTextContent("133.7 kcal");
});
it("recipe ingredients invalidate stale unit and preparation assumptions through UI", async () => {
  render(
    <FoodMealEditor
      date="2026-10-28"
      onDirty={() => {}}
      onSave={async () => {}}
      onCancel={() => {}}
    />,
  );
  await openManualRecipe();
  fireEvent.change(screen.getByLabelText("食物名称"), {
    target: { value: "煮鸡蛋" },
  });
  fireEvent.change(screen.getByLabelText("食用数量"), {
    target: { value: "1" },
  });
  chooseElementOption(screen.getByLabelText("食用单位"), "piece");
  expect(screen.getByTestId("meal-preview")).toHaveTextContent("77.5 kcal");
  fireEvent.change(screen.getByLabelText("食用数量"), {
    target: { value: "2" },
  });
  expect(screen.getByTestId("meal-preview")).toHaveTextContent("155 kcal");
  chooseElementOption(screen.getByLabelText("食用单位"), "package");
  openIngredientDetails();
  expect(screen.getByTestId("meal-preview")).toHaveTextContent("热量待补充");
  expect(screen.getByLabelText("每单位可食部克重")).toHaveValue("");
  chooseElementOption(screen.getByLabelText("食用单位"), "piece");
  fireEvent.change(screen.getByLabelText("食物名称"), {
    target: { value: "蒸鸡蛋" },
  });
  const ingredient = screen.getByDisplayValue("蒸鸡蛋").closest("fieldset")!;
  expectSelectedOption(within(ingredient).getByLabelText("做法"), "蒸");
  expect(screen.getByTestId("meal-preview")).toHaveTextContent("热量待补充");
});
it("keeps optional empty preparation notes collapsed and allows expanding to edit", async () => {
  render(
    <FoodMealEditor
      date="2026-10-28"
      onDirty={() => {}}
      onSave={async () => {}}
      onCancel={() => {}}
    />,
  );
  await chooseRecordingMode(userEvent.setup(), "食物与份量");
  fireEvent.click(screen.getByRole("button", { name: "整理食物" }));
  fireEvent.click(screen.getByRole("button", { name: "手动添加食物" }));
  const field = screen.getByLabelText("特殊菜名/做法");
  const detail = field.closest("details");
  expect(detail).not.toBeNull();
  expect(detail).not.toHaveAttribute("open");
  fireEvent.click(
    screen.getByText("特殊菜名/做法（选填）", { selector: "summary" }),
  );
  fireEvent.change(field, { target: { value: "少盐" } });
  expect(detail).toHaveAttribute("open");
  expect(field).toHaveValue("少盐");
});
it("recipe ingredient explicit source and none survive building and saved reload", async () => {
  const repository = createLocalRepository(memoryStorage());
  const save = vi.fn(async (input: import("./domain/types").MealInput) => { await repository.create(input, "source-none"); });
  const view = render(<FoodMealEditor date="2026-10-28" onDirty={() => {}} onSave={save} onCancel={() => {}} />);
  await openManualRecipe();
  fireEvent.change(screen.getByLabelText("食物名称"), { target: { value: "鸡蛋" } });
  fireEvent.change(screen.getByLabelText("食用数量"), { target: { value: "100" } });
  openIngredientDetails();
  chooseElementOption(screen.getByLabelText("营养参考来源"), "usda:173424");
  expect(screen.getByTestId("meal-preview")).toHaveTextContent("155");
  chooseElementOption(screen.getByLabelText("营养参考来源"), "");
  expect(screen.getByTestId("meal-preview")).toHaveTextContent("待补充");
  fireEvent.click(screen.getByRole("button", { name: "确认记录" }));
  await waitFor(() => expect(save).toHaveBeenCalled());
  const record = (await repository.load()).records[0];
  expect(record.input.items![0].recipe!.ingredients[0].reference).toBeNull();
  view.unmount();
  render(<FoodMealEditor record={record} date="2026-10-28" onDirty={() => {}} onSave={async () => {}} onCancel={() => {}} />);
  openIngredientDetails();
  expectSelectedOption(screen.getByLabelText("营养参考来源"), "");
  expect(screen.getByTestId("meal-preview")).toHaveTextContent("待补充");
});
