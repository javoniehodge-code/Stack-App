"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import BackOverlay from "@/components/BackOverlay";
import BucketEditor from "@/components/BucketEditor";
import { ThemeEmoji } from "@/components/ThemeEmoji";
import { type BucketTile, bucketPath, fetchBucketTiles, nextBucketColor, tileColor, tileCounts, tileShare, UNSORTED_EMOJI } from "@/lib/buckets";
import { createClient } from "@/lib/supabase/client";
import y from "./YourLists.module.css";

/**
 * Your lists beside an open list on a computer (desktop pack 08): switch lists without going back. Each row is the
 * list's emoji tile, its name, its counts and the share done (the profile tiles' wording); the open one is filled.
 * New list is last and opens the same sheet as the profile's New list tile. The open list's counts come from the page
 * (`open`), so ticking an item there shows here at once; the others are read when the page opens and again whenever
 * `read` changes (the page bumps it after a move, a new list or an edit).
 */
export default function YourLists({ ownerId, handle, openId, open, read }: { ownerId: string; handle: string; openId: string | null; open: { left: number; done: number }; read: number }) {
  const [tiles, setTiles] = useState<BucketTile[] | null>(null);
  const [creating, setCreating] = useState(false);
  const newBtn = useRef<HTMLButtonElement>(null);
  const load = useCallback(async () => {
    try {
      setTiles(await fetchBucketTiles(createClient(), ownerId, true));
    } catch {
      // Keeps what it has; the list page itself works without this column.
    }
  }, [ownerId]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read when the list opens, and after changes elsewhere
    void load();
  }, [load, read]);

  return (
    <aside className={y.aside} aria-labelledby="your-lists">
      <div className={y.inner}>
        <h2 id="your-lists" className={y.title}>
          Your lists
        </h2>
        <ul className={y.list}>
          {(tiles ?? []).map((t) => {
            const here = t.id === openId;
            const left = here ? open.left : t.left_count;
            const done = here ? open.done : t.done_count;
            return (
              <li key={t.id ?? "unsorted"}>
                <Link
                  href={bucketPath(handle, t.slug)}
                  className={y.row}
                  aria-current={here ? "page" : undefined}
                  aria-label={`${t.name}: ${left} left, ${done} done`}
                  replace
                >
                  <span className={y.tile} style={{ background: tileColor(t) }} aria-hidden>
                    <ThemeEmoji e={t.unsorted ? UNSORTED_EMOJI : t.emoji} />
                  </span>
                  <span className={y.text} aria-hidden>
                    <span className={y.name}>{t.name}</span>
                    <span className={y.counts}>{tileCounts(left, done)}</span>
                  </span>
                  <span className={y.share} aria-hidden>
                    {tileShare(left, done)}
                  </span>
                </Link>
              </li>
            );
          })}
          {tiles && (
            <li>
              <button ref={newBtn} type="button" className={y.row} onClick={() => setCreating(true)}>
                <span className={y.newTile} aria-hidden>
                  ＋
                </span>
                <span className={y.newLabel}>New list</span>
              </button>
            </li>
          )}
        </ul>
      </div>
      {creating && (
        <BackOverlay name="bucketNew" onClosed={() => setCreating(false)} returnTo={newBtn}>
          {(close) => <BucketEditor handle={handle} color={nextBucketColor(tiles ?? [])} close={close} onCreated={load} />}
        </BackOverlay>
      )}
    </aside>
  );
}
