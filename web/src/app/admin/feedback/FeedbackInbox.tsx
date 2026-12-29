"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import shell from "@/components/AppShell.module.css";
import { FEEDBACK_KINDS, FEEDBACK_TAGS, type FeedbackRow, type FeedbackTag } from "@/lib/feedback";
import { profilePath } from "@/lib/links";
import { createClient } from "@/lib/supabase/client";
import TeamTop, { type InboxCounts } from "../TeamTop";
import { When } from "../reports/parts";
import t from "../Team.module.css";

const FILTERS = [
  { key: "new", label: "New", href: "/admin/feedback" },
  {
    key: "reviewed",
    label: "Reviewed",
    href: "/admin/feedback?status=reviewed",
  },
];

/**
 * The Team inbox's Feedback side (team inbox pack, Dec 29): New or Reviewed, newest first. Each item shows the choice
 * and its emoji, the full message, the date, who sent it (Javonie, Dec 29), and their email only when they asked for a
 * reply ("No follow-up" otherwise). Tags and Mark reviewed work right in the list; Reviewed items can go back to New.
 */
export default function FeedbackInbox({ rows, status, failed, counts }: { rows: FeedbackRow[]; status: string; failed: boolean; counts: InboxCounts }) {
  return (
    <main className={shell.screen} data-wide data-admin>
      <div className={t.page}>
        <TeamTop side="feedback" counts={counts} filters={FILTERS} filter={status} />
        {failed ? (
          <div className={t.empty} role="alert">
            Couldn&apos;t load feedback. Try again in a moment.
          </div>
        ) : rows.length === 0 ? (
          <div className={t.empty}>{status === "new" ? "No new feedback" : "No reviewed feedback"}</div>
        ) : (
          <ul className={t.list}>
            {rows.map((f) => (
              <li key={f.id}>
                <FeedbackItem f={f} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </main>
  );
}

function MailIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="3.5" y="5.5" width="17" height="13" rx="2" />
      <path d="M4 7l8 6 8-6" />
    </svg>
  );
}

function FeedbackItem({ f }: { f: FeedbackRow }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Shown at once; the list catches up on refresh.
  const [tag, setTag] = useState<FeedbackTag | null>(f.tag);
  const kind = FEEDBACK_KINDS.find((k) => k.key === f.kind);

  async function save(status: "new" | "reviewed", next: FeedbackTag | null) {
    setBusy(true);
    setError(null);
    const before = tag;
    setTag(next);
    const { error: err } = await createClient().rpc("mod_feedback_set", {
      p_id: f.id,
      p_status: status,
      p_tag: next,
    });
    setBusy(false);
    if (err) {
      setTag(before);
      return setError("That didn't work. Try again.");
    }
    router.refresh();
  }

  return (
    <article className={t.fb} aria-label={`${kind?.label ?? f.kind} feedback`}>
      <span className={t.tile} aria-hidden>
        {kind?.emoji}
      </span>
      <div className={t.fbBody}>
        <div className={t.fbTop}>
          <span className={t.fbKind}>
            <span className={`${t.fbEmoji} ${t.phoneDate}`} aria-hidden>
              {kind?.emoji}
            </span>
            {kind?.label ?? f.kind}
          </span>
          <span className={t.fbDate}>
            <When at={f.created_at} />
          </span>
        </div>
        <p className={t.fbText}>{f.message}</p>
        {f.contact && f.email ? (
          <a className={t.fbMail} href={`mailto:${f.email}`}>
            <MailIcon />
            {f.email}
          </a>
        ) : (
          <div className={t.fbNone}>No follow-up</div>
        )}
        <div className={t.fbWho}>
          From{" "}
          {f.author?.handle ? (
            <Link href={profilePath(f.author.handle)}>
              {f.author.name} @{f.author.handle}
            </Link>
          ) : (
            (f.author?.name ?? "a deleted account")
          )}
        </div>
        <div className={t.fbActions}>
          <div className={t.tags} role="group" aria-label="Task">
            {FEEDBACK_TAGS.map((x) => (
              <button key={x.key} type="button" className={t.tag} aria-pressed={tag === x.key} disabled={busy} onClick={() => void save(f.status, tag === x.key ? null : x.key)}>
                {x.label}
              </button>
            ))}
          </div>
          <button type="button" className={`${t.btn} ${t.review}`} disabled={busy} onClick={() => void save(f.status === "new" ? "reviewed" : "new", tag)}>
            {f.status === "new" ? (
              <>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M5 12.5l4.5 4.5L19 7.5" />
                </svg>
                Mark reviewed
              </>
            ) : (
              "Move back to New"
            )}
          </button>
        </div>
        {error && (
          <p className={t.error} role="alert">
            {error}
          </p>
        )}
      </div>
    </article>
  );
}
