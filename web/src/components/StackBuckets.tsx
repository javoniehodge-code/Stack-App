"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth, useResume, useToast } from "@/components/AppProviders";
import BackOverlay from "@/components/BackOverlay";
import type { ViewLine } from "@/components/StackView";
import BucketSheet, { type SheetBucket } from "./BucketSheet";
import { createClient } from "@/lib/supabase/client";
import { SUPABASE_KEY, SUPABASE_URL } from "@/lib/supabase/env";
import { useBackClose } from "@/lib/useBackClose";
import type { Stack } from "@/lib/types";

type MyBucket = { id: string; name: string; emoji: string; color: string };
/** One of your copies of a pick from this Stack, and its bucket (null: Unsorted). A pick can be in several buckets;
 *  newest first. */
type MyItem = { id: string; bucketId: string | null };
type Pick = { id: string; heading: string };
type Open = null | { kind: "many"; ids: string[] } | { kind: "pick"; pick: Pick };
type Undo = { made: string[]; back: { id: string; from: string | null; done_at: string | null; position: number }[] };

// The buckets you saved into, most recent first (this device). The old single "last bucket" key seeds it.
const recentKey = (viewer: string) => `stack:recentBuckets:${viewer}`;
const lastKey = (viewer: string) => `stack:lastBucket:${viewer}`;
export function readRecent(viewer: string): string[] {
  try {
    const raw = localStorage.getItem(recentKey(viewer));
    const list = raw ? (JSON.parse(raw) as unknown) : null;
    if (Array.isArray(list)) return list.filter((x): x is string => typeof x === "string");
    const last = localStorage.getItem(lastKey(viewer));
    return last ? [last] : [];
  } catch {
    return [];
  }
}
function remember(viewer: string, ids: string[]) {
  try {
    const list = [...ids, ...readRecent(viewer).filter((x) => !ids.includes(x))].slice(0, 50);
    localStorage.setItem(recentKey(viewer), JSON.stringify(list));
    if (ids[0]) localStorage.setItem(lastKey(viewer), ids[0]);
  } catch {}
}

/**
 * Saving picks to your buckets from a Stack page (docs/packs/stack-page/stack-page-spec.md), in every look. No save
 * button on a pick: Select (in the bar) starts select mode, where a tap anywhere on a row ticks it; "Save N to
 * bucket…" opens the bucket sheet, where several buckets can be ticked, and Save adds every selected pick to every
 * ticked bucket (§ 2–4), with Undo. A saved pick shows a bookmark in its newest bucket's colour; tapping it opens the
 * same sheet for that pick with its buckets ticked, where a tap adds or removes it straight away (§ 5). Signed out,
 * Select asks you to sign in first, then starts select mode (also ?choose=picks, from the link page, § 7).
 */
