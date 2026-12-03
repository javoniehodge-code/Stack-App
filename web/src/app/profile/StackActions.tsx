"use client";

import { useEffect, useRef, useState } from "react";
import { FOCUSABLE } from "@/components/AuthSheet";
import sheet from "@/components/Sheet.module.css";
import { shortDate, stackTheme } from "@/lib/format";
import type { Stack, Visibility } from "@/lib/types";
import { useBackClose } from "@/lib/useBackClose";
import h from "./StackActions.module.css";

/**
 * Keeps keyboard focus inside an open sheet (Tab and Shift+Tab wrap; Escape closes). Focus starts on the sheet itself
 * (no ring on a row after a touch, and Tab reaches the first row that works). When the sheet goes, focus goes back to
 * what had it before (the tile), unless something else took it meanwhile.
 */
export function useSheetFocus(box: React.RefObject<HTMLElement | null>, close: () => void) {
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    box.current?.focus();
    return () => {
      const now = document.activeElement;
      if (opener?.isConnected && (!now || now === document.body || !now.isConnected)) opener.focus();
    };
  }, [box]);
  return (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      close();
      return;
    }
    if (e.key !== "Tab") return;
    const items = Array.from(box.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []).filter((el) => !el.hasAttribute("disabled") && el.getAttribute("aria-disabled") !== "true");
    if (!items.length) return;
    const first = items[0], last = items[items.length - 1];
    // From the sheet itself, Tab goes to the first row that works.
    if (document.activeElement === box.current) {
      e.preventDefault();
      (e.shiftKey ? last : first).focus();
    } else if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };
}

/** "📌 Pinned · Nov 24", "🔒 Private", "🔗 Invite Only" or the first-published date. */
function metaOf(stack: Stack, pinned: boolean, visibility: Visibility) {
  const date = shortDate(stack.published_at ?? stack.created_at);
  if (pinned) return `📌 Pinned · ${date}`;
  return visibility === "private" ? "🔒 Private" : visibility === "unlisted" ? "🔗 Invite Only" : date;
}

/**
 * The press-and-hold sheet for one of your Stacks (P6; 02 §1.5, 03 "Hold sheet", screenshots 05, 06, 06b): the Stack,
 * then Move (pinned only; otherwise faded with its note), Pin to top / Unpin (Public Stacks, or one already pinned),
 * Share and Delete stack. Each row closes the sheet first, then acts. Back, the backdrop, Escape and Cancel close it.
 */
export function HoldSheet({
  stack,
  pinned,
  visibility,
  onClose,
  onMove,
  onPin,
  onUnpin,
  onShare,
  onDelete,
}: {
  stack: Stack;
  pinned: boolean;
  visibility: Visibility;
  onClose: () => void;
  onMove: () => void;
  onPin: () => void;
  onUnpin: () => void;
  onShare: () => void;
  onDelete: () => void;
}) {
  const close = useBackClose("holdSheet", onClose);
  const box = useRef<HTMLDivElement>(null);
  const keys = useSheetFocus(box, () => close());
  const theme = stackTheme(stack);
  const then = (act: () => void) => () => close(act);
  return (
    <div className={sheet.scrim} onClick={() => close()}>
      <div ref={box} tabIndex={-1} className={`${sheet.sheet} ${h.box}`} onClick={(e) => e.stopPropagation()} onKeyDown={keys} role="dialog" aria-modal="true" aria-label={`Actions for ${stack.title}`}>
        <div className={sheet.grabber} />
        <div className={h.head}>
          <span className={h.square} style={{ background: theme.color }} aria-hidden>
            {theme.emoji}
          </span>
          <div className={h.headText}>
            <div className={h.title}>{stack.title}</div>
            <div className={h.meta}>{metaOf(stack, pinned, visibility)}</div>
          </div>
        </div>
        <div className={h.card}>
          <button type="button" className={h.row} onClick={pinned ? then(onMove) : undefined} aria-disabled={!pinned || undefined} data-off={!pinned || undefined}>
            <MoveIcon />
            <span className={h.text}>
              <span className={h.label}>Move</span>
              <span className={h.sub}>{pinned ? "Drag it among your pinned stacks" : "Only pinned stacks can be moved. The rest go by date."}</span>
            </span>
          </button>
          {(pinned || visibility === "public") && (
            <button type="button" className={h.row} onClick={then(pinned ? onUnpin : onPin)}>
              <span className={h.icon} aria-hidden>
                📌
              </span>
              <span className={h.text}>
                <span className={h.label}>{pinned ? "Unpin" : "Pin to top"}</span>
                {!pinned && <span className={h.sub}>Up to 3 pinned stacks</span>}
              </span>
            </button>
          )}
          <button type="button" className={h.row} onClick={then(onShare)}>
            <span className={h.icon} aria-hidden>
              ↗
            </span>
            <span className={h.text}>
              <span className={h.label}>Share</span>
            </span>
          </button>
          <button type="button" className={h.row} data-danger onClick={then(onDelete)}>
            <span className={h.icon} aria-hidden>
              🗑️
            </span>
            <span className={h.text}>
              <span className={h.label}>Delete stack</span>
            </span>
          </button>
        </div>
        <button type="button" className={sheet.secondary} onClick={() => close()}>
          Cancel
        </button>
      </div>
    </div>
  );
}

