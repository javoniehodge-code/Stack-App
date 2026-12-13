"use client";

import { useEffect, useRef, useState } from "react";
import { useAuth, useToast } from "@/components/AppProviders";
import { deleteComment, forgetDeletedComment, restoreComment } from "@/lib/comments";
import { createClient } from "@/lib/supabase/client";
import type { Comment } from "@/lib/types";
import d from "./CommentDelete.module.css";

// How long Undo is offered: 2 s, as every toast (owner, Dec 13; was 5 s).
const UNDO_MS = 2000;

/**
 * Deleting and removing comments (Task 12c-1, owner Dec 8), for a comments list: your own comments, and every comment
 * on your own Stack, get a trash button; it asks first (inline), then the comment goes at once and "Comment deleted ·
 * Undo" shows for 2 seconds. `setComments` changes the list shown; `onCount` gets -1 and +1 as it goes and comes back.
 */
export function useCommentDelete(stackAuthorId: string, setComments: (f: (c: Comment[]) => Comment[]) => void, onCount?: (delta: number) => void) {
  const { viewer } = useAuth();
  const toast = useToast();
  const [confirming, setConfirming] = useState<string | null>(null);
  // The bar shows the latest deletion only, by its number (`token`).
  const [undo, setUndo] = useState<{ token: number; mine: boolean } | null>(null);
  // Each deletion gets a number when it starts; only the latest one started may own the Undo bar and its timer.
  const started = useRef(0);
  // The deletion that owns the bar now: its number, the comment (what Undo puts back) and its own timer.
  const current = useRef<{ token: number; comment: Comment; timer: number } | null>(null);

  // Leaving: the deletion waiting for Undo can't be brought back any more.
  useEffect(
    () => () => {
      const cur = current.current;
      current.current = null;
      if (!cur) return;
      window.clearTimeout(cur.timer);
      void forgetDeletedComment(createClient(), cur.comment.id);
    },
    [],
  );

  const mine = (c: Comment) => !!viewer && c.author_id === viewer.id;
  const canDelete = (c: Comment) => !!viewer && (mine(c) || stackAuthorId === viewer.id);

  // The deletion owning the bar is final now: its timer stops, it's forgotten, the bar goes. Only if it's still `token`
  // (a timer or a reply from an earlier deletion can't end a later one's).
  const retire = (token?: number) => {
    const cur = current.current;
    if (!cur || (token !== undefined && cur.token !== token)) return;
    current.current = null;
    window.clearTimeout(cur.timer);
    setUndo(null);
    void forgetDeletedComment(createClient(), cur.comment.id);
  };

  async function remove(c: Comment) {
    setConfirming(null);
    const token = ++started.current;
    // A deletion still waiting for Undo is final once another starts.
    retire();
    setComments((list) => list.filter((x) => x.id !== c.id));
    onCount?.(-1);
    const result = await deleteComment(createClient(), c.id);
    if (result === "failed") {
      setComments((list) => insert(list, c));
      onCount?.(1);
      toast(mine(c) ? "Couldn't delete your comment. Try again." : "Couldn't remove this comment. Try again.");
      return;
    }
    // Already deleted by the other person who could (its author or the Stack's author): it's gone here too, with
    // nothing of ours to undo.
    if (result === "gone") return;
    // A later deletion started while this one was on its way: this one is final, and the bar stays the later one's.
    if (token !== started.current) {
      void forgetDeletedComment(createClient(), c.id);
      return;
    }
    current.current = { token, comment: c, timer: window.setTimeout(() => retire(token), UNDO_MS) };
    setUndo({ token, mine: mine(c) });
  }

  async function bringBack() {
    const cur = current.current;
    if (!cur) return;
    current.current = null;
    window.clearTimeout(cur.timer);
    setUndo(null);
    // The comment this bar was for, and no other.
    if (await restoreComment(createClient(), cur.comment.id)) {
      setComments((list) => insert(list, cur.comment));
      onCount?.(1);
    } else toast("Couldn't bring it back.");
  }

  /** The trash button for comment `c` (nothing if you can't delete it). */
  const trash = (c: Comment) =>
    canDelete(c) && confirming !== c.id ? (
      <button type="button" className={d.trash} onClick={() => setConfirming(c.id)} aria-label={mine(c) ? "Delete your comment" : `Remove @${c.author?.handle ?? "deleted"}'s comment`}>
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" />
        </svg>
      </button>
    ) : null;

  /** Comment `c` asking first, in place of its text (null when it isn't). */
  const confirm = (c: Comment) =>
    confirming === c.id ? (
      <div
        className={d.confirm}
        role="group"
        aria-label="Confirm"
        onKeyDown={(e) => {
          if (e.key !== "Escape") return;
          e.stopPropagation();
          setConfirming(null);
        }}
      >
        <div className={d.question}>{mine(c) ? "Delete your comment?" : `Remove @${c.author?.handle ?? "deleted"}'s comment? They won't be notified. You can also report it.`}</div>
        <div className={d.buttons}>
          <button type="button" className={d.go} onClick={() => void remove(c)} autoFocus>
            {mine(c) ? "Delete" : "Remove"}
          </button>
          <button type="button" className={d.cancel} onClick={() => setConfirming(null)}>
            Cancel
          </button>
        </div>
      </div>
    ) : null;

  /** "Comment deleted · Undo", for 5 seconds after the latest one goes. */
  const undoBar = undo && (
    <div className={d.undo} role="status">
      <span>{undo.mine ? "Comment deleted" : "Comment removed"}</span>
      <button type="button" className={d.undoButton} onClick={() => void bringBack()}>
        Undo
      </button>
    </div>
  );

  return { trash, confirm, undoBar, confirming };
}

/** The line left where a deleted comment with replies was. */
export function DeletedLine() {
  return <div className={d.deleted}>Comment deleted</div>;
}

/** `c` back in the list, in time order. */
function insert(list: Comment[], c: Comment) {
  if (list.some((x) => x.id === c.id)) return list;
  return [...list, c].sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
}
