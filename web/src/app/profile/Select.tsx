"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useAuth, useToast } from "@/components/AppProviders";
import { useReplaceNav } from "@/lib/navSlot";
import { createClient } from "@/lib/supabase/client";
import { useBackClose } from "@/lib/useBackClose";
import type { LeaveModes } from "./MyStacks";
import { DeleteConfirm, deleteCopy } from "./StackActions";
import p from "./Profile.module.css";

type Kind = "stacks" | "drafts";
const noun = (kind: Kind, n: number) => (kind === "stacks" ? (n === 1 ? "stack" : "stacks") : n === 1 ? "draft" : "drafts");

/**
 * Select mode (P7; 02 §1.6, screenshots 10–13, 16) for the list on screen: your Stacks (Public, or Private & Invite
 * Only) or your drafts. A sticky bar (Cancel · "N selected" · Select all), the red Delete bar in place of the
 * navigation, and the confirm. Deleting is all or nothing on the server (delete_stacks / delete_drafts) for exactly
 * the confirmed set; each confirm has a request id, kept for a retry of the same set (a lost answer then gets the first
 * result instead of deleting again). A failure keeps the selection. Back, Cancel, switching tabs or lists end it.
 *
 * `shown`: the ids on screen (the search's matches, if any): Select all covers them, including ones below the fold.
 * `all`: every id in the list: anything no longer in it (deleted or moved elsewhere) drops out of the selection.
 */
export function SelectMode({
  kind,
  list,
  shown,
  all,
  onEnded,
  onDeleted,
  leaveRef,
  children,
}: {
  kind: Kind;
  /** Stacks only: the list on screen, checked by the server. */
  list?: "public" | "hidden";
  shown: string[];
  all: string[];
  onEnded: () => void;
  onDeleted: (ids: string[]) => void;
  leaveRef: React.RefObject<LeaveModes | null>;
  children: (selected: Set<string>, toggle: (id: string) => void) => React.ReactNode;
}) {
  const router = useRouter();
  const toast = useToast();
  const { viewer } = useAuth();
  const close = useBackClose("selectMode", onEnded);
  const [picked, setPicked] = useState<Set<string>>(() => new Set());
  // Only what's still in the list counts (a Stack deleted or moved to the other list elsewhere drops out).
  const inList = new Set(all);
  const selected = new Set([...picked].filter((id) => inList.has(id)));
  const toggle = (id: string) =>
    setPicked((s) => {
      const next = new Set([...s].filter((x) => inList.has(x)));
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const allOn = shown.length > 0 && shown.every((id) => selected.has(id));
  const toggleAll = () => setPicked(() => (allOn ? new Set([...selected].filter((id) => !shown.includes(id))) : new Set([...selected, ...shown])));

  // The confirmed set and its request id. A retry of the same set (after a failure) reuses the id.
  const [confirm, setConfirm] = useState<{ ids: string[]; request: string } | null>(null);
  const lastRequest = useRef<{ key: string; request: string } | null>(null);
  const done = useRef(false);
  const owner = useRef<string | null>(null);
  useEffect(() => {
    owner.current = viewer?.id ?? null;
    return () => {
      owner.current = null;
    };
  }, [viewer?.id]);

  useEffect(() => {
    leaveRef.current = (then) => close(then);
    return () => {
      leaveRef.current = null;
    };
  }, [close, leaveRef]);

  const n = selected.size;
  function openConfirm() {
    if (!n) return;
    const ids = [...selected].sort();
    const key = ids.join();
    const request = lastRequest.current?.key === key ? lastRequest.current.request : crypto.randomUUID();
    lastRequest.current = { key, request };
    setConfirm({ ids, request });
  }

  async function remove(c: { ids: string[]; request: string }) {
    const me = owner.current;
    const sb = createClient();
    const { error } =
      kind === "stacks"
        ? await sb.rpc("delete_stacks", { p_ids: c.ids, p_list: list, p_request: c.request })
        : await sb.rpc("delete_drafts", { p_ids: c.ids, p_request: c.request });
    if (me === null || owner.current !== me) return true;
    if (!error) {
      lastRequest.current = null;
      done.current = true;
      onDeleted(c.ids);
      toast(c.ids.length === 1 ? (kind === "stacks" ? "Stack deleted" : "Draft deleted") : `${c.ids.length} ${noun(kind, c.ids.length)} deleted`);
      return true;
    }
    if (error.code === "P0002") {
      // Something in the set was deleted or changed elsewhere: nothing was deleted; the list refreshes and drops it.
      lastRequest.current = null;
      toast(`Some of these ${noun(kind, 2)} changed or were deleted. Check your selection and try again.`);
      router.refresh();
      return true;
    }
    toast("Couldn't delete. Try again.");
    return true;
  }

  useReplaceNav(
    <button type="button" className={p.deleteBar} disabled={!n} onClick={openConfirm}>
      {n ? `Delete ${n} ${noun(kind, n)}` : `Select ${noun(kind, 2)} to delete`}
    </button>,
  );

  return (
    <>
      <div className={p.selectBar} role="region" aria-label={`Select ${noun(kind, 2)}`}>
        <button type="button" className={p.selectCancel} onClick={() => close()}>
          Cancel
        </button>
        <span className={p.selectCount} aria-live="polite">
          {n ? `${n} selected` : `Select ${noun(kind, 2)}`}
        </span>
        <button type="button" className={p.selectAll} onClick={toggleAll} disabled={!shown.length}>
          {allOn ? "Deselect all" : "Select all"}
        </button>
      </div>
      {children(selected, toggle)}
      {confirm && (
        <DeleteConfirm
          copy={deleteCopy({ kind, count: confirm.ids.length })}
          onClose={() => {
            setConfirm(null);
            // Deleted: Select mode ends too (stepping back over its entry), and the lists reload.
            // (A tick later: this runs inside the confirm's own Back.)
            if (done.current) setTimeout(() => close(() => router.refresh()), 0);
          }}
          onConfirm={() => remove(confirm)}
        />
      )}
    </>
  );
}
