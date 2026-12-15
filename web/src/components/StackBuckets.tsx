"use client";

import { BarIcon } from "./BarIcons";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth, useResume, useToast } from "@/components/AppProviders";
import BackOverlay from "@/components/BackOverlay";
import type { ViewLine } from "@/components/StackView";
import { useHold } from "@/app/profile/useHold";
import { MAX_BUCKET_NAME, UNSORTED_EMOJI, type BucketVisibility } from "@/lib/buckets";
import { oneLine, suggestColor, suggestEmoji } from "@/lib/format";
import { useEngagement } from "@/lib/store";
import { createClient } from "@/lib/supabase/client";
import type { Stack } from "@/lib/types";
import { useBackClose } from "@/lib/useBackClose";
import { useStackActions } from "@/lib/useStackActions";
import sheet from "./Sheet.module.css";
import b from "./StackBuckets.module.css";

type MyBucket = { id: string; name: string; emoji: string; color: string; visibility: BucketVisibility };
/** One of your items from this Stack: which bucket it's in (null: Unsorted). */
type MyItem = { id: string; bucketId: string | null };
type Pick = { id: string; heading: string };
type Open = null | { kind: "save" } | { kind: "menu"; pick: Pick } | { kind: "choose"; picks: Pick[]; change?: boolean; removed?: string[] };
/** Select mode's changes: picks newly ticked, and picks of yours unticked. */
type Edit = { added: Set<string>; removed: Set<string> };
const fresh = (): Edit => ({ added: new Set(), removed: new Set() });

const lastKey = (viewer: string) => `stack:lastBucket:${viewer}`;
const readLast = (viewer: string) => {
  try {
    return localStorage.getItem(lastKey(viewer));
  } catch {
    return null;
  }
};
const label = (bk: { emoji: string; name: string }) => `${bk.emoji} ${bk.name}`;

/**
 * Adding picks to your bucket list from a Stack page (Phase 4, PR 3; handoff § 2, screens 09–14). No per-pick button:
 * Save asks first (Save Stack / Choose picks for my bucket list), and pressing and holding a pick opens its menu (Add
 * to bucket list or Change bucket, Select more picks, Remove from bucket list). Select mode ticks picks, then the
 * choose-bucket sheet adds them (with an inline New bucket). Picks you've added show a small 🪣. Signed out, each of
 * these asks you to sign in first, then carries on.
 *
 * Returns what the Stack page wires in: handlers and marks for the picks, the select state, the select bar (in place
 * of the action row), Save's handler and the sheets.
 */
