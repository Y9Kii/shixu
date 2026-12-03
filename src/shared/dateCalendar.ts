import { validDate } from "../features/nutrition/domain/validation";

export interface CalendarCell {
  iso: string;
  day: number;
  inMonth: boolean;
}

function parts(value: string) {
  if (!validDate(value)) throw new Error("invalid ISO date");
  return value.split("-").map(Number) as [number, number, number];
}

function utcDate(year: number, monthIndex: number, day: number) {
  const date = new Date(0);
  // Date.UTC maps years 0–99 to 1900–1999.
  date.setUTCFullYear(year, monthIndex, day);
  return date;
}

function iso(date: Date) {
  return date.toISOString().split("T", 1)[0];
}

export function shiftIsoDate(value: string, days: number): string {
  const [year, month, day] = parts(value);
  return iso(utcDate(year, month - 1, day + days));
}

export function shiftIsoMonth(value: string, months: number): string {
  const [year, month, day] = parts(value);
  const targetMonth = month - 1 + months;
  const lastDay = utcDate(year, targetMonth + 1, 0).getUTCDate();
  return iso(utcDate(year, targetMonth, Math.min(day, lastDay)));
}

export function monthCells(month: string): CalendarCell[] {
  const [year, monthNumber] = parts(month);
  const monthIndex = monthNumber - 1;
  const offset = (utcDate(year, monthIndex, 1).getUTCDay() + 6) % 7;
  return Array.from({ length: 42 }, (_, index) => {
    const date = utcDate(year, monthIndex, index - offset + 1);
    return { iso: iso(date), day: date.getUTCDate(), inMonth: date.getUTCMonth() === monthIndex };
  });
}

export function formatDateLabel(value: string): string {
  if (!validDate(value)) return "请选择日期";
  const [year, month, day] = value.split("-").map(Number);
  return `${year}年${month}月${day}日`;
}
