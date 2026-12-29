"use client";

import { useState } from "react";
import Avatar from "@/components/Avatar";
import { plainText, suggestColor } from "@/lib/format";
import type { Person, ReportType, TargetContent } from "@/lib/reports";
import t from "../Team.module.css";

export const TYPE = {
  stack: "Stack",
  comment: "Comment",
  profile: "Profile",
} as const;

/** A date in the reviewer's own time zone (rendered in the browser): "Dec 28", or "Dec 28, 2026 at 1:12 PM" in full. */
export function When({ at, full }: { at: string; full?: boolean }) {
  const d = new Date(at);
  const day = d.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    ...(full || d.getFullYear() !== new Date().getFullYear() ? { year: "numeric" } : {}),
  });
  const text = full ? `${day} at ${d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}` : day;
  return (
    <time dateTime={at} suppressHydrationWarning>
      {text}
    </time>
  );
}

export const str = (v: unknown) => (typeof v === "string" ? v : "");
export const at = (p: Person | undefined) => (p?.handle ? `@${p.handle}` : (p?.name ?? "a deleted account"));

/** One line naming the target: a Stack's title, a comment's text, a profile's name and @handle. */
export function contentTitle(type: ReportType, c: TargetContent | null) {
  if (!c) return "Nothing saved";
  if (type === "stack") return str(c.title) || "Untitled Stack";
  if (type === "comment") return `“${plainText(str(c.body)).slice(0, 140)}”`;
  return `${str(c.name)} @${str(c.handle)}`;
}

/** The symbol for each type, as on the list rows (desktop). */
export function TypeIcon({ type }: { type: ReportType }) {
  const p = {
    width: 20,
    height: 20,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };
  if (type === "comment")
    return (
      <svg {...p}>
        <path d="M5 5.5h14a1.5 1.5 0 0 1 1.5 1.5v8.5a1.5 1.5 0 0 1-1.5 1.5h-8l-4.5 3.5V17H5a1.5 1.5 0 0 1-1.5-1.5V7A1.5 1.5 0 0 1 5 5.5z" />
      </svg>
    );
  if (type === "profile")
    return (
      <svg {...p}>
        <circle cx="12" cy="8.5" r="3.5" />
        <path d="M5 19.5c1.4-3.2 4-4.6 7-4.6s5.6 1.4 7 4.6" />
      </svg>
    );
  return (
    <svg {...p}>
      <path d="M12 3.5l8.5 4.5L12 12.5 3.5 8z" />
      <path d="M3.5 12L12 16.5l8.5-4.5" />
      <path d="M3.5 16L12 20.5l8.5-4.5" />
    </svg>
  );
}

export function HideIcon() {
  return (
    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M3 3l18 18" />
      <path d="M10.6 5.1A10 10 0 0 1 12 5c5 0 8.5 4.5 9.5 7a13 13 0 0 1-2.7 3.9M6.6 6.6A13 13 0 0 0 2.5 12c1 2.5 4.5 7 9.5 7a9.6 9.6 0 0 0 5.4-1.6" />
      <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
    </svg>
  );
}

export function OpenIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M7 17L17 7M8 7h9v9" />
    </svg>
  );
}

type Section = {
  label?: string | null;
  lines?: { text?: string; note?: string }[];
};
const SHOWN = 3;

/**
 * The reported thing as it looks in the app: a Stack card with its colour on top, the author and the first three
 * items (then "Show all N"); a comment with its author and the Stack it's on; a profile with its name, bio and links.
 * `owner` and `photo` come from the case; `color` is the Stack's own (or the colour its title suggests).
 */
export function TargetView({ type, c, owner, photo, color, stackTitle }: { type: ReportType; c: TargetContent; owner: Person; photo?: string | null; color?: string | null; stackTitle?: string }) {
  const [all, setAll] = useState(false);
  const name = owner?.name ?? "Deleted account";
  const person = (avatarName: string, handle: string | null | undefined, avatarPhoto?: string | null) => (
    <div className={t.person}>
      <Avatar name={avatarName} photo={avatarPhoto} className={t.avatar} hidden />
      <span className={t.personName}>{avatarName}</span>
      {handle && <span className={t.personHandle}>@{handle}</span>}
    </div>
  );

  if (type === "stack") {
    const stackColor = color || suggestColor(str(c.title));
    const sections = (Array.isArray(c.sections) ? c.sections : []) as Section[];
    const lines = sections.flatMap((s, i) =>
      (s.lines ?? []).map((ln, j) => ({
        ln,
        label: j === 0 ? s.label : null,
        key: `${i}-${j}`,
      })),
    );
    const shown = all ? lines : lines.slice(0, SHOWN);
    return (
      <div className={t.target} data-stack style={{ "--stack": stackColor } as React.CSSProperties}>
        {person(name, owner?.handle, photo)}
        <h3 className={t.stackTitle}>{str(c.title) || "Untitled Stack"}</h3>
        {str(c.description) && <p className={t.stackDesc}>{plainText(str(c.description))}</p>}
        {shown.length > 0 && (
          <ol className={t.items}>
            {shown.map(({ ln, label, key }, i) => (
              <li
                key={key}
                className={t.item}
                style={{
                  flexDirection: label ? "column" : undefined,
                  gap: label ? 10 : undefined,
                }}
              >
                {label && <span className={t.sectionLabel}>{label}</span>}
                <span style={{ display: "flex", gap: 14 }}>
                  <span className={t.itemNo} aria-hidden>
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <span>
                    {plainText(ln.text ?? "")}
                    {ln.note ? <span className={t.itemNote}> — {plainText(ln.note)}</span> : null}
                  </span>
                </span>
              </li>
            ))}
          </ol>
        )}
        {lines.length > SHOWN && (
          <button type="button" className={t.more} style={{ marginTop: 14, marginLeft: 0 }} onClick={() => setAll((x) => !x)} aria-expanded={all}>
            {all ? "Show less" : `Show all ${lines.length}`}
          </button>
        )}
      </div>
    );
  }

  if (type === "comment") {
    return (
      <div className={t.target}>
        <div className={t.comment}>
          <Avatar name={name} photo={photo} className={t.avatar} hidden />
          <div className={t.commentBody}>
            <span className={t.personName}>{name}</span> {owner?.handle && <span className={t.personHandle}>@{owner.handle}</span>}
            <p className={t.commentText}>{plainText(str(c.body))}</p>
          </div>
        </div>
        {stackTitle && (
          <p className={t.onStack}>
            On the Stack <strong>{stackTitle}</strong>
          </p>
        )}
      </div>
    );
  }

  const links = (Array.isArray(c.links) ? c.links : []) as {
    heading?: string;
    url?: string;
  }[];
  const socials = c.socials && typeof c.socials === "object" ? Object.entries(c.socials as Record<string, string>).filter(([, v]) => v) : [];
  const rows = [...links.map((l) => [l.heading ?? "Link", l.url ?? ""]), ...socials];
  return (
    <div className={t.target}>
      {person(str(c.name) || name, str(c.handle) || owner?.handle, str(c.photo) || photo)}
      {str(c.bio) && <p className={t.bio}>{str(c.bio)}</p>}
      {rows.length > 0 && (
        <ul className={t.profileLinks}>
          {rows.map(([k, v]) => (
            <li key={`${k}-${v}`}>
              {k}: {v}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
