"use client";

import { useRouter } from "@/lib/router";
import { useEffect, useRef, useState } from "react";
import { useAuth, useToast } from "@/components/AppProviders";
import { useReplaceNav } from "@/lib/navSlot";
import { useMediaQuery } from "@/lib/useMediaQuery";
import { BOXES } from "./ProfileTabBar";
import { createClient } from "@/lib/supabase/client";
import { useBackClose } from "@/lib/useBackClose";
import type { LeaveModes } from "./MyStacks";
import { DeleteConfirm, deleteCopy } from "./StackActions";
import p from "./Profile.module.css";

export type SelectKind = "stacks" | "drafts" | "lists" | "saved" | "reposts";
const NOUNS: Record<SelectKind, [string, string]> = { stacks: ["stack", "stacks"], drafts: ["draft", "drafts"], lists: ["list", "lists"], saved: ["stack", "stacks"], reposts: ["repost", "reposts"] };
const noun = (kind: SelectKind, n: number) => NOUNS[kind][n === 1 ? 0 : 1];

/** One of the dark bar's buttons other than Delete: Make private, Make public, Remove, Undo repost. Resolves true once
 *  done (Select then ends); false keeps the selection to try again. */
export type SelectAction = { label: string; icon?: React.ReactNode; run: (ids: string[]) => Promise<boolean> };

/**
 * Select (profile tabs pack, Dec 31; was P7) for the list on screen: each item gets a circle, tapping one selects it,
 * and once something is selected a dark bar shows how many and the actions, in place of the bottom bar on a phone.
 * Cancel is on the second row (it steps back over Select's history entry through `leaveRef`); Back or changing tabs
 * end it too. Deleting keeps today's confirm and is all or nothing on the server (delete_stacks / delete_drafts with a
 * request id kept for a retry of the same set; delete_buckets). A failure keeps the selection.
 *
 * `shown`: the ids on screen (the search's matches, if any). `all`: every id in the list: anything no longer in it
 * (deleted or moved elsewhere) drops out of the selection.
 */
export function SelectMode({
  kind,
  list,
  all,
  onEnded,
  onDeleted,
  leaveRef,
  actions = [],
  canDelete = true,
  children,
}: {
  kind: SelectKind;
  /** Stacks only: the list on screen, checked by the server. */
  list?: "public" | "hidden";
  shown?: string[];
  all: string[];
  onEnded: () => void;
  onDeleted?: (ids: string[]) => void;
  leaveRef: React.RefObject<LeaveModes | null>;
  actions?: SelectAction[];
  canDelete?: boolean;
  children: (selected: Set<string>, toggle: (id: string) => void) => React.ReactNode;
}) {
  const router = useRouter();
  const toast = useToast();
  const { viewer } = useAuth();
  const close = useBackClose("selectMode", onEnded);
  // An action can empty the list (the last repost undone): this then unmounts before the action's reply, so Select
  // ends from here, not from Back's step (no one is listening for it any more).
  const alive = useRef(true);
  const ended = useRef(onEnded);
  useEffect(() => {
    ended.current = onEnded;
  }, [onEnded]);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const [picked, setPicked] = useState<Set<string>>(() => new Set());
  const [busy, setBusy] = useState(false);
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
        : kind === "lists"
          ? await sb.rpc("delete_buckets", { p_ids: c.ids })
          : await sb.rpc("delete_drafts", { p_ids: c.ids, p_request: c.request });
    if (me === null || owner.current !== me) return true;
    if (!error) {
      lastRequest.current = null;
      done.current = true;
      onDeleted?.(c.ids);
      toast(c.ids.length === 1 ? `${noun(kind, 1)[0].toUpperCase()}${noun(kind, 1).slice(1)} deleted` : `${c.ids.length} ${noun(kind, c.ids.length)} deleted`);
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

  async function act(a: SelectAction) {
    if (!n || busy) return;
    setBusy(true);
    const ok = await a.run([...selected]);
    if (!alive.current) {
      if (ok) close(ended.current);
      return;
    }
    setBusy(false);
    if (ok) close();
  }

  // The dark bar, once something is selected; the bottom bar stays until then. On a desktop it sits at the bottom of
  // the right box instead (profile tabs pack).
  const wide = useMediaQuery(BOXES);
  const dock = n ? (
      <div className={p.selectDock} role="region" aria-label={`${n} selected`}>
        <span className={p.selectDockCount} aria-live="polite">
          {n} selected
        </span>
        <span className={p.selectDockActions}>
          {actions.map((a) => (
            <button key={a.label} type="button" className={p.selectDockAction} disabled={busy} onClick={() => void act(a)}>
              {a.icon}
              {a.label}
            </button>
          ))}
          {canDelete && (
            <button type="button" className={p.selectDockDelete} aria-label={`Delete ${n} ${noun(kind, n)}`} disabled={busy} onClick={openConfirm}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M4.5 6.5h15M9.5 6.5V4.5h5v2M6.5 6.5l1 13h9l1-13" />
              </svg>
            </button>
          )}
        </span>
      </div>
    ) : null;
  useReplaceNav(wide ? null : dock);

  return (
    <>
      {children(selected, toggle)}
      {wide && dock && <div className={p.selectDockWide}>{dock}</div>}
      {confirm && (
        <DeleteConfirm
          copy={deleteCopy({ kind: kind === "lists" ? "lists" : kind === "drafts" ? "drafts" : "stacks", count: confirm.ids.length })}
          onClose={() => {
            setConfirm(null);
            // Deleted: Select ends too (stepping back over its entry), and the lists reload.
            // (A tick later: this runs inside the confirm's own Back.)
            if (done.current) setTimeout(() => close(() => router.refresh()), 0);
          }}
          onConfirm={() => remove(confirm)}
        />
      )}
    </>
  );
}
