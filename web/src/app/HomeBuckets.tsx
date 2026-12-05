"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import BackOverlay from "@/components/BackOverlay";
import BucketEditor from "@/components/BucketEditor";
import { BucketRow } from "@/components/BucketTiles";
import { type BucketTile, fetchBucketTiles, nextBucketColor } from "@/lib/buckets";
import { createClient } from "@/lib/supabase/client";
import h from "./HomeBuckets.module.css";

/**
 * Your buckets for Home: the tiles from the server first, then read again whenever Home opens (Back from a bucket
 * page included), so the counts are the latest. `totals` is every item across them, Unsorted included.
 */
export function useHomeBuckets(viewerId: string | null, initial: BucketTile[]) {
  const [tiles, setTiles] = useState(initial);
  const reload = useCallback(async () => {
    if (!viewerId) return;
    try {
      setTiles(await fetchBucketTiles(createClient(), viewerId, true));
    } catch {
      // Keeps what it has.
    }
  }, [viewerId]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the latest counts once Home is on screen
    void reload();
  }, [reload]);
  const left = tiles.reduce((n, t) => n + t.left_count, 0);
  const done = tiles.reduce((n, t) => n + t.done_count, 0);
  return { tiles, reload, totals: { left, done, all: left + done } };
}

/**
 * Home's bucket list (handoff § 3, screens 01–03): "✅ Bucket list", "N to do · N done" and the progress bar, then
 * your tiles in one sideways row (New bucket last; a dashed how-to box when there are no buckets and nothing is
 * done). No done history on Home (owner, Dec 5: the header's "✅ N done" removed).
 */
export default function HomeBuckets({
  tiles,
  totals,
  handle,
  reload,
}: {
  tiles: BucketTile[];
  totals: { left: number; done: number; all: number };
  handle: string;
  reload: () => Promise<void>;
}) {
  const [creating, setCreating] = useState(false);
  const newBtn = useRef<HTMLButtonElement>(null);
  return (
    <section className={h.section} aria-labelledby="home-buckets-title">
      <h2 id="home-buckets-title" className={h.title}>
        <span aria-hidden>✅ </span>Bucket list
      </h2>
      <div className={h.counts}>
        {totals.left} to do · {totals.done} done
      </div>
      {totals.all > 0 && (
        <div className={h.progress}>
          <span className={h.bar} role="progressbar" aria-label="Done" aria-valuemin={0} aria-valuemax={totals.all} aria-valuenow={totals.done}>
            <span className={h.fill} style={{ width: `${(totals.done / totals.all) * 100}%` }} />
          </span>
          <span className={h.ratio}>
            {totals.done} / {totals.all}
          </span>
        </div>
      )}
      {tiles.length === 0 && totals.done === 0 ? (
        <div className={h.howTo}>
          Open a Stack and tap <strong>🔖</strong> to choose picks, or press and hold a pick. Check it off when you do it, or remove it.
        </div>
      ) : (
        <BucketRow tiles={tiles} handle={handle} onNew={() => setCreating(true)} newRef={newBtn} />
      )}
      {creating && (
        <BackOverlay name="bucketNew" onClosed={() => setCreating(false)} returnTo={newBtn}>
          {(close) => <BucketEditor handle={handle} color={nextBucketColor(tiles)} close={close} onCreated={reload} />}
        </BackOverlay>
      )}
    </section>
  );
}
