"use client";

import { useEffect } from "react";
import { stackPath } from "./links";

/**
 * Scrolling from Stack to Stack (Task 9b, owner Dec 7): a Stack opened from a profile's tab carries that tab's list,
 * so its page can go on into the next Stack and the one before. Kept in memory only: a reload, or a Stack opened any
 * other way (feed, Explore, a link, a notification), gets the single Stack page.
 */
export type ReaderSequence = {
  /** The tab's Stacks, in its order and filter, as shown when one was opened. */
  ids: string[];
  /** The divider's words before "· 4 of 12": "Next from @renata", "Next in your Stacks". */
  next: string;
  /** The card after the last Stack: "That's everything from @renata". */
  end: string;
  /** The profile's path (no query), so Back can bring the last Stack read into view there. */
  profile: string;
};

let pending: { id: string; seq: ReaderSequence; at: number } | null = null;
let lastRead: { profile: string; id: string } | null = null;

/** Opens `stack` from a profile tab, with the tab's list as its sequence. */
export function openInReader(router: { push: (href: string) => void }, stack: Parameters<typeof stackPath>[0], seq: ReaderSequence) {
  pending = { id: stack.id, seq, at: Date.now() };
  router.push(stackPath(stack));
}

/** The sequence a profile just opened this Stack with, once (and only soon after: a later visit is a fresh one). */
export function takeSequence(id: string): ReaderSequence | null {
  const p = pending;
  pending = null;
  if (!p || p.id !== id || Date.now() - p.at > 15000 || !p.seq.ids.includes(id)) return null;
  return p.seq;
}

/** The Stack on screen as the reader goes, so Back to the profile shows its tile. */
export function setLastRead(profile: string, id: string) {
  lastRead = { profile, id };
}

/**
 * On a profile: back from reading its Stacks, the tile of the last one read is brought into view (when it isn't
 * already). `ready` is whether the tiles are on screen.
 */
export function useLastReadInView(ready = true) {
  useEffect(() => {
    if (!ready || !lastRead || lastRead.profile !== window.location.pathname) return;
    const { id } = lastRead;
    lastRead = null;
    const r = requestAnimationFrame(() => {
      const el = document.querySelector<HTMLElement>(`[data-tile-id="${CSS.escape(id)}"]`);
      if (!el) return;
      const box = el.getBoundingClientRect();
      if (box.top < 0 || box.bottom > window.innerHeight) el.scrollIntoView({ block: "center" });
    });
    return () => cancelAnimationFrame(r);
  }, [ready]);
}
