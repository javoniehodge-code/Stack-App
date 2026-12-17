"use client";

import { useEffect, useRef, useState } from "react";
import { useAuth, useResume } from "@/components/AppProviders";
import BackOverlay from "@/components/BackOverlay";
import { REPORT_DETAILS_MAX, REPORT_REASONS, submitReport, type ReportReason, type ReportTarget, type ReportType } from "@/lib/reports";
import { createClient } from "@/lib/supabase/client";
import m from "@/app/profile/ProfileMenu.module.css";
import r from "./ReportSheet.module.css";

const TITLES = { stack: "Report this Stack", comment: "Report this comment", profile: "Report this profile" } as const;

/**
 * Reporting (reports MVP, Dec 17). `open(target)` asks to sign in first when signed out; `sheet` goes anywhere in the
 * page. The sheet: a reason (required), a short explanation (optional), Send; then a thank-you that says nothing about
 * what happens next or who else reported it. The person reported is never told who reported them.
 */
// The target a signed-out Report asked about, for the sheet's title after a Google sign-in. Several components on a
// page use useReport and only the newest one's resumer is asked to stash, so it's kept here rather than per hook.
let asked: ReportTarget | null = null;
const TYPES: ReportType[] = ["stack", "comment", "profile"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function useReport() {
  const { requireAuth, viewer } = useAuth();
  const [target, setTarget] = useState<ReportTarget | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const open = (t: ReportTarget) => {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    asked = t;
    // Resumable as report:<type>:<id>: a Google sign-in leaves the page, and on return the sheet opens again here.
    requireAuth(() => setTarget(t), "Sign in to report.", `report:${t.type}:${t.id}`);
  };
  // Back from a Google sign-in started by Report: the report sheet opens on the same Stack, comment or profile.
  useResume(
    "report",
    (rest, state) => {
      const i = rest.indexOf(":");
      const type = rest.slice(0, i) as ReportType;
      const id = rest.slice(i + 1);
      // Signed in as the profile being reported: nothing to report.
      if (!TYPES.includes(type) || !UUID.test(id) || (type === "profile" && id === viewer?.id)) return;
      const name = (state as { name?: unknown } | null)?.name;
      opener.current = null;
      setTarget({ type, id, ...(typeof name === "string" ? { name: name.slice(0, 200) } : {}) });
    },
    () => (asked?.name ? { name: asked.name } : null),
  );
  const sheet = target && (
    <BackOverlay name="report" onClosed={() => setTarget(null)} returnTo={opener}>
      {(close) => <ReportSheet target={target} onClose={() => close()} />}
    </BackOverlay>
  );
  return { open, sheet };
}

function ReportSheet({ target, onClose }: { target: ReportTarget; onClose: () => void }) {
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "limited" | "failed">("idle");
  const live = useRef(true);
  useEffect(
    () => () => {
      live.current = false;
    },
    [],
  );

  async function send() {
    if (!reason || state === "sending") return;
    setState("sending");
    const res = await submitReport(createClient(), target, reason, details);
    if (!live.current) return;
    setState(res === "received" || res === "already" ? "sent" : res);
  }

  // Arrow keys move between reasons (a radio group).
  const onReasonKey = (e: React.KeyboardEvent, i: number) => {
    const d = e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : e.key === "ArrowUp" || e.key === "ArrowLeft" ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const next = REPORT_REASONS[(i + d + REPORT_REASONS.length) % REPORT_REASONS.length];
    setReason(next.key);
    (e.currentTarget.parentElement?.querySelector(`[data-reason="${next.key}"]`) as HTMLElement | null)?.focus();
  };

  return (
    // Above a comments sheet it may be opened from.
    <div className={m.scrim} style={{ zIndex: 50 }} onClick={state === "sending" ? undefined : onClose}>
      <div className={m.sheet} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="report-title" data-report-sheet={target.type}>
        <div className={m.grabber} />
        {state === "sent" ? (
          <div className={r.done} role="status">
            <div className={r.doneMark} aria-hidden>
              ✓
            </div>
            <div id="report-title" className={r.doneTitle}>
              Thanks for letting us know
            </div>
            <div className={r.doneText}>We got your report and will review it. Your report is private: the person you reported won&apos;t see who sent it.</div>
            <button type="button" className={r.send} onClick={onClose} autoFocus>
              Done
            </button>
          </div>
        ) : (
          <>
            <div id="report-title" className={r.title}>
              {TITLES[target.type]}
            </div>
            <div className={r.lede}>{target.name ? `${target.name}. ` : ""}Why are you reporting it? Your report is private.</div>
            <div className={m.group} role="radiogroup" aria-label="Reason">
              {REPORT_REASONS.map((x, i) => (
                <button
                  key={x.key}
                  type="button"
                  role="radio"
                  data-reason={x.key}
                  aria-checked={reason === x.key}
                  tabIndex={reason ? (reason === x.key ? 0 : -1) : i === 0 ? 0 : -1}
                  className={r.reason}
                  onClick={() => setReason(x.key)}
                  onKeyDown={(e) => onReasonKey(e, i)}
                >
                  <span className={r.dot} aria-hidden />
                  {x.label}
                </button>
              ))}
            </div>
            <label className={r.detailsLabel} htmlFor="report-details">
              Add details (optional)
            </label>
            <textarea
              id="report-details"
              className={r.details}
              value={details}
              maxLength={REPORT_DETAILS_MAX}
              onChange={(e) => setDetails(e.target.value.slice(0, REPORT_DETAILS_MAX))}
              placeholder="What should we know?"
            />
            <div className={r.count} aria-hidden>
              {details.length}/{REPORT_DETAILS_MAX}
            </div>
            {(state === "failed" || state === "limited") && (
              <div className={r.error} role="alert">
                {state === "limited" ? "You've sent a lot of reports recently. Try again later." : "Couldn't send your report. Try again."}
              </div>
            )}
            <button type="button" className={r.send} disabled={!reason || state === "sending" || state === "limited"} onClick={() => void send()}>
              {state === "sending" ? "Sending…" : "Send report"}
            </button>
            <button type="button" className={r.cancel} onClick={onClose} disabled={state === "sending"}>
              Cancel
            </button>
          </>
        )}
      </div>
    </div>
  );
}

/** A comment's Report button, beside Reply (others' comments only; signed out asks to sign in). */
export function CommentReportButton({ className, onClick }: { className: string; onClick: () => void }) {
  return (
    <button type="button" className={`${className} ${r.commentReport}`} onClick={onClick}>
      Report
    </button>
  );
}

/** Whether a reviewer hid your account (only you see your things then). False until read, and before the migration. */
export function useOwnAccountHidden(id: string | undefined) {
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    if (!id) return;
    let live = true;
    createClient()
      .from("profiles")
      .select("hidden_at")
      .eq("id", id)
      .maybeSingle()
      .then(({ data }) => live && setHidden(!!(data as { hidden_at?: string | null } | null)?.hidden_at));
    return () => {
      live = false;
    };
  }, [id]);
  return hidden;
}

/** Your own Stack or comment that a reviewer hid after a report: only you see it now. */
export function HiddenNote({ what }: { what: "Stack" | "comment" | "account" }) {
  return (
    <div className={r.hiddenNote} data-small={what === "comment" || undefined} role="note">
      {what === "account" ? "Your account is hidden after a review: others can't see your profile, Stacks or comments." : `Hidden after a review: only you can see this ${what}.`}
    </div>
  );
}
