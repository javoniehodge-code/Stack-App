"use client";

import { useEffect, useRef, useState } from "react";
import { countedLength } from "@/lib/linkEdits";
import { MAX_ITEM_HEADING, MAX_ITEM_NOTE, MAX_ITEM_NOTE_BOX } from "./BucketItemSheet";
import s from "./BucketTools.module.css";

/**
 * The open bucket's tools for its owner (bucket tools pack § 3–6, pictures 01, 03, 04, 05), in both looks: the bottom
 * bar in its three modes, Select's top row, the line Add types into, and Reorder's drag.
 */

export type BarMode = "normal" | "select" | "reorder";

/** The floating bar: Reorder · Select · ＋ Add; in Select, Delete N · Move to… · Mark done; in Reorder, Done. */
export function BucketBar({
  mode,
  count,
  allDone,
  onReorder,
  onSelect,
  onAdd,
  onDelete,
  onMove,
  onDone,
  onFinish,
}: {
  mode: BarMode;
  /** How many are selected (Select). */
  count: number;
  /** Everything selected is done: Mark done reads Not done. */
  allDone: boolean;
  onReorder: () => void;
  onSelect: () => void;
  onAdd: () => void;
  onDelete: () => void;
  onMove: () => void;
  onDone: () => void;
  onFinish: () => void;
}) {
  return (
    <div className={s.dock} data-bucket-bar={mode}>
      <div className={s.bar}>
        {mode === "normal" && (
          <>
            <button type="button" className={s.btn} onClick={onReorder}>
              <ReorderIcon /> Reorder
            </button>
            <button type="button" className={s.btn} onClick={onSelect}>
              <SelectIcon /> Select
            </button>
            <button type="button" className={`${s.btn} ${s.solid}`} onClick={onAdd}>
              <PlusIcon /> Add
            </button>
          </>
        )}
        {mode === "select" && (
          <>
            <button type="button" className={`${s.btn} ${s.danger}`} disabled={!count} onClick={onDelete}>
              <TrashIcon /> {count ? `Delete ${count}` : "Delete"}
            </button>
            <button type="button" className={s.btn} disabled={!count} onClick={onMove}>
              <MoveIcon /> Move to…
            </button>
            <button type="button" className={`${s.btn} ${s.solid}`} disabled={!count} onClick={onDone}>
              <CheckIcon /> {allDone && count ? "Not done" : "Mark done"}
            </button>
          </>
        )}
        {mode === "reorder" && (
          <button type="button" className={`${s.btn} ${s.solid} ${s.wide}`} onClick={onFinish}>
            Done
          </button>
        )}
      </div>
    </div>
  );
}

/** Select's top row, in place of Back and ⋯: Cancel · N selected · Select all. */
export function SelectTop({ count, all, onCancel, onAll }: { count: number; all: boolean; onCancel: () => void; onAll: () => void }) {
  return (
    <div className={s.selectTop}>
      <button type="button" className={s.cancel} onClick={onCancel}>
        Cancel
      </button>
      <span className={s.selected} role="status">
        {count} selected
      </span>
      <button type="button" className={s.all} onClick={onAll}>
        {all ? "Select none" : "Select all"}
      </button>
    </div>
  );
}

/**
 * A new line at the top of To do (or under the one just added), with the keyboard up, and a note under it (Javonie,
 * Dec 15: a note shouldn't need Edit afterwards). Return in the heading goes to the note; Return in the note adds it and
 * opens the next line (Javonie, Dec 15). Return on an empty heading, Done, or tapping away from both, closes it (an
 * empty line is never saved; a typed one is). The note follows Edit's rule (MAX_ITEM_NOTE, links don't count) and is
 * checked before anything is added; if `onAdd` fails, what was typed stays in the fields with its message. What's typed
 * (`draft`) lives with the caller, so it survives the line being moved to another place in the list (a remount).
 */
