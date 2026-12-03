import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { useId, useRef, useState, type JSX, type ReactNode, type KeyboardEvent } from "react";
import { validDate } from "../features/nutrition/domain/validation";
import { BottomSheet } from "./BottomSheet";
import { formatDateLabel, monthCells, shiftIsoDate, shiftIsoMonth } from "./dateCalendar";

export interface DateFieldProps {
  id?: string;
  triggerContent?: ReactNode;
  triggerClassName?: string;
  closeLabel?: string;
  label: string;
  value: string;
  today: string;
  invalid?: boolean;
  disabled?: boolean;
  onChange: (value: string) => void;
}

const weekdays = ["一", "二", "三", "四", "五", "六", "日"];
const arrowOffsets = new Map([
  ["ArrowLeft", -1], ["ArrowRight", 1], ["ArrowUp", -7], ["ArrowDown", 7],
]);

function firstOfMonth(date: string) {
  return `${date.slice(0, 7)}-01`;
}

function MonthGrid({ month, value, today, labelId, focusOnMount, onMoveOutsideGrid, onSelect }: {
  month: string;
  value: string;
  today: string;
  labelId: string;
  focusOnMount?: string;
  onMoveOutsideGrid: (date: string) => void;
  onSelect: (date: string) => void;
}) {
  const grid = useRef<HTMLDivElement>(null);
  const [focusedDate, setFocusedDate] = useState<string>();
  const initialFocus = focusOnMount ?? (validDate(value) && firstOfMonth(value) === month ? value : month);
  const dates = monthCells(month);

  function moveFocus(event: KeyboardEvent, date: string) {
    const offset = arrowOffsets.get(event.key);
    if (offset === undefined) return;
    event.preventDefault();
    const next = shiftIsoDate(date, offset);
    if (!validDate(next)) return;
    const target = grid.current?.querySelector<HTMLButtonElement>(`button[data-date="${next}"]`);
    if (target) target.focus();
    else onMoveOutsideGrid(next);
  }

  return (
    <div ref={grid} role="grid" aria-labelledby={labelId} className="date-grid">
      <div role="row" className="date-weekdays">
        {weekdays.map(day => <div key={day} role="columnheader" aria-label={`星期${day}`}>{day}</div>)}
      </div>
      {Array.from({ length: 6 }, (_, week) => (
        <div role="row" key={week}>
          {dates.slice(week * 7, (week + 1) * 7).map(cell => (
            <div role="gridcell" key={cell.iso} aria-selected={cell.iso === value}>
              <button
                type="button"
                aria-label={cell.iso}
                aria-description={formatDateLabel(cell.iso)}
                aria-current={cell.iso === today ? "date" : undefined}
                data-date={cell.iso}
                data-outside-month={!cell.inMonth || undefined}
                disabled={!validDate(cell.iso)}
                tabIndex={cell.iso === (focusedDate ?? initialFocus) ? 0 : -1}
                autoFocus={cell.iso === focusOnMount}
                onFocus={() => setFocusedDate(cell.iso)}
                onKeyDown={event => moveFocus(event, cell.iso)}
                onClick={() => onSelect(cell.iso)}
              >
                {cell.day}
              </button>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

export function DateField({ id, label, value, today, invalid, disabled, onChange, triggerContent, triggerClassName, closeLabel }: DateFieldProps): JSX.Element {
  const generatedId = useId();
  const calendarId = `${generatedId}-calendar`;
  const monthLabelId = `${generatedId}-month`;
  const [picker, setPicker] = useState<{ month: string; expanded: boolean; focusOnMount?: string } | null>(null);
  if (disabled && picker) setPicker(null);
  const open = !disabled && picker !== null;
  const dateLabel = formatDateLabel(value);
  const todayMonth = firstOfMonth(today);

  function select(date: string) {
    onChange(date);
    setPicker(null);
  }

  function setMonth(month: string, focusOnMount?: string) {
    setPicker(current => current && { ...current, month, focusOnMount });
  }

  const quickDates = open ? [
    { label: "今天", date: today },
    { label: "昨天", date: shiftIsoDate(today, -1) },
    { label: "前天", date: shiftIsoDate(today, -2) },
  ] : [];

  return (
    <>
      <button
        type="button"
        id={id ?? generatedId}
        className={"date-trigger"+(triggerClassName ? " "+triggerClassName : "")}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-invalid={invalid || undefined}
        aria-label={`${label}，${dateLabel}`}
        disabled={disabled}
        onClick={event => {
          event.currentTarget.focus({ preventScroll: true });
          setPicker({ month: validDate(value) ? firstOfMonth(value) : todayMonth, expanded: false });
        }}
      >
        {triggerContent ?? <><CalendarDays aria-hidden="true" /><span>{dateLabel}</span><ChevronDown aria-hidden="true" /></>}
      </button>
      <BottomSheet open={open} title={label} closeLabel={closeLabel} onClose={() => setPicker(null)}>
        {picker && <div className="date-picker">
          <div className="date-quick">
            {quickDates.map(quick => (
              <button
                key={quick.label}
                type="button"
                aria-pressed={value === quick.date}
                disabled={!validDate(quick.date)}
                onClick={() => select(quick.date)}
              >
                {quick.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="date-expand"
            aria-expanded={picker.expanded}
            aria-controls={picker.expanded ? calendarId : undefined}
            onClick={() => setPicker({ month: picker.month, expanded: !picker.expanded })}
          >
            选择其他日期
          </button>
          {picker.expanded && <div className="date-calendar" id={calendarId}>
            <div className="date-month">
              <button type="button" aria-label="上个月" disabled={picker.month === "0000-01-01"}
                onClick={() => setMonth(shiftIsoMonth(picker.month, -1))}>
                <ChevronLeft aria-hidden="true" />
              </button>
              <h3 id={monthLabelId} aria-live="polite">{formatDateLabel(picker.month).replace(/1日$/, "")}</h3>
              <button type="button" aria-label="下个月" disabled={picker.month === "9999-12-01"}
                onClick={() => setMonth(shiftIsoMonth(picker.month, 1))}>
                <ChevronRight aria-hidden="true" />
              </button>
            </div>
            <button type="button" className="date-today" onClick={() => setMonth(todayMonth)}>返回今天</button>
            <MonthGrid
              key={picker.month}
              month={picker.month}
              value={value}
              today={today}
              labelId={monthLabelId}
              focusOnMount={picker.focusOnMount}
              onMoveOutsideGrid={date => setMonth(firstOfMonth(date), date)}
              onSelect={select}
            />
          </div>}
        </div>}
      </BottomSheet>
    </>
  );
}
