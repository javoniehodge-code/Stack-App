"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import BackOverlay from "@/components/BackOverlay";
import BucketEditor from "@/components/BucketEditor";
import { BucketGrid } from "@/components/BucketTiles";
import b from "@/components/Buckets.module.css";
import { type BucketTile, fetchBucketTiles, nextBucketColor } from "@/lib/buckets";
import { createClient } from "@/lib/supabase/client";

/**
 * Your lists for the profile, read once here and shared by the Lists tile (its "N lists") and the Lists tab, so a list
 * made or removed in the tab shows in the tile's count at once. `load` reads them again.
 */
export function useBucketTiles(ownerId: string) {
  const [tiles, setTiles] = useState<BucketTile[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    if (!ownerId) return;
    try {
      setTiles(await fetchBucketTiles(createClient(), ownerId, true));
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [ownerId]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reads once the profile opens
    void load();
  }, [load]);
  return { tiles, failed, load };
}

export type BucketTiles = ReturnType<typeof useBucketTiles>;

/**
 * Your profile's Buckets tab (handoff § 4, screenshot 07; replaces "coming soon"): all your buckets as tiles, newest
 * first, Unsorted when it has items, then ＋ New bucket. Read again when the tab opens (and coming Back to it), so the
 * counts are the latest after ticking items off on a bucket's page.
 */
export default function BucketsTab({ handle, buckets }: { handle: string; buckets: BucketTiles }) {
  const { tiles, failed, load } = buckets;
  const [creating, setCreating] = useState(false);
  const newBtn = useRef<HTMLButtonElement>(null);
  // Opening the tab reads them again (the profile's own first read is still in flight when it opens straight to it).
  const opened = useRef(tiles !== null);
  useEffect(() => {
    if (opened.current) void load();
    opened.current = true;
  }, [load]);

  if (failed && !tiles) {
    return (
      <div className={b.tabNote} role="alert">
        <div>Couldn&apos;t load your lists.</div>
        <button type="button" className={b.retry} onClick={() => load()}>
          Try again
        </button>
      </div>
    );
  }
  if (!tiles) return <div className={b.tabNote} aria-busy="true" />;
  return (
    <>
      <BucketGrid tiles={tiles} handle={handle} onNew={() => setCreating(true)} newRef={newBtn} />
      {creating && (
        <BackOverlay name="bucketNew" onClosed={() => setCreating(false)} returnTo={newBtn}>
          {(close) => <BucketEditor handle={handle} color={nextBucketColor(tiles)} close={close} onCreated={load} />}
        </BackOverlay>
      )}
    </>
  );
}