/** What's typed in the Add line, its message, and whether it's saving (so a moved line can't send it twice). */
export type AddDraft = { text: string; note: string; error: string | null; busy: boolean };
export const EMPTY_ADD_DRAFT: AddDraft = { text: "", note: "", error: null, busy: false };
export function AddLine({
  draft,
  setDraft,
  onAdd,
  onClose,
}: {
  draft: AddDraft;
  setDraft: (d: AddDraft) => void;
  onAdd: (heading: string, note: string) => Promise<string | null>;
  onClose: () => void;
}) {
  const { text, note, error, busy } = draft;
  const input = useRef<HTMLInputElement>(null);
  const noteInput = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLLIElement>(null);
  const closing = useRef(false);
  useEffect(() => {
    input.current?.focus({ preventScroll: false });
  }, []);

  async function commit(next: boolean) {
    if (busy) return;
    const h = text.trim();
    if (!h) {
      closing.current = true;
      return onClose();
    }
    if (countedLength(note) > MAX_ITEM_NOTE) {
      setDraft({ ...draft, error: `A note can be up to ${MAX_ITEM_NOTE} characters (links don't count).` });
      requestAnimationFrame(() => noteInput.current?.focus());
      return;
    }
    setDraft({ ...draft, error: null, busy: true });
    const err = await onAdd(h, note.trim());
    if (err) {
      setDraft({ text, note, error: err, busy: false });
      return;
    }
    setDraft(EMPTY_ADD_DRAFT);
    if (next) requestAnimationFrame(() => input.current?.focus());
    if (!next) {
      closing.current = true;
      onClose();
    }
  }
  const keys = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      // From the heading, on to the note (or closed when it's empty); from the note, added with the next line opened.
      if (e.currentTarget === input.current && text.trim()) noteInput.current?.focus();
      else void commit(true);
    }
    if (e.key === "Escape") {
      e.stopPropagation();
      closing.current = true;
      onClose();
    }
  };

  return (
    <li
      ref={box}
      className={s.addRow}
      data-bucket-add=""
      onBlur={(e) => {
        // Tapping away from both fields: keep what was typed, then close. Moving between them isn't leaving.
        // A note that can't be saved yet keeps the line open, so its text isn't lost.
        // Nor is the line being taken out of the page to show elsewhere in the list.
        if (closing.current || busy || error || !box.current?.isConnected || box.current.contains(e.relatedTarget as Node | null)) return;
        void commit(false);
      }}
    >
      <div className={s.addLine}>
        <span className={s.addCheck} aria-hidden />
        <div className={s.addFields}>
          <input
            ref={input}
            className={s.addInput}
            value={text}
            maxLength={MAX_ITEM_HEADING}
            placeholder="New item"
            aria-label="New item"
            enterKeyHint="next"
            disabled={busy}
            onChange={(e) => setDraft({ ...draft, text: e.target.value })}
            onKeyDown={keys}
          />
          <input
            ref={noteInput}
            className={s.addNote}
            value={note}
            maxLength={MAX_ITEM_NOTE_BOX}
            placeholder="Add a note"
            aria-label="Note"
            enterKeyHint="enter"
            disabled={busy}
            onChange={(e) => setDraft({ ...draft, note: e.target.value, error: null })}
            onKeyDown={keys}
          />
        </div>
      </div>
      <div className={s.addFoot}>
        {error ? (
          <span className={`${s.addHint} ${s.addError}`} role="alert">
            {error}
          </span>
        ) : (
          <span className={s.addHint}>Return goes to the note, then adds it</span>
        )}
        {/* Javonie, Dec 15: a way to finish adding. A typed line is added first; an empty one isn't. */}
        <button type="button" className={s.addDone} disabled={busy} onClick={() => void commit(false)}>
          Done
        </button>
      </div>
    </li>
  );
}

export type Drag = {
  id: string;
  from: number;
  to: number;
  shift: number;
  height: number;
};

/**
 * Reorder's drag (§ 6): press anywhere on a To do row and drag; the row lifts and follows the finger, a dashed gap
 * shows where it lands, and letting go calls `onDrop(from, to)`. `list` is the To do list; `ids` its items in order.
 */
export function useReorder(on: boolean, ids: string[], list: React.RefObject<HTMLUListElement | null>, onDrop: (from: number, to: number) => void) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const state = useRef<{
    id: string;
    from: number;
    startY: number;
    tops: number[];
    heights: number[];
  } | null>(null);
  const idsRef = useRef(ids);
  const dropRef = useRef(onDrop);
  useEffect(() => {
    idsRef.current = ids;
    dropRef.current = onDrop;
  });

  useEffect(() => {
    if (!on) return;
    const ul = list.current;
    if (!ul) return;
    const rowsNow = () => Array.from(ul.querySelectorAll<HTMLElement>(":scope > li[data-bucket-item]"));
    const down = (e: PointerEvent) => {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      const li = (e.target as Element).closest<HTMLElement>("li[data-bucket-item]");
      if (!li || li.parentElement !== ul) return;
      const id = li.dataset.bucketItem!;
      const from = idsRef.current.indexOf(id);
      if (from < 0) return;
      const rects = rowsNow().map((r) => r.getBoundingClientRect());
      state.current = {
        id,
        from,
        startY: e.clientY,
        tops: rects.map((r) => r.top),
        heights: rects.map((r) => r.height),
      };
      li.setPointerCapture?.(e.pointerId);
      e.preventDefault();
      setDrag({
        id,
        from,
        to: from,
        shift: 0,
        height: rects[from]?.height ?? 0,
      });
    };
    const move = (e: PointerEvent) => {
      const st = state.current;
      if (!st) return;
      e.preventDefault();
      const dy = e.clientY - st.startY;
      const center = st.tops[st.from] + dy + st.heights[st.from] / 2;
      let to = 0;
      st.tops.forEach((top, j) => {
        if (j !== st.from && top + st.heights[j] / 2 < center) to++;
      });
      // Where the lifted row's slot is once the others make room, so the row stays under the finger.
      const order = st.tops.map((_, j) => j).filter((j) => j !== st.from);
      order.splice(to, 0, st.from);
      let slot = st.tops[0];
      for (const j of order) {
        if (j === st.from) break;
        slot += st.heights[j];
      }
      setDrag({
        id: st.id,
        from: st.from,
        to,
        shift: st.tops[st.from] + dy - slot,
        height: st.heights[st.from],
      });
    };
    const up = () => {
      const st = state.current;
      if (!st) return;
      state.current = null;
      setDrag((d) => {
        if (d && d.to !== d.from) queueMicrotask(() => dropRef.current(d.from, d.to));
        return null;
      });
    };
    ul.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move, { passive: false });
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      ul.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      state.current = null;
    };
  }, [on, list]);

  return on ? drag : null;
}

