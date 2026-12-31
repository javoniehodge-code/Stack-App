"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useAuth } from "@/components/AppProviders";
import { FOCUSABLE } from "@/components/AuthSheet";
import BackOverlay from "@/components/BackOverlay";
import { FeedbackIcon } from "@/components/icons";
import { FEEDBACK_KINDS, FEEDBACK_MAX, sendFeedback, type FeedbackKind } from "@/lib/feedback";
import { createClient } from "@/lib/supabase/client";
import f from "./Feedback.module.css";

/**
 * Give feedback (feedback pack, Dec 29): the form goes to Tundra, not to whoever made the page, so it's on people's own
 * Stacks, lists and profiles too. Signed in only (Javonie, Dec 29: no Feedback for signed-out visitors), kept apart from
 * Report. `useFeedback()` gives `open` and the `sheet` to put anywhere in the page.
 */
export function useFeedback() {
  const { viewer } = useAuth();
  const [shown, setShown] = useState(false);
  const opener = useRef<HTMLElement | null>(null);
  const open = () => {
    if (!viewer) return;
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setShown(true);
  };
  // On the body, so the page's own layout (the desktop profile's grid, a header's stacking) never holds it.
  const sheet =
    shown &&
    createPortal(
      <BackOverlay name="feedback" onClosed={() => setShown(false)} returnTo={opener}>
        {(close) => <FeedbackSheet onClose={() => close()} />}
      </BackOverlay>,
      document.body,
    );
  return { open, sheet, can: !!viewer };
}

/**
 * The Feedback button: the symbol and the word, 40 tall with round ends. On a Stack (`tone="stack"`) it's filled with
 * the Stack's own colour and dark ink, where Share was; on profiles and lists it's grey, left of Share. Nothing when
 * signed out.
 */
export function FeedbackButton({ tone = "grey", className, centred }: { tone?: "stack" | "grey"; className?: string; centred?: "always" | "phone" }) {
  const fb = useFeedback();
  const ref = useRef<HTMLButtonElement>(null);
  useCentredFit(ref, !!centred && fb.can);
  if (!fb.can) return null;
  return (
    <>
      <button
        ref={ref}
        type="button"
        className={`${f.button} ${className ?? ""}`}
        data-tone={tone}
        data-centred={centred}
        aria-label="Feedback"
        aria-haspopup="dialog"
        onClick={fb.open}
        data-feedback-button
      >
        <FeedbackIcon size={19} />
        <span className={f.word}>Feedback</span>
      </button>
      {fb.sheet}
    </>
  );
}

/**
 * Centred in its top row (profile tabs pack, Dec 31): the row's other buttons stay where they are. When the word would
 * reach one of them (a 375 phone with larger text), only the symbol shows (`data-compact`).
 */
