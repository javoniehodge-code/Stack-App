"use client";

import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { CalendarIcon } from "@/components/PickDates";
import { endAfter, isoDay, monthGrid, quickDays, stepMonth, type When } from "@/lib/dates";
import d from "./DatePanel.module.css";

const keep = (e: React.MouseEvent) => e.preventDefault();

/**
 * The editor's Date panel (docs/party-mode-build-plan.md › 10h): it drops down from the toolbar like Tags. Quick days,
 * a month calendar, "Add a time" with a start and an optional end, Remove date and Done. Every tap saves (`onChange`);
 * null removes the date. The editor gives a pick with no date today as it opens this (openDate), so `when` is null
 * here only after Remove date.
 */
export function DatePanel({ name, when, onChange, onDone }: { name: string; when: When | null; onChange: (w: When | null) => void; onDone: () => void }) {
  const today = isoDay(new Date());
  const [month, setMonth] = useState((when?.date ?? today).slice(0, 7));
  const grid = monthGrid(month);
  const pickDay = (date: string) => {
    onChange({ ...(when ?? {}), date });
    setMonth(date.slice(0, 7));
  };
  const startRef = useRef<HTMLInputElement>(null);
  /**
   * "Add a time" (its switch or its words): off → on gives 7:00 PM and opens the start time's picker straight away
   * (Javonie, Dec 23), so it works the moment it's tapped like Remove date does; on → off takes the time away. The field
   * is drawn in the same tap (flushSync) so the picker can open while the tap still counts.
   */
  const toggleTime = () => {
    if (!when) return;
    if (when.start) return onChange({ date: when.date });
    flushSync(() => onChange({ date: when.date, start: "19:00" }));
    openPicker(startRef.current);
  };
  const shown = name ? `“${name.length > 28 ? `${name.slice(0, 27).trimEnd()}…` : name}”` : "this item";
  return (
    <div className={d.panel} role="dialog" aria-label="Date" onMouseDown={(e) => !(e.target as HTMLElement).closest("input") && e.preventDefault()}>
      <div className={d.title}>
        <span aria-hidden>📅</span> Date for {shown}
      </div>
      <div className={d.quick}>
        {quickDays(today).map((q) => (
          <button key={q.label} type="button" className={d.quickPill} data-on={when?.date === q.date || undefined} aria-pressed={when?.date === q.date} onMouseDown={keep} onClick={() => pickDay(q.date)}>
            {q.label}
          </button>
        ))}
      </div>
      <div className={d.monthHead}>
        <button type="button" className={d.monthStep} aria-label="Previous month" onMouseDown={keep} onClick={() => setMonth((m) => stepMonth(m, -1))}>
          ‹
        </button>
        <span className={d.monthTitle} aria-live="polite">
          {grid.title}
        </span>
        <button type="button" className={d.monthStep} aria-label="Next month" onMouseDown={keep} onClick={() => setMonth((m) => stepMonth(m, 1))}>
          ›
        </button>
      </div>
      <div className={d.grid} role="grid" aria-label={grid.title}>
        {["S", "M", "T", "W", "T", "F", "S"].map((w, i) => (
          <span key={i} className={d.weekday} aria-hidden>
            {w}
          </span>
        ))}
        {grid.days.map((x) => (
          <button
            key={x.date}
            type="button"
            className={d.day}
            data-out={!x.inMonth || undefined}
            data-today={x.date === today || undefined}
            data-on={when?.date === x.date || undefined}
            aria-pressed={when?.date === x.date}
            aria-label={x.date}
            data-date={x.date}
            onMouseDown={keep}
            onClick={() => pickDay(x.date)}
          >
            {x.day}
          </button>
        ))}
      </div>
      <div className={d.timeRow}>
        <span className={d.timeLabel} id="date-time-label" data-off={!when || undefined} onMouseDown={keep} onClick={toggleTime}>
          Add a time
        </span>
        <button
          type="button"
          role="switch"
          className={d.switch}
          aria-checked={!!when?.start}
          aria-labelledby="date-time-label"
          disabled={!when}
          onMouseDown={keep}
          onClick={toggleTime}
        >
          <span />
        </button>
      </div>
      {when?.start && (
        <div className={d.times}>
          <TimeField ref={startRef} label="Start time" value={when.start} onChange={(v) => onChange({ ...when, start: v, ...(when.end && when.end <= v ? { end: endAfter(v) } : {}) })} />
          {when.end ? (
            <>
              <span className={d.to}>to</span>
              <TimeField label="End time" value={when.end} onChange={(v) => onChange({ ...when, end: v })} />
              <button type="button" className={d.clearEnd} aria-label="Remove end time" onMouseDown={keep} onClick={() => onChange({ date: when.date, start: when.start })}>
                ✕
              </button>
            </>
          ) : (
            <button type="button" className={d.addEnd} onMouseDown={keep} onClick={() => onChange({ ...when, end: endAfter(when.start!) })}>
              + End time
            </button>
          )}
        </div>
      )}
      <div className={d.foot}>
        {when ? (
          <button type="button" className={d.remove} onMouseDown={keep} onClick={() => onChange(null)}>
            Remove date
          </button>
        ) : (
          <span className={d.hint}>Pick a day</span>
        )}
        <button type="button" className={d.done} onMouseDown={keep} onClick={onDone}>
          Done
        </button>
      </div>
    </div>
  );
}

/**
 * A time field: the browser's own, but a tap anywhere on it (its numbers too) opens the picker. Its picker button is
 * stretched over the whole field and hidden (no showPicker() on tap: it throws in cross-origin iframes); Enter or Space
 * calls showPicker() where it's allowed. A drawn clock stands in for the hidden one.
 */
function TimeField({ ref, label, value, onChange }: { ref?: React.Ref<HTMLInputElement>; label: string; value: string; onChange: (v: string) => void }) {
  return (
    <input
      ref={ref}
      type="time"
      className={d.timeField}
      aria-label={label}
      value={value}
      onChange={(e) => /^([01]\d|2[0-3]):[0-5]\d$/.test(e.target.value) && onChange(e.target.value)}
      onKeyDown={(e) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        e.preventDefault();
        openPicker(e.currentTarget);
      }}
    />
  );
}

/**
 * Opens a time field's picker. Where showPicker() works for time fields it does (Chrome, Firefox, desktop Safari).
 * iPhone Safari has showPicker but not for time fields (caniuse), so the field also gets focus and a click in the same
 * tap, which is what opens iOS's own time picker; elsewhere focus is harmless. In a cross-origin frame showPicker throws
 * and the focus still lets the arrow keys change the digits.
 */
function openPicker(el: HTMLInputElement | null) {
  if (!el) return;
  el.focus({ preventScroll: true });
  if (/iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent))) {
    el.click();
    return;
  }
  try {
    (el as HTMLInputElement & { showPicker?: () => void }).showPicker?.();
  } catch {
    // Not allowed here: the field has focus.
  }
}

export { CalendarIcon };
