"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useToast } from "@/components/AppProviders";
import sheet from "@/components/Sheet.module.css";
import {
  type BucketItem,
  type BucketVisibility,
  BUCKET_EMOJIS,
  BUCKET_VISIBILITY,
  bucketPath,
  MAX_BUCKET_NAME,
  sortItems,
} from "@/lib/buckets";
import { oneLine, suggestEmoji, THEME_COLORS } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";
import b from "./Buckets.module.css";

const COLOR_NAMES = ["Yellow", "Orange", "Blue", "Green", "Pink", "Lime"];

type Editing = { id: string; name: string; emoji: string; color: string | null; visibility: BucketVisibility; slug: string };

/**
 * New bucket / Edit bucket (handoff § 6, screenshots 06, 08): the name in a pill in the bucket's colour with its emoji,
 * 16 emoji, 6 colours, and who can see it (Private by default). Editing adds the items (↑ ↓ within To do or Done, ✕),
 * the link when it isn't Private, and Delete bucket (tap twice). Nothing is saved until Create bucket or Save; Back or
 * the backdrop discards it. Mount inside a BackOverlay and pass its `close`.
 */
export default function BucketEditor({
  bucket,
  items = [],
  handle,
  color: newColor,
  close,
  onCreated,
}: {
  /** The bucket being edited; none for a new one. */
  bucket?: Editing;
  items?: BucketItem[];
  handle: string;
  /** A new bucket's colour (the next in turn). */
  color?: string;
  close: (then?: () => void) => void;
  onCreated?: () => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const [name, setName] = useState(bucket?.name ?? "");
  const [emoji, setEmoji] = useState<string | null>(bucket?.emoji ?? null);
  const [color, setColor] = useState(bucket?.color ?? newColor ?? THEME_COLORS[0]);
  const [visibility, setVisibility] = useState<BucketVisibility>(bucket?.visibility ?? "private");
  // Items: To do and Done, each in its own order; removed ones are left out when saving.
  const sorted = sortItems(items);
  const [todo, setTodo] = useState(() => sorted.filter((i) => !i.done_at));
  const [done, setDone] = useState(() => sorted.filter((i) => i.done_at));
  const [removed, setRemoved] = useState<string[]>([]);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const trimmed = name.trim();
  // A new bucket with no emoji chosen gets the one its name suggests (✨ when nothing matches).
  const shownEmoji = emoji ?? suggestEmoji(trimmed);
  const editing = !!bucket;

  const move = (group: "todo" | "done", id: string, dir: -1 | 1) => {
    const set = group === "todo" ? setTodo : setDone;
    set((xs) => {
      const i = xs.findIndex((x) => x.id === id), j = i + dir;
      if (i < 0 || j < 0 || j >= xs.length) return xs;
      const next = [...xs];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  };
  const drop = (id: string) => {
    setTodo((xs) => xs.filter((x) => x.id !== id));
    setDone((xs) => xs.filter((x) => x.id !== id));
    setRemoved((r) => [...r, id]);
  };

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!trimmed || busy) return;
    setBusy(true);
    setError(null);
    const sb = createClient();
    if (!bucket) {
      const { error } = await sb.rpc("create_bucket", { p_name: trimmed, p_emoji: shownEmoji, p_color: color, p_visibility: visibility });
      setBusy(false);
      if (error) return setError("Couldn't create the bucket. Try again.");
      close(() => {
        toast("Bucket created");
        onCreated?.();
      });
      return;
    }
    // Removals first, then the order of what's left, then the bucket itself; each is its own change.
    if (removed.length) {
      const { error } = await sb.rpc("remove_bucket_items", { p_items: removed });
      if (error) return fail();
    }
    const order = [...todo, ...done].map((i) => i.id);
    const was = sorted.filter((i) => !removed.includes(i.id)).map((i) => i.id);
    if (order.join() !== was.join()) {
      const { error } = await sb.rpc("set_bucket_order", { p_bucket: bucket.id, p_items: order });
      if (error) return fail();
    }
    if (trimmed !== bucket.name || shownEmoji !== bucket.emoji || color !== bucket.color || visibility !== bucket.visibility) {
      const { error } = await sb.rpc("update_bucket", { p_id: bucket.id, p_name: trimmed, p_emoji: shownEmoji, p_color: color, p_visibility: visibility });
      if (error) return fail();
    }
    setBusy(false);
    close(() => {
      toast("Saved");
      router.refresh();
    });
  }
  function fail() {
    setBusy(false);
    setError("Couldn't save everything. Try again.");
    router.refresh();
  }

  async function remove() {
    if (!bucket || busy) return;
    if (!confirmDelete) return setConfirmDelete(true);
    setBusy(true);
    const { error } = await createClient().rpc("delete_bucket", { p_id: bucket.id });
    setBusy(false);
    if (error) return setError("Couldn't delete the bucket. Try again.");
    close(() => {
      toast("Bucket deleted. Its picks moved to Unsorted.");
      router.replace("/profile?tab=buckets");
    });
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(window.location.origin + bucketPath(handle, bucket!.slug));
      toast("Link copied");
    } catch {
      toast("Couldn't copy the link");
    }
  }

  const itemRows = (group: "todo" | "done", list: BucketItem[]) =>
    list.map((item, i) => (
      <li key={item.id} className={b.editRow}>
        <span className={b.editText}>
          <span className={b.editHead}>{item.heading}</span>
          {item.stack_title && <span className={b.editSub}>{item.stack_title}</span>}
        </span>
        <button type="button" className={b.editBtn} disabled={i === 0} aria-label={`Move ${item.heading} up`} onClick={() => move(group, item.id, -1)}>
          <Chevron up />
        </button>
        <button type="button" className={b.editBtn} disabled={i === list.length - 1} aria-label={`Move ${item.heading} down`} onClick={() => move(group, item.id, 1)}>
          <Chevron />
        </button>
        <button type="button" className={b.editRemove} aria-label={`Remove ${item.heading}`} onClick={() => drop(item.id)}>
          ✕
        </button>
      </li>
    ));

  return (
    <div className={sheet.scrim} onClick={() => close()}>
      <form className={`${sheet.sheet} ${b.sheet}`} onClick={(e) => e.stopPropagation()} onSubmit={save} role="dialog" aria-modal="true" aria-labelledby="bucket-sheet-title">
        <div className={sheet.grabber} />
        <h2 id="bucket-sheet-title" className={b.sheetTitle}>
          {editing ? "Edit bucket" : "New bucket"}
        </h2>
        <label className={b.namePill} style={{ background: color }}>
          <span className={b.nameEmoji} aria-hidden>
            {shownEmoji}
          </span>
          <input
            className={b.nameInput}
            value={name}
            maxLength={MAX_BUCKET_NAME}
            placeholder="Name your bucket"
            aria-label="Bucket name"
            onChange={(e) => setName(oneLine(e.target.value))}
          />
        </label>

        <div className={b.sheetLabel} id="bucket-emoji">
          Emoji
        </div>
        <div className={b.emojiGrid} role="group" aria-labelledby="bucket-emoji">
          {BUCKET_EMOJIS.map((x) => (
            <button key={x} type="button" className={b.emojiBtn} aria-pressed={x === emoji} aria-label={x} onClick={() => setEmoji(x)} style={x === emoji ? { background: color } : undefined}>
              {x}
            </button>
          ))}
        </div>

        <div className={b.sheetLabel} id="bucket-color">
          Color
        </div>
        <div className={b.colors} role="group" aria-labelledby="bucket-color">
          {THEME_COLORS.map((c, i) => (
            <button key={c} type="button" className={b.swatch} style={{ background: c }} aria-pressed={c === color} aria-label={COLOR_NAMES[i]} onClick={() => setColor(c)} />
          ))}
        </div>

        <div className={b.sheetLabel} id="bucket-who">
          Who can see this bucket?
        </div>
        <div className={b.whoList} role="radiogroup" aria-labelledby="bucket-who">
          {(["public", "unlisted", "private"] as const).map((v) => {
            const o = BUCKET_VISIBILITY[v];
            return (
              <button key={v} type="button" role="radio" aria-checked={visibility === v} className={b.who} onClick={() => setVisibility(v)}>
                <span className={b.whoIcon} aria-hidden>
                  {o.icon}
                </span>
                <span className={b.whoText}>
                  <span className={b.whoLabel}>{o.label}</span>
                  <span className={b.whoHint}>{o.hint}</span>
                </span>
                <span className={b.radio} aria-hidden />
              </button>
            );
          })}
        </div>

        {editing && (
          <>
            <div className={b.sheetLabel}>Items · {todo.length + done.length}</div>
            {todo.length + done.length > 0 ? (
              <div className={b.editCard}>
                {todo.length > 0 && <ul className={b.editList}>{itemRows("todo", todo)}</ul>}
                {done.length > 0 && (
                  <>
                    <div className={b.editDivider} data-first={todo.length === 0 || undefined}>
                      Done
                    </div>
                    <ul className={b.editList}>{itemRows("done", done)}</ul>
                  </>
                )}
              </div>
            ) : (
              <div className={b.editEmpty}>Nothing in this bucket.</div>
            )}
            {removed.length > 0 && (
              <div className={b.removedNote} role="status">
                {removed.length} removed · saved when you tap Save
              </div>
            )}
            {visibility !== "private" && (
              <div className={b.sheetLink}>
                <span className={b.sheetLinkText}>{bucketPath(handle, bucket.slug)}</span>
                <button type="button" className={b.sheetCopy} onClick={copy}>
                  Copy link
                </button>
              </div>
            )}
          </>
        )}

        {error && (
          <div className={sheet.error} role="alert">
            {error}
          </div>
        )}
        <button type="submit" className={b.primary} disabled={!trimmed || busy}>
          {busy ? (editing ? "Saving…" : "Creating…") : editing ? "Save" : "Create bucket"}
        </button>
        {editing && (
          <button type="button" className={b.deleteBtn} onClick={remove} disabled={busy}>
            {confirmDelete ? "Tap again to delete" : "Delete bucket"}
          </button>
        )}
      </form>
    </div>
  );
}

function Chevron({ up }: { up?: boolean }) {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={up ? "M6 15l6-6 6 6" : "M6 9l6 6 6-6"} />
    </svg>
  );
}
