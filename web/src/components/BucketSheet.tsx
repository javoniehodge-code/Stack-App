"use client";

import { useEffect, useRef, useState } from "react";
import { MAX_BUCKET_NAME } from "@/lib/buckets";
import { oneLine, suggestColor, suggestEmoji } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";
import sheet from "./Sheet.module.css";
import s from "./BucketSheet.module.css";
import { ThemeEmoji } from "@/components/ThemeEmoji";

/** How long a save or a new list waits before the sheet says the connection seems slow. */
export const SLOW_MS = 4000;

export type SheetBucket = { id: string; name: string; emoji: string; color: string; left: number; done: number };

/** "4 left · 3 done", "2 left", "All 5 done", or "Empty" (pack 24). */
export function bucketCounts(b: { left: number; done: number }) {
  if (b.left && b.done) return `${b.left} left · ${b.done} done`;
  if (b.left) return `${b.left} left`;
  if (b.done) return `All ${b.done} done`;
  return "Empty";
}

/**
 * Save to a bucket (pack 24–28, plan PR 18c), in both looks: your buckets, last used first, each with a round check;
 * ＋ New list at the bottom (a name, then Enter, makes a bucket and taps it). What a tap does is the caller's
 * (`onTap`): the first save of a pick adds it and closes; a saved pick's sheet adds it to or takes it out of the bucket
 * tapped (one bucket per pick: adding moves it there) and stays open with Done; "Save all N picks" adds them all and closes; an open
 * bucket's Move moves the item. The switch (first save only) keeps the bucket tapped as this Stack's save target.
 */