function useCentredFit(ref: React.RefObject<HTMLButtonElement | null>, on: boolean) {
  useLayoutEffect(() => {
    const btn = ref.current;
    const row = btn?.offsetParent as HTMLElement | null;
    if (!on || !btn || !row) return;
    const fit = () => {
      btn.removeAttribute("data-compact");
      // Not centred at this width (a "phone" one on desktop): nothing to fit.
      if (getComputedStyle(btn).position !== "absolute") return;
      const r = btn.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      let room = Infinity;
      for (const el of row.querySelectorAll<HTMLElement>("button, a")) {
        if (el === btn || btn.contains(el)) continue;
        const o = el.getBoundingClientRect();
        if (!o.width || o.bottom <= r.top || o.top >= r.bottom) continue;
        room = Math.min(room, o.right <= cx ? cx - o.right : o.left >= cx ? o.left - cx : 0);
      }
      // 8px clear of its neighbours, as the row's own buttons are from each other.
      if (r.width / 2 + 8 > room) btn.setAttribute("data-compact", "");
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(row);
    return () => ro.disconnect();
  }, [ref, on]);
}

type State = "idle" | "sending" | "failed" | "limited" | "sent";

/** The form: one screen (heading, three choices, then the choice's question, the text box and the contact box). */
function FeedbackSheet({ onClose }: { onClose: () => void }) {
  return <FeedbackForm onClose={onClose} />;
}

/**
 * Settings › Give feedback (Javonie, Dec 29): the same form as a page of Settings, not a pop-up. No ✕; Done after
 * sending starts a fresh form.
 */
export function FeedbackPage() {
  const [round, setRound] = useState(0);
  return <FeedbackForm key={round} page onClose={() => setRound((r) => r + 1)} />;
}

function FeedbackForm({ onClose, page }: { onClose: () => void; page?: boolean }) {
  const [kind, setKind] = useState<FeedbackKind | null>(null);
  const [message, setMessage] = useState("");
  const [contact, setContact] = useState(false);
  const [state, setState] = useState<State>("idle");
  const [email, setEmail] = useState<string | null>(null);
  const sending = useRef(false);
  const live = useRef(true);
  const scrim = useRef<HTMLDivElement>(null);
  const text = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);

  // The account's email, for "We'll use [email]…" (the server reads it again itself; nothing here is sent).
  useEffect(() => {
    createClient()
      .auth.getSession()
      .then(({ data }) => live.current && setEmail(data.session?.user.email ?? null));
  }, []);

  // A phone's keyboard mustn't cover Send feedback: the backdrop follows what can be seen (the visual viewport), so the
  // sheet sits on top of the keyboard.
  useEffect(() => {
    const vv = window.visualViewport;
    const el = scrim.current;
    if (page) return;
    if (!vv || !el) return;
    const fit = () => {
      const up = vv.height < window.innerHeight - 80;
      el.style.top = up ? `${vv.offsetTop}px` : "";
      el.style.height = up ? `${vv.height}px` : "";
      el.style.bottom = up ? "auto" : "";
    };
    vv.addEventListener("resize", fit);
    vv.addEventListener("scroll", fit);
    return () => {
      vv.removeEventListener("resize", fit);
      vv.removeEventListener("scroll", fit);
    };
  }, [page]);

  // Tab and Shift+Tab wrap inside the form over what Tab can reach (only the picked choice of the three is a stop, as in
  // any radio group), so focus never slips out to the page behind.
  const onTab = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "Tab") return;
    e.stopPropagation();
    const items = Array.from(e.currentTarget.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.tabIndex >= 0);
    if (!items.length) return;
    const i = items.indexOf(document.activeElement as HTMLElement);
    const next = i < 0 ? (e.shiftKey ? items.length - 1 : 0) : (i + (e.shiftKey ? -1 : 1) + items.length) % items.length;
    e.preventDefault();
    items[next].focus();
  };

  const q = FEEDBACK_KINDS.find((k) => k.key === kind);
  const ready = !!kind && message.trim().length > 0;

  async function send() {
    // One send at a time: a double tap sends once.
    if (!ready || !kind || sending.current) return;
    sending.current = true;
    setState("sending");
    const res = await sendFeedback(kind, message, contact);
    sending.current = false;
    if (!live.current) return;
    setState(res === "received" ? "sent" : res);
  }

  // Arrow keys move between the choices (a radio group).
  const onKindKey = (e: React.KeyboardEvent, i: number) => {
    const d = e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : e.key === "ArrowUp" || e.key === "ArrowLeft" ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const next = FEEDBACK_KINDS[(i + d + FEEDBACK_KINDS.length) % FEEDBACK_KINDS.length];
    setKind(next.key);
    (e.currentTarget.parentElement?.querySelector(`[data-kind="${next.key}"]`) as HTMLElement | null)?.focus();
  };

  const x = page ? null : (
    <button type="button" className={f.close} onClick={onClose} aria-label="Close" disabled={state === "sending"}>
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden>
        <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />
      </svg>
    </button>
  );

  const body =
    state === "sent" ? (
      <div className={f.done}>
        <div className={f.doneTop}>{x}</div>
        <div className={f.doneMark} aria-hidden>
          <FeedbackIcon size={38} width={1.9} />
        </div>
        <h2 id="feedback-title" className={f.doneTitle} role="status">
          Thanks for helping us improve Tundra.
        </h2>
        <button type="button" className={f.send} onClick={onClose} autoFocus>
          Done
        </button>
      </div>
    ) : (
      <>
        <div className={f.head}>
          <h2 id="feedback-title" className={f.title}>
            What would you like to share?
          </h2>
          {x}
        </div>
        <div className={f.kinds} role="radiogroup" aria-labelledby="feedback-title">
          {FEEDBACK_KINDS.map((k, i) => (
            <button
              key={k.key}
              type="button"
              role="radio"
              data-kind={k.key}
              aria-checked={kind === k.key}
              tabIndex={kind ? (kind === k.key ? 0 : -1) : i === 0 ? 0 : -1}
              className={f.kind}
              onClick={() => setKind(k.key)}
              onKeyDown={(e) => onKindKey(e, i)}
            >
              <span className={f.kindEmoji} aria-hidden>
                {k.emoji}
              </span>
              {k.label}
            </button>
          ))}
        </div>
        {q && (
          <>
            <label className={f.question} htmlFor="feedback-message">
              {q.question}
            </label>
            <textarea
              ref={text}
              id="feedback-message"
              className={f.message}
              value={message}
              maxLength={FEEDBACK_MAX}
              required
              aria-required="true"
              onChange={(e) => {
                setMessage(e.target.value.slice(0, FEEDBACK_MAX));
                if (state === "failed") setState("idle");
              }}
            />
            <label className={f.check}>
              <input type="checkbox" checked={contact} onChange={(e) => setContact(e.target.checked)} aria-describedby={contact && email ? "feedback-contact-note" : undefined} />
              <span className={f.box} aria-hidden>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M5 12.5l4.5 4.5L19 7.5" />
                </svg>
              </span>
              You can contact me about this.
            </label>
            {contact && email && (
              <div id="feedback-contact-note" className={f.note}>
                We&apos;ll use {email}, only about this message.
              </div>
            )}
          </>
        )}
        {/* Too many sends lately (the server's limit): not a connection problem, so no Try again (Javonie, Dec 29). */}
        {state === "limited" && (
          <div className={f.error} role="alert">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
              <circle cx="12" cy="12" r="9" />
              <path d="M12 7.5V12l3 2" />
            </svg>
            <span>
              To protect Tundra from spam from bots, we limit how much feedback can be sent. Please try again later. Your message is still here.
            </span>
          </div>
        )}
        {state === "failed" && (
          <div className={f.error} role="alert">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
              <circle cx="12" cy="12" r="9" />
              <path d="M12 7.5v5.5" />
              <circle cx="12" cy="16.5" r="0.6" fill="currentColor" />
            </svg>
            <span>
              <strong>That didn&apos;t send.</strong> Your message is still here.
            </span>
          </div>
        )}
        <button type="button" className={f.send} disabled={!ready || state === "limited"} onClick={() => void send()}>
          {state === "sending" ? "Sending…" : state === "failed" ? "Try again" : "Send feedback"}
        </button>
      </>
    );

  if (page)
    return (
      <div className={f.page} data-feedback-page={state}>
        {body}
      </div>
    );
  return (
    <div ref={scrim} className={f.scrim} onClick={state === "sending" ? undefined : onClose}>
      <div className={f.sheet} onClick={(e) => e.stopPropagation()} onKeyDown={onTab} role="dialog" aria-modal="true" aria-labelledby="feedback-title" data-feedback-sheet={state}>
        {body}
      </div>
    </div>
  );
}
