"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import SettingsHeader from "@/app/settings/SettingsHeader";
import shell from "@/components/AppShell.module.css";
import { FEEDBACK_KINDS, FEEDBACK_TAGS, type FeedbackRow, type FeedbackTag } from "@/lib/feedback";
import { profilePath } from "@/lib/links";
import { createClient } from "@/lib/supabase/client";
import { When } from "../reports/parts";
import a from "../reports/Admin.module.css";

const TABS = [
  { key: "new", label: "New" },
  { key: "reviewed", label: "Reviewed" },
  { key: "all", label: "All" },
] as const;

/** The feedback inbox (feedback pack, Dec 29): every submission with its choice, message, date, who sent it, whether
 *  they may be contacted (their email only then), New / Reviewed and the team's optional task tag. */
export default function FeedbackInbox({ rows, status, failed }: { rows: FeedbackRow[]; status: string; failed: boolean }) {
  return (
    <main className={shell.screen} data-admin>
      <SettingsHeader title="Feedback">
        <nav className={a.tabs} aria-label="Filter by status">
          {TABS.map((t) => (
            <Link key={t.key} href={t.key === "new" ? "/admin/feedback" : `/admin/feedback?status=${t.key}`} className={a.tab} aria-current={status === t.key ? "page" : undefined}>
              {t.label}
            </Link>
          ))}
        </nav>
      </SettingsHeader>
      <div className={a.scroll}>
        {failed ? (
          <div className={a.empty} role="alert">
            Couldn&apos;t load feedback. Pull to refresh or try again.
          </div>
        ) : rows.length === 0 ? (
          <div className={a.empty}>{status === "new" ? "No new feedback. All caught up." : status === "reviewed" ? "No reviewed feedback." : "No feedback yet."}</div>
        ) : (
          <ul className={a.list}>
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

function FeedbackItem({ f }: { f: FeedbackRow }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const kind = FEEDBACK_KINDS.find((k) => k.key === f.kind);

  async function save(status: "new" | "reviewed", tag: FeedbackTag | null) {
    setBusy(true);
    setError(null);
    const { error: err } = await createClient().rpc("mod_feedback_set", { p_id: f.id, p_status: status, p_tag: tag });
    setBusy(false);
    if (err) return setError(err.message || "That didn't work. Try again.");
    router.refresh();
  }

  return (
    <article className={a.card} aria-label={`${kind?.label ?? f.kind} feedback`}>
      <div className={a.caseTop}>
        <span className={a.type}>
          {kind?.emoji} {kind?.label ?? f.kind}
        </span>
        <span className={a.status} data-status={f.status}>
          {f.status === "new" ? "New" : "Reviewed"}
        </span>
      </div>
      <p className={a.contentText}>{f.message}</p>
      <div className={a.caseMeta}>
        {f.author?.handle ? (
          <Link href={profilePath(f.author.handle)} className={a.link}>
            {f.author.name} @{f.author.handle}
          </Link>
        ) : (
          (f.author?.name ?? "Deleted account")
        )}{" "}
        · <When at={f.created_at} />
      </div>
      <div className={a.caseMeta}>{f.contact ? <>Can contact them about this{f.email ? <>: {f.email}</> : null}</> : "Didn't ask to be contacted"}</div>
      <div className={a.label} id={`tag-${f.id}`}>
        Task
      </div>
      <div className={`${a.segments} ${a.tags}`} role="group" aria-labelledby={`tag-${f.id}`}>
        {FEEDBACK_TAGS.map((t) => (
          <button key={t.key} type="button" className={a.segment} aria-pressed={f.tag === t.key} disabled={busy} onClick={() => void save(f.status, f.tag === t.key ? null : t.key)}>
            {t.label}
          </button>
        ))}
      </div>
      <button type="button" className={a.primary} disabled={busy} onClick={() => void save(f.status === "new" ? "reviewed" : "new", f.tag)}>
        {f.status === "new" ? "Mark reviewed" : "Mark as new"}
      </button>
      {error && (
        <div className={a.error} role="alert">
          {error}
        </div>
      )}
    </article>
  );
}
