import { expect, test } from "vitest";
import { parseOptionalNumber, editFact, validateMeal } from "./validation";
import { manualInput, inputWithFacts } from "../../../test/fixtures";

test("blank remains unknown and zero is explicit", () => {
  expect(parseOptionalNumber("  ")).toBeNull();
  expect(parseOptionalNumber("0")).toBe(0);
  expect(parseOptionalNumber("12.5")).toBe(12.5);
});
test.each(["-1", "abc", "NaN", "Infinity", "0x10", "1e999"])(
  "rejects invalid numeric input %s",
  (value) => {
    expect(() => parseOptionalNumber(value)).toThrow();
  },
);
test("manual edit preserves label history and leaves original intact", () => {
  const before = {
    label: "热量",
    value: 650,
    unit: "kcal" as const,
    source: "label" as const,
    note: "虚构标注",
    history: [],
  };
  const after = editFact(before, 700);
  expect(after.value).toBe(700);
  expect(after.source).toBe("manual");
  expect(after.history).toContainEqual({
    value: 650,
    unit: "kcal",
    source: "label",
  });
  expect(before.value).toBe(650);
  expect(editFact(after, null).source).toBe("unknown");
});
test.each(["2026-02-30", "2026-13-01", "2026-1-1"])(
  "rejects impossible date %s",
  (date) => {
    expect(() => validateMeal(manualInput({ date }))).toThrow();
  },
);
test("rejects unnamed meals, negative portion and mismatched nutrient units", () => {
  expect(() => validateMeal(manualInput({ name: "  " }))).toThrow();
  expect(() =>
    validateMeal(manualInput({ basis: { kind: "per100g", amount: -1 } })),
  ).toThrow();
  const input = inputWithFacts({ protein: 10 });
  input.nutrients.protein.unit = "kcal";
  expect(() => validateMeal(input)).toThrow();
});
test("allows unknown portion and known zero", () => {
  expect(() =>
    validateMeal({
      ...inputWithFacts({ energy: 0 }),
      basis: { kind: "per100g", amount: null },
    }),
  ).not.toThrow();
});