export function useStackBuckets(stack: Stack, picks: ViewLine[], openChoose = false) {
  const { viewer, requireAuth } = useAuth();
  const toast = useToast();
  const [buckets, setBuckets] = useState<MyBucket[]>([]);
  const [allItems, setItems] = useState<Map<string, MyItem[]>>(() => new Map());
  // Copies waiting out a removal's Undo (select mode's cleared checks): hidden until removed for good.
  const [hidden, setHidden] = useState<Set<string>>(() => new Set());
  const items = hidden.size
    ? new Map([...allItems].map(([k, v]) => [k, v.filter((i) => !hidden.has(i.id))] as const).filter(([, v]) => v.length))
    : allItems;
  const [counts, setCounts] = useState<Map<string, { left: number; done: number }>>(() => new Map());
  const [open, setOpen] = useState<Open>(null);
  // Select mode (§ 2): on from ?choose=picks once signed in, with nothing selected.
  const [selecting, setSelecting] = useState(() => openChoose && !!viewer);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  // Saved picks whose check was cleared in this select mode.
  const [cleared, setCleared] = useState<Set<string>>(() => new Set());
  const viewerId = viewer?.id ?? null;
  // The account signed in now, for answers that arrive after a change of account.
  const viewerNow = useRef(viewerId);
  useEffect(() => {
    viewerNow.current = viewerId;
  }, [viewerId]);

  // Your buckets (with their counts) and which of this Stack's picks are in them; read again after every change. It
  // answers with the picks' copies as read (null if it couldn't), so a save can tell which copies it made (Undo).
  const load = useCallback(async (): Promise<Map<string, MyItem[]> | null> => {
    if (!viewerId) return null;
    const sb = createClient();
    const failed = { data: null, error: { message: "no answer" } };
    const [bk, it, tiles] = await Promise.all([
      sb.from("buckets").select("id,name,emoji,color").eq("owner_id", viewerId).order("created_at", { ascending: false }).then((r) => r, () => failed),
      sb.from("bucket_items").select("id,pick_id,bucket_id,created_at").eq("owner_id", viewerId).eq("stack_id", stack.id).order("created_at", { ascending: false }).then((r) => r, () => failed),
      sb.rpc("bucket_tiles", { p_owner: viewerId }).then((r) => r, () => failed),
    ]);
    // An answer for an account that's no longer signed in is dropped.
    if (viewerNow.current !== viewerId) return null;
    if (!bk.error) setBuckets((bk.data ?? []) as MyBucket[]);
    if (!tiles.error)
      setCounts(new Map(((tiles.data ?? []) as { id: string; left_count: number; done_count: number }[]).map((t) => [t.id, { left: t.left_count, done: t.done_count }])));
    if (it.error) return null;
    const m = new Map<string, MyItem[]>();
    for (const r of (it.data ?? []) as { id: string; pick_id: string | null; bucket_id: string | null }[]) {
      if (!r.pick_id) continue;
      m.set(r.pick_id, [...(m.get(r.pick_id) ?? []), { id: r.id, bucketId: r.bucket_id ?? null }]);
    }
    setItems(m);
    return m;
  }, [viewerId, stack.id]);
  // Another account (or signed out): nothing of the last one's buckets or items, and no select mode.
  const [shownFor, setShownFor] = useState(viewerId);
  if (shownFor !== viewerId) {
    setShownFor(viewerId);
    setBuckets([]);
    setItems(new Map());
    setCounts(new Map());
    setSelected(new Set());
    if (!viewerId) setSelecting(false);
  }
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reads once signed in (load does nothing signed out)
    void load();
  }, [load]);

  const pickOf = useCallback(
    (id: string): Pick | null => {
      const ln = picks.find((l) => l.id === id);
      return ln ? { id, heading: ln.head } : null;
    },
    [picks],
  );
  const ids = picks.map((l) => l.id).filter((id): id is string => !!id);

  // Back from a Google sign-in started here: select mode, or the sheet for the pick that asked.
  useResume(`bucketselect:${stack.id}`, () => setSelecting(true));
  useResume(`bucketchoose:${stack.id}`, () => setSelecting(true));
  useResume(`bucketpick:${stack.id}`, (id) => {
    const p = id ? pickOf(id) : null;
    if (p) setOpen({ kind: "pick", pick: p });
  });
  // ?choose=picks is used once: it leaves the address, so a reload or Back doesn't open it again.
  useEffect(() => {
    if (!openChoose) return;
    const url = new URL(window.location.href);
    if (!url.searchParams.has("choose")) return;
    url.searchParams.delete("choose");
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
  }, [openChoose]);

  const sheetBuckets = (): SheetBucket[] => buckets.map((x) => ({ ...x, left: counts.get(x.id)?.left ?? 0, done: counts.get(x.id)?.done ?? 0 }));
  /** Saves these picks into a bucket (one bucket per pick: a pick in another bucket moves here, a pick it has is
   *  kept). An error message, or what Undo needs: the ids of the copies this call made and the copies it moved, with
   *  where they were (null when the server doesn't say). */
  const addTo = async (bucketId: string, pickIds: string[]): Promise<{ err: string } | { undo: Undo | null }> => {
    const { data, error } = await createClient()
      .rpc("add_bucket_picks", { p_bucket: bucketId, p_picks: pickIds.map((id) => ({ stack: stack.id, pick: id })) })
      .then((r) => r, () => ({ data: null, error: { code: "", message: "no answer" } }));
    if (error) return { err: error.code === "P0002" ? "That pick isn't available any more." : "Couldn't save it. Try again." };
    if (viewerId) remember(viewerId, [bucketId]);
    const d = data as { ids?: unknown; back?: unknown; moved?: number } | null;
    const made = Array.isArray(d?.ids) ? d.ids.filter((x): x is string => typeof x === "string") : null;
    // A moved copy can only be undone with its done time and place (20261227000000); without them, no Undo.
    const back = Array.isArray(d?.back) && (d.back as Record<string, unknown>[]).every((b) => "done_at" in b && "position" in b) ? (d.back as Undo["back"]) : (d?.moved ?? 0) > 0 ? null : [];
    return { undo: made && back ? { made, back } : null };
  };
  const removeItems = async (itemIds: string[]) => {
    const { error } = await createClient()
      .rpc("remove_bucket_items", { p_items: itemIds })
      .then((r) => r, () => ({ error: { message: "no answer" } }));
    return error ? "Couldn't remove it. Try again." : null;
  };

  // The removal waiting out its Undo. The end of the toast, a new removal, or leaving the page removes them for good.
  const pending = useRef<{ ids: string[]; timer: ReturnType<typeof setTimeout> } | null>(null);
  // The signed-in token, kept ready: a page that's going away can't wait for the client to look it up.
  const token = useRef<string | null>(null);
  useEffect(() => {
    if (!viewerId) return;
    void createClient()
      .auth.getSession()
      .then(({ data }) => (token.current = data.session?.access_token ?? null));
  }, [viewerId]);
  const flush = useCallback(
    (leaving?: boolean) => {
      const p = pending.current;
      if (!p) return;
      pending.current = null;
      clearTimeout(p.timer);
      // Leaving the page: a keepalive request goes out at once and outlives the page.
      if (leaving && token.current) {
        void fetch(`${SUPABASE_URL}/rest/v1/rpc/remove_bucket_items`, {
          method: "POST",
          keepalive: true,
          headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${token.current}`, "Content-Type": "application/json" },
          body: JSON.stringify({ p_items: p.ids }),
        }).catch(() => {});
        return;
      }
      void removeItems(p.ids).then((err) => {
        if (err) toast(err);
        void load().then(() => setHidden((h) => new Set([...h].filter((id) => !p.ids.includes(id)))));
      });
    },
    [toast, load],
  );
  useEffect(() => {
    const leave = () => flush(true);
    const hide = () => {
      if (document.visibilityState === "hidden") flush(true);
    };
    window.addEventListener("pagehide", leave);
    document.addEventListener("visibilitychange", hide);
    return () => {
      window.removeEventListener("pagehide", leave);
      document.removeEventListener("visibilitychange", hide);
      // Leaving the Stack inside the app: remove now.
      flush();
    };
  }, [flush]);
  const scheduleRemove = (itemIds: string[]) => {
    flush();
    if (!itemIds.length) return;
    setHidden((h) => new Set([...h, ...itemIds]));
    pending.current = { ids: itemIds, timer: setTimeout(() => flush(), 5200) };
  };
  const cancelRemove = () => {
    const p = pending.current;
    if (!p) return;
    pending.current = null;
    clearTimeout(p.timer);
    setHidden((h) => new Set([...h].filter((id) => !p.ids.includes(id))));
  };

  const startSelect = () =>
    requireAuth(
      () => {
        setSelected(new Set());
        setCleared(new Set());
        setSelecting(true);
      }, "Sign in to save picks to your bucket list.", `bucketselect:${stack.id}`);
  // Back (browser or phone) leaves select mode; every other way out steps back over its history entry first.
  const leaveSelect = useBackClose(
    "stackSelect",
    useCallback(() => {
      setSelecting(false);
      setSelected(new Set());
    }, []),
    selecting,
  );
  const endSelect = () => leaveSelect();
  // Select mode shows the picks already saved with a filled check, but not selected (Javonie, Dec 16): you select
  // others for another bucket. A tap on a saved one clears its check; a second tap selects it, to save it somewhere
  // else (it moves: one bucket per pick). Clearing alone changes nothing saved.
  const savedShown = new Set(ids.filter((id) => (items.get(id)?.length ?? 0) > 0 && !cleared.has(id) && !selected.has(id)));
  const toggle = (id: string) => {
    if (savedShown.has(id)) return setCleared((c) => new Set(c).add(id));
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  };
  // Saved picks whose check was cleared and not selected again: taken out of their bucket when you save or remove.
  const removing = ids.filter((id) => cleared.has(id) && !selected.has(id) && (items.get(id)?.length ?? 0) > 0);
  const itemsOf = (pickIds: string[]) => pickIds.flatMap((id) => (items.get(id) ?? []).map((i) => i.id));
  /** "Remove N from bucket" (nothing selected, some checks cleared): out of their buckets, with Undo. */
  const removeCleared = () => {
    const n = removing.length;
    if (!n) return;
    scheduleRemove(itemsOf(removing));
    endSelect();
    toast(`Removed ${n} from your bucket${n === 1 ? "" : "s"}`, { label: "Undo", run: cancelRemove }, undefined, 5000);
  };
  // Select all takes every pick not showing as saved.
  const selectable = ids.filter((id) => !savedShown.has(id));
  const allSelected = selectable.length > 0 && selectable.every((id) => selected.has(id));
  const selectAll = () => setSelected(allSelected ? new Set() : new Set(selectable));
  /** "Save N to bucket…": the bucket sheet for the selected picks. */
  const saveSelected = () => {
    const list = ids.filter((id) => selected.has(id));
    if (list.length) setOpen({ kind: "many", ids: list });
  };

  /** A saved pick's bookmark (§ 5; swipe left too, PR B): the sheet for that pick. */
  const openPick = (id: string) => {
    const p = pickOf(id);
    if (!p) return;
    requireAuth(() => setOpen({ kind: "pick", pick: p }), "Sign in to save picks to your bucket list.", `bucketpick:${stack.id}:${id}`);
  };
  const onCreated = (bk: SheetBucket) => {
    if (viewerNow.current !== viewerId) return;
    setBuckets((xs) => (xs.some((x) => x.id === bk.id) ? xs : [{ id: bk.id, name: bk.name, emoji: bk.emoji, color: bk.color }, ...xs]));
  };

  /** Saves `pickIds` into a bucket; then the toast ("Saved 2 to Italy summer") with Undo, which removes the copies
   *  this save made and puts the ones it moved back where they were (a pick already in the bucket stays). */
  const saveMany = async (pickIds: string[], bucketId: string) => {
    const gone = itemsOf(removing);
    const r = await addTo(bucketId, pickIds);
    if ("err" in r) {
      void load();
      return r.err;
    }
    await load();
    const bk = buckets.find((x) => x.id === bucketId);
    const n = pickIds.length;
    const undo = r.undo;
    // The cleared ones leave their buckets too, after the toast's Undo.
    scheduleRemove(gone);
    const k = removing.length;
    return {
      msg: `Saved ${n} to ${bk?.name ?? "your bucket"}${gone.length ? ` · removed ${k}` : ""}`,
      icon: bk ? { emoji: bk.emoji, color: bk.color } : undefined,
      undo:
        (undo && (undo.made.length || undo.back.length)) || gone.length
          ? () => {
              cancelRemove();
              if (!undo || (!undo.made.length && !undo.back.length)) return;
              void undoSave(undo).then((err) => {
                if (err) toast(err);
                void load();
              });
            }
          : null,
    };
  };
  /** Undo of a save, on the server (owner only): its new copies go; moved ones go back to the bucket and place they
   *  left with their done time exactly as it was. */
  const undoSave = async ({ made, back }: Undo) => {
    const { error } = await createClient()
      .rpc("undo_bucket_save", { p_made: made, p_back: back })
      .then((r) => r, () => ({ error: { message: "no answer" } }));
    return error ? "Couldn't undo it. Try again." : null;
  };

  const sheets = (
    <>
      {open?.kind === "many" && viewerId && (
        <BackOverlay name="bucketMany" onClosed={() => setOpen(null)}>
          {(close) => {
            const n = open.ids.length;
            return (
              <BucketSheet
                title={`Save ${n === 1 ? "1 pick" : `${n} picks`}`}
                subtitle="Pick a bucket"
                buckets={sheetBuckets()}
                lastId={null}
                order={readRecent(viewerId)}
                checked={[]}
                done={false}
                keepSwitch={false}
                close={close}
                onCreated={onCreated}
                save={{
                  label: () => "Save to bucket",
                  onSave: async (bucketIds) => {
                    const r = await saveMany(open.ids, bucketIds[0]);
                    if (typeof r === "string") return r;
                    close(() => {
                      endSelect();
                      toast(r.msg, r.undo ? { label: "Undo", run: r.undo } : undefined, r.icon, 5000);
                    });
                    return null;
                  },
                }}
              />
            );
          }}
        </BackOverlay>
      )}
      {open?.kind === "pick" && viewerId && (
        <BackOverlay name="bucketPick" onClosed={() => setOpen(null)}>
          {(close) => {
            const pick = open.pick;
            const mine = items.get(pick.id) ?? [];
            return (
              <BucketSheet
                title={pick.heading || "Save to a bucket"}
                subtitle="Pick a bucket"
                buckets={sheetBuckets()}
                lastId={null}
                order={readRecent(viewerId)}
                checked={mine.map((i) => i.bucketId).filter((x): x is string => !!x)}
                done
                keepSwitch={false}
                close={close}
                onCreated={onCreated}
                // Ticking adds the pick to that bucket, unticking takes it out (of that bucket only).
                onTap={async (bk) => {
                  const there = mine.find((i) => i.bucketId === bk.id);
                  // One bucket per pick: a tap on another bucket moves it there; on its bucket, takes it out.
                  const r = there ? await removeItems([there.id]) : await addTo(bk.id, [pick.id]);
                  await load();
                  return typeof r === "string" ? r : r && "err" in r ? r.err : null;
                }}
              />
            );
          }}
        </BackOverlay>
      )}
    </>
  );

  // Swipe (§ 6). Right: straight into the last bucket you saved to ("Saved to Italy summer · Change"); with none yet, the
  // sheet. Left (a full swipe, or Save to… once open): the sheet for that pick.
  const recent = viewerId ? readRecent(viewerId) : [];
  const lastBucket = recent.map((id) => buckets.find((x) => x.id === id)).find((x) => !!x) ?? null;
  const quickSave = (id: string) => {
    if (!viewerId) return;
    const b = lastBucket;
    if (!b) return openPick(id);
    // One bucket per pick: a pick in another bucket moves there.
    void addTo(b.id, [id]).then((r) => {
      void load();
      if ("err" in r) return toast(r.err);
      toast(`Saved to ${b.name}`, { label: "Change", run: () => openPick(id) }, { emoji: b.emoji, color: b.color }, 5000);
    });
  };

  /** The bucket a saved pick's bookmark shows: the one it was saved to most recently (§ 4). */
  const newestBucket = (ln: ViewLine) => {
    const list = ln.id ? (items.get(ln.id) ?? []) : [];
    for (const i of list) {
      const b = i.bucketId ? buckets.find((x) => x.id === i.bucketId) : undefined;
      if (b) return b;
    }
    return undefined;
  };

  return {
    sheets,
    openPick,
    /** Swipe right (§ 6): the last bucket you saved to (null: none yet), and saving a pick there. */
    lastBucket,
    quickSave,
    /** Select mode (§ 2). */
    selecting,
    selected,
    savedShown,
    /** Saved picks cleared in select mode: they leave their buckets on Save or Remove. */
    removing: removing.length,
    removeCleared,
    toggle,
    startSelect,
    endSelect,
    selectAll,
    allSelected,
    saveSelected,
    /** A pick in one of your buckets (its bookmark shows). */
    marked: (ln: ViewLine) => !!ln.id && (items.get(ln.id)?.length ?? 0) > 0,
    /** The colour a saved pick's bookmark fills with: the bucket it was last added to. */
    bookmarkColor: (ln: ViewLine) => newestBucket(ln)?.color,
  };
}
