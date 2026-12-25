import "../../../test/fictionalCatalog";
import { expect, test } from "vitest";
import {
  newFoodItem,
  bindFoodNutrients,
  resolveFoodNutrient,
  reviseFoodItem,
  type FoodItem,
} from "./food";
import { parseFoodText } from "./foodParser";
import {
  calculateFoodItem,
  calculateFoodMeal,
  energyBreakdown,
} from "./foodCalculation";
import { newFact, newMealInput } from "./defaults";
import { normalizeIntake } from "./normalizeIntake";
import { sumDay } from "./sumDay";
import { editFact, validateMeal } from "./validation";
import type { NutrientKey, Nutrients } from "./types";
import { validateFoodItem } from "./foodValidation";
import type { NutritionRange } from "./nutritionRange";
import { buildItem, itemDraft, patchItemDraft } from "../components/foodEditorDraft";

function portion(amount=3):FoodItem {
  return {...newFoodItem("虚构星粒","test-item"),quantity:{unit:"piece",amount},
    reference:{catalogId:"test:c",gramsPerUnit:100,portionConfirmed:true,preparationConfirmed:true}};
}
function validItemWithLocalFoodMatch() {
  return {
    ...newFoodItem("虚构云片"),
    quantity: { amount: 100, unit: "g" },
    localFoodMatch: {
      version: 1,
      catalogSnapshot: "synthetic",
      query: "虚构云片",
      answers: [{ facet: "cut", value: "tenderloinLeanOnly" }],
      candidateIds: ["test:a"],
      quantity: { amount: 100, unit: "g", basis: "edible" },
      range: {
        energy: { min: 71, max: 71, complete: true, sourceIds: ["test:a"] },
        protein: { min: 3.2, max: 3.2, complete: true, sourceIds: ["test:a"] },
        fat: { min: 1.1, max: 1.1, complete: true, sourceIds: ["test:a"] },
        carbs: { min: 0, max: 0, complete: true, sourceIds: ["test:a"] },
        fiber: { min: 0, max: 0, complete: true, sourceIds: ["test:a"] },
      },
    },
  } satisfies FoodItem;
}

test("accepts an absent local match on old records and a bounded saved range", () => {
  const old = newFoodItem("苹果");
  old.history.push({ note: "旧记录" });
  expect(() => validateFoodItem(old)).not.toThrow();
  const revised = reviseFoodItem(old, { name: "青苹果" }, "修改食物名称");
  expect(revised.history.at(-1)).not.toHaveProperty("localFoodMatch");

  expect(() => validateFoodItem(validItemWithLocalFoodMatch())).not.toThrow();
});

test("accepts local match evidence with no answers and incomplete nutrient intervals", () => {
  const item = validItemWithLocalFoodMatch();
  item.localFoodMatch.answers = [];
  const range: NutritionRange = item.localFoodMatch.range;
  for (const interval of Object.values(range)) interval.complete = false;

  expect(() => validateFoodItem(item)).not.toThrow();
});

test.each([
  ["ml", "edible"],
  ["piece", "gross"],
] as const)("accepts a saved %s quantity with %s basis", (unit, basis) => {
  const item = validItemWithLocalFoodMatch();
  const withQuantity = {
    ...item,
    localFoodMatch: { ...item.localFoodMatch, quantity: { amount: 1, unit, basis } },
  } satisfies FoodItem;

  expect(() => validateFoodItem(withQuantity)).not.toThrow();
});