/**
 * The press-and-hold sheet for one of your drafts (P8; 02 §1.8, screenshot 17): the draft (its theme, title and
 * "Draft · edited …"), then Edit and Delete draft. Each row closes the sheet first, then acts. Back, the backdrop,
 * Escape and Cancel close it.
 */
export function DraftHoldSheet({
  title,
  theme,
  edited,
  onClose,
  onEdit,
  onDelete,
}: {
  title: string;
  theme: { emoji: string; color: string };
  /** "2h ago", "just now". */
  edited: string;
  onClose: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const close = useBackClose("holdSheet", onClose);
  const box = useRef<HTMLDivElement>(null);
  const keys = useSheetFocus(box, () => close());
  const then = (act: () => void) => () => close(act);
  return (
    <div className={sheet.scrim} onClick={() => close()}>
      <div ref={box} tabIndex={-1} className={`${sheet.sheet} ${h.box}`} onClick={(e) => e.stopPropagation()} onKeyDown={keys} role="dialog" aria-modal="true" aria-label={`Actions for ${title}`}>
        <div className={sheet.grabber} />
        <div className={h.head}>
          <span className={h.square} style={{ background: theme.color }} aria-hidden>
            {theme.emoji}
          </span>
          <div className={h.headText}>
            <div className={h.title}>{title}</div>
            <div className={h.meta}>Draft · edited {edited}</div>
          </div>
        </div>
        <div className={h.card}>
          <button type="button" className={h.row} onClick={then(onEdit)}>
            <span className={h.icon} aria-hidden>
              ✏️
            </span>
            <span className={h.text}>
              <span className={h.label}>Edit</span>
            </span>
          </button>
          <button type="button" className={h.row} data-danger onClick={then(onDelete)}>
            <span className={h.icon} aria-hidden>
              🗑️
            </span>
            <span className={h.text}>
              <span className={h.label}>Delete draft</span>
            </span>
          </button>
        </div>
        <button type="button" className={sheet.secondary} onClick={() => close()}>
          Cancel
        </button>
      </div>
    </div>
  );
}

function MoveIcon() {
  return (
    <span className={h.icon} aria-hidden>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 3v18M8 7l4-4 4 4M8 17l4 4 4-4" />
      </svg>
    </span>
  );
}

/** What to confirm: one Stack ("Delete “{title}”?"), or several Stacks or drafts (02 §1.7, 01 › Copy). */
export function deleteCopy(what: { stack: Stack } | { kind: "stacks" | "drafts"; count: number }) {
  if ("stack" in what)
    return { title: `Delete “${what.stack.title}”?`, text: "This removes it from your profile, feeds and search, and shared links stop working. This can’t be undone.", button: "Delete stack" };
  const n = what.count;
  const noun = what.kind === "stacks" ? (n === 1 ? "stack" : "stacks") : n === 1 ? "draft" : "drafts";
  return {
    title: `Delete ${n} ${noun}?`,
    text:
      what.kind === "drafts"
        ? "Drafts can’t be recovered after deleting."
        : `This removes ${n === 1 ? "it" : "them"} from your profile, feeds and search, and shared links stop working. This can’t be undone.`,
    button: `Delete ${n} ${noun}`,
  };
}

/**
 * The delete confirm (02 §1.7, screenshot 12): its title, what deleting does, a red button and Cancel (copy from
 * deleteCopy). `onConfirm` resolves true once deleted (the sheet then closes); false keeps it open to try again.
 */
export function DeleteConfirm({ copy, onClose, onConfirm }: { copy: { title: string; text: string; button: string }; onClose: () => void; onConfirm: () => Promise<boolean> }) {
  const close = useBackClose("deleteConfirm", onClose);
  const box = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const keys = useSheetFocus(box, () => !busy && close());
  // Only the open sheet acts on its result (it may have been closed meanwhile, say by Back).
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  async function confirm() {
    setBusy(true);
    const ok = await onConfirm();
    if (!live.current) return;
    setBusy(false);
    if (ok) close();
  }
  return (
    <div className={sheet.scrim} onClick={() => !busy && close()}>
      <div ref={box} tabIndex={-1} className={`${sheet.sheet} ${h.box} ${h.confirm}`} onClick={(e) => e.stopPropagation()} onKeyDown={keys} role="alertdialog" aria-modal="true" aria-labelledby="del-title" aria-describedby="del-text">
        <div className={sheet.grabber} />
        <h2 id="del-title" className={h.confirmTitle}>
          {copy.title}
        </h2>
        <p id="del-text" className={h.confirmText}>
          {copy.text}
        </p>
        <button type="button" className={h.danger} onClick={confirm} disabled={busy}>
          {busy ? "Deleting…" : copy.button}
        </button>
        <button type="button" className={sheet.secondary} onClick={() => close()} disabled={busy}>
          Cancel
        </button>
      </div>
    </div>
  );
}
