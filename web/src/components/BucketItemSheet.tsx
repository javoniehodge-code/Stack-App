"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import type { BucketItem } from "@/lib/buckets";
import { MAX_SUBHEADING } from "@/lib/format";
import { countedLength, MAX_TYPED_LINK } from "@/lib/linkEdits";
import { usePullToClose } from "@/lib/usePullToClose";
import sheet from "./Sheet.module.css";
import bs from "./BucketSheet.module.css";
import s from "./BucketItemSheet.module.css";

export const MAX_ITEM_HEADING = 200;
/** A note's limit, the same as a pick's subheading (owner, Dec 27); typed or pasted web addresses don't count. */
export const MAX_ITEM_NOTE = MAX_SUBHEADING;
/** What the box takes in all: the limit plus 3 addresses (the database's hard cap, 20270113000000). */
export const MAX_ITEM_NOTE_BOX = MAX_ITEM_NOTE + 3 * MAX_TYPED_LINK;

/**
 * An item in a bucket, opened by tapping its row (bucket tools § 2, picture 02), in both looks: its heading and note;
 * where it came from (the Stack's tile, "From", its title and Open; a Stack that lost the pick or went away says so;
 * a typed item has none); and, for the owner, Mark done, Edit (heading and note in place; your copy only), Move and
 * Delete. A visitor gets the From card only. Pull down or tap the dim to close.
 */
export default function BucketItemSheet({
  item,
  mine,
  theme,
  close,
  onDone,
  onSave,
  onMove,
  onDelete,
}: {
  item: BucketItem;
  mine: boolean;
  /** The source Stack's tile, when the viewer can see it. */
  theme: { emoji: string; color: string } | null;
  close: (then?: () => void) => void;
  onDone: () => void;
  /** Returns an error message to show, or null. */
  onSave: (heading: string, note: string) => Promise<string | null>;
  onMove: () => void;
  onDelete: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  usePullToClose(box, true, () => close());
  const [editing, setEditing] = useState(false);
  const [heading, setHeading] = useState(item.heading);
  const [note, setNote] = useState(item.note ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isDone = !!item.done_at;
  const isNote = item.kind === "note";
  const title = item.stack_title ?? "this Stack";

  async function save() {
    const h = heading.trim();
    if (!h || busy) return;
    if (countedLength(note) > MAX_ITEM_NOTE) return setError(`A note can be up to ${MAX_ITEM_NOTE} characters (links don't count).`);
    setBusy(true);
    setError(null);
    const err = await onSave(h, note.trim());
    setBusy(false);
    if (err) return setError(err);
    setEditing(false);
    // Save is gone with the fields: keep focus in the sheet, so Escape and Tab still work.
    requestAnimationFrame(() => box.current?.focus({ preventScroll: true }));
  }

  return (
    <div className={sheet.scrim} onClick={() => close()}>
      <div ref={box} tabIndex={-1} className={bs.sheet} style={{ outline: "none" }} onClick={(ev) => ev.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="bucket-item-title" data-bucket-item-sheet="">
        <div className={bs.grabber} />
        {editing ? (
          <div className={s.edit}>
            <input
              id="bucket-item-title"
              className={s.headingInput}
              value={heading}
              maxLength={MAX_ITEM_HEADING}
              aria-label="Heading"
              autoFocus
              enterKeyHint="next"
              onChange={(ev) => setHeading(ev.target.value.replace(/\n/g, " "))}
            />
            <textarea className={s.noteInput} value={note} maxLength={MAX_ITEM_NOTE_BOX} rows={3} placeholder="Add a note" aria-label="Note" onChange={(ev) => setNote(ev.target.value)} />
            {!isNote && <p className={s.editHint}>Changes your list only, not the Stack.</p>}
          </div>
        ) : (
          <>
            <h2 id="bucket-item-title" className={s.heading} data-done={isDone || undefined}>
              {item.heading}
            </h2>
            {item.note && <p className={s.note}>{item.note}</p>}
          </>
        )}
        {!isNote && !editing && (
          <div className={s.from} data-state={item.state}>
            <span className={s.fromTile} style={theme ? { background: theme.color } : undefined} aria-hidden>
              {theme?.emoji ?? "📚"}
            </span>
            <span className={s.fromText}>
              <span className={s.fromLabel}>From</span>
              <span className={s.fromTitle}>
                {item.state === "unavailable" ? "This Stack isn't available any more" : item.state === "removed" ? `No longer in ${title}` : title}
              </span>
            </span>
            {item.state !== "unavailable" && item.stack_path && (
              <Link href={item.stack_path} className={s.open}>
                Open
              </Link>
            )}
          </div>
        )}
        {error && (
          <div className={bs.error} role="alert">
            {error}
          </div>
        )}
        {mine && editing && (
          <div className={s.editActions}>
            <button
              type="button"
              className={s.cancel}
              disabled={busy}
              onClick={() => {
                setEditing(false);
                setHeading(item.heading);
                setNote(item.note ?? "");
                setError(null);
                requestAnimationFrame(() => box.current?.focus({ preventScroll: true }));
              }}
            >
              Cancel
            </button>
            <button type="button" className={s.save} disabled={busy || !heading.trim()} onClick={() => void save()}>
              Save
            </button>
          </div>
        )}
        {mine && !editing && (
          <div className={s.actions}>
            <button type="button" className={s.action} data-kind="done" data-on={isDone || undefined} onClick={onDone}>
              <span className={s.circle}>
                {isDone ? (
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <path d="M4 12a8 8 0 1 0 2.4-5.7" />
                    <path d="M4 4v4.5h4.5" />
                  </svg>
                ) : (
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <path d="M5 12.5l4.5 4.5L19 7.5" />
                  </svg>
                )}
              </span>
              {isDone ? "Not done" : "Mark done"}
            </button>
            <button type="button" className={s.action} onClick={() => setEditing(true)}>
              <span className={s.circle}>
                <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M4 20l1-4.5L15.5 5a2.1 2.1 0 013 3L8 18.5 4 20z" />
                </svg>
              </span>
              Edit
            </button>
            <button type="button" className={s.action} onClick={onMove}>
              <span className={s.circle}>
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M6 8h12M14 4l4 4-4 4" />
                  <path d="M18 16H6M10 12l-4 4 4 4" />
                </svg>
              </span>
              Move
            </button>
            <button type="button" className={s.action} data-kind="delete" onClick={onDelete}>
              <span className={s.circle}>
                <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M4 7h16M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13" />
                </svg>
              </span>
              Delete
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