test.each([
  { version: 2 },
  { catalogSnapshot: "" },
  { query: " " },
  { answers: [{ facet: "invented", value: "x" }] },
  { answers: [{ facet: "cut", value: "a" }, { facet: "state", value: "b" }, { facet: "skin", value: "c" }] },
  { answers: [{ facet: "cut", value: "a" }, { facet: "cut", value: "b" }] },
  { answers: [{ facet: "cut", value: "" }] },
  { candidateIds: [] },
  { candidateIds: ["test:a", "test:a"] },
  { candidateIds: ["test:a", ""] },
  { candidateIds: ["test:a", "second", "third", "fourth"] },
  { quantity: { amount: -1, unit: "g", basis: "edible" } },
  { quantity: { amount: Infinity, unit: "g", basis: "edible" } },
  { quantity: { amount: 100, unit: "serving", basis: "edible" } },
  { quantity: { amount: 100, unit: "g", basis: "unknown" } },
  { range: { energy: { min: 2, max: 1, complete: true, sourceIds: ["test:a"] } } },
])("rejects invalid local match evidence %j in current and historical items", patch => {
  const item = validItemWithLocalFoodMatch();
  Object.assign(item.localFoodMatch, patch);
  expect(() => validateFoodItem(item)).toThrow();

  const old = newFoodItem("虚构云片");
  old.history.push({ note: "旧匹配", localFoodMatch: item.localFoodMatch });
  expect(() => validateFoodItem(old)).toThrow();
});

test.each([
  { min: 110 },
  { min: null },
  { max: NaN },
  { complete: "true" },
  { sourceIds: ["test:a", "test:a"] },
  { sourceIds: ["test:unknown"] },
])("rejects an invalid interval %j inside a complete saved range", patch => {
  const item = validItemWithLocalFoodMatch();
  Object.assign(item.localFoodMatch.range.energy, patch);
  expect(() => validateFoodItem(item)).toThrow();
});

test("revising food saves an independent copy of the evidence in answer order", () => {
  const original = validItemWithLocalFoodMatch();
  const item = {
    ...original,
    localFoodMatch: {
      ...original.localFoodMatch,
      answers: [
        { facet: "state", value: "raw" },
        { facet: "cut", value: "tenderloinLeanOnly" },
      ],
    },
  } satisfies FoodItem;
  const before = structuredClone(item.localFoodMatch);
  const revised = reviseFoodItem(item, { quantity: { amount: 200, unit: "g" } }, "修改食用量");
  expect(revised.history.at(-1)?.localFoodMatch).toEqual(before);

  item.localFoodMatch.range.energy.max = 120;
  expect(revised.history.at(-1)?.localFoodMatch).toEqual(before);
});

test("saving a new quantity archives the old local range once", () => {
  const item = validItemWithLocalFoodMatch();
  item.localFoodMatch!.answers=[];
  const original = structuredClone(item);
  const changed = buildItem(patchItemDraft(itemDraft(item), { amount: "200" }), 0);

  expect(changed.localFoodMatch?.quantity.amount).toBe(200);
  expect(changed.history).toHaveLength(1);
  expect(changed.history[0]).toMatchObject({ quantity: original.quantity, localFoodMatch: original.localFoodMatch });
  expect(buildItem(itemDraft(changed), 0)).toEqual(changed);
  expect(item).toEqual(original);
});

