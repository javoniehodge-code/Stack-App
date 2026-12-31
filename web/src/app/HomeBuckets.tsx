"use client";

import { openListInReader } from "@/lib/reader";
import { useRouter } from "@/lib/router";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { type BucketTile, bucketPath, fetchBucketTiles, tileColor, tileCounts, UNSORTED_EMOJI } from "@/lib/buckets";
import { createClient } from "@/lib/supabase/client";
import h from "./HomeBuckets.module.css";
import { ThemeEmoji } from "@/components/ThemeEmoji";

/**
 * Your buckets for Home: the tiles from the server first, then read again whenever Home opens (Back from a bucket
 * page included), so the counts are the latest.
 *
 * Scoped to the account signed in now: the server's tiles count only when they were read for this viewer
 * (`initialOwner`); switching accounts clears the last account's tiles at once; and an answer for an earlier account,
 * or an older request, is dropped (a failed one keeps what this account has).
 */
export function useHomeBuckets(viewerId: string | null, initial: BucketTile[], initialOwner: string | null) {
  const fromServer = initialOwner !== null && initialOwner === viewerId ? initial : [];
  const [state, setState] = useState({ owner: viewerId, tiles: fromServer, initial });
  // Another account (or signed out): nothing of the last one, only what the server read for this one.
  if (state.owner !== viewerId) setState({ owner: viewerId, tiles: fromServer, initial });
  // Newer server data for this account (the refresh after signing in, or after an edit).
  else if (state.initial !== initial) setState({ owner: viewerId, tiles: initialOwner === viewerId ? initial : state.tiles, initial });
  const tiles = state.owner === viewerId ? state.tiles : fromServer;

  // Which account and which request an answer is for.
  const current = useRef(viewerId);
  const request = useRef(0);
  useLayoutEffect(() => {
    current.current = viewerId;
    request.current++;
  }, [viewerId]);
  const reload = useCallback(async () => {
    if (!viewerId) return;
    const n = ++request.current;
    try {
      const fresh = await fetchBucketTiles(createClient(), viewerId, true);
      if (n !== request.current || current.current !== viewerId) return;
      setState((s) => (s.owner === viewerId ? { ...s, tiles: fresh } : s));
    } catch {
      // Keeps what this account has.
    }
  }, [viewerId]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the latest counts once Home is on screen
    void reload();
  }, [reload]);
  return { tiles };
}

/**
 * Plain look (pack 01; Javonie, Dec 15): your buckets as one row of cards above the feed (emoji square, name,
 * "4 left · 6 done", a bar in the bucket's colour), scrolling sideways. Home shows it only once you have a bucket.
 */
export function PlainBucketRow({ tiles, handle, ownerId }: { tiles: BucketTile[]; handle: string; ownerId: string }) {
  const router = useRouter();
  // A plain click opens the list with the row beside it, to move between them (Dec 31); a new tab is a plain link.
  const open = (e: React.MouseEvent, t: BucketTile) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    openListInReader(router, t, { ownerId, handle, tiles, keep: () => true, heading: "Your lists", origin: "/" });
  };
  return (
    <div className={h.plRow} role="list" aria-label="Your lists">
      {tiles.map((t) => {
        const total = t.left_count + t.done_count;
        const counts = tileCounts(t.left_count, t.done_count);
        const color = tileColor(t);
        return (
          <Link
            key={t.id ?? "unsorted"}
            role="listitem"
            href={bucketPath(handle, t.slug)}
            onClick={(e) => open(e, t)}
            className={h.plCard}
            style={{ "--tile": color } as React.CSSProperties}
            aria-label={`${t.name}: ${t.left_count} left, ${t.done_count} done`}
          >
            <span className={h.plCardEmoji} aria-hidden>
              <ThemeEmoji e={t.unsorted ? UNSORTED_EMOJI : t.emoji} />
            </span>
            <span className={h.plCardName} aria-hidden>
              {t.name}
            </span>
            <span className={h.plCardCounts} aria-hidden>
              {counts}
            </span>
            <span className={h.plCardBar} aria-hidden>
              <span style={{ width: `${total ? (t.done_count / total) * 100 : 0}%` }} />
            </span>
          </Link>
        );
      })}
    </div>
  );
}
