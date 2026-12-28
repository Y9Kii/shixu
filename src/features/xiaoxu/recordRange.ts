import { shiftIsoDate } from "../../shared/dateCalendar";
import { validDate } from "../nutrition/domain/validation";

export interface RecordRange {
  start: string;
  end: string;
  days: number;
  label: string;
}

function span(end: string, days = 1, label = ""): RecordRange | null {
  if (!validDate(end) || days < 1 || days > 31) return null;
  const start = shiftIsoDate(end, 1 - days);
  return validDate(start) && !start.startsWith("0000") ? { start, end, days, label } : null;
}

/** Resolve only model-supplied calendar keys or canonical ISO dates. */
export function resolveRange(token: unknown, { today, selectedDate }: { today: string; selectedDate: string }): RecordRange | null {
  if (!validDate(today)) return null;
  const weekday = (new Date(today + "T00:00:00Z").getUTCDay() + 6) % 7;
  switch (token) {
    case "today": return span(today);
    case "yesterday": return span(shiftIsoDate(today, -1));
    case "dayBeforeYesterday": return span(shiftIsoDate(today, -2));
    case "selected": return span(selectedDate);
    case "last7": return span(today, 7, "近 7 天");
    case "last30": return span(today, 30, "近 30 天");
    case "thisWeek": return span(today, weekday + 1, "本周截至今天");
    case "lastWeek": return span(shiftIsoDate(today, -weekday - 1), 7, "上周");
    case "thisMonth": return span(today, Number(today.slice(-2)), "本月截至今天");
    case "lastMonth": {
      const end = shiftIsoDate(today, -Number(today.slice(-2)));
      return span(end, Number(end.slice(-2)), "上月");
    }
    default: return validDate(token) ? span(token) : null;
  }
}

export function between(a: RecordRange, b: RecordRange): RecordRange | null {
  if (a.label || b.label) return null;
  const days = (Date.parse(b.end) - Date.parse(a.start)) / 86400000 + 1;
  return days <= 30 ? span(b.end, days, "指定日期") : null;
}