function facts(
  values: Partial<Record<NutrientKey, number>>,
  source: "label" | "manual" = "label",
): Partial<Nutrients> {
  return Object.fromEntries(
    Object.entries(values).map(([key, value]) => [
      key,
      { ...newFact(key as NutrientKey), value: value!, source },
    ]),
  );
}
test("unsafe derived energy ratios are unavailable without throwing or inventing a sector", () => {
  const nutrients = newMealInput("").nutrients;
  nutrients.energy.value = 1e308;
  nutrients.protein.value = 1e308;
  expect(() => energyBreakdown(nutrients)).not.toThrow();
  expect(energyBreakdown(nutrients)).toMatchObject({ protein: null, fat: null, carbs: null, other: null, complete: false });
});
test("overflowing sum of finite macro percentages makes the entire breakdown unavailable", () => {
  const nutrients = newMealInput("").nutrients;
  nutrients.energy.value = 1e-305;
  for (const key of ["protein", "fat", "carbs"] as const) nutrients[key].value = 33.4;
  expect(energyBreakdown(nutrients, { protein: 1, fat: 1, carbs: 1 })).toMatchObject({ protein: null, fat: null, carbs: null, other: null, complete: false });
});
test("bare protein is a partial contribution and same item explicit energy replaces it", () => {
  const item = {
    ...newFoodItem("蛋白质", "protein"),
    kind: "nutrient" as const,
    attribution: "independent" as const,
    manual: facts({ protein: 20 }, "manual"),
  };
  expect(calculateFoodItem(item).nutrients.energy).toMatchObject({
    value: 80,
    coverage: "partial",
  });
  expect(calculateFoodItem(item).nutrients.fat.value).toBeNull();
  item.manual.energy = { ...newFact("energy"), value: 120, source: "manual" };
  expect(calculateFoodItem(item).nutrients.energy.value).toBe(120);
  expect(
    calculateFoodItem({ ...item, attribution: "pending" }).nutrients.energy
      .value,
  ).toBeNull();
});
test("original labels scale dimensionally and never compound or add same source", () => {
  const item = {
    ...portion(),
    quantity: { amount: 50, unit: "g" as const },
    label: {
      basis: { kind: "per100g" as const },
      nutrients: facts({ energy: 1390, protein: 10, fat: 10, carbs: 50 }),
    },
  };
  item.label.nutrients.energy!.unit = "kJ";
  const result = calculateFoodItem(item).nutrients;
  expect(result.energy.value).toBeCloseTo(166.1089866, 7);
  expect(result.protein.value).toBe(5);
  expect(item.label.nutrients.energy!.value).toBe(1390);
  const shares = energyBreakdown(result);
  expect(shares.protein).toBeCloseTo(12.2302, 4);
  expect(shares.fat).toBeCloseTo(26.6187, 4);
  expect(shares.carbs).toBeCloseTo(61.1511, 4);
  item.manual.energy = { ...newFact("energy"), value: 120, source: "manual" };
  expect(calculateFoodItem(item).nutrients.energy.value).toBe(120);
  expect(
    calculateFoodItem({ ...item, quantity: { amount: 100, unit: "g" } })
      .nutrients.energy.value,
  ).toBe(120);
  expect(calculateFoodItem(item).warnings.join()).toContain("手动");
});
test.each([
  ["per100ml", "ml", 250, undefined, 250],
  ["per100ml", "g", 250, undefined, null],
  ["per100g", "ml", 250, undefined, null],
  ["perServing", "serving", 0.5, undefined, 50],
  ["perPackage", "package", 2, undefined, 200],
  ["perServing", "g", 50, { amount: 25, unit: "g" }, 200],
  ["perPackage", "ml", 100, { amount: 200, unit: "ml" }, 50],
  ["perServing", "g", 50, undefined, null],
] as const)(
  "label %s respects %s dimension",
  (basis, unit, amount, size, want) => {
    const item = {
      ...newFoodItem("标注食品"),
      quantity: { amount, unit },
      label: {
        basis: { kind: basis },
        nutrients: facts({ energy: 100 }),
        ...(basis === "perServing"
          ? { servingSize: size }
          : { packageSize: size }),
      },
    };
    expect(calculateFoodItem(item).nutrients.energy.value).toBe(want);
  },
);
test("energy shares preserve incomplete and excess information without negative sectors", () => {
  const value = calculateFoodMeal([
    { ...newFoodItem("补充"), manual: facts({ protein: 20 }) },
  ]);
  expect(energyBreakdown(value)).toMatchObject({
    complete: false,
    fat: null,
    carbs: null,
  });
  value.energy = { ...newFact("energy"), value: 0, source: "manual" };
  expect(energyBreakdown(value).protein).toBeNull();
  value.energy.value = 1;
  expect(energyBreakdown(value).other).toBe(0);
  expect(energyBreakdown(value).warnings.length).toBeGreaterThan(0);
});
test("parser preserves raw fragments, Chinese counts, decimals, units and nutrient attribution", () => {
  const parsed = parseFoodText(
    "三个鸡蛋、半个红薯\n20g蛋白粉，蛋白质20g；神秘菜！",
  );
  expect(parsed.items.map((i) => i.name)).toEqual([
    "鸡蛋",
    "红薯",
    "蛋白粉",
    "蛋白质",
    "神秘菜！",
  ]);
  expect(parsed.items.map((i) => i.quantity.amount)).toEqual([
    3,
    0.5,
    20,
    null,
    null,
  ]);
  expect(parsed.items[3]).toMatchObject({
    kind: "nutrient",
    attribution: "pending",
    manual: { protein: { value: 20 } },
  });
  expect(parsed.unrecognized).toContain("神秘菜！");
  expect(calculateFoodMeal(parsed.items).energy.value).toBeNull();
  expect(
    parseFoodText("1.5克盐、二十毫升奶、2枚蛋、两份饭、三包面").items.map(
      (i) => [i.quantity.amount, i.quantity.unit],
    ),
  ).toEqual([
    [1.5, "g"],
    [20, "ml"],
    [2, "piece"],
    [2, "serving"],
    [3, "package"],
  ]);
});
test("parser attaches parenthetic nutrients to one food and isolates explicit meal overrides", () => {
  const parsed = parseFoodText("蛋白粉（蛋白质20g），整餐蛋白质30g");
  expect(parsed.items).toHaveLength(1);
  expect(parsed.items[0].manual.protein!.value).toBe(20);
  expect(parsed.mealOverrides.protein!.value).toBe(30);
  expect(
    calculateFoodMeal(parsed.items, parsed.mealOverrides).protein.value,
  ).toBe(30);
});
test("unknown and zero stay distinct; invalid fields, duplicate ids and overflow fail safely", () => {
  expect(
    calculateFoodItem({ ...portion(), quantity: { amount: 0, unit: "g" } })
      .nutrients.energy.value,
  ).toBe(0);
  for (const patch of [
    { quantity: { amount: -1, unit: "g" } },
    { quantity: { amount: NaN, unit: "g" } },
    { quantity: { amount: 1, unit: "oz" } },
    { reference: { ...portion().reference, portionConfirmed: "yes" } },
    { label: { basis: { kind: "per50g" }, nutrients: {} } },
    {
      manual: { energy: { ...newFact("energy"), value: 1, source: "invalid" } },
    },
  ]) {
    expect(() =>
      validateMeal({
        ...newMealInput("2026-10-26"),
        name: "测试",
        items: [{ ...portion(), ...patch }],
      }),
    ).toThrow();
  }
  expect(() =>
    validateMeal({
      ...newMealInput("2026-10-26"),
      name: "测试",
      items: [portion(), portion()],
    }),
  ).toThrow();
  expect(() =>
    calculateFoodItem({
      ...portion(),
      quantity: { amount: Number.MAX_VALUE, unit: "piece" },
    }),
  ).toThrow();
});
test("binding pending nutrient replaces the target fact, preserves provenance and removes duplicate contribution", () => {
  const target = {
    ...newFoodItem("粉", "powder"),
    manual: facts({ protein: 10 }, "label"),
  };
  const pending = parseFoodText("蛋白质20g").items[0];
  const merged = bindFoodNutrients([target, pending], pending.id, target.id);
  expect(merged).toHaveLength(1);
  expect(calculateFoodMeal(merged!).protein.value).toBe(20);
  expect(merged![0].manual.protein!.history).toContainEqual({
    value: 10,
    unit: "g",
    source: "label",
  });
  expect(merged![0].history).toContainEqual(
    expect.objectContaining({ rawText: "蛋白质20g" }),
  );
  expect(target.manual.protein!.value).toBe(10);
});
test("explicit independent resolution makes pending nutrient count once", () => {
  const parsed = parseFoodText("蛋白质20g");
  const resolved = resolveFoodNutrient(parsed.items, parsed.items[0].id);
  expect(resolved?.[0].attribution).toBe("independent");
  expect(calculateFoodMeal(resolved!).energy.value).toBe(80);
});
test("day addition refuses overflow rather than returning infinity", () => {
  const input = { ...newMealInput("2026-10-26"), name: "大数" };
  input.nutrients.energy = {
    ...newFact("energy"),
    value: Number.MAX_VALUE,
    source: "manual",
  };
  const row = {
    id: "a",
    input,
    consumed: normalizeIntake(input),
    revision: 1,
    createdAt: "x",
    updatedAt: "x",
  };
  expect(() => sumDay([row, { ...row, id: "b" }], input.date)).toThrow();
});
test("only verified vitamins are manual; vitamin-only supplement contributes no energy", () => {
  const item = {
    ...newFoodItem("维生素"),
    kind: "nutrient" as const,
    attribution: "independent" as const,
    manual: facts({ "vitamin:c": 20 }),
  };
  expect(calculateFoodItem(item).nutrients.energy.value).toBeNull();
  expect(calculateFoodItem(portion()).nutrients["vitamin:c"]).toBeUndefined();
});
test("zero quantity excludes an unknown food without making known intake incomplete", () => {
  const zero = {
    ...newFoodItem("没吃的菜"),
    quantity: { amount: 0, unit: "g" as const },
  };
  expect(calculateFoodMeal([portion(1), zero]).energy).toMatchObject({
    value: 80,
    coverage: "complete",
  });
});
test("multiple quantity phrases separated by conjunction or space stay separate foods", () => {
  expect(
    parseFoodText("3个鸡蛋和2个红薯 20g蛋白粉").items.map((item) => [
      item.name,
      item.quantity.amount,
    ]),
  ).toEqual([
    ["鸡蛋", 3],
    ["红薯", 2],
    ["蛋白粉", 20],
  ]);
});
test("revising food preserves original quantity and labels as item history without mutating input", () => {
  const original = {
    ...portion(),
    label: {
      basis: { kind: "consumed" as const },
      nutrients: facts({ energy: 120 }),
    },
  };
  const revised = reviseFoodItem(
    original,
    { quantity: { amount: 1, unit: "piece" } },
    "修改食用量",
  );
  expect(revised?.quantity.amount).toBe(1);
  expect(revised?.history).toContainEqual(
    expect.objectContaining({
      note: "修改食用量",
      quantity: { amount: 3, unit: "piece" },
      label: {
        basis: { kind: "consumed" },
        nutrients: expect.objectContaining({
          energy: expect.objectContaining({ value: 120 }),
        }),
      },
    }),
  );
  expect(original.quantity.amount).toBe(3);
  expect(revised?.label?.nutrients.energy!.value).toBe(120);
});
test.each([
  ["items.0.kind", "food"],
  ["items.0.attribution", "food"],
  ["items.0.quantity.unit", "g"],
  ["items.0.label.basis.kind", "consumed"],
  ["items.0.label.servingSize.unit", "g"],
  ["items.0.label.packageSize.unit", "ml"],
  ["items.0.manual.energy.coverage", "partial"],
  ["items.0.manual.energy.energyMethod", "declared"],
  ["items.0.history.0.quantity.unit", "g"],
  ["nutrients.energy.coverage", "complete"],
  ["nutrients.energy.energyMethod", "declared"],
  ["basis.kind", "consumed"],
])("rejects non-string enum shapes at %s", (path, literal) => {
  for (const invalid of [[literal], { value: literal }, null, 1, true]) {
    const item = newFoodItem("标注食品");
    item.label = {
      basis: { kind: "consumed" },
      nutrients: {},
      servingSize: { amount: 1, unit: "g" },
      packageSize: { amount: 1, unit: "ml" },
    };
    item.manual.energy = { ...newFact("energy"), value: 1, source: "manual" };
    item.history = [{ note: "先前食用量", quantity: { amount: 1, unit: "g" } }];
    const input = {
      ...newMealInput("2026-10-26"),
      name: "枚举校验",
      items: [item],
    };
    let target = input as unknown as Record<string, unknown>;
    const keys = path.split(".");
    for (const key of keys.slice(0, -1))
      target = target[key] as Record<string, unknown>;
    target[keys.at(-1)!] = invalid;
    expect(() => validateMeal(input)).toThrow();
  }
});

