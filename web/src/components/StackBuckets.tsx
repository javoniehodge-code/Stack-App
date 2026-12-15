"use client";

import { BarIcon } from "./BarIcons";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth, useResume, useToast } from "@/components/AppProviders";
import BackOverlay from "@/components/BackOverlay";
import type { ViewLine } from "@/components/StackView";
import { useHold } from "@/app/profile/useHold";
import BucketSheet, { SavingPill, type SheetBucket } from "./BucketSheet";
import { useEngagement } from "@/lib/store";
import { createClient } from "@/lib/supabase/client";
import type { Stack } from "@/lib/types";
import { useStackActions } from "@/lib/useStackActions";
import sheet from "./Sheet.module.css";
import b from "./StackBuckets.module.css";

type MyBucket = { id: string; name: string; emoji: string; color: string };
/** One of your copies of a pick from this Stack, and its bucket (null: Unsorted). A pick can be in several buckets. */
type MyItem = { id: string; bucketId: string | null };
type Pick = { id: string; heading: string };
type Open = null | { kind: "save" } | { kind: "bucket"; pick: Pick } | { kind: "all" };

const lastKey = (viewer: string) => `stack:lastBucket:${viewer}`;
const readLast = (viewer: string) => {
  try {
    return localStorage.getItem(lastKey(viewer));
  } catch {
    return null;
  }
};

/**
 * Saving picks to your buckets from a Stack page (plan PR 18c, pack 24–28; bucket tools § 11: a pick can be in several
 * buckets), in both looks. A pick's bookmark (plain) or a press and hold (party) opens "Save to a bucket" straight away:
 * a first save adds the pick to the bucket tapped and closes, with "Added to {bucket}"; a saved pick's sheet ticks every
 * bucket it's in, and a tap adds it to or takes it out of that bucket. "Save all N picks" (Save all, or Save's second
 * row) adds every pick to the bucket tapped. "Use it for the rest of this Stack" makes the bucket tapped this Stack's
 * save target until Stop or leaving the Stack. Signed out, each of these asks you to sign in first, then carries on.
 */
