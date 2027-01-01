"use client";

import { duplicatePath } from "@/lib/links";
import { useRouter } from "@/lib/router";
import { useEffect, useRef, useState } from "react";
import { useAuth, useToast } from "@/components/AppProviders";
import BackOverlay from "@/components/BackOverlay";
import { ShareSheet } from "@/components/Share";
import { GridCard } from "@/components/StackCards";
import { deleteOwnStack, useVisibilityEditor } from "@/components/Visibility";
import { openInReader, rowOf } from "@/lib/reader";
import { useVisibilityLookup } from "@/lib/store";
import { createClient } from "@/lib/supabase/client";
import type { Stack } from "@/lib/types";
import { useBackClose } from "@/lib/useBackClose";
import { matchesQuery, NoMatch, SEARCH_FROM, SearchBox } from "./ProfileSearch";
import { type SelectAction, SelectMode } from "./Select";
import { DeleteConfirm, deleteCopy, HoldSheet } from "./StackActions";
import { useHold } from "./useHold";
import type { Layout } from "./useLayout";
import p from "./Profile.module.css";

export type StackList = "public" | "hidden";
/** Ends Move mode (stepping back over its history entry), then runs `then`; or just runs `then`. */
export type LeaveModes = (then: () => void) => void;

/** Your Stacks for each list in Stacks ▾ (P5b): Public, or Private & Invite Only, with visibility changed in this session. */
export function useStackLists(stacks: Stack[]) {
  const visibilityOf = useVisibilityLookup();
  const pub = stacks.filter((st) => visibilityOf(st) === "public");
  const hidden = stacks.filter((st) => visibilityOf(st) !== "public");
  return { public: pub, hidden };
}

const PRIVATE_SHARE = "This stack is private. Make it public or invite only to share it.";

/**
 * Your own Stacks tab (P5b; 02 §1.4, screenshots 01–04): the list chosen in Stacks ▾, as tiles or rows, pins first
 * with "📌 Pinned" (P5a). Search shows from 7 Stacks.
 * P6 (02 §1.5, §1.7): press and hold a Stack (or right-click, or the Menu key / Shift+F10 / the keyboard ⋯) for Move,
 * Pin to top / Unpin, Share and Delete stack; Move mode reorders the pins.
 */