/** The six dots on a row in Reorder. */
export function Grip() {
  return (
    <span className={s.grip} aria-hidden>
      <svg width="14" height="20" viewBox="0 0 14 20" fill="currentColor">
        {[3, 10, 17].flatMap((y) => [3, 11].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="2.1" />))}
      </svg>
    </span>
  );
}

function ReorderIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M8 20V4M4 8l4-4 4 4" />
      <path d="M16 4v16M12 16l4 4 4-4" />
    </svg>
  );
}
function SelectIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <circle cx="12" cy="12" r="9" />
      <path d="M8 12.5l2.8 2.8L16.5 9.5" />
    </svg>
  );
}
function PlusIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden>
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}
function TrashIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 7h16M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13" />
    </svg>
  );
}
function MoveIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M6 8h12M14 4l4 4-4 4" />
      <path d="M18 16H6M10 12l-4 4 4 4" />
    </svg>
  );
}
function CheckIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}

/** How wide Move and Delete are together, once a row is swiped open (§ 7). */
export const SWIPE_ACTIONS = 136;

export type Swipe = { id: string; dx: number; dragging: boolean };

/**
 * Swipe on a bucket's rows (§ 7), outside Select and Reorder: left shows Move and Delete (a full swipe deletes), right
 * marks done or not done. One row open at a time; a scroll or a tap anywhere else closes it. `root` holds the rows
 * (li[data-bucket-item]); the tap that ends a swipe doesn't open the row.
 */
