"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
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

/** What's on the page: the sequence (minus deleted Stacks), the Stacks read so far, the one on screen and the first and
 * last on the page. */
type Model = { seq: ReaderSequence; ids: string[]; loaded: Map<string, Stack>; active: string; lo: string; hi: string };

// Within this many Stacks of those on the page, the next ones are read ahead.
const READ_AHEAD = 2;
// Which Stacks are on the page, in screens from what's on screen (owner, Dec 7: "it glitches"; a Stack you could still
// see was taken away when several short ones shared the screen). The next Stack comes on while less than KEEP screens
// of page are left past either edge; one goes only once it's more than DROP screens out of sight, so taking it away
// never moves what's on screen or shortens the page under you.
const KEEP = 0.75;
const DROP = 1.75;
// The line on screen that decides which Stack is "on screen": a little above the middle.
const FOCUS = 0.45;
// No scroll for this long counts as stopped (where the browser has no scrollend event).
const STOP_MS = 160;

/**
 * The Stack page, and from a profile, the Stacks around it (Task 9b, owner Dec 7): scrolling past the end goes on into
 * the next Stack of the tab it was opened from, and up past the top into the one before. Only the Stacks within a screen
 * or two of what's on screen are on the page; the next ones are read as you near them (with comment counts only). Opened any other
 * way, or reloaded, it's the single Stack page.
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
  const model = useRef<Model | null>(null);
  // What's rendered: a copy of the model at its last change.
  const [snap, setSnap] = useState<Model | null>(null);
  // Each Stack's section (divider and Stack) and the Stack itself, by id.
  const sections = useRef(new Map<string, HTMLElement>());
  const bodies = useRef(new Map<string, HTMLElement>());
  const endCard = useRef<HTMLDivElement>(null);
  // The Stack on screen and where it was in the page before a change, so a Stack added or removed above doesn't move it.
  const anchor = useRef<{ id: string; at: number } | null>(null);
  const reading = useRef(new Set<string>());
  const busy = useRef({ scrolling: false, touching: false });

  const stackOf = useCallback((m: Model, id: string) => (id === opened.id ? opened : m.loaded.get(id)), [opened]);
  const absTop = (id: string) => {
    const el = bodies.current.get(id);
    return el ? el.getBoundingClientRect().top + window.scrollY : null;
  };

  // Which Stacks are on the page: those within a screen or two of what's on screen (KEEP, DROP), one step at a time
  // each side (a Stack just added is measured before the next). Below can change at any time; above only while the
  // page is still (`idle`), since changing what's above during a fling would stop it on a phone. True if it changed.
  const arrange = (m: Model, idle: boolean) => {
    const n = m.ids.length;
    let lo = m.ids.indexOf(m.lo);
    let hi = m.ids.indexOf(m.hi);
    if (lo < 0 || hi < 0 || hi < lo) lo = hi = Math.max(0, m.ids.indexOf(m.active));
    const has = (k: number) => k >= 0 && k < n && !!stackOf(m, m.ids[k]);
    const box = (k: number) => sections.current.get(m.ids[k])?.getBoundingClientRect();
    const vh = window.innerHeight;
    const before = `${m.lo}:${m.hi}`;
    const last = box(hi);
    if (last && last.bottom < vh * (1 + KEEP) && has(hi + 1)) hi++;
    else if (last && hi > lo && last.top > vh * (1 + DROP)) hi--;
    if (idle) {
      const first = box(lo);
      if (first && first.top > -vh * KEEP && has(lo - 1)) lo--;
      else if (first && lo < hi && first.bottom < -vh * DROP) lo++;
    }
    m.lo = m.ids[lo];
    m.hi = m.ids[hi];
    return `${m.lo}:${m.hi}` !== before;
  };
  const still = () => !busy.current.scrolling && !busy.current.touching;

  const commit = (keepPlace = true) => {
    const m = model.current;
    if (!m) return;
    const at = keepPlace ? absTop(m.active) : null;
    anchor.current = at === null ? null : { id: m.active, at };
    setSnap({ ...m, ids: [...m.ids] });
  };

  // Reads the Stacks near the one on screen that aren't read yet. One that no longer comes back (deleted, or no longer
  // visible to you) leaves the sequence.
  const readAhead = () => {
    const m = model.current;
    if (!m) return;
    const lo = Math.max(0, m.ids.indexOf(m.lo)), hi = Math.max(0, m.ids.indexOf(m.hi));
    const want = m.ids.slice(Math.max(0, lo - READ_AHEAD), hi + READ_AHEAD + 1).filter((id) => !stackOf(m, id) && !reading.current.has(id));
    if (!want.length) return;
    want.forEach((id) => reading.current.add(id));
    fetchStacksByIds(createClient(), viewer?.id ?? null, want).then(
      (got) => {
        want.forEach((id) => reading.current.delete(id));
        const now = model.current;
        if (now !== m) return;
        for (const st of got) m.loaded.set(st.id, st);
        const gone = new Set(want.filter((id) => !got.some((st) => st.id === id)));
        if (gone.size) m.ids = m.ids.filter((id) => !gone.has(id) || id === m.active || id === m.lo || id === m.hi);
        arrange(m, still());
        commit();
      },
      // Couldn't read them: tried again when the Stack on screen changes.
      () => want.forEach((id) => reading.current.delete(id)),
    );
  };

  // Opened from a profile: take its sequence (once; a reload or any other way in has none).
  const taken = useRef<ReaderSequence | null | undefined>(undefined);
  useEffect(() => {
    if (taken.current === undefined) taken.current = takeSequence(opened.id);
    const seq = taken.current;
    if (!seq || model.current) return;
    const f = requestAnimationFrame(() => {
      model.current = { seq, ids: [...seq.ids], loaded: new Map(), active: opened.id, lo: opened.id, hi: opened.id };
      commit();
      readAhead();
    });
    return () => cancelAnimationFrame(f);
    // Once, for the Stack opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opened.id]);

  // A Stack added or taken away above the one on screen: the page scrolls by as much, so what you're reading stays put.
  // Then, measured with it, the next step (a Stack added is measured before another comes on).
  useLayoutEffect(() => {
    const a = anchor.current;
    anchor.current = null;
    if (a) {
      const now = absTop(a.id);
      if (now !== null && Math.abs(now - a.at) > 0.5) window.scrollBy(0, now - a.at);
    }
    if (!snap) return;
    const f = requestAnimationFrame(() => {
      const m = model.current;
      if (m && arrange(m, still())) commit();
      readAhead();
    });
    return () => cancelAnimationFrame(f);
    // Each change of what's on the page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snap]);

  // Following the scroll: which Stack is on screen, and when the page is still.
  const active = snap?.active;
  useEffect(() => {
    if (!snap) return;
    let frame = 0;
    let timer = 0;
    // Which Stack is on screen now; a change moves the address, the colours and what's read ahead.
    const detect = () => {
      const m = model.current;
      if (!m) return;
      const y = window.innerHeight * FOCUS;
      let found: string | null = null;
      for (const [id, el] of sections.current) {
        const box = el.getBoundingClientRect();
        if (box.top <= y && box.bottom > y) found = id;
      }
      const end = endCard.current?.getBoundingClientRect();
      if (!found && end && end.top <= y) found = m.hi;
      const moved = !!found && found !== m.active;
      if (found) m.active = found;
      // Below changes as you go; what's above waits for the page to be still.
      if (arrange(m, false) || moved) commit();
      readAhead();
    };
    // Stopped: first which Stack it stopped on (a jump can end in the frame it starts), then the one above it.
    const settle = () => {
      busy.current.scrolling = false;
      detect();
      const m = model.current;
      if (!m || busy.current.touching) return;
      if (arrange(m, true)) commit();
    };
    const onFrame = () => {
      frame = 0;
      detect();
    };
    const onScroll = () => {
      busy.current.scrolling = true;
      if (!frame) frame = requestAnimationFrame(onFrame);
      window.clearTimeout(timer);
      timer = window.setTimeout(settle, STOP_MS);
    };
    const onEnd = () => {
      window.clearTimeout(timer);
      settle();
    };
    const onTouch = (e: TouchEvent) => {
      busy.current.touching = e.type === "touchstart" || e.type === "touchmove";
      if (!busy.current.touching && !busy.current.scrolling) settle();
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("scrollend", onEnd);
    window.addEventListener("touchstart", onTouch, { passive: true });
    window.addEventListener("touchend", onTouch, { passive: true });
    window.addEventListener("touchcancel", onTouch, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("scrollend", onEnd);
      window.removeEventListener("touchstart", onTouch);
      window.removeEventListener("touchend", onTouch);
      window.removeEventListener("touchcancel", onTouch);
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
    // The listeners read the model; they're set up once the sequence is in.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!snap]);

  // The Stack on screen owns the address (replacing it: no extra Back steps), so Share, copy link and a reload mean it;
  // Back to the profile brings its tile into view.
  const activeStack = snap && active ? stackOf(snap, active) : undefined;
  useEffect(() => {
    if (!snap || !activeStack) return;
    const path = stackPath(activeStack);
    // Next's own history state is kept, so its router still treats this as the page it opened (a refresh doesn't
    // reload a different Stack under the reader).
    if (window.location.pathname !== path) window.history.replaceState(window.history.state, "", path);
    setLastRead(snap.seq.profile, activeStack.id);
  }, [snap, activeStack]);

  // The page's colour and the browser's theme colour follow the Stack on screen.
  const activeColor = activeStack ? stackTheme(activeStack).color : null;
  usePageColor(activeColor);
  useEffect(() => {
    if (!activeColor) return;
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (!meta) return;
    const before = meta.content;
    meta.content = themeHex(activeColor);
    return () => {
      meta.content = before;
    };
  }, [activeColor]);

  // Deleted from its ⋯: it leaves the sequence and the next one moves up into its place (the one before, if it was
  // the last). The profile reloads its lists when you go back.
  const onDeleted = (id: string) => {
    try {
      sessionStorage.setItem(PROFILE_STALE, "1");
    } catch {}
    const m = model.current;
    if (!m) return;
    const i = m.ids.indexOf(id);
    m.ids = m.ids.filter((x) => x !== id);
    if (!m.ids.length) return back("/profile");
    const near = m.ids[Math.min(i, m.ids.length - 1)];
    if (m.active === id) m.active = near;
    if (m.lo === id) m.lo = m.active;
    if (m.hi === id) m.hi = m.active;
    arrange(m, false);
    commit(false);
    readAhead();
  };

  const detail = (st: Stack) => (
    <DetailScreen
      stack={st}
      following={followingIds.includes(st.author.id)}
      openComposer={st.id === opened.id && openComposer}
      fromCreate={st.id === opened.id && fromCreate}
      openChoose={st.id === opened.id && openChoose}
      reader={snap ? { onDeleted } : undefined}
    />
  );

  // Single (no sequence) it's the one Stack, in the same place in the tree, so it stays as it is when the sequence
  // comes in.
  const ids = snap ? snap.ids : [opened.id];
  const lo = snap ? ids.indexOf(snap.lo) : 0;
  const hi = snap ? ids.indexOf(snap.hi) : 0;
  const shown = lo >= 0 && hi >= lo ? ids.slice(lo, hi + 1) : [active ?? opened.id];
  const n = ids.length;
  const last = ids[n - 1];
  const lastStack = snap ? stackOf(snap, last) : undefined;
  const find = (id: string) => (snap ? stackOf(snap, id) : id === opened.id ? opened : undefined);
  return (
    <div className={r.reader} data-reading={snap ? "" : undefined}>
      {shown.map((id, k) => {
        const st = find(id);
        if (!st) return null;
        const color = stackTheme(st).color;
        return (
          <section
            key={id}
            className={r.item}
            data-reader-stack={id}
            ref={(el) => {
              if (el) sections.current.set(id, el);
              else sections.current.delete(id);
            }}
          >
            {snap && k > 0 && (
              <div className={r.divider} style={{ background: color }}>
                <span className={r.pill}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <path d="M12 5v13M6 12.5l6 6 6-6" />
                  </svg>
                  {snap.seq.next} · {ids.indexOf(id) + 1} of {n}
                </span>
              </div>
            )}
            <div
              className={r.body}
              ref={(el) => {
                if (el) bodies.current.set(id, el);
                else bodies.current.delete(id);
              }}
            >
              {detail(st)}
            </div>
          </section>
        );
      })}
      {snap && snap.hi === last && lastStack && (
        <div ref={endCard} className={r.end} style={{ background: stackTheme(lastStack).color }}>
          <div className={r.endCard} role="status">
            <div className={r.endEmoji} aria-hidden>
              {stackTheme(lastStack).emoji}
            </div>
            <div className={r.endText}>{snap.seq.end}</div>
            <div className={r.endCount}>{n === 1 ? "1 Stack" : `${n} Stacks`}</div>
            <button type="button" className={r.endBack} onClick={() => back(snap.seq.profile)}>
              Back to profile
            </button>
          </div>
        </div>
      )}
      {snap && activeColor && <div className={r.statusBand} style={{ background: activeColor }} aria-hidden />}
    </div>
  );
}
