"use client";

import { useEffect, useRef, useState } from "react";
import { useAuth, useToast } from "@/components/AppProviders";
import { deleteComment, forgetDeletedComment, restoreComment } from "@/lib/comments";
import { createClient } from "@/lib/supabase/client";
import type { Comment } from "@/lib/types";
import d from "./CommentDelete.module.css";

// How long Undo is offered (spec: Comments on cards).
const UNDO_MS = 5000;

/**
 * Deleting and removing comments (Task 12c-1, owner Dec 8), for a comments list: your own comments, and every comment
 * on your own Stack, get a trash button; it asks first (inline), then the comment goes at once and "Comment deleted ·
 * Undo" shows for 5 seconds. `setComments` changes the list shown; `onCount` gets -1 and +1 as it goes and comes back.
 */
export function useCommentDelete(stackAuthorId: string, setComments: (f: (c: Comment[]) => Comment[]) => void, onCount?: (delta: number) => void) {
  const { viewer } = useAuth();
  const toast = useToast();
  const [confirming, setConfirming] = useState<string | null>(null);
  const [undo, setUndo] = useState<{ comment: Comment; mine: boolean } | null>(null);
  const timer = useRef(0);
  // The comment waiting for Undo, so leaving forgets it at once (no Undo once the list is gone).
  const pending = useRef<string | null>(null);

  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
      if (pending.current) void forgetDeletedComment(createClient(), pending.current);
    },
    [],
  );

  const mine = (c: Comment) => !!viewer && c.author_id === viewer.id;
  const canDelete = (c: Comment) => !!viewer && (mine(c) || stackAuthorId === viewer.id);

  const finish = () => {
    window.clearTimeout(timer.current);
    const id = pending.current;
    pending.current = null;
    setUndo(null);
    if (id) void forgetDeletedComment(createClient(), id);
  };

  async function remove(c: Comment) {
    setConfirming(null);
    // A comment still waiting for Undo can't be brought back once another goes.
    finish();
    setComments((list) => list.filter((x) => x.id !== c.id));
    onCount?.(-1);
    if (!(await deleteComment(createClient(), c.id))) {
      setComments((list) => insert(list, c));
      onCount?.(1);
      toast(mine(c) ? "Couldn't delete your comment. Try again." : "Couldn't remove this comment. Try again.");
      return;
    }
    pending.current = c.id;
    setUndo({ comment: c, mine: mine(c) });
    timer.current = window.setTimeout(finish, UNDO_MS);
  }

  async function bringBack() {
    const u = undo;
    window.clearTimeout(timer.current);
    pending.current = null;
    setUndo(null);
    if (!u) return;
    if (await restoreComment(createClient(), u.comment.id)) {
      setComments((list) => insert(list, u.comment));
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

  /** "Comment deleted · Undo", for 5 seconds after one goes. */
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
