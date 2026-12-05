"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useToast } from "@/components/AppProviders";
import BackOverlay from "@/components/BackOverlay";
import BucketEditor from "@/components/BucketEditor";
import { BucketRow } from "@/components/BucketTiles";
import { type BucketTile, fetchBucketTiles, nextBucketColor, tileColor, UNSORTED_EMOJI } from "@/lib/buckets";
import { shortDate, suggestEmoji } from "@/lib/format";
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
 * either your tiles in one sideways row (New bucket last; a dashed how-to box when there are no buckets and nothing
 * is done) or, with `done`, your done history by month.
 */
export default function HomeBuckets({
  tiles,
  totals,
  handle,
  done,
  reload,
}: {
  tiles: BucketTile[];
  totals: { left: number; done: number; all: number };
  handle: string;
  done: boolean;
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
      {done ? (
        <DoneHistory tiles={tiles} reload={reload} />
      ) : tiles.length === 0 && totals.done === 0 ? (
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

type DoneItem = {
  id: string;
  done_at: string;
  bucket_id: string | null;
  copy: { heading?: string; stack_title?: string | null };
  stack: { theme_emoji: string | null; title: string } | null;
};

/** The done history (screen 03): done items newest first, by month; untick to move one back, ✕ to remove it. */
function DoneHistory({ tiles, reload }: { tiles: BucketTile[]; reload: () => Promise<void> }) {
  const toast = useToast();
  const [items, setItems] = useState<DoneItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    const { data, error } = await createClient()
      .from("bucket_items")
      .select("id,done_at,bucket_id,copy,stack:stacks(theme_emoji,title)")
      .not("done_at", "is", null)
      .order("done_at", { ascending: false })
      .limit(500);
    if (error) return setFailed(true);
    setFailed(false);
    setItems((data ?? []) as unknown as DoneItem[]);
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reads once the done history opens
    void load();
  }, [load]);

  async function undo(item: DoneItem) {
    const { error } = await createClient().rpc("set_bucket_item_done", { p_item: item.id, p_done: false });
    if (error) return toast("Couldn't save that. Try again.");
    setItems((xs) => (xs ?? []).filter((x) => x.id !== item.id));
    void reload();
  }
  async function remove(item: DoneItem) {
    const { error } = await createClient().rpc("remove_bucket_items", { p_items: [item.id] });
    if (error) return toast("Couldn't remove it. Try again.");
    setItems((xs) => (xs ?? []).filter((x) => x.id !== item.id));
    toast("Removed from your bucket list");
    void reload();
  }

  if (failed && !items)
    return (
      <div className={h.note} role="alert">
        Couldn&apos;t load what you&apos;ve done.{" "}
        <button type="button" className={h.retry} onClick={() => load()}>
          Try again
        </button>
      </div>
    );
  if (!items) return <div className={h.note} aria-busy="true" />;
  if (items.length === 0) return <div className={h.note}>Nothing done yet.</div>;

  // By month, in the same calendar as the dates shown.
  const month = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
  const groups: { month: string; items: DoneItem[] }[] = [];
  for (const it of items) {
    const m = month(it.done_at);
    if (groups.at(-1)?.month !== m) groups.push({ month: m, items: [] });
    groups.at(-1)!.items.push(it);
  }
  const bucketOf = (it: DoneItem) => tiles.find((t) => (it.bucket_id ? t.id === it.bucket_id : t.unsorted));

  return (
    <div className={h.doneCard}>
      {groups.map((g) => (
        <section key={g.month} aria-label={g.month}>
          <div className={h.month}>
            <span className={h.monthPill}>{g.month}</span>
            <span className={h.monthCount}>{g.items.length} done</span>
          </div>
          <ul className={h.doneList}>
            {g.items.map((it) => {
              const bk = bucketOf(it);
              const stackTitle = it.stack?.title ?? it.copy.stack_title ?? "";
              const emoji = it.stack?.theme_emoji ?? suggestEmoji(stackTitle);
              const where = [bk ? `${bk.unsorted ? UNSORTED_EMOJI : bk.emoji} ${bk.name}` : null, stackTitle || null].filter(Boolean).join(" · ");
              return (
                <li key={it.id} className={h.doneRow}>
                  <button type="button" className={h.tick} aria-pressed="true" aria-label={`Done: ${it.copy.heading ?? ""}`} onClick={() => undo(it)}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                      <path d="M5 12.5l4.5 4.5L19 7.5" />
                    </svg>
                  </button>
                  <span className={h.doneEmoji} style={{ background: bk ? tileColor(bk) : undefined }} aria-hidden>
                    {emoji}
                  </span>
                  <span className={h.doneText}>
                    <span className={h.doneHead}>{it.copy.heading}</span>
                    {where && <span className={h.doneSub}>{where}</span>}
                  </span>
                  <span className={h.date}>{shortDate(it.done_at)}</span>
                  <button type="button" className={h.remove} aria-label={`Remove ${it.copy.heading ?? ""}`} onClick={() => remove(it)}>
                    ✕
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
