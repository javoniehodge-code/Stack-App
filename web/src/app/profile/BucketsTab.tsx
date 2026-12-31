"use client";

import { type ListSequence, openListInReader } from "@/lib/reader";
import { useCallback, useEffect, useState } from "react";
import BackOverlay from "@/components/BackOverlay";
import BucketEditor from "@/components/BucketEditor";
import { Tile } from "@/components/StackCards";
import { type BucketTile, bucketPath, fetchBucketTiles, nextBucketColor, tileColor, tileCounts, UNSORTED_EMOJI } from "@/lib/buckets";
import { useRouter } from "@/lib/router";
import { createClient } from "@/lib/supabase/client";
import p from "./Profile.module.css";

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
 * Lists on a profile (profile tabs pack, Dec 31): as tiles like the Stacks', each with its counts ("5 left · 3 done")
 * and a progress bar. Tapping one opens it; in Select, tapping selects it (Unsorted can't be selected).
 */
export function ListTiles({ tiles, handle, selected, onToggle, browse }: { tiles: BucketTile[]; handle: string; selected?: Set<string>; onToggle?: (id: string) => void; browse?: Omit<ListSequence, "tiles" | "handle"> }) {
  const router = useRouter();
  return (
    <div className={p.tileGrid}>
      {tiles.map((t) => {
        const total = t.left_count + t.done_count;
        const color = tileColor(t);
        const canPick = !!onToggle && !!t.id;
        return (
          <Tile
            key={t.id ?? "unsorted"}
            id={t.id ?? undefined}
            emoji={t.unsorted ? UNSORTED_EMOJI : t.emoji}
            color={color}
            title={t.name}
            lines={[]}
            count=""
            plMeta={tileCounts(t.left_count, t.done_count)}
            plBar={total ? t.done_count / total : 0}
            selected={selected && t.id ? selected.has(t.id) : undefined}
            dim={!!onToggle && !t.id}
            onOpen={() => (canPick ? onToggle!(t.id!) : onToggle ? undefined : browse ? openListInReader(router, t, { ...browse, handle, tiles }) : router.push(bucketPath(handle, t.slug)))}
          />
        );
      })}
    </div>
  );
}

/** The new list screen (Create on the Lists tab, and the first-time Create a list). */
export function NewListSheet({ handle, tiles, returnTo, onClosed, onCreated }: { handle: string; tiles: BucketTile[]; returnTo?: React.RefObject<HTMLElement | null>; onClosed: () => void; onCreated: () => void }) {
  return (
    <BackOverlay name="bucketNew" onClosed={onClosed} returnTo={returnTo}>
      {(close) => <BucketEditor handle={handle} color={nextBucketColor(tiles)} close={close} onCreated={onCreated} />}
    </BackOverlay>
  );
}
