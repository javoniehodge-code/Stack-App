"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useAuth, useBack } from "@/components/AppProviders";
import { ThemeBand } from "@/components/ThemedStack";
import { flatten, stackTheme, themeHex } from "@/lib/format";
import { stackPath } from "@/lib/links";
import { PROFILE_STALE } from "@/lib/navFlags";
import { fetchStacksByIds } from "@/lib/queries";
import { type ReaderSequence, setLastRead, takeSequence } from "@/lib/reader";
import { createClient } from "@/lib/supabase/client";
import type { Stack } from "@/lib/types";
import { usePageColor } from "@/lib/usePageColor";
import DetailScreen from "../../s/[id]/DetailScreen";
import r from "./StackReader.module.css";

// Within this many Stacks of the one on screen, the next ones are read ahead.
const READ_AHEAD = 2;
// The edge of the Stack before and after: a sixth of the screen (owner, Dec 7).
const PEEK = 1 / 6;
// How far past that edge to pull (finger travel) before letting go moves on; a tenth of the screen, at least 70 px.
const PULL = 0.1;
const PULL_MIN = 70;
// A mouse wheel or trackpad has no "let go": this much scrolling past the edge moves on, once per gesture.
const WHEEL_PULL = 260;
const WHEEL_GAP_MS = 260;

