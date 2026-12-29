"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import BackOverlay from "@/components/BackOverlay";
import shell from "@/components/AppShell.module.css";
import { useRouter } from "@/lib/router";
import { CASE_STATUSES, reasonLabel, reasonPhrase, statusLabel, topReason, type CaseDetail, type CaseStatus } from "@/lib/reports";
import { createClient } from "@/lib/supabase/client";
import { RoundBack } from "../../TeamTop";
import { StatusLabel } from "../Inbox";
import { at, HideIcon, OpenIcon, TargetView, TYPE, When } from "../parts";
import t from "../../Team.module.css";

/** What each type's actions say. Hiding a profile hides the whole account, as it always has. */
const WORDS = {
  stack: {
    noun: "Stack",
    hide: "Hide this Stack",
    short: "Hide Stack",
    restore: "Bring this Stack back",
    help: "Only the author will still see it. You'll add a reason next.",
    what: "Only the author will still see it, with a note that it was hidden after a review.",
    hidden: "Hidden. Only its author can see it.",
  },
  comment: {
    noun: "comment",
    hide: "Hide this comment",
    short: "Hide comment",
    restore: "Bring this comment back",
    help: "Only the author will still see it. You'll add a reason next.",
    what: "Only the author will still see it.",
    hidden: "Hidden. Only its author can see it.",
  },
  profile: {
    noun: "profile",
    hide: "Hide this profile",
    short: "Hide profile",
    restore: "Bring this profile back",
    help: "Their profile, Stacks and comments disappear for everyone else. You'll add a reason next.",
    what: "Their profile, Stacks and comments disappear for everyone else, as if everyone had blocked them. Nothing is deleted and they can still sign in.",
    hidden: "Hidden. Their profile, Stacks and comments don't show to anyone else.",
  },
} as const;

const SAID_SHOWN = 2;

function actionText(x: CaseDetail["actions"][number], reviewers: CaseDetail["reviewers"]) {
  const who = (id: unknown) => (typeof id === "string" ? `@${reviewers.find((r) => r.id === id)?.handle ?? "a former reviewer"}` : "no one");
  switch (x.action) {
    case "hide":
      return "Hid it";
    case "restore":
      return "Brought it back";
    case "status":
      return `Status ${statusLabel(String(x.detail.from))} → ${statusLabel(String(x.detail.to))}`;
    case "assign":
      return `Reviewer: ${who(x.detail.to)}`;
    case "reopened":
      return "Reopened by a new report";
    default:
      return x.action;
  }
}

/**
 * An open report (team inbox pack, Dec 29): labels, a plain title, what the people who reported it said, the reported
 * thing as it looks in the app, and the decision (Hide, or Keep it up). Desktop: a 348 column on the right with the
 * decision, Status and Reviewer, Team notes and History. Phone: the decision in a bar at the bottom of the screen, the
 * rest in one row that opens.
 */