export function useSwipe(
  on: boolean,
  root: React.RefObject<HTMLElement | null>,
  act: { done: (id: string) => void; remove: (id: string) => void },
  /** The rows (and their ids), and how wide the left actions stay open: a bucket's items by default; the Stack page
   *  passes its picks (stack-page pack § 6). */
  rows: { selector: string; id: (el: HTMLElement) => string | undefined; open: number } = { selector: "li[data-bucket-item]", id: (el) => el.dataset.bucketItem, open: SWIPE_ACTIONS },
) {
  const rowsRef = useRef(rows);
  const [swipe, setSwipe] = useState<Swipe | null>(null);
  const cur = useRef<Swipe | null>(null);
  const actRef = useRef(act);
  useEffect(() => {
    actRef.current = act;
    rowsRef.current = rows;
    cur.current = swipe;
  });
  const close = () => setSwipe(null);

  useEffect(() => {
    if (!on) return;
    const el = root.current;
    if (!el) return;
    let g: { id: string; li: HTMLElement; x: number; y: number; base: number; width: number; started: boolean; pointer: number } | null = null;
    let eatClick = false;
    const down = (e: PointerEvent) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      const target = e.target as Element;
      const open = cur.current;
      // A tap on an open row's Move or Delete is theirs.
      if (open && target.closest("[data-swipe-actions]")) return;
      const li = target.closest<HTMLElement>(rowsRef.current.selector);
      // Anywhere else closes the open row, and that tap does nothing more: not another row, the bar, the ⋯ menu or any
      // other control on the screen.
      if (open && !open.dragging) {
        setSwipe(null);
        eatClick = true;
        return;
      }
      const id = li && el.contains(li) ? rowsRef.current.id(li) : undefined;
      if (!li || !id) return;
      g = { id, li, x: e.clientX, y: e.clientY, base: 0, width: li.getBoundingClientRect().width, started: false, pointer: e.pointerId };
    };
    const move = (e: PointerEvent) => {
      if (!g || e.pointerId !== g.pointer) return;
      const dx = e.clientX - g.x;
      const dy = e.clientY - g.y;
      if (!g.started) {
        if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) {
          g = null;
          return;
        }
        if (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
        g.started = true;
        g.li.setPointerCapture?.(e.pointerId);
      }
      e.preventDefault();
      const x = Math.max(-g.width, Math.min(g.width * 0.45, g.base + dx));
      setSwipe({ id: g.id, dx: x, dragging: true });
    };
    const up = (e: PointerEvent) => {
      if (!g || e.pointerId !== g.pointer) return;
      const st = g;
      g = null;
      if (!st.started) return;
      eatClick = true;
      const x = Math.max(-st.width, Math.min(st.width * 0.45, st.base + e.clientX - st.x));
      if (x > 72) {
        setSwipe(null);
        actRef.current.done(st.id);
      } else if (x < -st.width * 0.6) {
        setSwipe(null);
        actRef.current.remove(st.id);
      } else if (x < -rowsRef.current.open / 2) setSwipe({ id: st.id, dx: -rowsRef.current.open, dragging: false });
      else setSwipe(null);
    };
    const cancel = () => {
      if (g?.started) setSwipe(null);
      g = null;
    };
    // The click that ends a swipe (or closes an open row) doesn't open the item.
    const click = (e: MouseEvent) => {
      if (!eatClick) return;
      eatClick = false;
      e.preventDefault();
      e.stopPropagation();
    };
    // A click comes right after its pointerup, or not at all (a drag): don't let a stale flag eat a later tap.
    const clearEat = () => setTimeout(() => (eatClick = false), 0);
    const scrolled = () => {
      if (cur.current && !cur.current.dragging) setSwipe(null);
    };
    // With a mouse, pressing on selected text or a link and moving starts the browser's own drag, which cancels the
    // swipe (pointercancel), or selects the row's text: neither on a row being pressed.
    const noDrag = (e: Event) => {
      if (g) e.preventDefault();
    };
    document.addEventListener("pointerdown", down, true);
    window.addEventListener("pointermove", move, { passive: false });
    window.addEventListener("pointerup", up);
    window.addEventListener("pointerup", clearEat);
    window.addEventListener("pointercancel", cancel);
    document.addEventListener("click", click, true);
    document.addEventListener("dragstart", noDrag, true);
    document.addEventListener("selectstart", noDrag, true);
    window.addEventListener("scroll", scrolled, true);
    return () => {
      document.removeEventListener("dragstart", noDrag, true);
      document.removeEventListener("selectstart", noDrag, true);
      document.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointerup", clearEat);
      window.removeEventListener("pointercancel", cancel);
      document.removeEventListener("click", click, true);
      window.removeEventListener("scroll", scrolled, true);
    };
  }, [on, root]);

  // Off (Select, Reorder, a sheet open), no row shows as swiped.
  return { swipe: on ? swipe : null, close };
}

/** What a swiped row shows behind it: a check in the bucket's colour (right) or Move and Delete (left). */
export function SwipeBack({ dx, done, onMove, onDelete }: { dx: number; done: boolean; onMove: () => void; onDelete: () => void }) {
  if (dx > 0)
    return (
      <span className={s.swipeDone} style={{ width: dx }} aria-hidden data-swipe-back="">
        <span className={s.swipeCheck} style={{ opacity: Math.min(1, dx / 72) }}>
          {done ? <UndoIcon /> : <CheckIcon />}
        </span>
      </span>
    );
  return (
    <span className={s.swipeActions} style={{ width: -dx }} data-swipe-back="" data-swipe-actions="">
      <button type="button" className={s.swipeMove} onClick={onMove} tabIndex={-1}>
        <MoveIcon />
        Move
      </button>
      <button type="button" className={s.swipeDelete} onClick={onDelete} tabIndex={-1}>
        <TrashIcon />
        Delete
      </button>
    </span>
  );
}

/**
 * Delete for a mouse (desktop pack 08; Javonie's review: the trash can only, in its own space at the end of the row so
 * it never covers the text or a source tag). Shown while the pointer is over the row or focus is in it; Move is in the
 * item's pop-up. The phone swipes instead.
 */
export function RowDelete({ label, onDelete }: { label: string; onDelete: () => void }) {
  return (
    <button type="button" className={s.rowDelete} data-row-actions="" aria-label={`Delete: ${label}`} onClick={onDelete}>
      <TrashIcon />
    </button>
  );
}

function UndoIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 12a8 8 0 1 0 2.4-5.7" />
      <path d="M4 4v4.5h4.5" />
    </svg>
  );
}
