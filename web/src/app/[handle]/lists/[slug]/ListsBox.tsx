"use client";

import { useEffect, useRef, useState } from "react";
import BackOverlay from "@/components/BackOverlay";
import BucketEditor from "@/components/BucketEditor";
import { nextBucketColor, tileColor, tileCounts, tileShare, UNSORTED_EMOJI } from "@/lib/buckets";
import { listKey } from "@/lib/reader";
import { BrowseBox } from "../../[slug]/BrowseNav";
import n from "../../[slug]/BrowseNav.module.css";
import l from "./ListsBox.module.css";
import type { useListBrowse } from "./useListBrowse";

/**
 * The lists beside an open list on a wide desktop (from 1100; desktop pack 08, as the Stacks' box since Dec 31): the
 * row it was opened from, this one highlighted, each with its counts and the share done. The open list's counts come
 * from the page (`live`), so ticking an item shows here at once; the row is read again whenever `read` changes (the
 * page bumps it after a move, a new list or an edit). On your own lists New list is last and opens the same sheet as
 * the profile's.
 */
export default function ListsBox({ b, live, read, mine }: { b: ReturnType<typeof useListBrowse>; live: { left: number; done: number }; read: number; mine: boolean }) {
  const [creating, setCreating] = useState(false);
  const newBtn = useRef<HTMLButtonElement>(null);
  const first = useRef(true);
  const { reread } = b;
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    void reread();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- read again only when the page says so
  }, [read]);
  if (!b.seq || (!mine && !b.nav)) return null;
  const rows = b.tiles.map((t) => {
    const here = listKey(t) === b.cur;
    const left = here ? live.left : t.left_count;
    const done = here ? live.done : t.done_count;
    return { id: listKey(t), title: t.name, emoji: t.unsorted ? UNSORTED_EMOJI : t.emoji, color: tileColor(t), meta: tileCounts(left, done), end: tileShare(left, done), endLabel: `${left} left, ${done} done` };
  });
  return (
    <aside className={l.aside}>
      <div className={l.inner}>
        <BrowseBox
          heading={b.seq.heading}
          rows={rows}
          cur={b.cur}
          onOpen={b.open}
          noun="list"
          className={l.box}
          after={
            mine && (
              <button ref={newBtn} type="button" className={n.row} onClick={() => setCreating(true)}>
                <span className={`${n.rowSig} ${l.newTile}`} aria-hidden>
                  ＋
                </span>
                <span className={n.rowMain}>
                  <span className={`${n.rowTitle} ${l.newLabel}`}>New list</span>
                </span>
              </button>
            )
          }
        />
      </div>
      {creating && b.seq && (
        <BackOverlay name="bucketNew" onClosed={() => setCreating(false)} returnTo={newBtn}>
          {(close) => <BucketEditor handle={b.seq!.handle} color={nextBucketColor(b.tiles)} close={close} onCreated={() => void reread()} />}
        </BackOverlay>
      )}
    </aside>
  );
}
