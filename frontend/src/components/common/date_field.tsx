import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import {
  MONTH_NAMES,
  WEEKDAY_SHORT,
  add_days,
  add_months,
  days_in_month,
  format_calendar_date,
  parse_iso_date,
  to_iso_date,
  today_iso,
  weekday_of,
  type CalendarDate,
} from "../../shared/utils/date_utils";
import { Icon } from "./icon";

interface DateFieldProps {
  label: string;
  /** "2099-03-01", or "" for no date */
  value: string;
  onChange: (value: string) => void;
  /** earliest and latest date that can be picked, as "2099-03-01" */
  min?: string;
  max?: string;
  error?: string;
  hint?: string;
  disabled?: boolean;
  id?: string;
}

const POPOVER_WIDTH = 288;

/**
 * a date field with our own calendar instead of the browser date picker. it keeps the floating
 * label of the other fields, and its value is the same "2099-03-01" text a date input gives.
 * the calendar opens in a layer over the page, so dialogs and tables never cut it off.
 */
export function DateField({ label, value, onChange, min, max, error, hint, disabled, id }: DateFieldProps) {
  const generated_id = useId();
  const input_id = id ?? generated_id;
  const error_id = `${input_id}_error`;
  const hint_id = `${input_id}_hint`;
  const described_by = [error ? error_id : "", hint ? hint_id : ""].filter(Boolean).join(" ") || undefined;

  const [open, set_open] = useState(false);
  const control = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const popover = useRef<HTMLDivElement>(null);
  const [place, set_place] = useState<{ top: number; left: number } | null>(null);

  const selected = parse_iso_date(value);
  const min_date = parse_iso_date(min);
  const max_date = parse_iso_date(max);
  const [focused, set_focused] = useState<CalendarDate>(() => selected ?? parse_iso_date(today_iso())!);

  const allowed = (date: CalendarDate) => {
    const iso = to_iso_date(date);
    return (!min_date || iso >= to_iso_date(min_date)) && (!max_date || iso <= to_iso_date(max_date));
  };

  const open_calendar = () => {
    if (disabled) return;
    let start = selected ?? parse_iso_date(today_iso())!;
    if (!allowed(start)) start = min_date && to_iso_date(start) < to_iso_date(min_date) ? min_date : (max_date ?? start);
    set_focused(start);
    set_open(true);
  };

  const close = (restore_focus: boolean) => {
    set_open(false);
    if (restore_focus) input.current?.focus();
  };

  const pick = (date: CalendarDate) => {
    if (!allowed(date)) return;
    onChange(to_iso_date(date));
    close(true);
  };

  // the layer sits under the field, or above it when there is no room below
  useLayoutEffect(() => {
    if (!open) return;
    const place_it = () => {
      const rect = control.current?.getBoundingClientRect();
      if (!rect) return;
      const height = popover.current?.offsetHeight ?? 340;
      const below = window.innerHeight - rect.bottom;
      const top = below >= height + 8 || rect.top < height + 8 ? rect.bottom + 4 : rect.top - height - 4;
      const left = Math.max(8, Math.min(rect.left, window.innerWidth - Math.min(POPOVER_WIDTH, window.innerWidth - 16) - 8));
      set_place({ top, left });
    };
    place_it();
    window.addEventListener("resize", place_it);
    window.addEventListener("scroll", place_it, true);
    return () => {
      window.removeEventListener("resize", place_it);
      window.removeEventListener("scroll", place_it, true);
    };
  }, [open, focused.month, focused.year]);

  // a click outside closes it, and the focused day gets the keyboard focus
  useEffect(() => {
    if (!open) return;
    const away = (event: Event) => {
      const target = event.target as Node;
      if (!popover.current?.contains(target) && !control.current?.contains(target)) set_open(false);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  useEffect(() => {
    if (open) popover.current?.querySelector<HTMLElement>('[data-focus="true"]')?.focus();
  }, [open, focused.day, focused.month, focused.year]);

  const move = (date: CalendarDate) => set_focused(date);

  const on_grid_key = (event: KeyboardEvent) => {
    // keys stay inside the calendar, so a dialog around it does not close or move focus
    event.stopPropagation();
    const keys: Record<string, () => CalendarDate> = {
      ArrowLeft: () => add_days(focused, -1),
      ArrowRight: () => add_days(focused, 1),
      ArrowUp: () => add_days(focused, -7),
      ArrowDown: () => add_days(focused, 7),
      Home: () => add_days(focused, -weekday_of(focused)),
      End: () => add_days(focused, 6 - weekday_of(focused)),
      PageUp: () => add_months(focused, event.shiftKey ? -12 : -1),
      PageDown: () => add_months(focused, event.shiftKey ? 12 : 1),
    };
    if (event.key === "Escape") {
      event.preventDefault();
      close(true);
    } else if (event.key === "Tab") {
      set_open(false);
    } else if (keys[event.key]) {
      event.preventDefault();
      move(keys[event.key]!());
    }
  };

  const on_input_key = (event: KeyboardEvent) => {
    if (event.key === "Enter" || event.key === " " || event.key === "ArrowDown") {
      event.preventDefault();
      open_calendar();
    }
    if ((event.key === "Backspace" || event.key === "Delete") && value && !disabled) onChange("");
  };

  // the days of the shown month, with blanks before the first so the weekdays line up
  const lead = weekday_of({ year: focused.year, month: focused.month, day: 1 });
  const cells: (number | null)[] = [...Array(lead).fill(null), ...Array.from({ length: days_in_month(focused.year, focused.month) }, (_, index) => index + 1)];
  while (cells.length % 7 !== 0) cells.push(null);
  const today = parse_iso_date(today_iso())!;
  const grid_title = `${MONTH_NAMES[focused.month - 1]} ${focused.year}`;

  return (
    <div className="field">
      <div className={`field_control${error ? " field_has_error" : ""}`} ref={control}>
        <input
          ref={input}
          id={input_id}
          type="text"
          readOnly
          disabled={disabled}
          placeholder=" "
          value={format_calendar_date(value)}
          className="field_input field_input_has_icon field_date_input"
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-invalid={error ? true : undefined}
          aria-describedby={described_by}
          onClick={() => (open ? close(false) : open_calendar())}
          onKeyDown={on_input_key}
        />
        <label htmlFor={input_id} className="field_label">
          {label}
        </label>
        <button type="button" className="field_icon_button" aria-label={`Open Calendar for ${label}`} tabIndex={-1} disabled={disabled} onClick={() => (open ? close(false) : (open_calendar(), input.current?.focus()))}>
          <Icon name="calendar" />
        </button>
      </div>
      {error ? (
        <p id={error_id} className="field_message field_error">
          <Icon name="alert" size={16} />
          <span>{error}</span>
        </p>
      ) : null}
      {hint ? (
        <p id={hint_id} className="field_message field_hint">
          {hint}
        </p>
      ) : null}
      {open
        ? createPortal(
            <div
              ref={popover}
              className="calendar"
              role="dialog"
              aria-label={`Choose ${label}`}
              style={{ top: place?.top ?? 0, left: place?.left ?? 0, visibility: place ? "visible" : "hidden" }}
              onKeyDown={on_grid_key}
            >
              <div className="calendar_head">
                <button type="button" className="icon_btn" aria-label="Previous Month" onClick={() => move(add_months(focused, -1))}>
                  <Icon name="chevron_left" size={18} />
                </button>
                <strong aria-live="polite">{grid_title}</strong>
                <button type="button" className="icon_btn" aria-label="Next Month" onClick={() => move(add_months(focused, 1))}>
                  <Icon name="chevron_right" size={18} />
                </button>
              </div>
              <div className="calendar_grid" role="grid" aria-label={grid_title}>
                <div className="calendar_row" role="row">
                  {WEEKDAY_SHORT.map((name) => (
                    <span key={name} className="calendar_weekday" role="columnheader">
                      {name}
                    </span>
                  ))}
                </div>
                {Array.from({ length: cells.length / 7 }, (_, week) => (
                  <div key={week} className="calendar_row" role="row">
                    {cells.slice(week * 7, week * 7 + 7).map((day, index) => {
                      if (day === null) return <span key={index} className="calendar_blank" role="gridcell" />;
                      const date = { year: focused.year, month: focused.month, day };
                      const iso = to_iso_date(date);
                      const is_selected = selected !== null && iso === to_iso_date(selected);
                      const is_today = iso === to_iso_date(today);
                      const can_pick = allowed(date);
                      const is_focus = day === focused.day;
                      return (
                        <span key={index} role="gridcell" aria-selected={is_selected}>
                          <button
                            type="button"
                            className={`calendar_day${is_selected ? " calendar_selected" : ""}${is_today ? " calendar_today" : ""}`}
                            tabIndex={is_focus ? 0 : -1}
                            data-focus={is_focus ? "true" : undefined}
                            disabled={!can_pick}
                            aria-label={`${day} ${MONTH_NAMES[date.month - 1]} ${date.year}`}
                            aria-current={is_today ? "date" : undefined}
                            onClick={() => pick(date)}
                          >
                            {day}
                          </button>
                        </span>
                      );
                    })}
                  </div>
                ))}
              </div>
              <div className="calendar_foot">
                <button type="button" className="calendar_link" disabled={!allowed(today)} onClick={() => pick(today)}>
                  Today
                </button>
                {value ? (
                  <button
                    type="button"
                    className="calendar_link"
                    onClick={() => {
                      onChange("");
                      close(true);
                    }}
                  >
                    Clear
                  </button>
                ) : null}
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
