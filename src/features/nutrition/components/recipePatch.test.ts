import { describe, it, expect } from "vitest";
import { newFoodItem, reviseFoodItem, type FoodItem } from "../domain/food";
import { newFact } from "../domain/defaults";
import { newRecipe } from "../domain/recipe";
import { factsDraft, itemDraft, buildItem, patchItemDraft } from "./foodEditorDraft";
import { calculateFoodItem } from "../domain/foodCalculation";
import { validateFoodItem } from "../domain/foodValidation";
import { buildLocalFoodMatchPresentation } from "../domain/localFoodMatchPresentation";
import { beginPackageDraft } from "./packageFoodDraft";

const leanAnswer = { facet: "cut", value: "tenderloinLeanOnly" } as const;
const fatAnswer = { facet: "cut", value: "tenderloinLeanAndFat" } as const;

function matchedPorkItem(answers = [leanAnswer]): FoodItem {
  const food = { ...newFoodItem("猪里脊"), quantity: { amount: 100, unit: "g" as const } };
  const match = buildLocalFoodMatchPresentation(food, answers);
  if (match.status !== "ready" || !match.evidence) throw new Error("expected pork evidence");
  return { ...food, localFoodMatch: match.evidence, reference: match.reference };
}

describe("draft local match evidence", () => {
  it("saves a cut answer with the reference used for nutrition totals", () => {
    const item = { ...newFoodItem("猪里脊"), quantity: { amount: 100, unit: "g" as const } };
    const built = buildItem(patchItemDraft(itemDraft(item), { localMatchAnswers: [leanAnswer] }), 0);

    expect(built.localFoodMatch?.answers).toEqual([leanAnswer]);
    expect(built.reference).toMatchObject({ catalogId: "usda:168249", matchMethod: "manual" });
    expect(calculateFoodItem(built).nutrients.energy.value).toBe(109);
    expect(itemDraft(built).localMatchAnswers).toEqual([leanAnswer]);
  });

  it("restores saved local answers and refreshes range after quantity changes", () => {
    const item = matchedPorkItem();
    const draft = itemDraft(item);
    expect(draft.localMatchAnswers).toEqual([leanAnswer]);
    expect(draft.localMatchAnswers[0]).not.toBe(item.localFoodMatch?.answers[0]);

    const built = buildItem(patchItemDraft(draft, { amount: "200" }), 0);
    expect(built.localFoodMatch?.range.energy).toMatchObject({ min: 218, max: 218 });
    expect(built.localFoodMatch?.answers).toEqual([leanAnswer]);
    expect(built.reference).toEqual(item.reference);
    expect(calculateFoodItem(built).nutrients.energy.value).toBe(218);
  });

  it("replaces a saved answer-derived reference when the cut answer changes", () => {
    const draft = itemDraft(matchedPorkItem());
    const built = buildItem(patchItemDraft(draft, { localMatchAnswers: [fatAnswer] }), 0);

    expect(built.localFoodMatch?.answers).toEqual([fatAnswer]);
    expect(built.reference?.catalogId).toBe("usda:168312");
    expect(calculateFoodItem(built).nutrients.energy.value).toBe(120);
    expect(itemDraft(built).localMatchAnswers).toEqual([fatAnswer]);
  });

  it("leaves the reference empty after the user selects no reference", () => {
    const draft = itemDraft(matchedPorkItem());
    const changed = patchItemDraft(draft, {
      localMatchAnswers: [fatAnswer],
      item: {
        ...draft.item,
        reference: null,
        preparation: { method: "未说明", note: "", referenceSelection: "none" },
      },
    });

    const built = buildItem(changed, 0);
    expect(built.reference).toBeNull();
    expect(built).not.toHaveProperty("localFoodMatch");
    expect(calculateFoodItem(built).nutrients.energy.value).toBeNull();
  });

  it.each([
    { name: "牛里脊" },
    { unit: "ml" as const },
  ])("clears stale answers and evidence after %j", patch => {
    const changed = patchItemDraft(itemDraft(matchedPorkItem()), patch);
    expect(changed.localMatchAnswers).toEqual([]);
    expect(changed.item).not.toHaveProperty("localFoodMatch");
    const built = buildItem(changed, 0);
    expect(built.localFoodMatch?.answers ?? []).toEqual([]);
    expect(built.reference).toBeNull();
    expect(calculateFoodItem(built).nutrients.energy.value).toBeNull();
  });

  it("discards an unresolved range when a package draft returns to the meal", () => {
    const item = matchedPorkItem([]);
    const packaged = buildItem(beginPackageDraft(itemDraft(item)), 0);

    expect(packaged.label?.entryMode).toBe("package");
    expect(packaged).not.toHaveProperty("localFoodMatch");
    expect(packaged.history).toHaveLength(1);
    expect(packaged.history[0].localFoodMatch).toEqual(item.localFoodMatch);
    expect(buildItem(itemDraft(packaged), 0)).toEqual(packaged);
  });

  it("uses a manual zero in place of an unresolved range", () => {
    const item = matchedPorkItem([]);
    const manualFacts = factsDraft({ energy: { ...newFact("energy"), value: 0, source: "manual" } }, "manual");
    const built = buildItem(patchItemDraft(itemDraft(item), { manualFacts }), 0);

    expect(built).not.toHaveProperty("localFoodMatch");
    expect(built.reference).toBeNull();
    expect(calculateFoodItem(built).nutrients.energy).toMatchObject({ value: 0, source: "manual" });
  });

  it("preserves an untouched range from a previous catalog snapshot", () => {
    const item = matchedPorkItem([]);
    item.localFoodMatch!.catalogSnapshot = "previous-snapshot";
    item.localFoodMatch!.range.energy.min = 106;
    const before = structuredClone(item);

    const built = buildItem(itemDraft(item), 0);
    expect(built).toEqual(before);
    expect(built.localFoodMatch).not.toBe(item.localFoodMatch);
  });

  it("keeps saved answers when a preparation note changes", () => {
    const item = matchedPorkItem();
    item.preparation = { method: "未说明", note: "" };
    const draft = itemDraft(item);
    const changed = patchItemDraft(draft, {
      item: { ...draft.item, preparation: { method: "未说明", note: "切片" } },
    });

    expect(buildItem(changed, 0).localFoodMatch).toEqual(item.localFoodMatch);
  });

  it("gives a changed explicit reference priority over the old range", () => {
    const item = matchedPorkItem();
    const draft = itemDraft(item);
    const reference = { ...item.reference!, catalogId: "usda:168312" };
    const changed = patchItemDraft(draft, {
      item: { ...draft.item, reference, preparation: { method: "未说明", note: "", referenceSelection: "explicit" } },
    });

    const built = buildItem(changed, 0);
    expect(built.reference).toEqual(reference);
    expect(built).not.toHaveProperty("localFoodMatch");
    expect(calculateFoodItem(built).nutrients.energy.value).toBe(120);
  });

  it("keeps an explicit selection of the original candidate after the answer changes", () => {
    const item = matchedPorkItem();
    const draft = itemDraft(item);
    const changed = patchItemDraft(draft, {
      localMatchAnswers: [fatAnswer],
      item: { ...draft.item, preparation: { method: "未说明", note: "", referenceSelection: "explicit" } },
    });

    const built = buildItem(changed, 0);
    expect(built.reference).toEqual(item.reference);
    expect(built).not.toHaveProperty("localFoodMatch");
  });
});

