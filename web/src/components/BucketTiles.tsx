"use client";

import Link from "next/link";
import { type BucketTile, bucketPath, tileColor, UNSORTED_EMOJI } from "@/lib/buckets";
import b from "./Buckets.module.css";

/**
 * Buckets as tiles (handoff § 4, screenshot 07): a 3-column grid of square tiles in each bucket's colour, its emoji top
 * left, the name (2 lines at most) and "N left · N done" bottom left. Tapping one opens its page. `onNew` adds the
 * dashed ＋ New bucket tile last (the owner only).
 */
export function BucketGrid({
  tiles,
  handle,
  onNew,
  newRef,
}: {
  tiles: BucketTile[];
  handle: string;
  onNew?: () => void;
  /** The New bucket tile, where focus goes back to when the sheet closes. */
  newRef?: React.Ref<HTMLButtonElement>;
}) {
  return (
    <div className={b.grid}>
      {tiles.map((t) => (
        <Tile key={t.id ?? "unsorted"} tile={t} handle={handle} />
      ))}
      {onNew && <NewBucketTile onClick={onNew} buttonRef={newRef} />}
    </div>
  );
}

/**
 * Home's row of tiles (handoff § 3, screens 01, 02): one row of 112 px tiles that scrolls sideways (snapping, no
 * scrollbar), edge to edge, with ＋ New bucket last. Never wraps.
 */
export function BucketRow({ tiles, handle, onNew, newRef }: { tiles: BucketTile[]; handle: string; onNew: () => void; newRef?: React.Ref<HTMLButtonElement> }) {
  return (
    <div className={b.homeRow} role="list" aria-label="Your buckets">
      {tiles.map((t) => (
        <div key={t.id ?? "unsorted"} role="listitem" className={b.homeCell}>
          <Tile tile={t} handle={handle} />
        </div>
      ))}
      <div role="listitem" className={b.homeCell}>
        <NewBucketTile onClick={onNew} buttonRef={newRef} />
      </div>
    </div>
  );
}

function Tile({ tile, handle }: { tile: BucketTile; handle: string }) {
  const counts = `${tile.left_count} left · ${tile.done_count} done`;
  // Plain look (pack 15): "4 left · 3 done", "2 left" with none done, "All 5 done"; the share done, and a bar.
  const total = tile.left_count + tile.done_count;
  const plCounts = total === 0 ? "Empty" : tile.left_count === 0 ? `All ${total} done` : tile.done_count === 0 ? `${tile.left_count} left` : counts;
  const done = total ? tile.done_count / total : 0;
  const color = tileColor(tile);
  return (
    <Link
      href={bucketPath(handle, tile.slug)}
      className={b.tile}
      style={{ background: color, "--tile": color } as React.CSSProperties}
      aria-label={`${tile.name}: ${tile.left_count} left, ${tile.done_count} done`}
      data-unsorted={tile.unsorted || undefined}
    >
      <span className={b.tileEmoji} aria-hidden>
        {tile.unsorted ? UNSORTED_EMOJI : tile.emoji}
      </span>
      <span className={b.plTileDone} aria-hidden>
        {total > 0 && done === 1 ? "✓" : `${Math.round(done * 100)}%`}
      </span>
      <span className={b.tileText} aria-hidden>
        <span className={b.tileName}>{tile.name}</span>
        <span className={b.tileCounts}>{counts}</span>
        <span className={b.plTileCounts}>{plCounts}</span>
      </span>
      <span className={b.plTileBar} aria-hidden>
        <span style={{ width: `${done * 100}%` }} />
      </span>
    </Link>
  );
}

export function NewBucketTile({ onClick, buttonRef }: { onClick: () => void; buttonRef?: React.Ref<HTMLButtonElement> }) {
  return (
    <button ref={buttonRef} type="button" className={b.newTile} onClick={onClick}>
      <span className={b.newPlus} aria-hidden>
        ＋
      </span>
      New bucket
    </button>
  );
}