export default function CaseScreen({ c, me }: { c: CaseDetail; me: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<"hide" | "restore" | null>(null);
  const [allSaid, setAllSaid] = useState(false);
  const w = WORDS[c.target_type];
  const hidden = c.state === "hidden";
  const deleted = c.state === "deleted";
  const path = c.now?.meta.path;
  const newestFirst = [...c.reports].reverse();
  // What people said: the ones who wrote something first (newest first), then the reasons alone.
  const saidOrder = [...newestFirst.filter((r) => r.details?.trim()), ...newestFirst.filter((r) => !r.details?.trim())];
  const reason = topReason(c.reports);
  const reasonsDiffer = new Set(c.reports.map((r) => r.reason)).size > 1;
  const edited = newestFirst.find((r) => r.edited_since && r.snapshot.content);
  const content = c.now?.content ?? newestFirst.find((r) => r.snapshot.content)?.snapshot.content ?? null;
  const said = allSaid ? saidOrder : saidOrder.slice(0, SAID_SHOWN);

  async function run(key: string, steps: [string, Record<string, unknown>][]) {
    setBusy(key);
    setError(null);
    for (const [fn, args] of steps) {
      const { error: err } = await createClient().rpc(fn, args);
      if (err) {
        setBusy(null);
        setError("That didn't work. Try again.");
        return false;
      }
    }
    setBusy(null);
    router.refresh();
    return true;
  }

  const keepUp = () => void run("keep", [["mod_set_status", { p_case: c.id, p_status: "dismissed" }]]);

  // The decision, for the desktop column and the phone's bottom bar.
  const decide = (dock: boolean) => {
    if (deleted)
      return (
        <>
          <button type="button" className={t.btn} disabled={!!busy || c.status === "dismissed"} onClick={keepUp}>
            {c.status === "dismissed" ? "Report dismissed" : busy === "keep" ? "Saving…" : "Dismiss report"}
          </button>
          {!dock && <p className={t.help}>Its author deleted it, so there&apos;s nothing to hide.</p>}
        </>
      );
    if (hidden)
      return (
        <>
          <button type="button" className={t.btn} disabled={!!busy} onClick={() => setDialog("restore")} aria-haspopup="dialog">
            {w.restore}
          </button>
          {!dock && <p className={t.help}>Everyone will see it again. You&apos;ll add a reason next.</p>}
        </>
      );
    const keep = (
      <button type="button" className={t.btn} disabled={!!busy || c.status === "dismissed"} onClick={keepUp}>
        {busy === "keep" ? "Saving…" : c.status === "dismissed" ? "Kept up" : "Keep it up"}
      </button>
    );
    const hide = (
      <button type="button" className={`${t.btn} ${t.pink}`} disabled={!!busy} onClick={() => setDialog("hide")} aria-haspopup="dialog">
        <HideIcon />
        {dock ? w.short : w.hide}
      </button>
    );
    return dock ? (
      <>
        {keep}
        {hide}
      </>
    ) : (
      <>
        {hide}
        <p className={t.help}>{w.help}</p>
        {keep}
        <p className={t.help}>{c.status === "dismissed" ? "This report is dismissed. Nothing changed for the author." : "Dismisses the report. Nothing changes for the author."}</p>
      </>
    );
  };

  const statusBox = (
    <div className={t.box}>
      <div className={t.fields}>
        <div>
          <label className={t.fieldLabel} htmlFor="case-status">
            Status
          </label>
          <select
            id="case-status"
            className={t.select}
            value={c.status}
            disabled={!!busy}
            onChange={(e) => void run("status", [["mod_set_status", { p_case: c.id, p_status: e.target.value as CaseStatus }]])}
          >
            {CASE_STATUSES.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={t.fieldLabel} htmlFor="case-reviewer">
            Reviewer
          </label>
          <select
            id="case-reviewer"
            className={t.select}
            value={c.assignee?.id ?? ""}
            disabled={!!busy}
            onChange={(e) => void run("assign", [["mod_assign", { p_case: c.id, p_user: e.target.value || null }]])}
          >
            <option value="">No one</option>
            {c.reviewers.map((r) => (
              <option key={r.id} value={r.id}>
                @{r.handle}
                {r.id === me ? " (you)" : ""}
              </option>
            ))}
          </select>
        </div>
      </div>
    </div>
  );

  return (
    <main className={shell.screen} data-wide data-admin>
      <div className={t.page} data-bar>
        <div className={t.head}>
          <RoundBack fallback="/admin/reports" />
        </div>
        <div className={t.case}>
          <div className={t.main}>
            <div className={`${t.labels} ${t.caseLabels}`}>
              <StatusLabel status={c.status} />
              <span className={t.label}>{TYPE[c.target_type]}</span>
              {c.reports.length > 1 && <span className={t.label}>{c.reports.length} reports</span>}
              {hidden && (
                <span className={t.label} data-tone="hidden">
                  Hidden
                </span>
              )}
              {deleted && <span className={t.label}>Deleted</span>}
              {c.state === "edited" && <span className={t.label}>Edited since report</span>}
            </div>
            <h1 className={t.caseTitle}>
              This {w.noun} was reported
              {reason ? ` for ${reasonPhrase(reason)}` : ""}
            </h1>
            {hidden && <p className={t.notice}>{w.hidden}</p>}
            {deleted && <p className={t.notice}>Deleted by its author after it was reported. Below is how it looked when it was last reported.</p>}

            <div className={t.sectionHead}>
              <h2 className={t.sectionTitle}>{c.reports.length > 1 ? "What people said" : "What the person said"}</h2>
            </div>
            <div className={t.said}>
              {said.map((r) => {
                const text = r.details?.trim();
                return (
                  <div key={r.id} className={t.quote}>
                    {text && reasonsDiffer && <div className={t.quoteReason}>{reasonLabel(r.reason)}</div>}
                    <p className={t.quoteText} style={text ? undefined : { fontWeight: 600 }}>
                      {text ? `“${text}”` : reasonLabel(r.reason)}
                    </p>
                    <div className={t.quoteMeta}>
                      {at(r.reporter)} · <When at={r.created_at} full />
                    </div>
                  </div>
                );
              })}
              {newestFirst.length > SAID_SHOWN && (
                <button type="button" className={t.more} onClick={() => setAllSaid((x) => !x)} aria-expanded={allSaid}>
                  {allSaid ? "Show less" : `Show ${newestFirst.length - SAID_SHOWN} more`}
                </button>
              )}
            </div>

            <div className={t.sectionHead}>
              <h2 className={t.sectionTitle}>The reported {w.noun}</h2>
              {path && !deleted && (
                <a href={path} target="_blank" rel="noreferrer" className={t.openLink}>
                  Open {w.noun}
                  <OpenIcon />
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              )}
            </div>
            {content ? (
              <TargetView type={c.target_type} c={content} owner={c.owner} photo={c.now?.meta.owner_photo} color={c.now?.meta.theme_color} stackTitle={c.now?.meta.stack_title} />
            ) : (
              <div className={t.target}>Nothing was saved.</div>
            )}
            {c.state === "edited" && edited?.snapshot.content && (
              <details className={t.asReported}>
                <summary>As reported</summary>
                <TargetView type={c.target_type} c={edited.snapshot.content} owner={c.owner} photo={c.now?.meta.owner_photo} color={c.now?.meta.theme_color} stackTitle={c.now?.meta.stack_title} />
              </details>
            )}

            {/* Phone: Status, notes and history in one row that opens. */}
            <details className={`${t.box} ${t.more3} ${t.history}`}>
              <summary>
                Status, notes and history
                <Chevron />
              </summary>
              <div className={t.more3Body}>
                {statusBox}
                <Notes c={c} busy={busy} run={run} />
                <div className={t.box}>
                  <h2 className={t.fieldLabel}>History</h2>
                  <Events c={c} />
                </div>
              </div>
            </details>
          </div>

          <aside className={t.side} aria-label="Decision and team tools">
            <div className={`${t.box} ${t.decideBox}`}>
              <h2 className={t.boxTitle}>What should happen?</h2>
              {decide(false)}
              {error && !dialog && (
                <p className={t.error} role="alert">
                  {error}
                </p>
              )}
            </div>
            <div className={t.deskOnly}>{statusBox}</div>
            <div className={t.deskOnly}>
              <Notes c={c} busy={busy} run={run} />
            </div>
            <details className={`${t.box} ${t.history} ${t.deskOnly}`}>
              <summary>
                History
                <span className={t.summaryEnd}>
                  {c.actions.length} {c.actions.length === 1 ? "change" : "changes"}
                  <Chevron />
                </span>
              </summary>
              <Events c={c} />
            </details>
          </aside>
        </div>
      </div>

      {error && !dialog && (
        <p className={`${t.error} ${t.dockError}`} role="alert">
          {error}
        </p>
      )}
      <div className={t.dock}>{decide(true)}</div>

      {dialog &&
        createPortal(
          <BackOverlay name="mod-hide" onClosed={() => setDialog(null)}>
            {(close) => (
              <HideDialog
                c={c}
                restore={dialog === "restore"}
                onClose={() => close()}
                onDone={() => close()}
                send={async (why) => {
                  const steps: [string, Record<string, unknown>][] = [
                    [
                      "mod_set_hidden",
                      {
                        p_case: c.id,
                        p_hidden: dialog === "hide",
                        p_reason: why,
                      },
                    ],
                  ];
                  // After hiding, the report moves to Resolved (both steps show in the history).
                  if (dialog === "hide" && c.status !== "resolved") steps.push(["mod_set_status", { p_case: c.id, p_status: "resolved" }]);
                  return run("hide", steps);
                }}
              />
            )}
          </BackOverlay>,
          document.body,
        )}
    </main>
  );
}

function Chevron() {
  return (
    <svg className={t.chev} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M6 9l6 6 6-6" />
    </svg>
  );
}

function Notes({ c, busy, run }: { c: CaseDetail; busy: string | null; run: (key: string, steps: [string, Record<string, unknown>][]) => Promise<boolean> }) {
  const [note, setNote] = useState("");
  const add = async () => {
    if (!note.trim() || busy) return;
    if (await run("note", [["mod_add_note", { p_case: c.id, p_body: note.trim() }]])) setNote("");
  };
  return (
    <div className={t.box}>
      <h2 className={t.fieldLabel}>Team notes</h2>
      {c.notes.length > 0 && (
        <ul className={t.notes}>
          {c.notes.map((n) => (
            <li key={n.id} className={t.note}>
              <div className={t.noteMeta}>
                @{n.author?.handle ?? "former reviewer"} · <When at={n.created_at} full />
              </div>
              <p className={t.noteText}>{n.body}</p>
            </li>
          ))}
        </ul>
      )}
      <textarea className={t.input} rows={1} value={note} maxLength={2000} onChange={(e) => setNote(e.target.value)} placeholder="Add a note" aria-label="Add a note for the team" />
      {note.trim() && (
        <button type="button" className={`${t.btn} ${t.noteAdd}`} disabled={!!busy} onClick={() => void add()}>
          {busy === "note" ? "Saving…" : "Add note"}
        </button>
      )}
    </div>
  );
}

function Events({ c }: { c: CaseDetail }) {
  if (c.actions.length === 0) return <p className={t.help}>No changes yet.</p>;
  return (
    <ul className={t.events}>
      {[...c.actions].reverse().map((x, i) => (
        <li key={i} className={t.event}>
          <strong>{actionText(x, c.reviewers)}</strong>
          <div className={t.noteMeta}>
            {x.actor?.handle ? `@${x.actor.handle}` : "Tundra"} · <When at={x.created_at} full />
          </div>
          {x.reason && <p className={t.eventReason}>{x.reason}</p>}
        </li>
      ))}
    </ul>
  );
}

/** The pop-up for hiding (or bringing back): a reason is required, and the button stays dimmed until there is one. */
function HideDialog({ c, restore, onClose, onDone, send }: { c: CaseDetail; restore: boolean; onClose: () => void; onDone: () => void; send: (why: string) => Promise<boolean> }) {
  const w = WORDS[c.target_type];
  const [why, setWhy] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "failed">("idle");
  const ready = why.trim().length >= 3;
  const box = useRef<HTMLTextAreaElement>(null);
  // Straight to the reason (after the overlay has taken focus for itself).
  useEffect(() => {
    const id = requestAnimationFrame(() => box.current?.focus());
    return () => cancelAnimationFrame(id);
  }, []);
  const go = async () => {
    if (!ready || state === "sending") return;
    setState("sending");
    if (await send(why.trim())) onDone();
    else setState("failed");
  };
  const title = restore ? `${w.restore}?` : `${w.hide}?`;
  return (
    <div className={t.scrim} onClick={state === "sending" ? undefined : onClose}>
      <div className={t.dialog} role="dialog" aria-modal="true" aria-labelledby="hide-title" onClick={(e) => e.stopPropagation()}>
        <h2 id="hide-title" className={t.dialogTitle}>
          {title}
        </h2>
        <p className={t.dialogText}>{restore ? "Everyone will be able to see it again." : w.what}</p>
        <label className={t.dialogLabel} htmlFor="hide-why">
          {restore ? "Why are you bringing it back?" : "Why are you hiding it?"}
        </label>
        <textarea ref={box} id="hide-why" className={t.input} value={why} maxLength={500} onChange={(e) => setWhy(e.target.value)} aria-describedby="hide-hint" />
        <p id="hide-hint" className={t.dialogHint}>
          Required. Only the team sees this, in the history.
        </p>
        {state === "failed" && (
          <p className={t.error} role="alert">
            That didn&apos;t work. Your reason is still here, so you can try again.
          </p>
        )}
        <div className={t.dialogButtons}>
          <button type="button" className={`${t.btn} ${restore ? "" : t.pink}`} disabled={!ready || state === "sending"} onClick={() => void go()}>
            {!restore && <HideIcon />}
            {state === "sending" ? "Saving…" : state === "failed" ? "Try again" : restore ? w.restore : w.hide}
          </button>
          <button type="button" className={t.btn} disabled={state === "sending"} onClick={onClose}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
