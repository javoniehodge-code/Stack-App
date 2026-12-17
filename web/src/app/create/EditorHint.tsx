"use client";

// The editor's hint line (editor tips pack, Dec 17): one quiet line under the item or section header being edited.
// While the caret is in a header, an item's name or its note, that spot's Enter hint shows and stays; otherwise (no
// field has the caret, or after a 2-second pause in typing once that spot's hint is retired) the general tips show one
// at a time, 3 seconds each, in order, looping. Doing what a hint says retires it (CreateScreen calls retireTip); when
// every hint is retired the line goes. The ✕ turns tips off, like the toolbar's Tips button and Settings.

import { useEffect, useRef, useState } from "react";
import { countDraftsShown, GENERAL_TIPS, type TipId, useRetiredTips } from "@/lib/editorTips";
import { CalendarIcon } from "@/components/PickDates";
import h from "./EditorHint.module.css";

/** An Enter hint for one field: which hint, and what Enter does there ("add a note"). */
export type ContextHint = { id: TipId; does: string };

const ROTATE_MS = 3000;
const PAUSE_MS = 2000;

const linkIcon = (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1.2 1.2" />
    <path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1.2-1.2" />
  </svg>
);
const copyIcon = (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <rect x="8" y="8" width="12" height="12" rx="2.5" />
    <path d="M16 8V6.5A2.5 2.5 0 0 0 13.5 4h-7A2.5 2.5 0 0 0 4 6.5v7A2.5 2.5 0 0 0 6.5 16H8" />
  </svg>
);

/** A toolbar button or key, as a small grey chip. */
const Chip = ({ children, label }: { children: React.ReactNode; label?: string }) => (
  <span className={h.chip} role={label ? "img" : undefined} aria-label={label}>
    {children}
  </span>
);

const GENERAL: Record<string, React.ReactNode> = {
  sec: (
    <>
      Tap <Chip>Sec</Chip> to add a section
    </>
  ),
  link: (
    <>
      Select words, then <Chip label="Link">{linkIcon}</Chip> to make a link
    </>
  ),
  // Shorter on small phones (320 wide), so it stays one line.
  rename: (
    <>
      <span className={h.long}>
        Tap <Chip label="Link">{linkIcon}</Chip> with nothing selected to rename a link
      </span>
      <span className={h.short}>
        Nothing selected? <Chip label="Link">{linkIcon}</Chip> renames a link
      </span>
    </>
  ),
  date: (
    <>
      Tap{" "}
      <Chip label="Date">
        <CalendarIcon size={12} />
      </Chip>{" "}
      to add a date and time
    </>
  ),
  copy: (
    <>
      <span className={h.long}>
        Tap <Chip label="Duplicate">{copyIcon}</Chip> to copy an item with its date and tags
      </span>
      <span className={h.short}>
        Tap <Chip label="Duplicate">{copyIcon}</Chip> to copy an item, date and tags
      </span>
    </>
  ),
  order: (
    <>
      Tap <Chip>Order</Chip> to move items
    </>
  ),
  tags: (
    <>
      Tap <Chip>Tags</Chip> to label an item
    </>
  ),
  drafts: <>Drafts save on their own</>,
};

/** Where the rotation is, across items: opening another item carries on from the next tip. */
let turn = 0;

/** The focused field's data-fid, if it's one of the editor's. */
const focusedFid = () => (document.activeElement as HTMLElement | null)?.getAttribute?.("data-fid") ?? null;

export default function EditorHint({ uid, contexts, onOff }: { uid: string | null; contexts: Record<string, ContextHint | null>; onOff: () => void }) {
  const [retired] = useRetiredTips(uid);
  const [fid, setFid] = useState<string | null>(null);
  const [typing, setTyping] = useState(false);
  const [tick, setTick] = useState(0);

  // Which field has the caret.
  useEffect(() => {
    const read = () => setFid(focusedFid());
    read();
    const later = () => setTimeout(read, 0);
    document.addEventListener("focusin", read);
    document.addEventListener("focusout", later);
    return () => {
      document.removeEventListener("focusin", read);
      document.removeEventListener("focusout", later);
    };
  }, []);

  // Typing, until a 2-second pause.
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined;
    const onInput = (e: Event) => {
      if (!(e.target as HTMLElement | null)?.getAttribute?.("data-fid")) return;
      setTyping(true);
      clearTimeout(t);
      t = setTimeout(() => setTyping(false), PAUSE_MS);
    };
    document.addEventListener("input", onInput, true);
    return () => {
      document.removeEventListener("input", onInput, true);
      clearTimeout(t);
    };
  }, []);

  const ctx = fid ? (contexts[fid] ?? null) : null;
  const ctxLive = ctx && !retired.has(ctx.id) ? ctx : null;
  const general = GENERAL_TIPS.filter((id) => !retired.has(id));
  const showGeneral = !ctxLive && !typing && general.length > 0;
  const tip = showGeneral ? general[turn % general.length] : null;

  // Rotates every 3 seconds while general tips show.
  useEffect(() => {
    if (!showGeneral) return;
    const t = setInterval(() => {
      turn++;
      setTick((n) => n + 1);
    }, ROTATE_MS);
    return () => clearInterval(t);
  }, [showGeneral]);

  // Each showing of "Drafts save on their own" counts; it retires after three.
  const counted = useRef<number | null>(null);
  useEffect(() => {
    if (tip !== "drafts" || counted.current === turn) return;
    counted.current = turn;
    countDraftsShown(uid);
    // tick: a new turn of the rotation is a new showing, even when it's the only tip left.
  }, [tip, uid, tick]);

  // Every hint retired here: no line at all.
  if (!ctxLive && !general.length) return null;

  const key = ctxLive ? `${ctxLive.id}:${ctxLive.does}` : (tip ?? "none");
  return (
    <div className={h.line} data-editor-hint={ctxLive?.id ?? tip ?? ""} aria-live="polite">
      <span key={key} className={h.text}>
        {ctxLive ? (
          <>
            Press <Chip>Enter</Chip> to {ctxLive.does}
          </>
        ) : tip ? (
          GENERAL[tip]
        ) : null}
      </span>
      <button
        type="button"
        className={h.close}
        aria-label="Turn off tips"
        title="Turn off tips"
        onMouseDown={(e) => e.preventDefault()}
        onClick={onOff}
      >
        <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden>
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
    </div>
  );
}
