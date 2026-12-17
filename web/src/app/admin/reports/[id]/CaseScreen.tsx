"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import SettingsHeader from "@/app/settings/SettingsHeader";
import shell from "@/components/AppShell.module.css";
import { CASE_STATUSES, reasonLabel, statusLabel, type CaseDetail, type CaseStatus } from "@/lib/reports";
import { createClient } from "@/lib/supabase/client";
import { ContentView, StateBadge, When } from "../parts";
import a from "../Admin.module.css";

const TYPE = { stack: "Stack", comment: "Comment", profile: "Profile" } as const;
const HIDE = {
  stack: { hide: "Hide this Stack", restore: "Restore this Stack", what: "Only its author will see it, with a note that it was hidden after a review." },
  comment: { hide: "Hide this comment", restore: "Restore this comment", what: "Only its author will see it." },
  profile: {
    hide: "Hide this account",
    restore: "Restore this account",
    what: "Their profile, Stacks and comments disappear for everyone else, as if everyone had blocked them. Nothing is deleted and they can still sign in.",
  },
} as const;

function actionText(x: CaseDetail["actions"][number], reviewers: CaseDetail["reviewers"]) {
  const who = (id: unknown) => (typeof id === "string" ? `@${reviewers.find((r) => r.id === id)?.handle ?? "a former reviewer"}` : "nobody");
  switch (x.action) {
    case "hide":
      return "Hid it";
    case "restore":
      return "Restored it";
    case "status":
      return `Status ${statusLabel(String(x.detail.from))} → ${statusLabel(String(x.detail.to))}`;
    case "assign":
      return `Assigned to ${who(x.detail.to)}`;
    case "reopened":
      return "Reopened by a new report";
    default:
      return x.action;
  }
}

