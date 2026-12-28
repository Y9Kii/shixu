import { shiftIsoDate } from "../../shared/dateCalendar";
import { validDate } from "../nutrition/domain/validation";

const length = /[1-9]\d?|[一二两三四五六七八九]|[一二三]?十[一二三四五六七八九]?/;
const rolling = new RegExp("(?:最近|过去|近|这(?!一天))(?:(?:" + length.source + ")[天日]|[1一]个?(?:周|星期|礼拜))");
const calendar = /(?:上一?|本|这)(?:周|星期|礼拜)(?:一(?!共)|[二三四五六日天])?/;
const single = /今[天日晨早晚]|昨[天日晨早晚]|前[天日]|大前天|这一天|这天|当天|所选日期|选中日期|选中的日期|当前日期|\d{4}(?:[-/]\d{1,2}[-/]\d{1,2}|年\d{1,2}月\d{1,2}[日号])/;
export const period = new RegExp([rolling, calendar, single].map(re => re.source).join("|"), "g");

export interface RecordRange {
  start: string;
  end: string;
  days: number;
  label: string;
}

function dayCount(text: string) {
  if (/\d/.test(text)) return Number(text);
  const digit = (n: string) => "零一二三四五六七八九".indexOf(n.replace("两", "二"));
  const [tens, units] = text.split("十");
  return units === undefined ? digit(tens) : (tens ? digit(tens) : 1) * 10 + digit(units);
}

function span(end: string, days: number, label: string): RecordRange | null {
  if (!validDate(end) || days < 1 || days > 30) return null;
  const start = shiftIsoDate(end, 1 - days);
  return validDate(start) && !start.startsWith("0000") ? { start, end, days, label } : null;
}

/** Calendar weeks start on Monday. A rolling interval includes today. */
export function resolveRange(token: string, context: { today: string; selectedDate: string }): RecordRange | null {
  const { today, selectedDate } = context;
  if (rolling.test(token)) {
    const days = /周|星期|礼拜/.test(token) ? 7 : dayCount(token.replace(/^(最近|过去|近|这(?!一天))|[天日]$/g, ""));
    return span(today, days, "近 " + days + " 天");
  }
  if (calendar.test(token)) {
    const previous = token.startsWith("上");
    const weekday = (new Date(today + "T00:00:00Z").getUTCDay() + 6) % 7;
    const monday = shiftIsoDate(today, -weekday - (previous ? 7 : 0));
    const index = "一二三四五六日".indexOf(token.slice(-1).replace("天", "日"));
    if (index >= 0) return span(shiftIsoDate(monday, index), 1, "");
    return previous ? span(shiftIsoDate(monday, 6), 7, "上周") : span(today, weekday + 1, "本周截至今天");
  }
  let date = selectedDate;
  if (/^今/.test(token)) date = today;
  else if (/^昨|^前|^大前/.test(token))
    date = shiftIsoDate(today, token.startsWith("大前") ? -3 : token.startsWith("前") ? -2 : -1);
  else if (/^\d/.test(token)) date = token.replace(/(?:年(\d+)月(\d+)[日号]|([-/])(\d+)\3(\d+))$/,
    (_, month, day, _separator, m, d) => "-" + (month ?? m).padStart(2, "0") + "-" + (day ?? d).padStart(2, "0"));
  return span(date, 1, "");
}

export function between(a: RecordRange, b: RecordRange): RecordRange | null {
  if (a.label || b.label) return null;
  return span(b.end, (Date.parse(b.end) - Date.parse(a.start)) / 86400000 + 1, "指定日期");
}