test.each([" ", "\n", "和", " 和 ", "及", " 与 ", "+"])(
  "food and suffix nutrient remain separate around %j",
  (separator) => {
    const parsed = parseFoodText(`3个鸡蛋${separator}蛋白质20g`);
    expect(
      parsed.items.map((item) => [item.name, item.quantity.amount]),
    ).toEqual([
      ["鸡蛋", 3],
      ["蛋白质", null],
    ]);
    expect(parsed.items[1]).toMatchObject({
      kind: "nutrient",
      attribution: "pending",
      manual: { protein: { value: 20 } },
    });
    expect(calculateFoodMeal(parsed.items).protein.value).toBeNull();
  },
);
test.each(["20g", "250ml", "20 g", "0.5克", "二十毫升"])(
  "a quantity-only token %s remains unrecognized raw text",
  (raw) => {
    const parsed = parseFoodText(raw);
    expect(parsed.items).toHaveLength(1);
    expect(parsed.items[0]).toMatchObject({
      name: raw,
      rawText: raw,
      quantity: { amount: null },
    });
    expect(parsed.unrecognized).toContain(raw);
  },
);
test.each([
  "鸡蛋3个 红薯2个",
  "鸡蛋3个和红薯2个",
  "鸡蛋3个\n红薯2个",
  "3个鸡蛋 红薯2个",
])("suffix quantity phrases preserve each food in %s", (raw) => {
  expect(
    parseFoodText(raw).items.map((item) => [item.name, item.quantity.amount]),
  ).toEqual([
    ["鸡蛋", 3],
    ["红薯", 2],
  ]);
});
test("nutrient extraction retains following unsupported text and keeps numeric token atomic", () => {
  const parsed = parseFoodText("鸡蛋3个 蛋白质 20 g 备注未称重");
  expect(parsed.items.map((item) => item.name)).toEqual([
    "鸡蛋",
    "蛋白质",
    "备注未称重",
  ]);
  expect(parsed.items[1].manual.protein!.value).toBe(20);
  expect(parsed.unrecognized).toContain("备注未称重");
});