export function useStackBuckets(stack: Stack, picks: ViewLine[], openChoose = false) {
  const { viewer, requireAuth } = useAuth();
  const toast = useToast();
  const [buckets, setBuckets] = useState<MyBucket[]>([]);
  const [items, setItems] = useState<Map<string, MyItem[]>>(() => new Map());
  // Whose saved picks `items` holds, once read.
  const [itemsFor, setItemsFor] = useState<string | null>(null);
  const [counts, setCounts] = useState<Map<string, { left: number; done: number }>>(() => new Map());
  // Opened as ?choose=picks (the link page's "Save these picks to your bucket list", once signed in): Save all.
  const [open, setOpen] = useState<Open>(() => (openChoose && viewer ? { kind: "all" } : null));
  // The save target (pack 28): this Stack only; dropped on Stop, on leaving and when the Stack changes.
  const [target, setTarget] = useState<{ stack: string; bucket: string } | null>(null);
  const viewerId = viewer?.id ?? null;
  // The account signed in now, for answers that arrive after a change of account.
  const viewerNow = useRef(viewerId);
  useEffect(() => {
    viewerNow.current = viewerId;
  }, [viewerId]);

  // Your buckets (with their counts) and which of this Stack's picks are in them; read again after every change.
  const load = useCallback(async () => {
    if (!viewerId) return;
    const sb = createClient();
    const failed = { data: null, error: { message: "no answer" } };
    const [bk, it, tiles] = await Promise.all([
      sb.from("buckets").select("id,name,emoji,color").eq("owner_id", viewerId).order("created_at", { ascending: false }).then((r) => r, () => failed),
      sb.from("bucket_items").select("id,pick_id,bucket_id,created_at").eq("owner_id", viewerId).eq("stack_id", stack.id).order("created_at", { ascending: false }).then((r) => r, () => failed),
      sb.rpc("bucket_tiles", { p_owner: viewerId }).then((r) => r, () => failed),
    ]);
    // An answer for an account that's no longer signed in is dropped.
    if (viewerNow.current !== viewerId) return;
    if (!bk.error) setBuckets((bk.data ?? []) as MyBucket[]);
    if (!tiles.error)
      setCounts(new Map(((tiles.data ?? []) as { id: string; left_count: number; done_count: number }[]).map((t) => [t.id, { left: t.left_count, done: t.done_count }])));
    if (!it.error) {
      const m = new Map<string, MyItem[]>();
      for (const r of (it.data ?? []) as { id: string; pick_id: string | null; bucket_id: string | null }[]) {
        if (!r.pick_id) continue;
        m.set(r.pick_id, [...(m.get(r.pick_id) ?? []), { id: r.id, bucketId: r.bucket_id ?? null }]);
      }
      setItems(m);
      setItemsFor(viewerId);
    }
  }, [viewerId, stack.id]);
  // Another account (or signed out): nothing of the last one's buckets or items.
  const [shownFor, setShownFor] = useState(viewerId);
  if (shownFor !== viewerId) {
    setShownFor(viewerId);
    setBuckets([]);
    setItems(new Map());
    setItemsFor(null);
    setCounts(new Map());
    setTarget(null);
  }
  const itemsLoaded = !!viewerId && itemsFor === viewerId;
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reads once signed in (load does nothing signed out)
    void load();
  }, [load]);

  const pickOf = useCallback((id: string): Pick | null => {
    const ln = picks.find((l) => l.id === id);
    return ln ? { id, heading: ln.head } : null;
  }, [picks]);

  // Back from a Google sign-in started here: the sheet that asked opens.
  useResume(`bucketsave:${stack.id}`, () => setOpen({ kind: "save" }));
  useResume(`bucketall:${stack.id}`, () => setOpen({ kind: "all" }));
  useResume(`bucketchoose:${stack.id}`, () => setOpen({ kind: "all" }));
  useResume(`bucketpick:${stack.id}`, (id) => {
    const p = id ? pickOf(id) : null;
    if (p) setOpen({ kind: "bucket", pick: p });
  });
  // ?choose=picks is used once: it leaves the address, so a reload or Back doesn't open it again.
  useEffect(() => {
    if (!openChoose) return;
    const url = new URL(window.location.href);
    if (!url.searchParams.has("choose")) return;
    url.searchParams.delete("choose");
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
  }, [openChoose]);

  const targetBucket = target && target.stack === stack.id ? (buckets.find((x) => x.id === target.bucket) ?? null) : null;
  const sheetBuckets = (): SheetBucket[] => buckets.map((x) => ({ ...x, left: counts.get(x.id)?.left ?? 0, done: counts.get(x.id)?.done ?? 0 }));
  const remember = (id: string) => {
    if (!viewerId) return;
    try {
      localStorage.setItem(lastKey(viewerId), id);
    } catch {}
  };
  /** Adds these picks to a bucket (a copy each; a pick it has is kept); an error message, or null. */
  const addTo = async (bucketId: string, ids: string[]) => {
    const { error } = await createClient()
      .rpc("add_bucket_picks", { p_bucket: bucketId, p_picks: ids.map((id) => ({ stack: stack.id, pick: id })) })
      .then((r) => r, () => ({ error: { code: "", message: "no answer" } }));
    if (error) return error.code === "P0002" ? "That pick isn't available any more." : "Couldn't add it. Try again.";
    remember(bucketId);
    return null;
  };
  const removeItem = async (itemId: string) => {
    const { error } = await createClient()
      .rpc("remove_bucket_items", { p_items: [itemId] })
      .then((r) => r, () => ({ error: { message: "no answer" } }));
    return error ? "Couldn't remove it. Try again." : null;
  };

  /** A pick's bookmark (plain) or a hold (party): with a save target on, a pick not in it yet goes straight there;
   *  otherwise the bucket sheet opens. */
  const openBucket = (id: string) => {
    const p = pickOf(id);
    if (!p) return;
    requireAuth(
      () => {
        const mine = items.get(id) ?? [];
        if (targetBucket && itemsLoaded && !mine.length) {
          void addTo(targetBucket.id, [id]).then((err) => {
            if (err) toast(err);
            void load();
          });
          return;
        }
        setOpen({ kind: "bucket", pick: p });
      },
      "Sign in to add picks to your bucket list.",
      `bucketpick:${stack.id}:${id}`,
    );
  };
  const { bind, swallowed } = useHold(openBucket, { throughLinks: true });
  const openAll = () => requireAuth(() => setOpen({ kind: "all" }), "Sign in to add picks to your bucket list.", `bucketall:${stack.id}`);
  const openSave = () => requireAuth(() => setOpen({ kind: "save" }), "Sign in to save stacks.", `bucketsave:${stack.id}`);
  const onCreated = (bk: SheetBucket) => {
    if (viewerNow.current !== viewerId) return;
    setBuckets((xs) => (xs.some((x) => x.id === bk.id) ? xs : [{ id: bk.id, name: bk.name, emoji: bk.emoji, color: bk.color }, ...xs]));
  };

  const sheets = (
    <>
      {open?.kind === "save" && (
        <BackOverlay name="bucketSave" onClosed={() => setOpen(null)}>
          {(close) => <SaveSheet stack={stack} close={close} onChoose={() => close(() => setOpen({ kind: "all" }))} />}
        </BackOverlay>
      )}
      {open?.kind === "bucket" && viewerId && (
        <BackOverlay name="bucketSheet" onClosed={() => setOpen(null)}>
          {(close) => {
            const pick = open.pick;
            const mine = items.get(pick.id) ?? [];
            const inBuckets = mine.map((i) => i.bucketId).filter((x): x is string => !!x);
            return (
              <BucketSheet
                title="Save to a bucket"
                subtitle={mine.length ? `${pick.heading} · in ${mine.length === 1 ? "1 bucket" : `${mine.length} buckets`}` : pick.heading}
                buckets={sheetBuckets()}
                lastId={readLast(viewerId)}
                checked={inBuckets}
                done={mine.length > 0}
                keepSwitch={mine.length === 0}
                close={close}
                onCreated={onCreated}
                onTap={async (bk, keep) => {
                  // A saved pick: a ticked bucket takes it out of that bucket only; another adds it there too.
                  if (mine.length) {
                    const there = mine.find((i) => i.bucketId === bk.id);
                    const err = there ? await removeItem(there.id) : await addTo(bk.id, [pick.id]);
                    await load();
                    return err;
                  }
                  // A first save: added, the sheet closes, and the toast says where.
                  const err = await addTo(bk.id, [pick.id]);
                  if (err) return err;
                  void load();
                  if (keep) setTarget({ stack: stack.id, bucket: bk.id });
                  close(() => toast(`Added to ${bk.name}`, undefined, { emoji: bk.emoji, color: bk.color }));
                  return null;
                }}
              />
            );
          }}
        </BackOverlay>
      )}
      {open?.kind === "all" && viewerId && (
        <BackOverlay name="bucketAll" onClosed={() => setOpen(null)}>
          {(close) => {
            const ids = picks.map((l) => l.id).filter((id): id is string => !!id);
            const n = ids.length === 1 ? "1 pick" : `${ids.length} picks`;
            return (
              <BucketSheet
                title={`Save all ${n}`}
                subtitle={stack.title}
                buckets={sheetBuckets()}
                lastId={readLast(viewerId)}
                checked={[]}
                done={false}
                keepSwitch={false}
                close={close}
                onCreated={onCreated}
                onTap={async (bk) => {
                  if (!ids.length) return "This Stack has no picks to save.";
                  const err = await addTo(bk.id, ids);
                  if (err) return err;
                  void load();
                  close(() => toast(`Added ${n} to ${bk.name}`, undefined, { emoji: bk.emoji, color: bk.color }));
                  return null;
                }}
              />
            );
          }}
        </BackOverlay>
      )}
    </>
  );

  const savingPill = targetBucket ? (
    <SavingPill
      bucket={targetBucket}
      count={[...items.values()].filter((xs) => xs.some((i) => i.bucketId === targetBucket.id)).length}
      onStop={() => setTarget(null)}
    />
  ) : null;

  return {
    openSave,
    /** A pick's bookmark (plain): the bucket sheet. */
    openPick: openBucket,
    /** Save all: "Save all N picks". */
    openAll,
    sheets,
    savingPill,
    marked: (ln: ViewLine) => !!ln.id && (items.get(ln.id)?.length ?? 0) > 0,
    /** The colour a saved pick's bookmark fills with: the bucket it was last added to (plain). */
    bookmarkColor: (ln: ViewLine) => {
      const first = ln.id ? items.get(ln.id)?.[0] : undefined;
      return first?.bucketId ? buckets.find((x) => x.id === first.bucketId)?.color : undefined;
    },
    pickProps: (ln: ViewLine): React.HTMLAttributes<HTMLDivElement> | undefined =>
      ln.id
        ? ({
            ...bind(ln.id),
            // A hold's release isn't a tap on the pick's link.
            onClickCapture: (e: React.MouseEvent) => {
              if (!swallowed()) return;
              e.preventDefault();
              e.stopPropagation();
            },
            "data-holdable": true,
          } as React.HTMLAttributes<HTMLDivElement>)
        : undefined,
  };
}

