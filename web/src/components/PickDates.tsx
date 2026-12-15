import { LineMarker, type ViewLine } from "./StackView";
import d from "./PickDates.module.css";
import { icsFor, type When } from "@/lib/dates";

/** A calendar outline (rect, top bar, two rings), in the current colour. */
export function CalendarIcon({ size = 13 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="3.5" y="5" width="17" height="15.5" rx="3" />
      <path d="M3.5 10h17M8 3v4M16 3v4" />
    </svg>
  );
}

/**
 * The left column of a pick in a Stack with dates (10g): the stamp on the first pick of a day, the dotted line on
 * later picks that day, or the number (or bullet) for an undated pick, all in a 38px column. `onStamp` makes the stamp a
 * button (the Stack page: Add to calendar).
 */
export function DateGutter({ ln, numClass, bulletClass, onStamp }: { ln: ViewLine; numClass: string; bulletClass: string; onStamp?: () => void }) {
  const m = ln.dateMark;
  const stamp = m?.stamp && (
    <>
      <span className={d.stampMonth}>{m.stamp.month}</span>
      <span className={d.stampDay}>{m.stamp.day}</span>
    </>
  );
  return (
    <span className={d.gutter} data-date-gutter={m?.stamp ? "stamp" : m?.run ? "run" : "number"}>
      {m?.stamp ? (
        onStamp ? (
          <button type="button" className={d.stamp} onClick={(e) => (e.stopPropagation(), onStamp())} aria-label={`Add ${ln.head || "this pick"} to your calendar`}>
            {stamp}
          </button>
        ) : (
          <span className={d.stamp} aria-hidden>
            {stamp}
          </span>
        )
      ) : m?.run ? (
        <span className={d.run} data-dots aria-hidden />
      ) : (
        <LineMarker ln={ln} numClass={numClass} bulletClass={bulletClass} />
      )}
    </span>
  );
}

/** The pick's time under its name: "Sat · 9:00 AM", "Sun · All day", or a later pick's "7:30 – 9:00 PM". */
export function TimeLine({ ln }: { ln: ViewLine }) {
  return ln.dateMark?.time ? (
    <div className={d.time} data-pick-time>
      {ln.dateMark.time}
    </div>
  ) : null;
}

/** The Stack's dates under its description: "Dec 19 – 21". Nothing when it has none. */
export function DateRange({ text, days = 0 }: { text: string; days?: number }) {
  return text ? (
    <div className={d.range} data-date-range>
      <CalendarIcon size={13} />
      {text}
      {/* Plain look only (pack 04, owner Dec 15): how many days it spans, "· 3 days". */}
      {days > 1 && <span className={d.rangeDays}>· {days} days</span>}
    </div>
  ) : null;
}

/** Stack page only: "＋ Add to calendar" under a dated pick's note. */
export function AddToCalendar({ onAdd }: { onAdd: () => void }) {
  return (
    <button type="button" className={d.addCal} data-add-calendar onClick={(e) => (e.stopPropagation(), onAdd())}>
      ＋ Add to calendar
    </button>
  );
}

/**
 * Downloads a pick's calendar event (.ics): a phone opens it in its calendar app. The file's name is the pick's name.
 */
export function downloadEvent(p: { title: string; note?: string; when: When; url: string; uid: string }) {
  const blob = new Blob([icsFor(p)], { type: "text/calendar;charset=utf-8" });
  const href = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = href;
  a.download = `${(p.title || "event").replace(/[\\/:*?"<>|]+/g, " ").trim().slice(0, 60) || "event"}.ics`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 10000);
}