test.each(["加餐", "和牛", "果加", "蛋白质20g 加餐"])(
  "unsupported food wording keeps connector-like characters in %s",
  (raw) => {
    const parsed = parseFoodText(raw);
    const food = parsed.items.at(-1)!;
    const expected = raw === "蛋白质20g 加餐" ? "加餐" : raw;
    expect(food.name).toBe(expected);
    expect(food.rawText).toBe(expected);
    expect(parsed.unrecognized).toContain(expected);
  },
);

test.each([
  ["和牛100g", "和牛", 100],
  ["加州牛肉100g", "加州牛肉", 100],
  ["加饭1份", "加饭", 1],
  ["及第粥1碗", "及第粥1碗", null],
  ["与众不同菜100g", "与众不同菜", 100],
] as const)(
  "quantified connector-like name %s retains its name and provenance",
  (phrase, name, amount) => {
    const inputs = [`蛋白质20g ${phrase}`, `${phrase} 蛋白质20g`];
    if (amount !== null) inputs.push(`鸡蛋3个 ${phrase}`);
    for (const raw of inputs) {
      const food = parseFoodText(raw).items.find((item) => item.name === name);
      expect(food).toMatchObject({
        name,
        rawText: phrase,
        quantity: { amount },
      });
    }
  },
);
test.each([
  ["蛋白质20g 和 100g牛肉", "牛肉", "和 100g牛肉"],
  ["鸡蛋3个和红薯2个", "红薯", "和红薯2个"],
  ["3个鸡蛋和蛋白质20g", "鸡蛋", "3个鸡蛋和"],
])(
  "proven connector in %s may change display but remains in raw provenance",
  (raw, name, rawText) => {
    expect(
      parseFoodText(raw).items.find((item) => item.name === name),
    ).toMatchObject({ rawText });
  },
);