export default function MyStacks({
  stacks,
  list,
  layout,
  query: initial,
  onQuery,
  onDeleted,
  leaveRef,
  selecting = false,
  onSelectEnd = () => {},
  plSearchClosed = false,
  selectActions,
}: {
  /** Select's Make private / Make public (profile tabs pack); Delete is always there. */
  selectActions?: SelectAction[];
  stacks: Stack[];
  list: StackList;
  layout: Layout;
  /** The search from the address (?q=); typing here mirrors it back there. */
  query: string;
  onQuery: (q: string) => void;
  /** A Stack deleted here: the profile keeps it hidden even if older data comes back. */
  onDeleted: (id: string) => void;
  /** Filled while Move or Select mode is on, so switching tabs or lists can leave it first (no stray Back step). */
  leaveRef: React.RefObject<LeaveModes | null>;
  /** Select mode (P7; Stacks ▾ › Select stacks), and its end. */
  selecting?: boolean;
  onSelectEnd?: () => void;
  /** Plain look: the search stays hidden until the magnifier opens it (an active search stays open). */
  plSearchClosed?: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const { viewer } = useAuth();
  const visibilityOf = useVisibilityLookup();
  const [query, setQuery] = useState(initial);
  const [hold, setHold] = useState<Stack | null>(null);
  const [confirm, setConfirm] = useState<Stack | null>(null);
  const [sharing, setSharing] = useState<Stack | null>(null);
  const vis = useVisibilityEditor(onDeleted);
  // Move mode: the pins' order being arranged (ids), the one being dragged, and what to announce.
  const [moving, setMoving] = useState<string[] | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [said, setSaid] = useState("");
  // A saved new order shows at once, until the refreshed list (with it) arrives.
  const [savedOrder, setSavedOrder] = useState<string[] | null>(null);
  const [prevStacks, setPrevStacks] = useState(stacks);
  if (stacks !== prevStacks) {
    setPrevStacks(stacks);
    setSavedOrder(null);
  }

  // Answers that arrive after Log out or a change of account are ignored (no toasts, no refresh for someone else).
  const owner = useRef<string | null>(null);
  useEffect(() => {
    owner.current = viewer?.id ?? null;
    return () => {
      owner.current = null;
    };
  }, [viewer?.id]);
  const stillMine = (me: string | null) => me !== null && owner.current === me;

  const { bind, swallowed } = useHold((id) => {
    const st = stacks.find((x) => x.id === id);
    if (st) setHold(st);
  });

  // Profile order (P5a): pins first, then newest first. In Move mode (or right after saving), the pins in their new order.
  const pinIds = stacks.filter((st) => st.pin).sort((a, b) => a.pin! - b.pin!).map((st) => st.id);
  const order = moving ?? savedOrder;
  const byId = new Map(stacks.map((st) => [st.id, st]));
  const rows = order ? [...order.map((id) => byId.get(id)).filter((st): st is Stack => !!st), ...stacks.filter((st) => !st.pin)] : stacks;
  const searching = !moving && rows.length >= SEARCH_FROM;
  const shown = searching ? rows.filter((st) => matchesQuery(st, query)) : rows;

  async function pin(st: Stack, on: boolean) {
    const me = owner.current;
    const { error } = await createClient().rpc(on ? "pin_stack" : "unpin_stack", { p_stack: st.id });
    if (!stillMine(me)) return;
    if (error) {
      toast(
        error.hint === "pin_limit"
          ? "You can pin up to 3. Unpin one first."
          : error.code === "PGRST202"
            ? "Pins aren't available yet. Try again later."
            : on
              ? "Couldn't pin this stack. Try again."
              : "Couldn't unpin this stack. Try again.",
      );
      return;
    }
    toast(on ? "Pinned to the top of your profile" : "Unpinned");
    router.refresh();
  }

  async function remove(st: Stack) {
    const me = owner.current;
    const ok = await deleteOwnStack(st.id);
    if (!stillMine(me)) return ok;
    if (!ok) {
      toast("Couldn't delete this stack. Try again.");
      return false;
    }
    onDeleted(st.id);
    toast("Stack deleted");
    router.refresh();
    return true;
  }

  function share(st: Stack) {
    if (visibilityOf(st) === "private") vis.open(st, PRIVATE_SHARE);
    else setSharing(st);
  }

  // Move mode: a pinned tile moves to another pinned tile's place.
  const moveTo = (id: string, index: number) =>
    setMoving((m) => {
      if (!m) return m;
      const from = m.indexOf(id);
      if (from < 0 || index < 0 || index >= m.length || index === from) return m;
      const next = m.filter((x) => x !== id);
      next.splice(index, 0, id);
      return next;
    });
  // While dragging, the tile under the finger (or pointer) gives its place.
  const movingNow = useRef(moving);
  useEffect(() => {
    movingNow.current = moving;
  });
  useEffect(() => {
    if (!dragging) return;
    const move = (e: PointerEvent) => {
      const over = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("[data-tile-id]")?.dataset.tileId;
      const m = movingNow.current;
      if (over && over !== dragging && m?.includes(over)) moveTo(dragging, m.indexOf(over));
    };
    const end = () => setDragging(null);
    const key = (e: KeyboardEvent) => e.key === "Escape" && end();
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
    window.addEventListener("keydown", key);
    window.addEventListener("blur", end);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      window.removeEventListener("keydown", key);
      window.removeEventListener("blur", end);
    };
    // moveTo only uses the state setter.
  }, [dragging]);

  const moveProps = (st: Stack) => ({
    onPointerDown: (e: React.PointerEvent) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      (e.currentTarget as HTMLElement).releasePointerCapture?.(e.pointerId);
      setDragging(st.id);
    },
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.target !== e.currentTarget || !moving) return;
      const step = e.key === "ArrowUp" || e.key === "ArrowLeft" ? -1 : e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : 0;
      if (!step) return;
      e.preventDefault();
      const to = moving.indexOf(st.id) + step;
      if (to < 0 || to >= moving.length) return;
      moveTo(st.id, to);
      setSaid(`${st.title}: place ${to + 1} of ${moving.length}`);
    },
  });

  // Each Move session has a number; leaving it (Back, a tab or list switch, Done) moves the number on. A save acts on
  // its own session only: if that session has ended (say Back while it was saving) and a newer one is open, its
  // answer must not close the newer one, change its arrangement or step its history.
  const session = useRef(0);
  async function saveOrder(close: (then?: () => void) => void) {
    if (!moving) return;
    if (moving.join() === pinIds.join()) return close();
    const me = owner.current;
    const mine = session.current;
    const next = moving;
    const { error } = await createClient().rpc("set_pin_order", { p_ids: next });
    if (!stillMine(me)) return;
    if (mine !== session.current) {
      // The order was saved after all: the list shows it once no session is arranging (no toast, no history step).
      if (!error) router.refresh();
      return;
    }
    if (error) {
      // The saved order comes back; nothing changed.
      close(() => toast("Couldn't save the new order. Your pins are as they were."));
      return;
    }
    setSavedOrder(next);
    close(() => {
      toast("Pinned order saved");
      router.refresh();
    });
  }

  const search = (
    <SearchBox
      value={query}
      onChange={(q) => {
        setQuery(q);
        onQuery(q);
      }}
      placeholder="Search your stacks"
      plClosed={plSearchClosed && !query}
    />
  );

  return (
    <>
      {moving && (
        <MoveBar
          onDone={saveOrder}
          onLeft={() => {
            session.current++;
            setMoving(null);
            setDragging(null);
          }}
          leaveRef={leaveRef}
        />
      )}
      {/* In Select mode the search sits under its bar (screenshot 11). */}
      {searching && !selecting && search}
      {selecting ? (
        <SelectMode
          kind="stacks"
          list={list}
          shown={shown.map((st) => st.id)}
          all={stacks.map((st) => st.id)}
          onEnded={onSelectEnd}
          onDeleted={(ids) => ids.forEach(onDeleted)}
          leaveRef={leaveRef}
          actions={selectActions}
        >
          {(selected, toggle) => (
            <>
              {searching && search}
              {shown.length > 0 && (
                <div className={layout === "list" ? p.rowList : p.tileGrid}>
                  {shown.map((st) => (
                    <GridCard key={st.id} stack={st} pinned={list === "public" && !!st.pin} row={layout === "list"} selected={selected.has(st.id)} onOpen={() => toggle(st.id)} />
                  ))}
                </div>
              )}
            </>
          )}
        </SelectMode>
      ) : (
        shown.length > 0 && (
        <div className={layout === "list" ? p.rowList : p.tileGrid}>
          {shown.map((st) => {
            const pinned = list === "public" && !!st.pin;
            if (moving) {
              const canMove = moving.includes(st.id);
              return (
                <GridCard
                  key={st.id}
                  stack={st}
                  pinned={pinned}
                  row={layout === "list"}
                  move={canMove ? (dragging === st.id ? "drag" : "pin") : "rest"}
                  pressProps={canMove ? moveProps(st) : { onPointerDown: () => {}, onContextMenu: (e: React.MouseEvent) => e.preventDefault() }}
                  onOpen={() => {}}
                />
              );
            }
            return (
              <GridCard
                key={st.id}
                stack={st}
                pinned={pinned}
                row={layout === "list"}
                onMore={() => setHold(st)}
                pressProps={bind(st.id)}
                // Opened with this list as its sequence: scrolling on reads the next one (Task 9b).
                onOpen={() => !swallowed() && openInReader(router, st, { rows: shown.map(rowOf), heading: list === "public" ? `More from ${viewer?.name ?? "you"}` : "Your private Stacks", creator: false, origin: "/profile" })}
              />
            );
          })}
        </div>
        )
      )}
      {/* An empty list shows the profile's "No Public Stacks Yet" instead (profile tabs pack), so only a search can be empty here. */}
      {shown.length === 0 && rows.length > 0 && <NoMatch query={query} />}
      {!moving && !selecting && rows.length > 0 && <div className={p.listHint}>Press and hold a stack for Move, Pin, Share, Duplicate, Delete</div>}
      <div className={p.srOnly} aria-live="polite">
        {said}
      </div>

      {hold && (
        <HoldSheet
          stack={hold}
          pinned={!!hold.pin && visibilityOf(hold) === "public"}
          visibility={visibilityOf(hold)}
          onClose={() => setHold(null)}
          onMove={() => {
            session.current++;
            setSaid("");
            setMoving(pinIds);
          }}
          onPin={() => pin(hold, true)}
          onUnpin={() => pin(hold, false)}
          onShare={() => share(hold)}
          onDuplicate={() => router.push(duplicatePath(hold.id))}
          onDelete={() => setConfirm(hold)}
        />
      )}
      {confirm && <DeleteConfirm copy={deleteCopy({ stack: confirm })} onClose={() => setConfirm(null)} onConfirm={() => remove(confirm)} />}
      {/* Back and Escape close it on Profile, focus back on the tile (the hold sheet put it there). */}
      {sharing && (
        <BackOverlay name="shareSheet" onClosed={() => setSharing(null)}>
          {(close) => <ShareSheet stack={sharing} onClose={() => close()} />}
        </BackOverlay>
      )}
      {vis.sheet}
    </>
  );
}

/**
 * Move mode's bar (02 §1.5, screenshot 08): "↕ Drag pinned stacks to reorder" and Done. Back leaves Move mode without
 * saving (Back rule 1); Done saves first. While it's on, `leaveRef` lets a tab or list switch leave it first.
 */
function MoveBar({ onDone, onLeft, leaveRef }: { onDone: (close: (then?: () => void) => void) => void; onLeft: () => void; leaveRef: React.RefObject<LeaveModes | null> }) {
  const close = useBackClose("moveMode", onLeft);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    leaveRef.current = (then) => close(then);
    return () => {
      leaveRef.current = null;
    };
  }, [close, leaveRef]);
  return (
    <div className={p.moveBar} role="region" aria-label="Move pinned stacks">
      <span className={p.moveText}>
        ↕ Drag pinned stacks to reorder<span className={p.srOnly}>, or focus one and use the arrow keys</span>
      </span>
      <button
        type="button"
        className={p.moveDone}
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          await onDone(close);
          setBusy(false);
        }}
      >
        Done
      </button>
    </div>
  );
}
