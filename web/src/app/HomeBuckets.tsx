"use client";

import { BarIcon } from "@/components/BarIcons";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import BackOverlay from "@/components/BackOverlay";
import BucketEditor from "@/components/BucketEditor";
import Link from "next/link";
import { BucketRow, NewBucketTile } from "@/components/BucketTiles";
import { type BucketTile, bucketPath, fetchBucketTiles, nextBucketColor, tileColor, UNSORTED_EMOJI } from "@/lib/buckets";
import { createClient } from "@/lib/supabase/client";
import h from "./HomeBuckets.module.css";

/**
 * Your buckets for Home: the tiles from the server first, then read again whenever Home opens (Back from a bucket
 * page included), so the counts are the latest. `totals` is every item across them, Unsorted included.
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
  const left = tiles.reduce((n, t) => n + t.left_count, 0);
  const done = tiles.reduce((n, t) => n + t.done_count, 0);
  return { tiles, reload, totals: { left, done, all: left + done } };
}

/**
 * Home's bucket list (handoff § 3, screens 01–03): "✅ Bucket list", "N to do · N done" and the progress bar, then
 * your tiles in one sideways row (New bucket last; with no buckets and nothing done, just the small ＋ New bucket square
 * with how it works beside it, owner Dec 6). No done history on Home (owner, Dec 5: the header's "✅ N done" removed).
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
        // No buckets yet (owner, Dec 6): the small ＋ New bucket square, with how it works beside it.
        <div className={h.empty}>
          <div role="list" aria-label="Your buckets" className={h.emptyCell}>
            <div role="listitem" className={h.emptyCell}>
              <NewBucketTile onClick={() => setCreating(true)} buttonRef={newBtn} />
            </div>
          </div>
          <p className={h.emptyText}>
            Open a Stack and tap{" "}
            <span className={h.inlineIcon} aria-label="Save">
              <BarIcon kind="save" size={15} />
            </span>{" "}
            to choose picks, or press and hold a pick. Check it off when you do it, or remove it.
          </p>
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

/**
 * Plain look (pack 01; Javonie, Dec 15): your buckets as one row of cards above the feed (emoji square, name,
 * "4 left · 6 done", a bar in the bucket's colour), scrolling sideways. Home shows it only once you have a bucket.
 */
export function PlainBucketRow({ tiles, handle }: { tiles: BucketTile[]; handle: string }) {
  return (
    <div className={h.plRow} role="list" aria-label="Your buckets">
      {tiles.map((t) => {
        const total = t.left_count + t.done_count;
        const counts = total === 0 ? "Empty" : t.left_count === 0 ? `All ${total} done` : t.done_count === 0 ? `${t.left_count} left` : `${t.left_count} left · ${t.done_count} done`;
        const color = tileColor(t);
        return (
          <Link
            key={t.id ?? "unsorted"}
            role="listitem"
            href={bucketPath(handle, t.slug)}
            className={h.plCard}
            style={{ "--tile": color } as React.CSSProperties}
            aria-label={`${t.name}: ${t.left_count} left, ${t.done_count} done`}
          >
            <span className={h.plCardEmoji} aria-hidden>
              {t.unsorted ? UNSORTED_EMOJI : t.emoji}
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
