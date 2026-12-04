"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import BackOverlay from "@/components/BackOverlay";
import BucketEditor from "@/components/BucketEditor";
import { BucketGrid } from "@/components/BucketTiles";
import b from "@/components/Buckets.module.css";
import { type BucketTile, fetchBucketTiles, nextBucketColor } from "@/lib/buckets";
import { createClient } from "@/lib/supabase/client";

/**
 * Your profile's Buckets tab (handoff § 4, screenshot 07; replaces "coming soon"): all your buckets as tiles, newest
 * first, Unsorted when it has items, then ＋ New bucket. Read when the tab opens (and again coming Back to it), so the
 * counts are the latest after ticking items off on a bucket's page.
 */
export default function BucketsTab({ ownerId, handle }: { ownerId: string; handle: string }) {
  const [tiles, setTiles] = useState<BucketTile[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [creating, setCreating] = useState(false);
  const newBtn = useRef<HTMLButtonElement>(null);
  const load = useCallback(async () => {
    try {
      setTiles(await fetchBucketTiles(createClient(), ownerId, true));
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [ownerId]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reads once the tab opens
    void load();
  }, [load]);

  if (failed && !tiles) {
    return (
      <div className={b.tabNote} role="alert">
        <div>Couldn&apos;t load your buckets.</div>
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