export function useStackBuckets(stack: Stack, picks: ViewLine[], openChoose = false) {
  const { viewer, requireAuth } = useAuth();
  const toast = useToast();
  const [buckets, setBuckets] = useState<MyBucket[]>([]);
  const [items, setItems] = useState<Map<string, MyItem>>(() => new Map());
  // Whose saved picks `items` holds, once read: select mode waits for them, so a tap is never taken as adding a pick
  // that's already saved (it would then be both added and removed).
  const [itemsFor, setItemsFor] = useState<string | null>(null);
  // The last read of them failed (shown in select mode with Try again, until a read succeeds).
  const [itemsFailed, setItemsFailed] = useState(false);
  const [open, setOpen] = useState<Open>(null);
  // Select mode, as changes to what's in your bucket list (Dec 9): picks already in it start ticked; `added` are newly
  // ticked, `removed` are ones of yours unticked. Kept relative to your items, so it holds while they load.
  // Opened as ?choose=picks (the link page's "Save these picks to your bucket list", once signed in): choosing picks.
  const [selecting, setSelecting] = useState<null | Edit>(() => (openChoose && viewer ? fresh() : null));
  // The select bar's own way out (it steps back over its history entry), once it's showing.
  const endSelect = useRef<((then?: () => void) => void) | null>(null);
  const viewerId = viewer?.id ?? null;
  // The account signed in now, for answers that arrive after a change of account.
  const viewerNow = useRef(viewerId);
  useEffect(() => {
    viewerNow.current = viewerId;
  }, [viewerId]);

  // Your buckets and which of this Stack's picks are in them; read again after every change.
  const load = useCallback(async () => {
    if (!viewerId) return;
    const sb = createClient();
    const failed = { data: null, error: { message: "no answer" } };
    const [bk, it] = await Promise.all([
      sb.from("buckets").select("id,name,emoji,color,visibility").eq("owner_id", viewerId).order("created_at", { ascending: false }).then((r) => r, () => failed),
      sb.from("bucket_items").select("id,pick_id,bucket_id").eq("owner_id", viewerId).eq("stack_id", stack.id).then((r) => r, () => failed),
    ]);
    // An answer for an account that's no longer signed in is dropped.
    if (viewerNow.current !== viewerId) return;
    if (!bk.error) setBuckets((bk.data ?? []) as MyBucket[]);
    if (!it.error) {
      setItems(new Map((it.data ?? []).map((r) => [r.pick_id as string, { id: r.id as string, bucketId: (r.bucket_id as string | null) ?? null }])));
      setItemsFor(viewerId);
      setItemsFailed(false);
    } else setItemsFailed(true);
  }, [viewerId, stack.id]);
  // Another account (or signed out): nothing of the last one's buckets or items.
  const [shownFor, setShownFor] = useState(viewerId);
  if (shownFor !== viewerId) {
    setShownFor(viewerId);
    setBuckets([]);
    setItems(new Map());
    setItemsFor(null);
    setItemsFailed(false);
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

  // Back from a Google sign-in started here: the Save sheet or the pick's menu opens.
  useResume(`bucketsave:${stack.id}`, () => setOpen({ kind: "save" }));
  // Back from Google, started by the link page's bucket-list button: choosing picks.
  useResume(`bucketchoose:${stack.id}`, () => setSelecting(fresh()));
  // ?choose=picks is used once: it leaves the address, so a reload or Back doesn't choose again.
  useEffect(() => {
    if (!openChoose) return;
    const url = new URL(window.location.href);
    if (!url.searchParams.has("choose")) return;
    url.searchParams.delete("choose");
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
  }, [openChoose]);
  useResume(`bucketpick:${stack.id}`, (id) => {
    const p = id ? pickOf(id) : null;
    if (p) setOpen({ kind: "menu", pick: p });
  });

  const openMenu = (id: string) => {
    const p = pickOf(id);
    if (p) requireAuth(() => setOpen({ kind: "menu", pick: p }), "Sign in to add picks to your bucket list.", `bucketpick:${stack.id}:${id}`);
  };
  const { bind, swallowed } = useHold(openMenu, { throughLinks: true });
  const openSave = () => requireAuth(() => setOpen({ kind: "save" }), "Sign in to save stacks.", `bucketsave:${stack.id}`);

  const startSelect = (pre: string[]) => setSelecting({ added: new Set(pre.filter((id) => !items.has(id))), removed: new Set() });
  const toggle = (id: string) =>
    setSelecting((s) => {
      // Until your saved picks have loaded, taps wait (the bar says so).
      if (!s || !itemsLoaded) return s;
      // One of yours: unticking marks it for removal (ticking it again undoes that). Anything else: newly added.
      const key = items.has(id) ? "removed" : "added";
      const next = new Set(s[key]);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      const other = new Set(s[key === "added" ? "removed" : "added"]);
      other.delete(id);
      return key === "added" ? { added: next, removed: other } : { added: other, removed: next };
    });
  // What a confirm would do, read against your saved picks: an add only for a pick that isn't saved, a removal only for
  // one that is. So a pick is never both, whatever the sets held while things loaded or changed.
  const toAdd = selecting ? [...selecting.added].filter((id) => !items.has(id)) : [];
  const toRemove = selecting ? [...selecting.removed].filter((id) => items.has(id)) : [];
  const selected = selecting ? new Set([...[...items.keys()].filter((id) => !toRemove.includes(id)), ...toAdd]) : null;

  /** Removes these picks' items; false if that failed (with a toast unless `quiet`). */
  async function removeIds(ids: string[], quiet = false) {
    const itemIds = ids.map((id) => items.get(id)?.id).filter((x): x is string => !!x);
    if (!itemIds.length) return true;
    const res = await createClient()
      .rpc("remove_bucket_items", { p_items: itemIds })
      .then(
        (r) => r,
        () => null,
      );
    if (!res || res.error) {
      if (!quiet) toast(ids.length > 1 ? `Couldn't remove ${ids.length} picks. Try again.` : "Couldn't remove it. Try again.");
      return false;
    }
    return true;
  }

  async function removeItem(pick: Pick) {
    const item = items.get(pick.id);
    if (!item) return;
    const { error } = await createClient().rpc("remove_bucket_items", { p_items: [item.id] });
    if (error) return toast("Couldn't remove it. Try again.");
    toast("Removed from your bucket list");
    void load();
  }

  const bucketOf = (id: string) => {
    const item = items.get(id);
    if (!item) return null;
    return item.bucketId ? (buckets.find((x) => x.id === item.bucketId) ?? null) : { id: "", name: "Unsorted", emoji: UNSORTED_EMOJI, color: "", visibility: "private" as const };
  };

  const author = stack.author.name.trim().split(/\s+/)[0] || stack.author.handle;
  const sheets = (
    <>
      {open?.kind === "save" && (
        <BackOverlay name="bucketSave" onClosed={() => setOpen(null)}>
          {(close) => <SaveSheet stack={stack} close={close} onChoose={() => close(() => startSelect([]))} />}
        </BackOverlay>
      )}
      {open?.kind === "menu" && (
        <BackOverlay name="pickMenu" onClosed={() => setOpen(null)}>
          {(close) => {
            const pick = open.pick;
            const inBucket = bucketOf(pick.id);
            return (
              <MenuSheet
                pick={pick}
                subtitle={inBucket ? `In your bucket list · ${label(inBucket)}` : `from ${stack.title}`}
                inBucket={!!inBucket}
                close={close}
                onAdd={() => close(() => setOpen({ kind: "choose", picks: [pick], change: !!inBucket }))}
                onSelect={() => close(() => startSelect(inBucket ? [] : [pick.id]))}
                onRemove={() => close(() => void removeItem(pick))}
              />
            );
          }}
        </BackOverlay>
      )}
      {open?.kind === "choose" && viewerId && (
        <BackOverlay name="chooseBucket" onClosed={() => setOpen(null)}>
          {(close) => {
            const current = open.picks.length === 1 ? (items.get(open.picks[0].id)?.bucketId ?? null) : null;
            const last = readLast(viewerId);
            const start = (current && buckets.some((x) => x.id === current) && current) || (last && buckets.some((x) => x.id === last) && last) || buckets[0]?.id || null;
            return (
              <ChooseSheet
                stack={stack}
                author={author}
                picks={open.picks}
                change={!!open.change}
                buckets={buckets}
                start={start}
                close={close}
                onCreated={(bk) => {
                  // Only into the list of the account that made it, once.
                  if (viewerNow.current !== viewerId) return;
                  setBuckets((xs) => (xs.some((x) => x.id === bk.id) ? xs : [bk, ...xs]));
                }}
                onAdded={(bk, result, closed) => {
                  try {
                    localStorage.setItem(lastKey(viewerId), bk.id);
                  } catch {}
                  const n = open.picks.length;
                  const unticked = open.removed ?? [];
                  // The added picks are saved now: select mode no longer counts them as changes.
                  const addedIds = open.picks.map((p) => p.id);
                  setSelecting((s) => (s ? { added: new Set([...s.added].filter((id) => !addedIds.includes(id))), removed: s.removed } : s));
                  if (!unticked.length || closed) {
                    // (A late answer after the chooser closed: the removals stay ticked off in select mode, to confirm.)
                    void load();
                    if (closed) return;
                  } else {
                    // Unticked in the same go: removed after the add, and the toast says what each did. A failed removal
                    // stays in select mode as "Remove N", so trying again doesn't add anything twice.
                    const added = `${n > 1 ? `${n} picks` : "1 pick"} added to ${label(bk)}`;
                    void removeIds(unticked, true).then(async (ok) => {
                      await load();
                      if (ok) {
                        setSelecting((s) => (s ? { added: s.added, removed: new Set() } : s));
                        toast(`${added} · ${unticked.length} removed`);
                        close(() => endSelect.current?.());
                      } else {
                        toast(`${added} · Couldn't remove ${unticked.length}. Try again.`);
                        close();
                      }
                    });
                    return;
                  }
                  toast(
                    n > 1
                      ? `${n} picks added to ${label(bk)}`
                      : result.moved
                        ? `Moved to ${label(bk)}`
                        : result.kept
                          ? `Already in ${label(bk)}`
                          : `Added to ${label(bk)}`,
                  );
                  // Then out of select mode, if that's where it came from.
                  close(() => endSelect.current?.());
                }}
              />
            );
          }}
        </BackOverlay>
      )}
    </>
  );

  const selectBar = selecting && selected ? (
    <SelectBar
      count={selected.size}
      added={toAdd.length}
      removed={toRemove.length}
      loading={!itemsLoaded}
      failed={!itemsLoaded && itemsFailed}
      onRetry={() => {
        setItemsFailed(false);
        void load();
      }}
      onEnded={() => {
        endSelect.current = null;
        setSelecting(null);
      }}
      registerEnd={(fn) => {
        endSelect.current = fn;
      }}
      onAdd={async () => {
        const chosen = toAdd.map(pickOf).filter((p): p is Pick => !!p);
        const removed = toRemove;
        if (chosen.length) return setOpen({ kind: "choose", picks: chosen, removed });
        // Only unticked: they're removed now, and select mode ends.
        if (!removed.length || !(await removeIds(removed))) return;
        setSelecting((s) => (s ? { added: s.added, removed: new Set() } : s));
        toast(removed.length > 1 ? `Removed ${removed.length} picks from your bucket list` : "Removed from your bucket list");
        void load();
        endSelect.current?.();
      }}
    />
  ) : null;

  return {
    openSave,
    /** A pick's menu, as a hold opens it (the plain look's bookmark on each pick). */
    openPick: openMenu,
    sheets,
    selectBar,
    select: selected ? { selected, toggle } : undefined,
    marked: (ln: ViewLine) => !!ln.id && items.has(ln.id),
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

/** Save on the Stack page (screen 10): Save Stack (or Unsave Stack) and Choose picks for my bucket list. */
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
              <span className={b.rowLabel}>Choose picks for my bucket list</span>
              <span className={b.rowHint}>Tick the ones you want to do, then add them</span>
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

/** A held pick's menu (screens 13, 14). */
function MenuSheet({
  pick,
  subtitle,
  inBucket,
  close,
  onAdd,
  onSelect,
  onRemove,
}: {
  pick: Pick;
  subtitle: string;
  inBucket: boolean;
  close: (then?: () => void) => void;
  onAdd: () => void;
  onSelect: () => void;
  onRemove: () => void;
}) {
  return (
    <div className={sheet.scrim} onClick={() => close()}>
      <div className={b.sheet} onClick={(ev) => ev.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="pick-menu-title">
        <div className={sheet.grabber} />
        <h2 id="pick-menu-title" className={b.title}>
          {pick.heading}
        </h2>
        <div className={b.subtitle}>{subtitle}</div>
        <div className={b.card}>
          <button type="button" className={b.row} onClick={onAdd}>
            <span className={b.menuIcon} aria-hidden>
              🪣
            </span>
            <span className={b.rowLabel}>{inBucket ? "Change bucket" : "Add to bucket list"}</span>
          </button>
          <button type="button" className={b.row} onClick={onSelect}>
            <span className={b.menuIcon} aria-hidden>
              ☑️
            </span>
            <span className={b.rowLabel}>Select more picks</span>
          </button>
          {inBucket && (
            <button type="button" className={b.row} data-danger onClick={onRemove}>
              <span className={b.menuIcon} aria-hidden>
                ✕
              </span>
              <span className={b.rowLabel}>Remove from bucket list</span>
            </button>
          )}
        </div>
        <button type="button" className={b.cancel} onClick={() => close()}>
          Cancel
        </button>
      </div>
    </div>
  );
}

/** Select mode's bar, in place of the action row (screen 11): Cancel · "N selected" · Add N to bucket list (or Remove N
 * when only picks of yours were unticked). Back or Cancel leaves select mode. */
function SelectBar({
  count,
  added,
  removed,
  loading,
  failed,
  onRetry,
  onEnded,
  onAdd,
  registerEnd,
}: {
  count: number;
  /** Newly ticked, and yours unticked (Dec 9). */
  added: number;
  removed: number;
  /** Your saved picks haven't loaded yet: nothing to do until they have. */
  loading: boolean;
  /** Reading them failed: "Couldn't load your picks" with Try again, in place of the add button. */
  failed: boolean;
  onRetry: () => void;
  onEnded: () => void;
  onAdd: () => void;
  registerEnd: (end: (then?: () => void) => void) => void;
}) {
  const close = useBackClose("bucketSelect", onEnded);
  useEffect(() => {
    registerEnd(close);
  }, [close, registerEnd]);
  return (
    <div className={b.selectBar}>
      <button type="button" className={b.selectCancel} onClick={() => close()}>
        Cancel
      </button>
      <span className={b.selectCount} role="status">
        {failed ? "Couldn’t load your picks" : loading ? "Loading your picks…" : count ? `${count} selected` : "Tap picks"}
      </span>
      {failed ? (
        <button type="button" className={b.selectAdd} onClick={onRetry}>
          Try again
        </button>
      ) : (
        <button type="button" className={b.selectAdd} disabled={loading || (!added && !removed)} onClick={onAdd}>
          <span aria-hidden>🪣</span> {added ? `Add ${added} to bucket list` : removed ? `Remove ${removed} from bucket list` : "Add to bucket list"}
        </button>
      )}
    </div>
  );
}

/**
 * Choose a bucket (screen 12): your buckets as pills, ＋ New bucket (an inline name; Enter makes a Private bucket with
 * an emoji and colour from its name, chosen), and Add to {bucket} (Save · {bucket} when changing). A late answer after
 * the sheet closed only refreshes the marks (`onAdded(…, true)`); it never closes a newer sheet.
 */
function ChooseSheet({
  stack,
  author,
  picks,
  change,
  buckets,
  start,
  close,
  onCreated,
  onAdded,
}: {
  stack: Stack;
  author: string;
  picks: Pick[];
  change: boolean;
  buckets: MyBucket[];
  start: string | null;
  close: (then?: () => void) => void;
  onCreated: (bk: MyBucket) => void;
  onAdded: (bk: MyBucket, result: { added: number; moved: number; kept: number }, closed: boolean) => void;
}) {
  const [chosen, setChosen] = useState<string | null>(start);
  const [naming, setNaming] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);
  // Where the main button adds: a new bucket while its name field is open (none until it has a name), else the chosen
  // bucket. Never both: opening the field un-chooses the pills, and choosing a pill closes the field.
  const bucket = naming === null ? (buckets.find((x) => x.id === chosen) ?? null) : null;

  // A name typed under ＋ New bucket: Enter makes the bucket and chooses it; the main button makes it and adds to it.
  const newName = (naming ?? "").trim();

  async function create(): Promise<MyBucket | null> {
    const name = newName;
    if (!name || busy) return null;
    setBusy(true);
    setError(null);
    const emoji = suggestEmoji(name);
    const { data, error } = await createClient().rpc("create_bucket", { p_name: name, p_emoji: emoji, p_color: suggestColor(name), p_visibility: "private" });
    // Closed while it was on its way: the bucket exists all the same, so it joins your list (a sheet opened since
    // shows it too) without choosing it or touching that sheet.
    if (!open.current) {
      if (!error && data) onCreated(data as MyBucket);
      return null;
    }
    setBusy(false);
    if (error || !data) {
      setError("Couldn't create the bucket. Try again.");
      return null;
    }
    const bk = data as MyBucket;
    onCreated(bk);
    setChosen(bk.id);
    setNaming(null);
    return bk;
  }

  async function add(target = bucket) {
    if (!target || busy) return;
    const bucket = target;
    setBusy(true);
    setError(null);
    const { data, error } = await createClient().rpc("add_bucket_picks", {
      p_bucket: bucket.id,
      p_picks: picks.map((p) => ({ stack: stack.id, pick: p.id })),
    });
    if (!open.current) {
      if (!error) onAdded(bucket, data as { added: number; moved: number; kept: number }, true);
      return;
    }
    setBusy(false);
    if (error) return setError(error.code === "P0002" ? "That pick isn't available any more." : "Couldn't add it. Try again.");
    onAdded(bucket, data as { added: number; moved: number; kept: number }, false);
  }

  const title = picks.length === 1 ? `Add “${picks[0].heading}”` : `Add ${picks.length} picks`;
  return (
    <div className={sheet.scrim} onClick={() => close()}>
      <div className={b.sheet} onClick={(ev) => ev.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="choose-title">
        <div className={sheet.grabber} />
        <h2 id="choose-title" className={b.title}>
          <span aria-hidden>🪣 </span>
          {title}
        </h2>
        <div className={b.subtitle}>
          from {stack.title} by {author}
        </div>
        <div className={b.label} id="choose-label">
          Add to bucket
        </div>
        <div className={b.pills} role="radiogroup" aria-labelledby="choose-label">
          {buckets.map((bk) => (
            <button
              key={bk.id}
              type="button"
              role="radio"
              aria-checked={naming === null && bk.id === chosen}
              className={b.pill}
              style={naming === null && bk.id === chosen ? { background: bk.color } : undefined}
              onClick={() => {
                setChosen(bk.id);
                setNaming(null);
              }}
            >
              <span aria-hidden>{bk.emoji}</span> {bk.name}
            </button>
          ))}
          {naming === null ? (
            <button type="button" className={b.newPill} onClick={() => setNaming("")}>
              ＋ New bucket
            </button>
          ) : (
            <input
              className={b.newInput}
              autoFocus
              value={naming}
              maxLength={MAX_BUCKET_NAME}
              placeholder="e.g. 2026 Concerts"
              aria-label="New bucket name"
              enterKeyHint="done"
              onChange={(ev) => setNaming(oneLine(ev.target.value))}
              onKeyDown={(ev) => {
                if (ev.key === "Enter") {
                  ev.preventDefault();
                  void create();
                }
                if (ev.key === "Escape") {
                  ev.stopPropagation();
                  setNaming(null);
                }
              }}
            />
          )}
        </div>
        {error && (
          <div className={sheet.error} role="alert">
            {error}
          </div>
        )}
        {newName ? (
          // A new bucket's name typed (Enter not needed): this makes it, Private as from Enter, then adds to it.
          <button
            type="button"
            className={b.primary}
            disabled={busy}
            data-busy={busy || undefined}
            onClick={async () => {
              const bk = await create();
              if (bk) await add(bk);
            }}
          >
            {busy ? "Adding…" : `${change ? "Save ·" : "Add to"} ${suggestEmoji(newName)} ${newName}`}
          </button>
        ) : (
          <button type="button" className={b.primary} disabled={!bucket || busy} data-busy={busy || undefined} onClick={() => add()}>
            {naming !== null ? "Name your bucket" : !bucket ? "Pick a bucket" : busy ? "Adding…" : change ? `Save · ${label(bucket)}` : `Add to ${label(bucket)}`}
          </button>
        )}
      </div>
    </div>
  );
}
