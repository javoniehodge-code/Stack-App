"use client";

import { plainText } from "@/lib/format";
import type { ReportType, TargetContent, TargetState } from "@/lib/reports";
import a from "./Admin.module.css";

const STATE = { live: "Live", hidden: "Hidden", edited: "Edited since report", deleted: "Deleted" } as const;

export function StateBadge({ state }: { state: TargetState }) {
  return (
    <span className={a.state} data-state={state}>
      {STATE[state]}
    </span>
  );
}

/** A date in the reviewer's own time zone (rendered in the browser). */
export function When({ at }: { at: string }) {
  return (
    <time dateTime={at} suppressHydrationWarning>
      {new Date(at).toLocaleString(undefined, { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" })}
    </time>
  );
}

const str = (v: unknown) => (typeof v === "string" ? v : "");

/** One line naming the target: a Stack's title, a comment's text, a profile's name and @handle. */
export function contentTitle(type: ReportType, c: TargetContent | null) {
  if (!c) return "(nothing saved)";
  if (type === "stack") return str(c.title) || "(untitled Stack)";
  if (type === "comment") return `“${str(c.body).slice(0, 140)}”`;
  return `${str(c.name)} @${str(c.handle)}`;
}

type Section = { label?: string | null; lines?: { text?: string; note?: string }[] };

/** The target's content in full, as it is now or as it was reported. */
export function ContentView({ type, c }: { type: ReportType; c: TargetContent }) {
  if (type === "stack") {
    const sections = (Array.isArray(c.sections) ? c.sections : []) as Section[];
    return (
      <div className={a.content}>
        <div className={a.contentTitle}>{str(c.title) || "(untitled)"}</div>
        {str(c.description) && <p className={a.contentText}>{str(c.description)}</p>}
        {sections.map((s, i) => (
          <div key={i}>
            {s.label && <div className={a.contentLabel}>{s.label}</div>}
            <ol className={a.contentLines}>
              {(s.lines ?? []).map((ln, j) => (
                <li key={j}>
                  {plainText(ln.text ?? "")}
                  {ln.note ? <span className={a.contentNote}> — {plainText(ln.note)}</span> : null}
                </li>
              ))}
            </ol>
          </div>
        ))}
      </div>
    );
  }
  if (type === "comment") return <p className={`${a.content} ${a.contentText}`}>{str(c.body)}</p>;
  const links = (Array.isArray(c.links) ? c.links : []) as { heading?: string; url?: string }[];
  const socials = c.socials && typeof c.socials === "object" ? Object.entries(c.socials as Record<string, string>) : [];
  return (
    <div className={a.content}>
      <div className={a.contentTitle}>
        {str(c.name)} <span className={a.muted}>@{str(c.handle)}</span>
      </div>
      {str(c.bio) && <p className={a.contentText}>{str(c.bio)}</p>}
      {c.photo ? <div className={a.muted}>Has a profile photo</div> : null}
      {[...links.map((l) => `${l.heading ?? ""}: ${l.url ?? ""}`), ...socials.map(([k, v]) => `${k}: ${v}`)].map((t) => (
        <div key={t} className={a.contentNote}>
          {t}
        </div>
      ))}
    </div>
  );
}