export default function BucketSheet({
  title,
  subtitle,
  buckets,
  lastId,
  checked,
  done,
  keepSwitch,
  close,
  onCreated,
  onTap,
  order,
  save,
}: {
  title: string;
  subtitle: string;
  buckets: SheetBucket[];
  lastId: string | null;
  /** The buckets ticked (every bucket a saved pick is in). */
  checked: string[];
  /** Show Done (a saved pick's sheet). */
  done: boolean;
  /** Show "Use it for the rest of this Stack" (a first save). */
  keepSwitch: boolean;
  close: (then?: () => void) => void;
  onCreated: (bk: SheetBucket) => void;
  /** Returns an error message to show, or null. Not used with `save` (ticks are kept in the sheet until Save). */
  onTap?: (bk: SheetBucket, keep: boolean) => Promise<string | null>;
  /** Bucket ids, most recently used first (the Stack page, stack-page pack § 3); the rest follow as given. No "Last
   *  used" label then. */
  order?: string[];
  /** Tick one, then save (stack-page pack § 3, 03; one bucket per pick, Javonie Dec 16): a tap ticks that bucket (or
   *  unticks it), ＋ New list ticks the new one, and the button is off until one is ticked. Returns an error message,
   *  or null. */
  save?: { label: (n: number) => string; onSave: (ids: string[]) => Promise<string | null> };
}) {
  const [keep, setKeep] = useState(false);
  const [naming, setNaming] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // A save or a new list that hasn't answered after a few seconds says so (a phone on a weak signal can hold a request
  // for half a minute; Javonie, Dec 22): the button only faded, and it looked like nothing happened.
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (busy !== "save" && busy !== "new") return;
    const t = setTimeout(() => setSlow(true), SLOW_MS);
    return () => {
      clearTimeout(t);
      setSlow(false);
    };
  }, [busy]);
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);
  const [ticked, setTicked] = useState<string[]>(() => (save ? checked : []));
  const rank = (id: string) => {
    const i = order?.indexOf(id) ?? -1;
    return i < 0 ? Infinity : i;
  };
  const ordered = order
    ? buckets.map((b, i) => ({ b, i })).sort((x, y) => rank(x.b.id) - rank(y.b.id) || x.i - y.i).map((x) => x.b)
    : lastId && buckets.some((b) => b.id === lastId)
      ? [buckets.find((b) => b.id === lastId)!, ...buckets.filter((b) => b.id !== lastId)]
      : buckets;
  const showLast = !order;

  async function tap(bk: SheetBucket) {
    if (busy) return;
    if (save) {
      setTicked((xs) => (xs.includes(bk.id) ? [] : [bk.id]));
      return;
    }
    if (!onTap) return;
    setBusy(bk.id);
    setError(null);
    const err = await onTap(bk, keep);
    if (!open.current) return;
    setBusy(null);
    if (err) setError(err);
  }

  async function create() {
    const name = (naming ?? "").trim();
    if (!name || busy) return;
    setBusy("new");
    setError(null);
    const { data, error } = await createClient().rpc("create_bucket", { p_name: name, p_emoji: suggestEmoji(name), p_color: suggestColor(name), p_visibility: "private" });
    const made = !error && data ? ({ ...(data as Omit<SheetBucket, "left" | "done">), left: 0, done: 0 } as SheetBucket) : null;
    if (made) onCreated(made);
    if (!open.current) return;
    setBusy(null);
    if (!made) return setError("Couldn't create the list. Try again.");
    setNaming(null);
    if (save) setTicked([made.id]);
    else await tap(made);
  }

  async function saveTicked() {
    if (!save || busy || !ticked.length) return;
    setBusy("save");
    setError(null);
    const err = await save.onSave(ordered.filter((b) => ticked.includes(b.id)).map((b) => b.id));
    if (!open.current) return;
    setBusy(null);
    if (err) setError(err);
  }

  return (
    <div className={sheet.scrim} onClick={() => close()}>
      <div className={s.sheet} onClick={(ev) => ev.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="bucket-sheet-title">
        <div className={s.grabber} />
        <h2 id="bucket-sheet-title" className={s.title}>
          {title}
        </h2>
        <div className={s.subtitle}>{subtitle}</div>
        <ul className={s.list}>
          {ordered.map((bk) => {
            const on = (save ? ticked : checked).includes(bk.id);
            return (
              <li key={bk.id}>
                <button
                  type="button"
                  className={s.row}
                  role="checkbox"
                  aria-checked={on}
                  data-busy={busy === bk.id || undefined}
                  disabled={!!busy}
                  onClick={() => void tap(bk)}
                >
                  <span className={s.tile} style={{ background: bk.color }} aria-hidden>
                    <ThemeEmoji e={bk.emoji} />
                  </span>
                  <span className={s.text}>
                    <span className={s.name}>
                      {bk.name}
                      {showLast && bk.id === lastId && <span className={s.last}>Last used</span>}
                    </span>
                    <span className={s.counts}>{bucketCounts(bk)}</span>
                  </span>
                  <span className={s.check} data-on={on || undefined} style={on ? { background: bk.color, borderColor: bk.color } : undefined} aria-hidden>
                    {on && (
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M5 12.5l4.5 4.5L19 7.5" />
                      </svg>
                    )}
                  </span>
                </button>
              </li>
            );
          })}
          <li>
            {naming === null ? (
              <button type="button" className={`${s.row} ${s.newRow}`} disabled={!!busy} onClick={() => setNaming("")}>
                <span className={s.newTile} aria-hidden>
                  ＋
                </span>
                <span className={s.newLabel}>New list</span>
              </button>
            ) : (
              <div className={`${s.row} ${s.newRow}`}>
                <span className={s.newTile} aria-hidden>
                  {(naming ?? "").trim() ? suggestEmoji(naming!.trim()) : "＋"}
                </span>
                <input
                  className={s.newInput}
                  autoFocus
                  value={naming}
                  maxLength={MAX_BUCKET_NAME}
                  placeholder="Name your list"
                  aria-label="New list name"
                  enterKeyHint="done"
                  disabled={busy === "new"}
                  onChange={(ev) => setNaming(oneLine(ev.target.value))}
                  onKeyDown={(ev) => {
                    if (ev.key === "Enter") {
                      ev.preventDefault();
                      void create();
                    }
                    if (ev.key === "Escape") {
                      ev.stopPropagation();
                      setNaming(null);
                    }
                  }}
                />
                {(naming ?? "").trim() && (
                  <button type="button" className={s.newAdd} disabled={!!busy} data-busy={busy === "new" || undefined} onClick={() => void create()}>
                    {busy === "new" ? "Adding…" : "Add"}
                  </button>
                )}
              </div>
            )}
          </li>
        </ul>
        {slow && !error && (
          <div className={s.slow} role="status">
            Still {busy === "new" ? "making your list" : "saving"}. Your connection seems slow.
          </div>
        )}
        {error && (
          <div className={s.error} role="alert">
            {error}
          </div>
        )}
        {keepSwitch && (
          <label className={s.keep}>
            <span className={s.keepText}>
              <span className={s.keepTitle}>Use it for the rest of this Stack</span>
              <span className={s.keepHint}>Your next saves here go straight to the list you pick.</span>
            </span>
            <button type="button" role="switch" aria-checked={keep} aria-label="Use it for the rest of this Stack" className={s.switch} onClick={() => setKeep((k) => !k)}>
              <span className={s.knob} />
            </button>
          </label>
        )}
        {save ? (
          <button type="button" className={s.done} disabled={!ticked.length || !!busy} data-busy={busy === "save" || undefined} onClick={() => void saveTicked()}>
            {busy === "save" ? "Saving…" : save.label(ticked.length)}
          </button>
        ) : (
          done && (
            <button type="button" className={s.done} onClick={() => close()}>
              Done
            </button>
          )
        )}
      </div>
    </div>
  );
}

/** "Saving to {bucket} · N" with Stop, above the Stack page's bar while a save target is on (pack 28). */
export function SavingPill({ bucket, count, onStop }: { bucket: { emoji: string; color: string; name: string }; count: number; onStop: () => void }) {
  return (
    <div className={s.pill} role="status">
      <span className={s.pillIcon} style={{ background: bucket.color }} aria-hidden>
        <ThemeEmoji e={bucket.emoji} />
      </span>
      <span className={s.pillText}>
        Saving to {bucket.name} · {count}
      </span>
      <button type="button" className={s.pillStop} onClick={onStop}>
        Stop
      </button>
    </div>
  );
}