describe("shared ingredient patch", () => {
  function egg() {
    let row = itemDraft(newFoodItem("煮鸡蛋"));
    row.item.preparation = { method: "煮", note: "" };
    row.unit = "piece";
    row.amount = "1";
    row.grams = "50";
    return row;
  }
  it("invalidates count mapping on unit change and preparation on rename", () => {
    let row = egg();
    expect(calculateFoodItem(buildItem(row, 0)).nutrients.energy.value).toBe(
      77.5,
    );
    row = patchItemDraft(row, { unit: "package" });
    expect(row.grams).toBe("");
    expect(
      calculateFoodItem(buildItem(row, 0)).nutrients.energy.value,
    ).toBeNull();
    row = patchItemDraft(egg(), { name: "蒸鸡蛋" });
    expect(row.item.preparation?.method).toBe("蒸");
    expect(
      calculateFoodItem(buildItem(row, 0)).nutrients.energy.value,
    ).toBeNull();
  });
  it("retains valid mapping for amount only and clears explicit reference on rename", () => {
    let row = patchItemDraft(egg(), { amount: "2" });
    expect(calculateFoodItem(buildItem(row, 0)).nutrients.energy.value).toBe(
      155,
    );
    row.item.reference = {
      catalogId: "usda:171287",
      preparationConfirmed: true,
      portionConfirmed: true,
      gramsPerUnit: null,
    };
    expect(patchItemDraft(row, { name: "番茄" }).item.reference).toBeNull();
  });
  it("retains previous deleted ingredients in parent history and validates snapshots", () => {
    const item = newFoodItem("菜");
    item.recipe = {
      ...newRecipe(),
      ingredients: [newFoodItem("番茄"), newFoodItem("油")],
    };
    const next = reviseFoodItem(
      item,
      { recipe: { ...item.recipe, ingredients: [item.recipe.ingredients[0]] } },
      "删去油",
    );
    expect(next.history[0].recipe?.ingredients.map((i) => i.name)).toEqual([
      "番茄",
      "油",
    ]);
    const invalid = structuredClone(next);
    invalid.history[0].recipe!.ingredients[0].recipe = newRecipe();
    expect(() => validateFoodItem(invalid)).toThrow();
  });
});
it("validates source selection in current items and retained history", () => {
  const item = newFoodItem("鸡蛋");
  for (const referenceSelection of ["auto", "explicit", "none"] as const) {
    item.preparation = { method: "煮", note: "", referenceSelection };
    expect(() => validateFoodItem(item)).not.toThrow();
    const next = reviseFoodItem(item, { name: "蛋" }, "修改名称");
    expect(next.history[0].preparation?.referenceSelection).toBe(referenceSelection);
    Object.assign(next.history[0].preparation!, { referenceSelection: "invalid" });
    expect(() => validateFoodItem(next)).toThrow();
  }
  Object.assign(item.preparation!, { referenceSelection: "invalid" });
  expect(() => validateFoodItem(item)).toThrow();
});
it("renaming resets explicit choice; changing units only resets weight mapping", () => {
  let row = itemDraft(newFoodItem("鸡蛋"));
  row.item.preparation = { method: "未说明", note: "", referenceSelection: "explicit" };
  row.item.reference = { catalogId: "usda:173424", preparationConfirmed: true, portionConfirmed: true, gramsPerUnit: 50 };
  row.grams = "50";
  row.unit = "piece";
  row.amount = "1";
  expect(calculateFoodItem(buildItem(row, 0)).nutrients.energy.value).toBe(77.5);
  for (const patch of [{ name: "蒸鸡蛋" }, { unit: "package" as const }]) {
    const changed = patchItemDraft(row, patch);
    expect(changed.grams).toBe("");
    expect(changed.item.preparation?.referenceSelection).toBe(
      "name" in patch ? undefined : "explicit",
    );
    expect(calculateFoodItem(buildItem(changed, 0)).nutrients.energy.value).toBeNull();
  }
});
it("unit changes preserve none and explicit catalog choice while dropping old weight", () => {
  let row = itemDraft(newFoodItem("煮鸡蛋"));
  row.item.preparation = { method: "煮", note: "", referenceSelection: "none" };
  row.amount = "1";
  for (const unit of ["piece", "ml", "g"] as const) {
    row = patchItemDraft(row, { unit });
    expect(row.item.preparation?.referenceSelection).toBe("none");
    expect(row.grams).toBe("");
    expect(buildItem(row, 0).reference).toBeNull();
  }
  row.item.preparation!.referenceSelection = "explicit";
  row.item.reference = { catalogId: "usda:171287", preparationConfirmed: true, portionConfirmed: true, gramsPerUnit: 80, gramsPerUnitUnit: "piece" };
  row.grams = "80";
  for (const unit of ["ml", "serving", "package", "piece", "g"] as const) {
    row = patchItemDraft(row, { unit });
    const item = buildItem(row, 0);
    expect(item.reference?.catalogId).toBe("usda:171287");
    expect(row.grams).toBe("");
    if (unit !== "g") expect(calculateFoodItem(item).nutrients.energy.value).toBeNull();
    else expect(calculateFoodItem(item).nutrients.energy.value).toBe(1.43);
  }
});
