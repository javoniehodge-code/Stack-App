"use client";

import { createContext, useContext, useEffect } from "react";
import type { BrowseRow } from "./browseRow";
import { type BucketTile, bucketPath } from "./buckets";
import { stackPath } from "./links";
import type { Stack } from "./types";

export { type BrowseRow, rowOf } from "./browseRow";

/**
 * Moving between open Stacks (Stack browsing pack, Dec 31; first built for profiles as Task 9b, Dec 7). A Stack opened
 * from a list of Stacks (the feed, a profile's tab, Explore, Saved, Reposts) carries that list, in its order, so its
 * page can go on to the next Stack and the one before. Kept in memory only: a reload, or a Stack opened from a link or
 * a notification, gets the creator's other public Stacks instead (StackReader).
 */

export type ReaderSequence = {
  /** The list's Stacks, in its order and filter, as shown when one was opened. */
  rows: BrowseRow[];
  /** The box's heading on desktop: "In your feed", "More from Renata", a list's name. */
  heading: string;
  /** Whether rows name their creator (not on a profile, where they're all the same person). */
  creator: boolean;
  /** The page it was opened from (no query), where Back goes, with the last Stack open brought into view. */
  origin: string;
  /** The feed: reads the next page when the list nears its end (the rows after these; [] at the end; throws on failure). */
  more?: () => Promise<BrowseRow[]>;
};

/**
 * The same for lists (Dec 31): a list opened from a row of lists (a profile's Lists tab, Home's row) carries that row.
 * `keep` says which of the owner's lists it holds (its tab), so the row can be read again after a change.
 */
export type ListSequence = {
  ownerId: string;
  handle: string;
  /** The lists as shown when one was opened, in their order. */
  tiles: BucketTile[];
  keep: (t: BucketTile) => boolean;
  heading: string;
  origin: string;
};

/** A list's key in a row: its id, or "unsorted" (Unsorted has none). */
export const listKey = (t: { id: string | null }) => t.id ?? "unsorted";

let pendingList: { key: string; seq: ListSequence; at: number } | null = null;

/** Opens the list `tile` from a row of lists, with the row as its sequence. */
export function openListInReader(router: { push: (href: string) => void }, tile: BucketTile, seq: ListSequence) {
  pendingList = { key: listKey(tile), seq, at: Date.now() };
  router.push(bucketPath(seq.handle, tile.slug));
}

/**
 * The row kept for the list now on screen, in case its page is built again: a refresh after a change reads the list the
 * address shows, which the router treats as a new page once you've moved to another list.
 */
export function keepListSequence(key: string, seq: ListSequence) {
  pendingList = { key, seq, at: Date.now() };
}

/** The row a list was just opened from, once (and only soon after). */
export function takeListSequence(key: string): ListSequence | null {
  const p = pendingList;
  pendingList = null;
  if (!p || p.key !== key || Date.now() - p.at > 15000 || !p.seq.tiles.some((t) => listKey(t) === key)) return null;
  return p.seq;
}

let pending: { id: string; seq: ReaderSequence; at: number } | null = null;
let lastRead: { origin: string; id: string } | null = null;

/** Opens `stack` from a list, with the list as its sequence. */
export function openInReader(router: { push: (href: string) => void }, stack: Parameters<typeof stackPath>[0] & { id: string }, seq: ReaderSequence, href = stackPath(stack)) {
  pending = { id: stack.id, seq, at: Date.now() };
  router.push(href);
}

/** The sequence a list just opened this Stack with, once (and only soon after: a later visit is a fresh one). */
export function takeSequence(id: string): ReaderSequence | null {
  const p = pending;
  pending = null;
  if (!p || p.id !== id || Date.now() - p.at > 15000 || !p.seq.rows.some((r) => r.id === id)) return null;
  return p.seq;
}

/** The Stack on screen as the reader goes, so Back to the list shows it. */
export function setLastRead(origin: string, id: string) {
  lastRead = { origin, id };
}

/** The last Stack read from this page's list, once (the feed uses it to bring that card into view). */
export function takeLastRead(origin: string) {
  if (!lastRead || lastRead.origin !== origin) return null;
  const { id } = lastRead;
  lastRead = null;
  return id;
}

/**
 * On a list: back from reading its Stacks, the card of the last one read is brought into view (when it isn't
 * already). `ready` is whether the cards are on screen. Cards carry data-tile-id.
 */
export function useLastReadInView(ready = true) {
  useEffect(() => {
    if (!ready || !lastRead || lastRead.origin !== window.location.pathname) return;
    // Taken only once the frame comes (an effect can run twice before it does).
    const r = requestAnimationFrame(() => {
      const id = takeLastRead(window.location.pathname);
      if (!id) return;
      // The card itself (the first part on screen with a size: a card carries the id on more than one part).
      const part = [...document.querySelectorAll<HTMLElement>(`[data-tile-id="${CSS.escape(id)}"]`)].find((e) => e.offsetHeight > 0);
      const el = part?.closest<HTMLElement>("article") ?? part;
      if (!el) return;
      const box = el.getBoundingClientRect();
      if (box.top >= 0 && box.bottom <= window.innerHeight) return;
      // A feed card taller than the screen shows from its top; a profile tile is centred.
      if (box.height > window.innerHeight * 0.7) window.scrollTo(0, window.scrollY + box.top - 16);
      else el.scrollIntoView({ block: "center" });
    });
    return () => cancelAnimationFrame(r);
  }, [ready]);
}

/**
 * The list a card is shown in (the feed, Explore's results): a card opened inside it opens with the list as its
 * sequence. Without one, a card opens its Stack on its own.
 */
export const BrowseList = createContext<((st: Stack) => void) | null>(null);
export const useBrowseOpen = () => useContext(BrowseList);
