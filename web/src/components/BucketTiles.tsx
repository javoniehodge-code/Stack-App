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
          <Tile tile={t} handle={handle} home />
        </div>
      ))}
      <div role="listitem" className={b.homeCell}>
        <NewBucketTile onClick={onNew} buttonRef={newRef} />
      </div>
    </div>
  );
}

function Tile({ tile, handle, home }: { tile: BucketTile; handle: string; home?: boolean }) {
  if (home) return <HomeTile tile={tile} handle={handle} />;
  const counts = `${tile.left_count} left · ${tile.done_count} done`;
  return (
    <Link
      href={bucketPath(handle, tile.slug)}
      className={b.tile}
      style={{ background: tileColor(tile) }}
      aria-label={`${tile.name}: ${tile.left_count} left, ${tile.done_count} done`}
      data-unsorted={tile.unsorted || undefined}
    >
      <span className={b.tileEmoji} aria-hidden>
        {tile.unsorted ? UNSORTED_EMOJI : tile.emoji}
      </span>
      <span className={b.tileText} aria-hidden>
        <span className={b.tileName}>{tile.name}</span>
        <span className={b.tileCounts}>{counts}</span>
      </span>
    </Link>
  );
}

/**
 * Home's tile (owner Dec 14): the emoji in a small white square, the name, "N left" and a green progress bar of what's
 * done in that bucket.
 */
function HomeTile({ tile, handle }: { tile: BucketTile; handle: string }) {
  const all = tile.left_count + tile.done_count;
  const pct = all > 0 ? (tile.done_count / all) * 100 : 0;
  return (
    <Link
      href={bucketPath(handle, tile.slug)}
      className={`${b.tile} ${b.homeTile}`}
      style={{ background: tileColor(tile) }}
      aria-label={`${tile.name}: ${tile.left_count} left, ${tile.done_count} done`}
      data-unsorted={tile.unsorted || undefined}
    >
      <span className={b.homeEmoji} aria-hidden>
        {tile.unsorted ? UNSORTED_EMOJI : tile.emoji}
      </span>
      <span className={b.tileText} aria-hidden>
        <span className={b.homeName}>{tile.name}</span>
        <span className={b.homeCounts}>{tile.left_count} left</span>
        <span className={b.homeBar}>
          <span className={b.homeFill} style={{ width: `${pct}%` }} />
        </span>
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
