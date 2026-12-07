"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useAuth, useBack } from "@/components/AppProviders";
import { stackTheme, themeHex } from "@/lib/format";
import { stackPath } from "@/lib/links";
import { PROFILE_STALE } from "@/lib/navFlags";
import { fetchStacksByIds } from "@/lib/queries";
import { type ReaderSequence, setLastRead, takeSequence } from "@/lib/reader";
import { createClient } from "@/lib/supabase/client";
import type { Stack } from "@/lib/types";
import { usePageColor } from "@/lib/usePageColor";
import DetailScreen from "../../s/[id]/DetailScreen";
import r from "./StackReader.module.css";

// Within this many Stacks of the one shown, the next ones are read ahead.
const READ_AHEAD = 2;
// A swipe: at least this far sideways (a sixth of the screen's width, at least 60 px), clearly more sideways than up
// or down, and not too slow.
const SWIPE = 1 / 6;
const SWIPE_MIN = 60;
const SWIPE_MS = 900;
// Touches this close to the screen's sides are the browser's own (iPhone Safari's edge swipe is Back).
const EDGE = 24;

/**
 * The Stack page, and from a profile, the Stacks around it (Task 9b, owner Dec 7). One Stack at a time: up and down
 * reads it; a swipe left shows the next Stack of the tab it was opened from, a swipe right the one before, at once and
 * at its top. Under the card, "‹ Previous · 4 of 12 · Next ›" does the same (and ← → on a keyboard).
 * The neighbours are read ahead with comment counts only. Opened any other way, or reloaded, it's the single page.
 */