/**
 * The Stack page, and from a profile, the Stacks around it (Task 9b, owner Dec 7). One Stack at a time, each in its own
 * place: scrolling past its end shows the top edge of the next one (a sixth of the screen), and past its top the end
 * of the one before, with a thin line between. Pulling further and letting go moves on at once: the next Stack opens at
 * its top, the one before at its end. A fling that reaches an edge never moves on. The neighbours are read ahead with
 * comment counts only. Opened any other way, or reloaded, it's the single Stack page.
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
  // The sequence and the edge's height (measured once, so the page never shifts as the browser's bars move).
  const [seq, setSeq] = useState<{ s: ReaderSequence; peek: number } | null>(null);
  const [ids, setIds] = useState<string[]>([opened.id]);
  const [cur, setCur] = useState(opened.id);
  const [loaded, setLoaded] = useState<ReadonlyMap<string, Stack>>(() => new Map());
  // Where the Stack just shown starts: at its top (moving on), at its end (moving back), or where it was (opening).
  const land = useRef<"top" | "end" | "keep" | null>(null);
  const reading = useRef(new Set<string>());

  const stackOf = (id: string | undefined) => (!id ? undefined : id === opened.id ? opened : loaded.get(id));
  const i = Math.max(0, ids.indexOf(cur));
  const current = stackOf(cur) ?? opened;
  const prevId = seq && i > 0 ? ids[i - 1] : undefined;
  const nextId = seq && i < ids.length - 1 ? ids[i + 1] : undefined;
  const prev = stackOf(prevId);
  const next = stackOf(nextId);

  // Opened from a profile: take its sequence (once; a reload or any other way in has none).
  const taken = useRef<ReaderSequence | null | undefined>(undefined);
  useEffect(() => {
    if (taken.current === undefined) taken.current = takeSequence(opened.id);
    const s = taken.current;
    if (!s) return;
    const f = requestAnimationFrame(() => {
      land.current = "keep";
      setIds([...s.ids]);
      setSeq({ s, peek: Math.round(window.innerHeight * PEEK) });
    });
    return () => cancelAnimationFrame(f);
  }, [opened.id]);

  // Read the Stacks near this one. One that no longer comes back (deleted, or no longer visible to you) leaves.
  useEffect(() => {
    if (!seq) return;
    const want = ids.slice(Math.max(0, i - READ_AHEAD), i + READ_AHEAD + 1).filter((id) => id !== opened.id && !loaded.has(id) && !reading.current.has(id));
    if (!want.length) return;
    want.forEach((id) => reading.current.add(id));
    fetchStacksByIds(createClient(), viewer?.id ?? null, want).then(
      (got) => {
        want.forEach((id) => reading.current.delete(id));
        setLoaded((m) => {
          const next = new Map(m);
          for (const st of got) next.set(st.id, st);
          return next;
        });
        const gone = new Set(want.filter((id) => !got.some((st) => st.id === id)));
        if (gone.size) setIds((list) => list.filter((id) => !gone.has(id)));
      },
      // Couldn't read them: tried again when the Stack changes.
      () => want.forEach((id) => reading.current.delete(id)),
    );
  }, [seq, ids, i, loaded, opened.id, viewer?.id]);

  // Where the page starts: a Stack moved on to at its top, one moved back to at its end (the next one's edge just out
  // of sight below), and the opened one where it was (the edge above now added above it).
  const hasPrev = !!prevId;
  const peek = seq?.peek ?? 0;
  useLayoutEffect(() => {
    const how = land.current;
    land.current = null;
    if (!how || !seq) return;
    const top = hasPrev ? peek : 0;
    const place = () => {
      if (how === "keep") return window.scrollTo(0, window.scrollY + top);
      if (how === "top") return window.scrollTo(0, top);
      const below = document.querySelector<HTMLElement>("[data-reader-next]")?.offsetHeight ?? 0;
      window.scrollTo(0, document.documentElement.scrollHeight - window.innerHeight - below);
    };
    place();
    // Once more on the next frame: a phone may still be settling the pull that moved on.
    if (how !== "keep") {
      const f = requestAnimationFrame(() => (how === "top" ? window.scrollTo(0, top) : place()));
      return () => cancelAnimationFrame(f);
    }
  }, [cur, seq, hasPrev, peek]);

  // Moving on: pulling past an edge and letting go (touch), or scrolling well past it (wheel). Not while a sheet is
  // open (the page is held, or the touch starts on a sheet).
  const nav = useRef({ prev: () => {}, next: () => {}, canPrev: false, canNext: false });
  useEffect(() => {
    // Only to a Stack that's been read (its edge is showing).
    nav.current = {
      canPrev: !!prev,
      canNext: !!next,
      prev: () => {
        if (!prev || !prevId) return;
        land.current = "end";
        setCur(prevId);
      },
      next: () => {
        if (!next || !nextId) return;
        land.current = "top";
        setCur(nextId);
      },
    };
  });
  useEffect(() => {
    if (!seq) return;
    const held = () => document.documentElement.style.overflow === "hidden";
    const onSheet = (el: EventTarget | null) => {
      for (let n = el instanceof Element ? el : null; n && n !== document.body; n = n.parentElement) {
        if (getComputedStyle(n).position === "fixed") return true;
      }
      return false;
    };
    const max = () => document.documentElement.scrollHeight - window.innerHeight;
    const atTop = () => window.scrollY <= 1;
    const atEnd = () => window.scrollY >= max() - 1;
    // A touch: where the finger was when the page reached each edge during it.
    let touch: { top: number | null; end: number | null; last: number } | null = null;
    const pullNeeded = () => Math.max(PULL_MIN, window.innerHeight * PULL);
    const onStart = (e: TouchEvent) => {
      touch = held() || e.touches.length > 1 || onSheet(e.target) ? null : { top: null, end: null, last: e.touches[0].clientY };
    };
    const onMove = (e: TouchEvent) => {
      if (!touch) return;
      const y = e.touches[0].clientY;
      const dy = y - touch.last;
      touch.last = y;
      if (dy < 0 && atEnd() && touch.end === null) touch.end = y;
      if (dy > 0 && atTop() && touch.top === null) touch.top = y;
      // Back off the edge: it starts again from there.
      if (touch.end !== null && y > touch.end) touch.end = atEnd() ? y : null;
      if (touch.top !== null && y < touch.top) touch.top = atTop() ? y : null;
    };
    const onEnd = () => {
      const t = touch;
      touch = null;
      if (!t) return;
      if (t.end !== null && t.end - t.last >= pullNeeded() && atEnd()) nav.current.next();
      else if (t.top !== null && t.last - t.top >= pullNeeded() && atTop()) nav.current.prev();
    };
    // Wheel and trackpad: only a scroll that starts at an edge (after a pause) counts, so one that runs into the edge
    // stops there; scrolling on past it adds up, and once enough it moves on (the rest of that scroll is ignored).
    let past = 0;
    let spent = false;
    let gesture: "top" | "end" | null | undefined;
    let timer = 0;
    const onWheel = (e: WheelEvent) => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        past = 0;
        spent = false;
        gesture = undefined;
      }, WHEEL_GAP_MS);
      if (gesture === undefined) gesture = atEnd() ? "end" : atTop() ? "top" : null;
      if (spent || held() || onSheet(e.target)) return;
      const down = e.deltaY > 0;
      if ((down && gesture === "end" && atEnd() && nav.current.canNext) || (!down && gesture === "top" && atTop() && nav.current.canPrev)) {
        past += Math.abs(e.deltaY);
        if (past < WHEEL_PULL) return;
        spent = true;
        past = 0;
        if (down) nav.current.next();
        else nav.current.prev();
      } else past = 0;
    };
    window.addEventListener("touchstart", onStart, { passive: true });
    window.addEventListener("touchmove", onMove, { passive: true });
    window.addEventListener("touchend", onEnd, { passive: true });
    window.addEventListener("touchcancel", onEnd, { passive: true });
    window.addEventListener("wheel", onWheel, { passive: true });
    // No pull-to-refresh past the top while reading (the pull moves back a Stack instead).
    const html = document.documentElement;
    const before = html.style.overscrollBehaviorY;
    html.style.overscrollBehaviorY = "contain";
    return () => {
      window.removeEventListener("touchstart", onStart);
      window.removeEventListener("touchmove", onMove);
      window.removeEventListener("touchend", onEnd);
      window.removeEventListener("touchcancel", onEnd);
      window.removeEventListener("wheel", onWheel);
      window.clearTimeout(timer);
      html.style.overscrollBehaviorY = before;
    };
  }, [seq]);

  // The Stack shown owns the address (replacing it: no extra Back steps), so Share, copy link and a reload mean it;
  // Back to the profile brings its tile into view.
  useEffect(() => {
    if (!seq) return;
    const path = stackPath(current);
    // Next's own history state is kept, so its router still treats this as the page it opened.
    if (window.location.pathname !== path) window.history.replaceState(window.history.state, "", path);
    setLastRead(seq.s.profile, current.id);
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

  // Deleted from its ⋯: it leaves the sequence and the next one opens in its place (the one before, if it was the
  // last). The profile reloads its lists when you go back.
  const onDeleted = (id: string) => {
    try {
      sessionStorage.setItem(PROFILE_STALE, "1");
    } catch {}
    const k = ids.indexOf(id);
    const rest = ids.filter((x) => x !== id);
    if (!rest.length) return back(seq?.s.profile ?? "/profile");
    land.current = "top";
    setIds(rest);
    setCur(rest[Math.min(k, rest.length - 1)]);
  };

  const n = ids.length;
  return (
    <div className={r.reader} data-reading={seq ? "" : undefined}>
      {[
        seq && i > 0 && (
          <div key="prev" className={r.peekPrev} style={{ height: peek, background: prev ? stackTheme(prev).color : undefined }} aria-hidden>
            {prev && <PeekEnd stack={prev} />}
          </div>
        ),
        <section key={current.id} className={r.item} data-reader-stack={current.id}>
          <div className={r.body}>
            <DetailScreen
              stack={current}
              following={followingIds.includes(current.author.id)}
              openComposer={current.id === opened.id && openComposer}
              fromCreate={current.id === opened.id && fromCreate}
              openChoose={current.id === opened.id && openChoose}
              reader={seq ? { onDeleted } : undefined}
            />
          </div>
        </section>,
        seq && nextId && (
          <div key="next" data-reader-next="" className={r.peekNext} style={{ height: peek, background: next ? stackTheme(next).color : undefined }}>
            <span className={r.pill}>
              {seq.s.next} · {i + 2} of {n}
            </span>
            {next && <PeekTop stack={next} />}
          </div>
        ),
        seq && !nextId && (
          <div key="end" className={r.end} style={{ background: stackTheme(current).color }}>
            <div className={r.endCard} role="status">
              <div className={r.endEmoji} aria-hidden>
                {stackTheme(current).emoji}
              </div>
              <div className={r.endText}>{seq.s.end}</div>
              <div className={r.endCount}>{n === 1 ? "1 Stack" : `${n} Stacks`}</div>
              <button type="button" className={r.endBack} onClick={() => back(seq.s.profile)}>
                Back to profile
              </button>
            </div>
          </div>
        ),
      ]}
      {seq && color && <div className={r.statusBand} style={{ background: color }} aria-hidden />}
    </div>
  );
}

/** The next Stack's top edge: its wallpaper, then the top of its card (the band and the title). */
function PeekTop({ stack }: { stack: Stack }) {
  const theme = stackTheme(stack);
  return (
    <>
      <span className={r.peekWall} aria-hidden>
        {Array(60).fill(theme.emoji).join("")}
      </span>
      <div className={r.peekCardTop}>
        <ThemeBand emoji={theme.emoji} color={theme.color} count={flatten(stack).length} />
        <div className={r.peekTitle}>{stack.title}</div>
      </div>
    </>
  );
}

/** The Stack before's end: its wallpaper, then the bottom of its card (the title as its last line). */
function PeekEnd({ stack }: { stack: Stack }) {
  const theme = stackTheme(stack);
  return (
    <>
      <span className={r.peekWall} aria-hidden>
        {Array(60).fill(theme.emoji).join("")}
      </span>
      <div className={r.peekCardEnd}>
        <div className={r.peekTitle}>{stack.title}</div>
      </div>
    </>
  );
}
