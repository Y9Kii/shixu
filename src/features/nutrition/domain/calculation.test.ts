import { expect, test } from "vitest";
import { inputWithFacts } from "../../../test/fixtures";
import type { MealInput, MealRecord } from "./types";
import { normalizeIntake } from "./normalizeIntake";
import { sumDay } from "./sumDay";

function record(id: string, input: MealInput): MealRecord {
  return {
    id,
    input,
    consumed: normalizeIntake(input),
    createdAt: "2026-10-25T00:00:00Z",
    updatedAt: "2026-10-25T00:00:00Z",
    revision: 1,
  };
}
test("per100g conversion uses original values without compounding", () => {
  const input = inputWithFacts({ energy: 150, protein: 10 });
  input.basis = { kind: "per100g", amount: 200 };
  expect(normalizeIntake(input).energy.value).toBe(300);
  expect(normalizeIntake(input).protein.value).toBe(20);
  expect(normalizeIntake(input).energy.value).toBe(300);
  expect(input.nutrients.energy.value).toBe(150);
  expect(normalizeIntake(input).fiber.value).toBeNull();
});
test("half serving, zero portion and unknown portion stay distinct", () => {
  const input = inputWithFacts({ energy: 400 });
  input.basis = { kind: "perServing", amount: 0.5 };
  expect(normalizeIntake(input).energy.value).toBe(200);
  input.basis.amount = 0;
  expect(normalizeIntake(input).energy.value).toBe(0);
  expect(normalizeIntake(input).fiber.value).toBeNull();
  input.basis.amount = null;
  expect(normalizeIntake(input).energy.value).toBeNull();
});
test("normalizes energy and nutrient mass units before summing", () => {
  const input = inputWithFacts({
    energy: 418.4,
    protein: 1000,
    "vitamin:d": 0.005,
  });
  input.nutrients.energy.unit = "kJ";
  input.nutrients.protein.unit = "mg";
  input.nutrients["vitamin:d"]!.unit = "mg";
  const result = normalizeIntake(input);
  expect(result.energy.value).toBeCloseTo(100, 8);
  expect(result.protein.value).toBeCloseTo(1, 8);
  expect(result["vitamin:d"]!.value).toBeCloseTo(5, 8);
  expect(result["vitamin:d"]!.unit).toBe("ug");
});
test("daily totals replace edits and respect date changes and deletion", () => {
  const first = record("a", inputWithFacts({ energy: 650 })),
    second = record("b", inputWithFacts({ energy: 200 }));
  expect(sumDay([first, second], "2026-10-25").energy!.knownTotal).toBe(850);
  const updated = record("a", inputWithFacts({ energy: 700 }));
  expect(sumDay([updated, second], "2026-10-25").energy!.knownTotal).toBe(900);
  expect(sumDay([updated], "2026-10-25").energy!.knownTotal).toBe(700);
  updated.input.date = "2026-10-24";
  expect(sumDay([updated], "2026-10-25").energy!.knownTotal).toBeNull();
});
test("partial known zero, unknown and vitamins are counted separately", () => {
  const a = record(
    "a",
    inputWithFacts({ energy: 0, fiber: 2, "vitamin:c": 30 }),
  );
  const b = record("b", inputWithFacts({ energy: null, fiber: null }));
  const result = sumDay([a, b], "2026-10-25");
  expect(result.energy).toMatchObject({
    knownTotal: 0,
    knownMeals: 1,
    missingMeals: 1,
  });
  expect(result.fiber).toMatchObject({ knownTotal: 2, missingMeals: 1 });
  expect(result["vitamin:c"]).toMatchObject({
    knownTotal: 30,
    unit: "mg",
    missingMeals: 1,
  });
  expect(result.protein).toMatchObject({ knownTotal: null, missingMeals: 2 });
  expect(sumDay([], "2026-10-25").energy).toMatchObject({
    knownTotal: null,
    missingMeals: 0,
  });
});
test("marks only known estimated intake as estimated", () => {
  const input = inputWithFacts({ energy: 650 });
  input.nutrients.energy.source = "estimate";
  expect(sumDay([record("a", input)], "2026-10-25").energy!.hasEstimate).toBe(
    true,
  );
  input.basis = { kind: "per100g", amount: null };
  expect(sumDay([record("a", input)], "2026-10-25").energy!.hasEstimate).toBe(
    false,
  );
});