test("ambiguous attached connector-like food names are preserved after a preceding quantity", () => {
  const parsed = parseFoodText("鸡蛋3个加州红薯100g");
  expect(parsed.items[1]).toMatchObject({
    name: "加州红薯",
    rawText: "加州红薯100g",
    quantity: { amount: 100 },
  });
});

const reviewedConnectors = [
  "和",
  "及",
  "与",
  "加",
  "+",
  " 和",
  " 及",
  " +",
  " 和 ",
  " 及 ",
  " 与 ",
  " 加 ",
  " + ",
];
test.each(
  reviewedConnectors.flatMap((connector) => [
    { connector, phrase: "100g牛肉", name: "牛肉", amount: 100 },
    { connector, phrase: "红薯2个", name: "红薯", amount: 2 },
  ]),
)(
  "nutrient boundaries compose around $connector $phrase",
  ({ connector, phrase, name, amount }) => {
    const cases = [
      {
        text: `蛋白质20g ${connector}${phrase}`,
        raw: `${connector.trimStart()}${phrase}`,
        nutrients: 1,
      },
      {
        text: `${phrase}${connector}脂肪5g`,
        raw: `${phrase}${connector.trimEnd()}`,
        nutrients: 1,
      },
      {
        text: `蛋白质20g ${connector}${phrase}${connector}脂肪5g`,
        raw: `${connector.trimStart()}${phrase}${connector.trimEnd()}`,
        nutrients: 2,
      },
      {
        text: `蛋白质20g ${connector}${phrase} 脂肪5g`,
        raw: `${connector.trimStart()}${phrase}`,
        nutrients: 2,
      },
    ];
    for (const scenario of cases) {
      const parsed = parseFoodText(scenario.text);
      expect(parsed.items.find((item) => item.kind === "food")).toMatchObject({
        name,
        quantity: { amount },
        rawText: scenario.raw,
      });
      expect(
        parsed.items.filter((item) => item.kind === "nutrient"),
      ).toHaveLength(scenario.nutrients);
      expect(
        parsed.items
          .filter((item) => item.kind === "nutrient")
          .every((item) => item.attribution === "pending"),
      ).toBe(true);
    }
  },
);
test.each(reviewedConnectors)(
  "exact known suffix foods retain connector %j support and raw text",
  (connector) => {
    const parsed = parseFoodText(`鸡蛋3个${connector}红薯2个`);
    expect(
      parsed.items.map((item) => [item.name, item.quantity.amount]),
    ).toEqual([
      ["鸡蛋", 3],
      ["红薯", 2],
    ]);
    expect(parsed.items[1].rawText).toBe(`${connector.trimStart()}红薯2个`);
  },
);
test.each(["和牛100g", "加州红薯100g", "加饭1份", "及第粥1碗"])(
  "ambiguous name %s stays raw between two nutrients",
  (raw) => {
    const parsed = parseFoodText(`蛋白质20g ${raw} 脂肪5g`);
    expect(parsed.items[1].rawText).toBe(raw);
    expect(parsed.items[1].name).toBe(
      raw === "和牛100g"
        ? "和牛"
        : raw === "加州红薯100g"
          ? "加州红薯"
          : raw === "加饭1份"
            ? "加饭"
            : "及第粥1碗",
    );
  },
);