/** Save on the Stack page (screen 10): Save Stack (or Unsave Stack), and every pick into a bucket. */
function SaveSheet({ stack, close, onChoose }: { stack: Stack; close: (then?: () => void) => void; onChoose: () => void }) {
  const e = useEngagement(stack);
  const a = useStackActions();
  const toast = useToast();
  return (
    <div className={sheet.scrim} onClick={() => close()}>
      <div className={b.sheet} onClick={(ev) => ev.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="save-ask-title">
        <div className={sheet.grabber} />
        <h2 id="save-ask-title" className={b.title}>
          {e.saved ? "Saved" : "Save"}
        </h2>
        <div className={b.card}>
          <button
            type="button"
            className={b.row}
            onClick={() =>
              close(() => {
                a.toggleSave(stack.id, e);
                toast(e.saved ? "Removed from Saved" : "Saved");
              })
            }
          >
            <span className={b.rowIcon} data-tone="pink" aria-hidden>
              <BarIcon kind="save" on={e.saved} size={20} />
            </span>
            <span className={b.rowText}>
              <span className={b.rowLabel}>{e.saved ? "Unsave Stack" : "Save Stack"}</span>
              <span className={b.rowHint}>{e.saved ? "Remove it from your Saved tab" : "Keep the whole Stack in your Saved tab"}</span>
            </span>
          </button>
          <button type="button" className={b.row} onClick={onChoose}>
            <span className={b.rowIcon} data-tone="yellow" aria-hidden>
              🪣
            </span>
            <span className={b.rowText}>
              <span className={b.rowLabel}>Save all picks to a bucket</span>
              <span className={b.rowHint}>Every pick in this Stack, into one bucket</span>
            </span>
          </button>
        </div>
        <button type="button" className={b.cancel} onClick={() => close()}>
          Cancel
        </button>
      </div>
    </div>
  );
}