export default function StackReader({
  opened,
  followingIds,
  openComposer,
  fromCreate,
  openChoose,
}: {
  opened: Stack;
  followingIds: string[];
  openComposer: boolean;
  fromCreate: boolean;
  openChoose: boolean;
}) {
  const back = useBack();
  const { viewer } = useAuth();
  const [seq, setSeq] = useState<ReaderSequence | null>(null);
  const [ids, setIds] = useState<string[]>([opened.id]);
  const [cur, setCur] = useState(opened.id);
  const [loaded, setLoaded] = useState<ReadonlyMap<string, Stack>>(() => new Map());
  // Set when another Stack is shown: it starts at its top.
  const toTop = useRef(false);
  const reading = useRef(new Set<string>());
  // The last read of nearby Stacks failed (shown with Try again); each Try again is a new attempt.
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const stackOf = (id: string | undefined) => (!id ? undefined : id === opened.id ? opened : loaded.get(id));
  const i = Math.max(0, ids.indexOf(cur));
  const current = stackOf(cur) ?? opened;
  const prev = seq && i > 0 ? stackOf(ids[i - 1]) : undefined;
  const next = seq && i < ids.length - 1 ? stackOf(ids[i + 1]) : undefined;
  const n = ids.length;

  // Opened from a profile: take its sequence (once; a reload or any other way in has none).
  const taken = useRef<ReaderSequence | null | undefined>(undefined);
  useEffect(() => {
    if (taken.current === undefined) taken.current = takeSequence(opened.id);
    const s = taken.current;
    if (!s) return;
    const f = requestAnimationFrame(() => {
      setIds([...s.ids]);
      setSeq(s);
    });
    return () => cancelAnimationFrame(f);
  }, [opened.id]);

  // Read the Stacks near this one, once it's known who's reading (their likes, saves and reposts come with them). One
  // that no longer comes back (deleted, or no longer visible to you) leaves.
  useEffect(() => {
    if (!seq || !viewer) return;
    const want = ids.slice(Math.max(0, i - READ_AHEAD), i + READ_AHEAD + 1).filter((id) => id !== opened.id && !loaded.has(id) && !reading.current.has(id));
    if (!want.length) return;
    want.forEach((id) => reading.current.add(id));
    fetchStacksByIds(createClient(), viewer.id, want).then(
      (got) => {
        want.forEach((id) => reading.current.delete(id));
        setFailed(false);
        setLoaded((m) => {
          const map = new Map(m);
          for (const st of got) map.set(st.id, st);
          return map;
        });
        const gone = new Set(want.filter((id) => !got.some((st) => st.id === id)));
        if (gone.size) setIds((list) => list.filter((id) => !gone.has(id)));
      },
      // Couldn't read them: said under the card, with Try again (also tried again when the Stack changes).
      () => {
        want.forEach((id) => reading.current.delete(id));
        setFailed(true);
      },
    );
  }, [seq, ids, i, loaded, opened.id, viewer, attempt]);

  // Another Stack shown: at its top, at once. Any glide still going is stopped first (on a phone it would carry on
  // over the new Stack).
  useLayoutEffect(() => {
    if (!toTop.current) return;
    toTop.current = false;
    const html = document.documentElement;
    const before = html.style.overflow;
    html.style.overflow = "hidden";
    window.scrollTo(0, 0);
    const f = requestAnimationFrame(() => {
      html.style.overflow = before;
      window.scrollTo(0, 0);
    });
    return () => {
      cancelAnimationFrame(f);
      html.style.overflow = before;
    };
  }, [cur]);

  const show = (st: Stack | undefined) => {
    if (!st) return;
    toTop.current = true;
    setCur(st.id);
  };
  const go = useRef({ prev: () => {}, next: () => {} });
  useEffect(() => {
    go.current = { prev: () => show(prev), next: () => show(next) };
  });

  // Swipes (left: next, right: the one before), and ← → on a keyboard. Not while a sheet is open (the page is held, or
  // the touch starts on a sheet), from the screen's sides, or on something that scrolls sideways itself.
  useEffect(() => {
    if (!seq) return;
    const held = () => document.documentElement.style.overflow === "hidden";
    const skip = (el: EventTarget | null) => {
      for (let e = el instanceof Element ? el : null; e && e !== document.body; e = e.parentElement) {
        const cs = getComputedStyle(e);
        if (cs.position === "fixed") return true;
        if ((cs.overflowX === "auto" || cs.overflowX === "scroll") && e.scrollWidth > e.clientWidth) return true;
      }
      return false;
    };
    let touch: { x: number; y: number; t: number; dx: number; dy: number } | null = null;
    const onStart = (e: TouchEvent) => {
      const p = e.touches[0];
      touch =
        e.touches.length > 1 || held() || p.clientX < EDGE || p.clientX > window.innerWidth - EDGE || skip(e.target)
          ? null
          : { x: p.clientX, y: p.clientY, t: Date.now(), dx: 0, dy: 0 };
    };
    const onMove = (e: TouchEvent) => {
      if (!touch) return;
      const p = e.touches[0];
      touch.dx = p.clientX - touch.x;
      touch.dy = p.clientY - touch.y;
    };
    const onEnd = () => {
      const t = touch;
      touch = null;
      if (!t || held()) return;
      const far = Math.max(SWIPE_MIN, window.innerWidth * SWIPE);
      if (Math.abs(t.dx) < far || Math.abs(t.dx) < 2 * Math.abs(t.dy) || Date.now() - t.t > SWIPE_MS) return;
      if (t.dx < 0) go.current.next();
      else go.current.prev();
    };
    const onCancel = () => {
      touch = null;
    };
    const onKey = (e: KeyboardEvent) => {
      if (held() || e.altKey || e.metaKey || e.ctrlKey || e.shiftKey) return;
      const el = e.target as HTMLElement | null;
      if (el?.closest("input, textarea, select, [contenteditable=true], [role=dialog]")) return;
      if (e.key === "ArrowRight") go.current.next();
      else if (e.key === "ArrowLeft") go.current.prev();
    };
    window.addEventListener("touchstart", onStart, { passive: true });
    window.addEventListener("touchmove", onMove, { passive: true });
    window.addEventListener("touchend", onEnd, { passive: true });
    window.addEventListener("touchcancel", onCancel, { passive: true });
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("touchstart", onStart);
      window.removeEventListener("touchmove", onMove);
      window.removeEventListener("touchend", onEnd);
      window.removeEventListener("touchcancel", onCancel);
      window.removeEventListener("keydown", onKey);
    };
  }, [seq]);

  // The Stack shown owns the address (replacing it: no extra Back steps), so Share, copy link and a reload mean it;
  // Back to the profile brings its tile into view.
  useEffect(() => {
    if (!seq) return;
    const path = stackPath(current);
    // Next's own history state is kept, so its router still treats this as the page it opened.
    if (window.location.pathname !== path) window.history.replaceState(window.history.state, "", path);
    setLastRead(seq.profile, current.id);
  }, [seq, current]);

  // The page's colour and the browser's theme colour are the Stack's shown.
  const color = seq ? stackTheme(current).color : null;
  usePageColor(color);
  useEffect(() => {
    if (!color) return;
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (!meta) return;
    const before = meta.content;
    meta.content = themeHex(color);
    return () => {
      meta.content = before;
    };
  }, [color]);

  // Deleted from its ⋯: it leaves the sequence and the next one is shown in its place (the one before, if it was the
  // last). The profile reloads its lists when you go back.
  const onDeleted = (id: string) => {
    try {
      sessionStorage.setItem(PROFILE_STALE, "1");
    } catch {}
    const k = ids.indexOf(id);
    const rest = ids.filter((x) => x !== id);
    if (!rest.length) return back(seq?.profile ?? "/profile");
    toTop.current = true;
    setIds(rest);
    setCur(rest[Math.min(k, rest.length - 1)]);
  };

  // Under the card (owner, Dec 7): "‹ Previous · 4 of 12 · Next ›". Done reading, Next opens the next Stack at its
  // top; the same moves as a swipe.
  // A neighbour that couldn't be read: Next (or Previous) stays off, and Try again reads it again.
  const missing = !!seq && failed && ((i < n - 1 && !next) || (i > 0 && !prev));
  const retry = () => {
    setFailed(false);
    setAttempt((k) => k + 1);
  };
  const steps = seq && (
    <>
      {missing && (
        <div className={r.failed} role="alert">
          <span>Couldn&apos;t load the {i < n - 1 && !next ? "next" : "previous"} Stack.</span>
          <button type="button" className={r.retry} onClick={retry}>
            Try again
          </button>
        </div>
      )}
      <nav className={r.steps} aria-label="Stacks">
        <button type="button" className={r.prev} onClick={() => show(prev)} disabled={!prev} aria-label="Previous Stack">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M14.5 5.5L8 12l6.5 6.5" />
          </svg>
          Previous
        </button>
        <span className={r.count} aria-live="polite">
          {i + 1} of {n}
        </span>
        <button type="button" className={r.next} onClick={() => show(next)} disabled={!next} aria-label="Next Stack">
          Next
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M9.5 5.5L16 12l-6.5 6.5" />
          </svg>
        </button>
      </nav>
    </>
  );


  // After the last Stack, right under its row: "That's everything from @renata" and Back to profile.
  const endCard = seq && i === n - 1 && (
    <div className={r.end}>
      <div className={r.endCard} role="status">
        <div className={r.endEmoji} aria-hidden>
          {stackTheme(current).emoji}
        </div>
        <div className={r.endText}>{seq.end}</div>
        <div className={r.endCount}>{n === 1 ? "1 Stack" : `${n} Stacks`}</div>
        <button type="button" className={r.endBack} onClick={() => back(seq.profile)}>
          Back to profile
        </button>
      </div>
    </div>
  );

  return (
    <div className={r.reader} data-reading={seq ? "" : undefined}>
      {[
        <section key={current.id} className={r.item} data-reader-stack={current.id}>
          <div className={r.body}>
            <DetailScreen
              stack={current}
              following={followingIds.includes(current.author.id)}
              openComposer={current.id === opened.id && openComposer}
              fromCreate={current.id === opened.id && fromCreate}
              openChoose={current.id === opened.id && openChoose}
              reader={seq ? { onDeleted, after: <>{steps}{endCard}</> } : undefined}
            />
          </div>
        </section>,
      ]}
      {seq && color && <div className={r.statusBand} style={{ background: color }} aria-hidden />}
    </div>
  );
}
