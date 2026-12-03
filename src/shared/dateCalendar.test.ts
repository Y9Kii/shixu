import { expect, test } from "vitest";
import { formatDateLabel, monthCells, shiftIsoDate, shiftIsoMonth } from "./dateCalendar";

test("shifts ISO dates across month boundaries without local timezone parsing", () => {
  expect(shiftIsoDate("2026-03-01", -1)).toBe("2026-02-28");
  expect(shiftIsoDate("2024-03-01", -1)).toBe("2024-02-29");
});

test("builds a Monday-first six-week grid", () => {
  const cells = monthCells("2026-11-01");
  expect(cells).toHaveLength(42);
  expect(cells[0]).toMatchObject({ iso: "2026-10-26", inMonth: false });
  expect(cells.find(cell => cell.iso === "2026-11-20")).toMatchObject({ day: 20, inMonth: true });
});

test("shifts months across the year and clamps dates to the last day of a shorter month", () => {
  expect(shiftIsoMonth("2026-01-01", -1)).toBe("2025-12-01");
  expect(shiftIsoMonth("2024-01-31", 1)).toBe("2024-02-29");
});

test("handles four-digit ISO years below 0100", () => {
  expect(shiftIsoDate("0004-03-01", -1)).toBe("0004-02-29");
  expect(shiftIsoMonth("0099-12-01", 1)).toBe("0100-01-01");
});

test("rejects impossible dates for date arithmetic", () => {
  expect(() => shiftIsoDate("2026-02-29", 1)).toThrow("invalid ISO date");
});

test("formats a readable date label and supplies a placeholder for an empty selection", () => {
  expect(formatDateLabel("2026-01-02")).toBe("2026年1月2日");
  expect(formatDateLabel("")).toBe("请选择日期");
});