test.each([
  { incoming: null, expectedProtein: 10 },
  { incoming: 0, expectedProtein: 0 },
])(
  "binding incoming protein $incoming transfers known values only and preserves cleared supplement provenance",
  ({ incoming, expectedProtein }) => {
    const target = {
      ...newFoodItem("鸡肉", "target"),
      manual: facts(
        { energy: 120, protein: 10, fat: 5, "vitamin:c": 7 },
        "manual",
      ),
    };
    const pending = {
      ...newFoodItem("蛋白质补充", "supplement"),
      kind: "nutrient" as const,
      attribution: "pending" as const,
      rawText: "蛋白质20g",
      manual: {
        protein: editFact(
          { ...newFact("protein"), value: 20, source: "manual" },
          incoming,
        ),
      },
    };
    const bound = bindFoodNutrients([target, pending], "supplement", "target");
    expect(bound).toHaveLength(1);
    expect(bound[0].manual.protein?.value).toBe(expectedProtein);
    expect(bound[0].manual.energy?.value).toBe(120);
    expect(bound[0].manual.fat?.value).toBe(5);
    expect(bound[0].manual["vitamin:c"]?.value).toBe(7);
    expect(calculateFoodItem(bound[0]).nutrients.energy.value).toBe(120);
    const provenance = bound[0].history.at(-1)!;
    expect(provenance.rawText).toBe("蛋白质20g");
    expect(provenance.nutrients?.protein?.value).toBe(incoming);
    expect(provenance.nutrients?.protein?.history).toContainEqual({
      value: 20,
      unit: "g",
      source: "manual",
    });
    expect(target.manual.protein?.value).toBe(10);
    expect(pending.manual.protein.value).toBe(incoming);
  },
);