/** One case: the reported content and its link, who it belongs to, every report, and the reviewer's tools. */
export default function CaseScreen({ c, me }: { c: CaseDetail; me: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const hidden = c.state === "hidden";
  const path = c.now?.meta.path;
  const latest = c.reports[c.reports.length - 1]?.snapshot.content;

  async function run(key: string, fn: string, args: Record<string, unknown>, after?: () => void) {
    setBusy(key);
    setError(null);
    const { error: err } = await createClient().rpc(fn, args);
    setBusy(null);
    if (err) {
      setError(err.message || "That didn't work. Try again.");
      return;
    }
    after?.();
    router.refresh();
  }

  return (
    <main className={shell.screen} data-admin>
      <SettingsHeader title={`${TYPE[c.target_type]} report`} />
      <div className={a.scroll}>
        <div className={a.caseTop}>
          <Link href="/admin/reports" className={a.backLink}>
            ‹ All reports
          </Link>
          <StateBadge state={c.state} />
          <span className={a.status} data-status={c.status}>
            {statusLabel(c.status)}
          </span>
        </div>

        <section className={a.card}>
          <h2 className={a.h2}>Reported content{c.now ? "" : " (as last reported)"}</h2>
          {c.now ? <ContentView type={c.target_type} c={c.now.content} /> : latest ? <ContentView type={c.target_type} c={latest} /> : <div className={a.muted}>Nothing saved.</div>}
          {c.state === "deleted" && <p className={a.warn}>Its owner deleted it after it was reported.</p>}
          {c.state === "edited" && <p className={a.warn}>Changed since it was reported: open each report below to see it as reported.</p>}
          {c.target_type === "comment" && c.now?.meta.stack_title && <div className={a.muted}>On “{c.now.meta.stack_title}”</div>}
          {path && (
            <div className={a.linkRow}>
              <a href={path} target="_blank" rel="noreferrer" className={a.link}>
                {path}
              </a>
              {hidden && <span className={a.muted}> (hidden: others get Not found)</span>}
            </div>
          )}
          <div className={a.kv}>
            <span>Reported account</span>
            {c.owner?.handle ? (
              <a href={`/${c.owner.handle}`} target="_blank" rel="noreferrer" className={a.link}>
                {c.owner.name} @{c.owner.handle}
              </a>
            ) : (
              <span>{c.owner?.name ?? "Unknown"}</span>
            )}
          </div>
          <div className={a.kv}>
            <span>First reported</span>
            <When at={c.created_at} />
          </div>
        </section>

        <section className={a.card}>
          <h2 className={a.h2}>Status</h2>
          <div className={a.segments} role="group" aria-label="Status">
            {CASE_STATUSES.map((s) => (
              <button
                key={s.key}
                type="button"
                className={a.segment}
                aria-pressed={c.status === s.key}
                disabled={!!busy}
                onClick={() => c.status !== s.key && void run(`status-${s.key}`, "mod_set_status", { p_case: c.id, p_status: s.key as CaseStatus })}
              >
                {s.label}
              </button>
            ))}
          </div>
          <label className={a.label} htmlFor="assignee">
            Reviewer
          </label>
          <select
            id="assignee"
            className={a.select}
            value={c.assignee?.id ?? ""}
            disabled={!!busy}
            onChange={(e) => void run("assign", "mod_assign", { p_case: c.id, p_user: e.target.value || null })}
          >
            <option value="">Unassigned</option>
            {c.reviewers.map((r) => (
              <option key={r.id} value={r.id}>
                @{r.handle}
                {r.id === me ? " (you)" : ""}
              </option>
            ))}
          </select>
        </section>

        {c.state !== "deleted" && (
          <section className={a.card}>
            <h2 className={a.h2}>{hidden ? "Hidden from the public" : "Take action"}</h2>
            <p className={a.muted}>{hidden ? "Restoring shows it to everyone again." : HIDE[c.target_type].what}</p>
            <label className={a.label} htmlFor="reason">
              Reason (required, kept in the history)
            </label>
            <textarea id="reason" className={a.textarea} value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} placeholder={hidden ? "Why it can come back" : "Which rule it breaks"} />
            <button
              type="button"
              className={hidden ? a.primary : a.danger}
              disabled={!!busy || reason.trim().length < 3}
              onClick={() => void run("hide", "mod_set_hidden", { p_case: c.id, p_hidden: !hidden, p_reason: reason.trim() }, () => setReason(""))}
            >
              {busy === "hide" ? "Saving…" : hidden ? HIDE[c.target_type].restore : HIDE[c.target_type].hide}
            </button>
          </section>
        )}

        {error && (
          <div className={a.error} role="alert">
            {error}
          </div>
        )}

        <section className={a.card}>
          <h2 className={a.h2}>
            {c.reports.length} {c.reports.length === 1 ? "report" : "reports"}
          </h2>
          <ul className={a.reports}>
            {c.reports.map((r) => (
              <li key={r.id} className={a.report}>
                <div className={a.reportTop}>
                  <strong>{reasonLabel(r.reason)}</strong>
                  <When at={r.created_at} />
                </div>
                {r.details && <p className={a.contentText}>{r.details}</p>}
                <div className={a.muted}>
                  From {r.reporter?.handle ? `@${r.reporter.handle}` : (r.reporter?.name ?? "a deleted account")}
                  {r.edited_since ? " · edited since this report" : ""}
                </div>
                {r.edited_since && r.snapshot.content && (
                  <details className={a.snapshot}>
                    <summary>As reported</summary>
                    <ContentView type={c.target_type} c={r.snapshot.content} />
                  </details>
                )}
              </li>
            ))}
          </ul>
        </section>

        <section className={a.card}>
          <h2 className={a.h2}>Internal notes</h2>
          {c.notes.length === 0 && <p className={a.muted}>No notes yet. Only reviewers see notes.</p>}
          <ul className={a.reports}>
            {c.notes.map((n) => (
              <li key={n.id} className={a.report}>
                <div className={a.reportTop}>
                  <strong>@{n.author?.handle ?? "former reviewer"}</strong>
                  <When at={n.created_at} />
                </div>
                <p className={a.contentText}>{n.body}</p>
              </li>
            ))}
          </ul>
          <textarea className={a.textarea} value={note} maxLength={2000} onChange={(e) => setNote(e.target.value)} placeholder="Add a note for other reviewers" aria-label="New note" />
          <button type="button" className={a.primary} disabled={!!busy || !note.trim()} onClick={() => void run("note", "mod_add_note", { p_case: c.id, p_body: note.trim() }, () => setNote(""))}>
            {busy === "note" ? "Saving…" : "Add note"}
          </button>
        </section>

        <section className={a.card}>
          <h2 className={a.h2}>History</h2>
          {c.actions.length === 0 && <p className={a.muted}>No actions yet.</p>}
          <ul className={a.reports}>
            {c.actions.map((x, i) => (
              <li key={i} className={a.report}>
                <div className={a.reportTop}>
                  <strong>{actionText(x, c.reviewers)}</strong>
                  <When at={x.created_at} />
                </div>
                <div className={a.muted}>by {x.actor?.handle ? `@${x.actor.handle}` : "the system"}</div>
                {x.reason && <p className={a.contentText}>{x.reason}</p>}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </main>
  );
}
