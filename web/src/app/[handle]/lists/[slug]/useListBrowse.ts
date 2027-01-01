"use client";

import { useEffect, useRef, useState } from "react";
import { useToast } from "@/components/AppProviders";
import { type BucketPage, type BucketTile, bucketPath, fetchBucketPage, fetchBucketTiles } from "@/lib/buckets";
import { profilePath } from "@/lib/links";
import { keepListSequence, type ListSequence, listKey, setLastRead, takeListSequence } from "@/lib/reader";
import { createClient } from "@/lib/supabase/client";
import { useArrowKeys, useTopOnChange } from "../../[slug]/browseKeys";

// The lists this close to the one shown, on either side, are read ahead so moving to them is instant.
const READ_AHEAD = 1;

/**
 * Moving between open lists (Javonie, Dec 31: the same as Stacks). Opened from a row of lists (a profile's Lists tab,
 * Home's row) it's that row in its order; opened from a link or a reload, the owner's lists: all of them for the owner,
 * the public ones for anyone else. The next list opens in place, at its top, and takes over the address (replacing
 * it, so Back still goes straight to where you came from). Someone else's list is only listed while it's public.
 * `off`: no row at all (the share sheet's Link preview).
 */
export function useListBrowse(page: BucketPage, off = false) {
  const toast = useToast();
  // The list this page was opened on. The server's copy (`page`) can later be another one: a refresh after a change
  // reads whichever list the address shows by then.
  const [opened] = useState(page);
  const openedKey = listKey(opened.bucket);
  const mine = opened.mine;
  const [seq, setSeq] = useState<ListSequence | null>(null);
  const [tiles, setTiles] = useState<BucketTile[]>([]);
  const [cur, setCur] = useState(openedKey);
  const [loaded, setLoaded] = useState<ReadonlyMap<string, BucketPage>>(() => new Map([[openedKey, opened]]));
  // A list read again by the server (a refresh after a change): the new copy replaces the kept one. The row stays.
  const [shownPage, setShownPage] = useState(page);
  if (shownPage !== page) {
    setShownPage(page);
    setLoaded((m) => new Map(m).set(listKey(page.bucket), page));
  }
  // A list asked for that isn't read yet: shown as soon as it is.
  const [want, setWant] = useState<{ key: string; dir: 1 | -1 } | null>(null);
  // The same, for a read that ends later: it may have started before Next was pressed.
  const wantNow = useRef(want);
  useEffect(() => {
    wantNow.current = want;
  }, [want]);
  const reading = useRef(new Set<string>());

  // Only what the viewer may see in someone else's row: their public lists. The opened one is always there.
  const allowed = (key: string, visibility: string) => mine || key === openedKey || visibility === "public";

  if (want) {
    if (loaded.has(want.key) && tiles.some((t) => listKey(t) === want.key)) {
      setCur(want.key);
      setWant(null);
    } else if (!tiles.some((t) => listKey(t) === want.key)) {
      const j = Math.max(0, tiles.findIndex((t) => listKey(t) === cur));
      const step = tiles[j + want.dir];
      setWant(step ? { key: listKey(step), dir: want.dir } : null);
    }
  }

  const current = loaded.get(cur) ?? opened;
  const i = Math.max(0, tiles.findIndex((t) => listKey(t) === cur));
  const prev = seq && i > 0 ? tiles[i - 1] : undefined;
  const next = seq && i < tiles.length - 1 ? tiles[i + 1] : undefined;

  // The row it was opened with (once; a reload or a link has none: the owner's lists instead).
  const taken = useRef<ListSequence | null | undefined>(undefined);
  useEffect(() => {
    if (off) return;
    if (taken.current === undefined) taken.current = takeListSequence(openedKey);
    const s = taken.current;
    let live = true;
    const start = (q: ListSequence) => {
      if (!live) return;
      setTiles(q.tiles.filter((t) => allowed(listKey(t), t.visibility)));
      setSeq(q);
    };
    if (s) {
      const f = requestAnimationFrame(() => start(s));
      return () => cancelAnimationFrame(f);
    }
    const { owner } = opened;
    const keep = mine ? () => true : (t: BucketTile) => t.visibility === "public";
    fetchBucketTiles(createClient(), owner.id, true).then(
      (got) => {
        const list = got.filter((t) => keep(t) || listKey(t) === openedKey);
        if (!list.some((t) => listKey(t) === openedKey)) return;
        start({ ownerId: owner.id, handle: owner.handle, tiles: list, keep, heading: mine ? "Your lists" : `More from ${owner.name}`, origin: mine ? "/profile" : profilePath(owner.handle) });
      },
      // Couldn't read them: the list on its own, as before.
      () => {},
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per list opened
  }, [openedKey]);

  // Read the lists near this one (and one asked for). One that no longer comes back (deleted, or no longer public for
  // someone else) leaves the row.
  useEffect(() => {
    if (!seq) return;
    const near = tiles.slice(Math.max(0, i - READ_AHEAD), i + READ_AHEAD + 1);
    const w = want && tiles.find((t) => listKey(t) === want.key);
    if (w) near.push(w);
    const todo = [...new Map(near.map((t) => [listKey(t), t])).values()].filter((t) => !loaded.has(listKey(t)) && !reading.current.has(listKey(t)));
    if (!todo.length) return;
    const keys = todo.map(listKey);
    keys.forEach((k) => reading.current.add(k));
    const sb = createClient();
    Promise.all(todo.map((t) => fetchBucketPage(sb, seq.handle, t.slug))).then(
      (pages) => {
        keys.forEach((k) => reading.current.delete(k));
        const ok: BucketPage[] = pages.flatMap((p) => (p && allowed(listKey(p.bucket), p.bucket.visibility) ? [p] : []));
        setLoaded((m) => {
          const map = new Map(m);
          for (const p of ok) map.set(listKey(p.bucket), p);
          return map;
        });
        const gone = new Set(keys.filter((k) => !ok.some((p) => listKey(p.bucket) === k)));
        if (gone.size) setTiles((list) => list.filter((t) => !gone.has(listKey(t))));
      },
      () => {
        keys.forEach((k) => reading.current.delete(k));
        // The one asked for now (not when this read began): Next may have been pressed while it was on its way.
        const now = wantNow.current;
        if (now && keys.includes(now.key)) {
          wantNow.current = null;
          setWant(null);
          toast("Couldn't load that list. Try again.");
        }
      },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- allowed/toast are stable enough; re-run on these
  }, [seq, tiles, i, loaded, want]);

  useTopOnChange(cur);


  const show = (t: BucketTile | undefined, dir: 1 | -1 = 1) => {
    if (!t || listKey(t) === cur) return;
    if (loaded.has(listKey(t))) {
      setWant(null);
      setCur(listKey(t));
    } else setWant({ key: listKey(t), dir });
  };
  const open = (key: string) => {
    const k = tiles.findIndex((t) => listKey(t) === key);
    show(tiles[k], k < i ? -1 : 1);
  };

  useArrowKeys(!!seq, () => show(prev, -1), () => show(next, 1));

  // The list shown owns the address (replacing it: no extra Back steps); Back to the row brings its tile into view.
  useEffect(() => {
    if (!seq) return;
    const path = bucketPath(current.owner.handle, current.bucket.slug);
    // Next's own history state is kept, so its router still treats this as the page it opened.
    if (window.location.pathname !== path) window.history.replaceState(window.history.state, "", path);
    setLastRead(seq.origin, listKey(current.bucket));
    // Built again for this list (a refresh after a change), the page picks up the same row.
    keepListSequence(listKey(current.bucket), { ...seq, tiles });
  }, [seq, current, tiles]);

  /** The row read again (a list renamed, made, or changed elsewhere), and the list shown, unless it's the opened one. */
  const reread = async () => {
    if (!seq) return;
    const sb = createClient();
    try {
      const fresh = await fetchBucketTiles(sb, seq.ownerId, true);
      setTiles(fresh.filter((t) => (seq.keep(t) && allowed(listKey(t), t.visibility)) || listKey(t) === cur));
    } catch {}
  };
  /** The list shown read again after a change on it (the opened one comes from the server's refresh instead). */
  const reloadCurrent = async () => {
    const key = cur;
    try {
      const p = await fetchBucketPage(createClient(), current.owner.handle, current.bucket.slug);
      if (p) setLoaded((m) => new Map(m).set(key, p));
    } catch {}
  };

  // Back on a list shown before (or the opened one, after others): its kept copy is from before any ticks or edits made
  // on it then, so it's read again, and the row's counts with it. What's on screen shows at once and is replaced when
  // the fresh copy comes.
  const seen = useRef(new Set([openedKey]));
  useEffect(() => {
    if (!seen.current.has(cur)) {
      seen.current.add(cur);
      return;
    }
    let live = true;
    const shown = loaded.get(cur);
    if (shown)
      fetchBucketPage(createClient(), shown.owner.handle, shown.bucket.slug).then(
        (p) => live && p && setLoaded((m) => new Map(m).set(cur, p)),
        () => {},
      );
    void reread();
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once each time a list is shown again
  }, [cur]);

  return { seq, tiles, cur, current, isOpened: cur === openedKey, i, prev, next, show, open, reread, reloadCurrent, nav: !!seq && tiles.length > 1 };
}
