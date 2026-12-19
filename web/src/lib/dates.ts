/**
 * Dates and times on picks (docs/party-mode-build-plan.md › 10g). A pick's `when` is local wall time with no time
 * zone: "19:30" means 7:30 PM wherever the Stack is about. Nothing here uses the viewer's time zone: dates are read
 * and written as calendar days (UTC arithmetic only to step through them).
 */

export type When = { date: string; start?: string; end?: string };

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** A real calendar day as [year, month 1–12, day], or null. */
function ymd(date: string): [number, number, number] | null {
  const m = DATE.exec(date);
  if (!m) return null;
  const [y, mo, d] = [+m[1], +m[2], +m[3]];
  const t = new Date(Date.UTC(y, mo - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d ? [y, mo, d] : null;
}

/**
 * A pick's `when` as the app can use it, or null: what the database keeps (a real date; HH:MM times; an end only with
 * a start), applied again here so a missing or partial `when` never breaks a page.
 */
export function cleanWhen(w: unknown): When | null {
  if (!w || typeof w !== "object") return null;
  const { date, start, end } = w as Record<string, unknown>;
  if (typeof date !== "string" || !ymd(date)) return null;
  const s = typeof start === "string" && TIME.test(start) ? start : undefined;
  const e = s && typeof end === "string" && TIME.test(end) ? end : undefined;
  return { date, ...(s ? { start: s } : {}), ...(e ? { end: e } : {}) };
}

/** "Sat" for a date. */
export function dayName(date: string): string {
  const p = ymd(date);
  return p ? DAYS[new Date(Date.UTC(p[0], p[1] - 1, p[2])).getUTCDay()] : "";
}

/** "DEC" and "19" for a date's stamp. */
export function stampOf(date: string): { month: string; day: string } {
  const p = ymd(date);
  return p ? { month: MONTHS[p[1] - 1].toUpperCase(), day: String(p[2]) } : { month: "", day: "" };
}

/** "Dec 19". */
function short(date: string): string {
  const p = ymd(date);
  return p ? `${MONTHS[p[1] - 1]} ${p[2]}` : "";
}

/** "19:30" → ["7:30", "PM"]. */
function clock(t: string): [string, string] {
  const [h, m] = t.split(":").map(Number);
  return [`${h % 12 || 12}:${String(m).padStart(2, "0")}`, h < 12 ? "AM" : "PM"];
}

/**
 * A time or a range: "7:30 PM"; "7:00 – 9:00 PM" (both PM: the first PM goes); "11:00 AM – 1:00 PM". Nothing without a
 * start (all day).
 */
export function timeText(w: Pick<When, "start" | "end">): string {
  if (!w.start) return "";
  const [a, ap] = clock(w.start);
  if (!w.end) return `${a} ${ap}`;
  const [b, bp] = clock(w.end);
  return ap === bp ? `${a} – ${b} ${bp}` : `${a} ${ap} – ${b} ${bp}`;
}

/** The editor's label (PR B): "Sat, Dec 19", "Sat, Dec 19 · 7:30 PM", "Sat, Dec 19 · 7:00 – 9:00 PM". */
export function whenLabel(w: When): string {
  const t = timeText(w);
  return `${dayName(w.date)}, ${short(w.date)}${t ? ` · ${t}` : ""}`;
}

/** The Stack's dates, earliest to latest: "Dec 19", "Dec 19 – 21", "Dec 30 – Jan 2". Empty without dates. */
/** How many calendar days the dates span, first to last ("Dec 19 – 21" is 3); 0 for one day or none. */
export function daySpan(dates: string[]): number {
  const ok = dates.filter((d) => ymd(d)).sort();
  if (ok.length < 2) return 0;
  const [a, b] = [ymd(ok[0])!, ymd(ok[ok.length - 1])!];
  const n = Math.round((Date.UTC(b[0], b[1] - 1, b[2]) - Date.UTC(a[0], a[1] - 1, a[2])) / 86400000) + 1;
  return n > 1 ? n : 0;
}

export function dateRange(dates: string[]): string {
  const ok = dates.filter((d) => ymd(d)).sort();
  if (!ok.length) return "";
  const [a, b] = [ok[0], ok[ok.length - 1]];
  if (a === b) return short(a);
  const [pa, pb] = [ymd(a)!, ymd(b)!];
  return pa[0] === pb[0] && pa[1] === pb[1] ? `${short(a)} – ${pb[2]}` : `${short(a)} – ${short(b)}`;
}

/**
 * How each pick shows its date, in order: the first pick of a run on the same date gets the stamp and "Sat · 9:00 AM"
 * (or "Sun · All day"); later picks in the run the dotted line and only their time (nothing when all day). A pick
 * with no date, or another date, ends the run.
 */
export type DateMark = { stamp: { month: string; day: string } | null; run: boolean; time: string };
export function dateMarks(whens: (When | null | undefined)[]): (DateMark | null)[] {
  let prev: string | null = null;
  return whens.map((w) => {
    if (!w) {
      prev = null;
      return null;
    }
    const first = w.date !== prev;
    prev = w.date;
    const t = timeText(w);
    return first ? { stamp: stampOf(w.date), run: false, time: `${dayName(w.date)} · ${t || "All day"}` } : { stamp: null, run: true, time: t };
  });
}

/** One step through calendar days: "2026-12-31" + 1 → "2027-01-01". */
function addDays(date: string, n: number): string {
  const p = ymd(date)!;
  const t = new Date(Date.UTC(p[0], p[1] - 1, p[2] + n));
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, "0")}-${String(t.getUTCDate()).padStart(2, "0")}`;
}

/** Text for an .ics field: backslashes, commas, semicolons and line breaks escaped (RFC 5545 § 3.3.11). */
const icsText = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

/** Lines folded at 75 octets (RFC 5545 § 3.1), continuation lines starting with a space. */
function fold(line: string): string {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) return line;
  const out: string[] = [];
  let cur = "";
  let size = 0;
  for (const ch of line) {
    const n = new TextEncoder().encode(ch).length;
    if (size + n > (out.length ? 74 : 75)) {
      out.push(cur);
      cur = "";
      size = 0;
    }
    cur += ch;
    size += n;
  }
  out.push(cur);
  return out.join("\r\n ");
}

/**
 * Add to calendar (Stack page): one event for a pick. Title its name; description its note and the Stack's link; all
 * day without a time (DTSTART;VALUE=DATE, DTEND the next day); otherwise floating local time (no time zone, as the
 * pick keeps it), an hour long when there's no end. `uid` keeps re-adding the same pick from making duplicates.
 */
export function icsFor(p: { title: string; note?: string; when: When; url: string; uid: string; now?: Date }): string {
  const d = p.when.date.replace(/-/g, "");
  const hhmm = (t: string) => t.replace(":", "") + "00";
  let start: string;
  let end: string;
  if (!p.when.start) {
    start = `DTSTART;VALUE=DATE:${d}`;
    end = `DTEND;VALUE=DATE:${addDays(p.when.date, 1).replace(/-/g, "")}`;
  } else {
    start = `DTSTART:${d}T${hhmm(p.when.start)}`;
    if (p.when.end && p.when.end > p.when.start) end = `DTEND:${d}T${hhmm(p.when.end)}`;
    else if (p.when.end) end = `DTEND:${addDays(p.when.date, 1).replace(/-/g, "")}T${hhmm(p.when.end)}`;
    else {
      const [h, m] = p.when.start.split(":").map(Number);
      end = h === 23 ? `DTEND:${addDays(p.when.date, 1).replace(/-/g, "")}T00${String(m).padStart(2, "0")}00` : `DTEND:${d}T${String(h + 1).padStart(2, "0")}${String(m).padStart(2, "0")}00`;
    }
  }
  const stamp = (p.now ?? new Date()).toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
  const desc = [p.note?.trim(), p.url].filter(Boolean).join("\n\n");
  return (
    [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//Tundra//Picks//EN",
      "CALSCALE:GREGORIAN",
      "METHOD:PUBLISH",
      "BEGIN:VEVENT",
      `UID:${p.uid}`,
      `DTSTAMP:${stamp}`,
      start,
      end,
      `SUMMARY:${icsText(p.title)}`,
      `DESCRIPTION:${icsText(desc)}`,
      `URL:${p.url}`,
      "END:VEVENT",
      "END:VCALENDAR",
    ]
      .map(fold)
      .join("\r\n") + "\r\n"
  );
}

// ── The editor's Date panel (10h). "Today" is the device's own calendar day. ──

/** A local date as "YYYY-MM-DD". */
export const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** `date` plus `n` days ("YYYY-MM-DD"). */
export const plusDays = (date: string, n: number) => addDays(date, n);

/** The weekday of a date, 0 = Sunday. */
export const weekday = (date: string) => {
  const p = ymd(date);
  return p ? new Date(Date.UTC(p[0], p[1] - 1, p[2])).getUTCDay() : 0;
};

/** The quick picks from `today`: Today, Tomorrow, Sat (the next Saturday, never today), Next week (next Monday). */
export function quickDays(today: string): { label: string; date: string }[] {
  const wd = weekday(today);
  return [
    { label: "Today", date: today },
    { label: "Tomorrow", date: addDays(today, 1) },
    { label: "Sat", date: addDays(today, (6 - wd + 7) % 7 || 7) },
    { label: "Next week", date: addDays(today, (8 - wd) % 7 || 7) },
  ];
}

/** A month's calendar ("2026-12"): its title and whole weeks from Sunday, each day with whether it's in the month. */
export function monthGrid(month: string): { title: string; days: { date: string; day: number; inMonth: boolean }[] } {
  const [y, m] = month.split("-").map(Number);
  const first = `${y}-${String(m).padStart(2, "0")}-01`;
  const start = addDays(first, -weekday(first));
  const last = addDays(`${m === 12 ? y + 1 : y}-${String((m % 12) + 1).padStart(2, "0")}-01`, -1);
  const end = addDays(last, 6 - weekday(last));
  const days: { date: string; day: number; inMonth: boolean }[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) days.push({ date: d, day: Number(d.slice(8)), inMonth: d.slice(0, 7) === month.slice(0, 7) });
  const LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  return { title: `${LONG[m - 1]} ${y}`, days };
}

/** The month before or after ("2026-12" ± 1). */
export function stepMonth(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number);
  const k = y * 12 + (m - 1) + n;
  return `${Math.floor(k / 12)}-${String((k % 12) + 1).padStart(2, "0")}`;
}

/**
 * "+ End time": two hours after the start, past midnight when it gets there (23:30 → 01:30), as the calendar export
 * reads an end before its start: the next day (`icsFor`).
 */
export function endAfter(start: string): string {
  const [h, m] = start.split(":").map(Number);
  return `${String((h + 2) % 24).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}
