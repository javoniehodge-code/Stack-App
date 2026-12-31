"use client";

import Link from "next/link";
import { useRouter } from "@/lib/router";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useBack, useToast } from "@/components/AppProviders";
import BackOverlay from "@/components/BackOverlay";
import BucketEditor from "@/components/BucketEditor";
import BucketItemSheet from "@/components/BucketItemSheet";
import BucketSheet, { type SheetBucket } from "@/components/BucketSheet";
import BucketMenu from "@/components/BucketMenu";
import { type AddDraft, AddLine, EMPTY_ADD_DRAFT, type BarMode, BucketBar, Grip, RowDelete, SelectTop, SwipeBack, useReorder, useSwipe } from "@/components/BucketTools";
import bt from "@/components/BucketTools.module.css";
import shell from "@/components/AppShell.module.css";
import t from "@/components/ThemedStack.module.css";
import b from "@/components/Buckets.module.css";
import { type BucketItem, type BucketPage, BUCKET_VISIBILITY, bucketPath, fetchBucketTiles, sortItems, tileColor, UNSORTED_EMOJI } from "@/lib/buckets";
import { shortDate, stackTheme } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";
import { SUPABASE_KEY, SUPABASE_URL } from "@/lib/supabase/env";
import Avatar from "@/components/Avatar";
import { FeedbackButton } from "@/components/Feedback";
import { ShareIcon } from "@/components/icons";
import LinkShareSheet from "@/components/LinkShareSheet";
import { drawBucketImages, readFonts, readPalette } from "@/components/LinkShareImages";
import { ThemeEmoji } from "@/components/ThemeEmoji";
import { listKey } from "@/lib/reader";
import { BrowseArrows, BrowseTabs } from "../../[slug]/BrowseNav";
import ListsBox from "./ListsBox";
import { useListBrowse } from "./useListBrowse";
import { useMediaQuery } from "@/lib/useMediaQuery";

/**
 * A bucket's page (handoff § 5, screenshots 04, 05): the band in the bucket's colour with its emoji wallpaper (Back;
 * for the owner, "{who can see it} · Edit" and copy link), the emoji tile, "✅ BUCKET LIST", the name and the owner;
 * the progress bar; TO DO and DONE cards. Tapping a row opens the item's sheet (bucket tools § 2), where its Stack is
 * one tap further (Open); the owner ticks items, and edits, moves and deletes them (with Undo) from the sheet. Anyone
 * else only reads. `page` null: not there, or not theirs to see.
 */
// Items removed in this visit to the app: a page from the router's cache (Back) can still list them until it's read
// again, so they stay hidden.
const removedHere = new Set<string>();

export default function BucketScreen({ page, readAt }: { page: BucketPage | null; readAt?: number }) {
  if (!page) return <NotAvailable />;
  return <BrowsingBucket page={page} readAt={readAt} />;
}

/**
 * The list on screen, with the lists around it (Dec 31, as Stacks): a tab on each side on a phone, the row's box beside
 * the list on a wide desktop, round arrows in between, and ← → on a keyboard (useListBrowse). Another list shown is a
 * new screen (Select, Reorder and the like start over). What's typed in Add is saved as the item when you tap away to
 * move, as it is on any tap away; ← → wait while a text box has the keyboard.
 */
function BrowsingBucket({ page, readAt }: { page: BucketPage; readAt?: number }) {
  const b = useListBrowse(page);
  const router = useRouter();
  const cur = b.current;
  // The opened list is read again by the server; one moved to, by the browser.
  const refresh = b.isOpened ? () => router.refresh() : () => void b.reloadCurrent();
  // Keyed by the bucket only: a refresh brings new data into the same screen (an open Edit sheet stays open).
  return <Bucket key={`${cur.owner.id}:${listKey(cur.bucket)}`} page={cur} readAt={b.isOpened ? readAt : undefined} browse={b} refresh={refresh} />;
}

function Bucket({ page, readAt, browse, refresh }: { page: BucketPage; readAt?: number; browse: ReturnType<typeof useListBrowse>; refresh: () => void }) {
  const back = useBack();
  const toast = useToast();
  const { bucket, owner, mine } = page;
  const [items, setItems] = useState(() => sortItems(page.items));
  // Newer data from the server (a refresh after Edit): its items replace the ones shown.
  const [shownPage, setShownPage] = useState(page);
  const [shownLists, setShownLists] = useState(page);
  if (shownPage !== page) {
    setShownPage(page);
    setItems(sortItems(page.items));
  }
  const [editing, setEditing] = useState(false);
  const [sharing, setSharing] = useState(false);
  // Set once Edit has saved anything; the page is read again when the sheet closes, however it closes.
  const edited = useRef(false);
  const router = useRouter();
  // Back to this screen (from a Stack, say) shows the router's kept copy, read before anything changed since: read it
  // again once here. A page read just now (a fresh visit) isn't.
  useEffect(() => {
    if (readAt && Date.now() - readAt > 2000) router.refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on arrival
  }, []);
  // The address with the site's own host, once in the browser.
  const host = useSyncExternalStore(
    noop,
    () => window.location.host,
    () => "",
  );
  // Only one change per item at a time.
  const busy = useRef(new Set<string>());

  const path = bucketPath(owner.handle, bucket.slug);
  const color = tileColor(bucket);
  const emoji = bucket.unsorted ? UNSORTED_EMOJI : bucket.emoji;
  // Deleted items wait out their Undo hidden here, and are removed for good once it ends (bucket tools § 9).
  const [hidden, setHidden] = useState<ReadonlySet<string>>(() => new Set());
  const shown = items.filter((i) => !hidden.has(i.id) && !removedHere.has(i.id));
  const todo = shown.filter((i) => !i.done_at);
  const done = shown.filter((i) => i.done_at);
  const total = shown.length;
  // "Show where picks came from" (§ 8, off by default): the source Stack under each pick. The ⋯ menu's switch changes
  // it here at once and saves it on the server (per bucket; Unsorted's on the profile).
  const [sourcesOn, setSourcesOn] = useState<{ page: BucketPage; on: boolean } | null>(null);
  const sources = sourcesOn && sourcesOn.page === page ? sourcesOn.on : !!bucket.show_sources;
  const [menu, setMenu] = useState(false);
  // One save at a time: the switch waits while it saves, so what's saved is always what it shows.
  const [sourcesSaving, setSourcesSaving] = useState(false);
  const savingSources = useRef(false);
  async function setSources(on: boolean) {
    if (savingSources.current) return;
    savingSources.current = true;
    setSourcesSaving(true);
    setSourcesOn({ page, on });
    const { error } = await createClient().rpc("set_bucket_show_sources", { p_id: bucket.id, p_on: on });
    savingSources.current = false;
    setSourcesSaving(false);
    if (error) {
      setSourcesOn({ page, on: !on });
      toast("Couldn't save that. Try again.");
    }
  }
  async function deleteBucket() {
    const { error } = await createClient().rpc("delete_bucket", { p_id: bucket.id });
    if (error) return "Couldn't delete the list. Try again.";
    pending.current = null;
    toast("List deleted");
    router.replace("/profile?tab=lists");
    return null;
  }
  // Public or Private, from the ⋯ menu (profile tabs pack, Dec 31): shown at once, put back if saving fails.
  const [visibility, setVisibilityShown] = useState(bucket.visibility);
  const savingVis = useRef(false);
  async function setVisibility(next: typeof visibility) {
    if (savingVis.current || next === visibility || !bucket.id) return;
    savingVis.current = true;
    const before = visibility;
    setVisibilityShown(next);
    const { error } = await createClient().rpc("set_buckets_visibility", { p_ids: [bucket.id], p_visibility: next });
    savingVis.current = false;
    if (error) {
      setVisibilityShown(before);
      toast("Couldn't save that. Try again.");
      return;
    }
    toast(BUCKET_VISIBILITY[next].toast);
    refresh();
  }
  const vis = BUCKET_VISIBILITY[visibility];
  const stackIds = [...new Set(items.map((i) => i.stack_id).filter((id): id is string => !!id))];
  const stackCount = stackIds.length;
  // Each item's Stack, for its tile in the item sheet and its tag when sources are on. Read for the Stacks you can open.
  const [stackThemes, setStackThemes] = useState<Record<string, { emoji: string; color: string }>>({});
  const idsKey = stackIds.join(",");
  useEffect(() => {
    if (!idsKey) return;
    let live = true;
    createClient()
      .from("stacks")
      .select("id, title, theme_color, theme_emoji")
      .in("id", idsKey.split(","))
      .then(({ data }) => {
        if (!live || !data) return;
        type Row = {
          id: string;
          title: string;
          theme_color: string | null;
          theme_emoji: string | null;
        };
        setStackThemes(Object.fromEntries((data as Row[]).map((r) => [r.id, stackTheme(r)])));
      });
    return () => {
      live = false;
    };
  }, [idsKey]);
  // Plain look (pack 13): Done can be hidden; the choice is kept on this device.
  const [doneHidden, setDoneHidden] = useState(false);
  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from this device
      setDoneHidden(localStorage.getItem(DONE_HIDDEN) === "1");
    } catch {}
  }, []);
  const toggleDone = () => {
    const next = !doneHidden;
    setDoneHidden(next);
    try {
      localStorage.setItem(DONE_HIDDEN, next ? "1" : "0");
    } catch {}
  };
  // The ⋯ or Private · Edit that opened Edit, where focus goes back.
  const opener = useRef<HTMLButtonElement | null>(null);

  async function setDone(item: BucketItem, on: boolean) {
    if (busy.current.has(item.id)) return;
    busy.current.add(item.id);
    const before = item.done_at;
    setItems((xs) => sortItems(xs.map((x) => (x.id === item.id ? { ...x, done_at: on ? new Date().toISOString() : null } : x))));
    const { data, error } = await createClient().rpc("set_bucket_item_done", {
      p_item: item.id,
      p_done: on,
    });
    busy.current.delete(item.id);
    if (error) {
      setItems((xs) => sortItems(xs.map((x) => (x.id === item.id ? { ...x, done_at: before } : x))));
      toast("Couldn't save that. Try again.");
      return;
    }
    setItems((xs) => sortItems(xs.map((x) => (x.id === item.id ? { ...x, done_at: (data as string | null) ?? null } : x))));
  }

  // The delete waiting out its Undo. A new delete, the end of the toast, or leaving the screen removes it for good.
  const pending = useRef<{
    ids: string[];
    timer: ReturnType<typeof setTimeout>;
  } | null>(null);
  // The signed-in token, kept ready: a page that's going away can't wait for the client to look it up.
  const token = useRef<string | null>(null);
  const readToken = useCallback(() => {
    void createClient()
      .auth.getSession()
      .then(({ data }) => (token.current = data.session?.access_token ?? null));
  }, []);
  useEffect(readToken, [readToken]);
  const flush = useCallback(
    (leaving?: boolean) => {
      const p = pending.current;
      if (!p) return;
      pending.current = null;
      clearTimeout(p.timer);
      for (const id of p.ids) removedHere.add(id);
      // Leaving the page (closed, reloaded, another site): a keepalive request goes out at once and outlives the page.
      if (leaving === true && token.current) {
        void fetch(`${SUPABASE_URL}/rest/v1/rpc/remove_bucket_items`, {
          method: "POST",
          keepalive: true,
          headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${token.current}`, "Content-Type": "application/json" },
          body: JSON.stringify({ p_items: p.ids }),
        }).catch(() => {});
        return;
      }
      void createClient()
        .rpc("remove_bucket_items", { p_items: p.ids })
        .then(({ error }) => {
          if (error) {
            for (const id of p.ids) removedHere.delete(id);
            setHidden((h) => new Set([...h].filter((id) => !p.ids.includes(id))));
            toast("Couldn't remove it. Try again.");
            return;
          }
          setItems((xs) => xs.filter((x) => !p.ids.includes(x.id)));
        });
    },
    [toast],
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
      flush();
    };
  }, [flush]);

  function remove(ids: string[]) {
    flush();
    readToken();
    setHidden((h) => new Set([...h, ...ids]));
    const mark = { ids, timer: setTimeout(() => flush(), UNDO_MS) };
    // A ref written in an event handler; the compiler's check misreads it once share() stopped awaiting.
    // eslint-disable-next-line react-hooks/immutability
    pending.current = mark;
    toast(
      ids.length === 1 ? "Removed" : `Removed ${ids.length}`,
      {
        label: "Undo",
        run: () => {
          if (pending.current !== mark) return;
          clearTimeout(mark.timer);
          pending.current = null;
          setHidden((h) => new Set([...h].filter((id) => !ids.includes(id))));
        },
      },
      undefined,
      UNDO_MS,
    );
  }

  async function saveItem(item: BucketItem, heading: string, note: string) {
    const { error } = await createClient().rpc("update_bucket_item", {
      p_item: item.id,
      p_heading: heading,
      p_note: note,
    });
    if (error) return "Couldn't save that. Try again.";
    setItems((xs) => xs.map((x) => (x.id === item.id ? { ...x, heading, note: note || null } : x)));
    return null;
  }

  // The item sheet for one item, or Move's bucket sheet for one or more (Select).
  const [sheetFor, setSheetFor] = useState<{ kind: "item"; id: string } | { kind: "move"; ids: string[] } | null>(null);
  const sheetItem = sheetFor?.kind === "item" ? items.find((x) => x.id === sheetFor.id) : undefined;
  const moving = sheetFor?.kind === "move" ? items.filter((x) => sheetFor.ids.includes(x.id)) : [];
  const [moveTo, setMoveTo] = useState<SheetBucket[] | null>(null);
  async function openMove(ids: string[]) {
    const tiles = await fetchBucketTiles(createClient(), owner.id).catch(() => []);
    setMoveTo(
      tiles
        .filter((x) => x.id && x.id !== bucket.id)
        .map((x) => ({
          id: x.id!,
          name: x.name,
          emoji: x.emoji,
          color: tileColor(x),
          left: x.left_count,
          done: x.done_count,
        })),
    );
    setSheetFor({ kind: "move", ids });
  }

  // The bar's modes (§ 3): normal, Select (§ 5) and Reorder (§ 6); and Add's line (§ 4), which hides the bar.
  const [mode, setMode] = useState<BarMode>("normal");
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set());
  const [adding, setAdding] = useState<{
    after: string | null;
    key: number;
  } | null>(null);
  // An item Add made whose note then failed to save: trying again saves the note on it (no second item).
  const unsavedNote = useRef<string | null>(null);
  // What's typed in the Add line, kept here so it survives the line moving (see addAfter).
  const [addDraft, setAddDraft] = useState<AddDraft>(EMPTY_ADD_DRAFT);
  const todoList = useRef<HTMLUListElement>(null);
  const visible = [...todo, ...(doneHidden ? [] : done)];
  const picked = shown.filter((i) => selected.has(i.id));
  const allPicked = visible.length > 0 && visible.every((i) => selected.has(i.id));
  const startSelect = () => {
    unsavedNote.current = null;
    setAddDraft(EMPTY_ADD_DRAFT);
    setAdding(null);
    setSelected(new Set());
    setMode("select");
  };
  const endSelect = () => {
    setSelected(new Set());
    setMode("normal");
  };
  const toggleSelected = (id: string) =>
    setSelected((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  async function markSelected() {
    const on = !picked.every((i) => i.done_at);
    endSelect();
    await Promise.all(picked.filter((i) => !!i.done_at !== on).map((i) => setDone(i, on)));
  }

  // Reorder: the whole list goes to set_bucket_order (done items too), so a delete still waiting on Undo goes first.
  const todoIds = todo.map((i) => i.id);
  async function reorder(from: number, to: number) {
    const before = items;
    const next = [...todo];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    const order = [...next, ...done].map((i) => i.id);
    const place = new Map(order.map((id, k) => [id, k + 1]));
    setItems((xs) => sortItems(xs.map((x) => (place.has(x.id) ? { ...x, position: place.get(x.id)! } : x))));
    const { error } = await createClient().rpc("set_bucket_order", {
      p_bucket: bucket.id,
      p_items: order,
    });
    if (error) {
      setItems(before);
      toast("Couldn't save the order. Try again.");
    }
  }
  const drag = useReorder(mode === "reorder", todoIds, todoList, (from, to) => void reorder(from, to));
  // To do in the order shown while dragging.
  const todoShown = drag
    ? (() => {
        const xs = [...todo];
        const [m] = xs.splice(drag.from, 1);
        xs.splice(drag.to, 0, m);
        return xs;
      })()
    : todo;

  // The Add line sits under the item just added while it's still in To do; once that one is marked done, moved or
  // deleted, the line goes to the top of To do (with what was typed), so it never disappears with the bar hidden.
  const addAfter = adding?.after && todo.some((i) => i.id === adding.after) ? adding.after : null;
  // Add (§ 4): a typed item at the top of To do, or under the one just added. Returns a message to show, or null.
  // One add at a time, whatever the Add line shows (it can be moved and remounted while a save is out).
  const addInFlight = useRef(false);
  async function addNote(heading: string, note: string): Promise<string | null> {
    if (addInFlight.current) return "Still saving. Try again in a moment.";
    addInFlight.current = true;
    try {
      return await addNoteNow(heading, note);
    } finally {
      addInFlight.current = false;
    }
  }
  async function addNoteNow(heading: string, note: string): Promise<string | null> {
    const after = addAfter;
    let id = unsavedNote.current;
    if (!id) {
      const { data, error } = await createClient().rpc("add_bucket_note", {
        p_bucket: bucket.id,
        p_heading: heading,
        p_after: after,
      });
      if (error || !data) return "Couldn't add it. Try again.";
      id = data as string;
      const added = id;
      setItems((xs) => {
        const prev = after ? xs.find((x) => x.id === after) : undefined;
        const pos = prev ? prev.position + 1 : Math.min(1, ...xs.map((x) => x.position)) - 1;
        const shifted = prev ? xs.map((x) => (x.position >= pos ? { ...x, position: x.position + 1 } : x)) : xs;
        return sortItems([...shifted, { id: added, kind: "note", pick_id: null, done_at: null, position: pos, state: "ok", heading, note: null }]);
      });
    }
    // The note goes on with Edit's function (add_bucket_note takes a heading only). On a retry the heading may have
    // changed too, and this saves both.
    if (note || unsavedNote.current) {
      const { error } = await createClient().rpc("update_bucket_item", { p_item: id, p_heading: heading, p_note: note });
      if (error) {
        unsavedNote.current = id;
        return "Added, but the note didn't save. Tap Done to try again.";
      }
      const saved = id;
      setItems((xs) => xs.map((x) => (x.id === saved ? { ...x, heading, note: note || null } : x)));
    }
    unsavedNote.current = null;
    setAdding((a) => ({ after: id, key: (a?.key ?? 0) + 1 }));
    return null;
  }
  function closeAdd() {
    unsavedNote.current = null;
    setAddDraft(EMPTY_ADD_DRAFT);
    setAdding(null);
  }
  const addLine = adding && <AddLine key={adding.key} draft={addDraft} setDraft={setAddDraft} onAdd={addNote} onClose={closeAdd} />;

  // Desktop (desktop pack 08): with a mouse on a computer, a row under the pointer shows Delete (the phone swipes; Move
  // is in the item's pop-up); from 1100 wide, your lists sit on the right of the list. They're read again whenever
  // another list may have changed: a move, a list made in Move's sheet, or the page read again after Edit.
  const [listsRead, setListsRead] = useState(0);
  const reread = () => setListsRead((n) => n + 1);
  if (shownLists !== page) {
    setShownLists(page);
    setListsRead((n) => n + 1);
  }
  const hover = useMediaQuery("(min-width: 900px) and (hover: hover)");

  // Swipe (§ 7): for the owner, outside Select, Reorder and Add, while no sheet is open.
  const pageRef = useRef<HTMLElement>(null);
  const { swipe, close: closeSwipe } = useSwipe(mine && mode === "normal" && !adding && !sheetFor && !menu && !editing, pageRef, {
    done: (id) => {
      const it = items.find((x) => x.id === id);
      if (it) void setDone(it, !it.done_at);
    },
    remove: (id) => remove([id]),
  });

  // Share bucket (sharing pack § 1, 3): the share screen with the bucket image and the link page's preview.
  function share(e?: React.MouseEvent<HTMLButtonElement>) {
    if (e) opener.current = e.currentTarget;
    setSharing(true);
  }
  async function renderImages() {
    await document.fonts.ready;
    const list = sortItems(shown).map((i) => ({ heading: i.heading, note: i.note ?? null, doneAt: i.done_at }));
    return drawBucketImages(readPalette(), readFonts(), { name: bucket.name, emoji, color, ownerFirst: owner.name.trim().split(/\s+/)[0] || owner.handle }, list, window.location.host);
  }

  const row = (item: BucketItem) => {
    const status = item.state === "unavailable" ? "Stack no longer available" : item.state === "removed" ? "No longer in this Stack" : null;
    const isDone = !!item.done_at;
    const theme = item.stack_id ? stackThemes[item.stack_id] : undefined;
    const tag = sources && !isDone && item.kind !== "note" && item.stack_title;
    const isSel = selected.has(item.id);
    const lifted = drag?.id === item.id;
    const swiped = swipe?.id === item.id ? swipe : null;
    const li = (
      <li
        key={item.id}
        className={b.row}
        data-bucket-item={item.id}
        data-selected={(mode === "select" && isSel) || undefined}
        data-lifted={lifted || undefined}
        data-swipe={swiped ? (swiped.dragging ? "drag" : "open") : undefined}
        style={
          lifted
            ? ({
                "--lift": `${drag.shift}px`,
                marginBottom: -drag.height,
              } as React.CSSProperties)
            : swiped
              ? ({ "--swipe": `${swiped.dx}px` } as React.CSSProperties)
              : undefined
        }
      >
        {swiped && swiped.dx !== 0 && (
          <SwipeBack
            dx={swiped.dx}
            done={isDone}
            onMove={() => {
              closeSwipe();
              void openMove([item.id]);
            }}
            onDelete={() => {
              closeSwipe();
              remove([item.id]);
            }}
          />
        )}
        {mode === "select" ? (
          <button type="button" className={b.selCircle} data-on={isSel || undefined} aria-pressed={isSel} aria-label={`Select: ${item.heading}`} onClick={() => toggleSelected(item.id)}>
            {isSel && <Check />}
          </button>
        ) : mine ? (
          <button type="button" className={b.tick} data-done={isDone || undefined} aria-pressed={isDone} aria-label={`Done: ${item.heading}`} disabled={mode === "reorder"} onClick={() => setDone(item, !isDone)}>
            {isDone && <Check />}
          </button>
        ) : (
          <span className={b.tick} data-done={isDone || undefined} role="img" aria-label={isDone ? "Done" : "To do"}>
            {isDone && <Check />}
          </span>
        )}
        <div className={b.rowLink}>
          <span className={b.rowText}>
            <button
              type="button"
              className={b.rowOpen}
              aria-haspopup="dialog"
              onClick={(e) => {
                if (mode === "reorder") return;
                if (mode === "select") return toggleSelected(item.id);
                opener.current = e.currentTarget;
                setSheetFor({ kind: "item", id: item.id });
              }}
            >
              {/* Struck through for the owner only; a visitor sees what was done in full, with its date (sharing pack § 5). */}
              <span className={b.rowHead} data-done={(isDone && mine) || undefined}>
                {item.heading}
              </span>
              {!isDone && item.note && <span className={b.rowNote}>{item.note}</span>}
              {isDone && !mine && <span className={b.rowNote}>Done {shortDate(item.done_at)}</span>}
            </button>
            {/* Sources on (§ 1, picture 08): the Stack as a tag; tapping it opens the Stack. */}
            {tag &&
              (item.state !== "unavailable" && item.stack_path ? (
                <Link href={item.stack_path} className={b.plTag} data-on="">
                  <span className={b.plTagSquare} style={theme ? { background: theme.color } : undefined} aria-hidden />
                  {status ? status : item.stack_title}
                </Link>
              ) : (
                <span className={b.plTag} data-on="">
                  {status ?? item.stack_title}
                </span>
              ))}
          </span>
        </div>
        {mode === "reorder" && !isDone && <Grip />}
        {hover && mine && mode === "normal" && !adding && !swiped && (
          <RowDelete label={item.heading} onDelete={() => remove([item.id])} />
        )}
      </li>
    );
    // Where the lifted row will land: a dashed gap the row's height.
    return lifted ? [li, <li key="gap" className={b.dropGap} style={{ height: drag.height }} aria-hidden />] : li;
  };

  return (
    <main ref={pageRef} className={`${shell.screen} ${b.page}`} style={{ "--tile": color } as React.CSSProperties} data-selecting={mode === "select" || undefined} data-wide data-list-page>
      <header className={b.band} style={{ background: color }}>
        <div className={b.top}>
          {mode === "select" ? (
            <SelectTop count={picked.length} all={allPicked} onCancel={endSelect} onAll={() => setSelected(allPicked ? new Set() : new Set(visible.map((i) => i.id)))} />
          ) : (
            <>
              <button type="button" onClick={back} className={`${t.pmEdit} ${b.plBack}`} aria-label="Back">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M14.5 5.5L8 12l6.5 6.5" />
                </svg>
              </button>
              {!mine && !bucket.unsorted && (
                <span className={b.topRight}>
                  {/* Give feedback (feedback pack, Dec 29; Javonie: on lists too), centred in the top row (profile tabs pack,
                      Dec 31). */}
                  <FeedbackButton centred="always" />
                  <button type="button" className={`${b.plMore} ${b.plShare}`} onClick={(e) => share(e)} aria-label="Share">
                    <ShareIcon size={18} />
                  </button>
                </span>
              )}
              {mine && (
                <span className={b.topRight}>
                  {/* Give feedback (feedback pack, Dec 29; Javonie: on lists too), centred in the top row (profile tabs pack,
                      Dec 31). */}
                  <FeedbackButton centred="always" />
                  {/* Share beside ⋯, as on a Stack (Javonie, Dec 15). */}
                  {!bucket.unsorted && (
                    <button type="button" className={`${b.plMore} ${b.plShare}`} onClick={(e) => share(e)} aria-label="Share">
                      <ShareIcon size={18} />
                    </button>
                  )}
                  {/* The ⋯ menu (§ 8); Unsorted's has only the sources switch. */}
                  <button
                    type="button"
                    className={b.plMore}
                    aria-label="List menu"
                    aria-haspopup="dialog"
                    onClick={(e) => {
                      opener.current = e.currentTarget;
                      setMenu(true);
                    }}
                  >
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                      <circle cx="5" cy="12" r="2" />
                      <circle cx="12" cy="12" r="2" />
                      <circle cx="19" cy="12" r="2" />
                    </svg>
                  </button>
                </span>
              )}
            </>
          )}
        </div>
        <div className={b.head}>
          <span className={b.emojiTile} aria-hidden>
            <ThemeEmoji e={emoji} />
          </span>
          <div className={b.headText}>
            <h1 className={b.name}>{bucket.name}</h1>
            {/* Plain look (pack 13): who sees it and what's in it, under the title. */}
            <div className={b.plInfo}>
              {/* Unsorted is the owner's only; every other list opens for anyone with its link (Javonie, Dec 15), and a
                  public one is on the owner's profile too (profile tabs pack, Dec 31). */}
              {mine ? (bucket.unsorted ? "🔒 Only you · " : vis.info) : ""}
              {total === 1 ? "1 item" : `${total} items`}
              {stackCount > 0 && ` from ${stackCount === 1 ? "1 Stack" : `${stackCount} Stacks`}`}
            </div>
          </div>
        </div>
        <Link href={`/${owner.handle}`} className={b.owner} data-mine={mine || undefined}>
          <Avatar className={b.avatar} hidden name={owner.name || owner.handle} photo={owner.photo} />
          <span className={b.ownerName}>{owner.name}</span>
          <span className={b.ownerHandle}>@{owner.handle}</span>
        </Link>
      </header>
      <div className={b.body}>
        {total > 0 && (
          <div className={b.progress}>
            <span className={b.bar} role="progressbar" aria-label="Done" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done.length}>
              <span className={b.barFill} style={{ width: `${(done.length / total) * 100}%` }} />
            </span>
            <span className={b.plProgressText}>
              {done.length} of {total} done
            </span>
          </div>
        )}
        {total === 0 && !adding && <div className={b.emptyBox}>Nothing in this list yet.</div>}
        {(total > 0 || adding) && (
          <section aria-labelledby="todo-label">
            <div className={bt.sectionHead}>
              <h2 id="todo-label" className={b.section}>
                To do · {todo.length}
              </h2>
              {mode === "reorder" && todo.length > 1 && <span className={bt.reorderHint}>Drag to reorder</span>}
            </div>
            {todo.length > 0 || adding ? (
              <ul ref={todoList} className={b.card} data-reorder={mode === "reorder" || undefined} data-dragging={drag ? "" : undefined}>
                {adding && addAfter === null && addLine}
                {todoShown.flatMap((i) => {
                  const r = row(i);
                  return adding && addAfter === i.id ? [r, addLine].flat() : [r].flat();
                })}
              </ul>
            ) : (
              <div className={b.allDone}>🎉 Everything here is done.</div>
            )}
          </section>
        )}
        {done.length > 0 && (
          <section aria-labelledby="done-label">
            <div className={b.doneHead}>
              <h2 id="done-label" className={b.section}>
                Done · {done.length}
              </h2>
              <button type="button" className={b.plHide} aria-expanded={!doneHidden} aria-controls="done-list" onClick={toggleDone}>
                {doneHidden ? "Show" : "Hide"}
                <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden data-down={doneHidden || undefined}>
                  <path d="M6 15l6-6 6 6" />
                </svg>
              </button>
            </div>
            <ul id="done-list" className={b.card} data-pl-hidden={doneHidden || undefined}>
              {done.map(row)}
            </ul>
          </section>
        )}
        <p className={b.foot}>{mine ? (bucket.unsorted ? "Only you can see this list." : vis.foot) : "Tap a pick to see where it's from. Save it from its Stack to add it to one of your lists."}</p>
        {bucket.visibility !== "private" && host && (
          <p className={b.footLink}>
            <span aria-hidden>🔗</span> {host}
            {path}
          </p>
        )}
      </div>
      {mine && !adding && (
        <BucketBar
          mode={mode}
          count={picked.length}
          allDone={picked.length > 0 && picked.every((i) => i.done_at)}
          onReorder={() => {
            flush();
            setMode("reorder");
          }}
          onSelect={startSelect}
          onAdd={() => setAdding({ after: null, key: 0 })}
          onDelete={() => {
            const ids = picked.map((i) => i.id);
            endSelect();
            remove(ids);
          }}
          onMove={() => void openMove(picked.map((i) => i.id))}
          onDone={() => void markSelected()}
          onFinish={() => setMode("normal")}
        />
      )}
      <ListsBox b={browse} live={{ left: todo.length, done: done.length }} read={listsRead} mine={mine} />
      {browse.nav && (
        <>
          <BrowseTabs noun="list" prev={browse.prev && { title: browse.prev.name }} next={browse.next && { title: browse.next.name }} onPrev={() => browse.show(browse.prev, -1)} onNext={() => browse.show(browse.next, 1)} />
          <BrowseArrows noun="list" prev={browse.prev && { title: browse.prev.name }} next={browse.next && { title: browse.next.name }} onPrev={() => browse.show(browse.prev, -1)} onNext={() => browse.show(browse.next, 1)} />
        </>
      )}
      {sheetFor?.kind === "item" && sheetItem && (
        <BackOverlay name="bucketItem" onClosed={() => setSheetFor(null)} returnTo={opener}>
          {(close) => (
            <BucketItemSheet
              item={sheetItem}
              mine={mine}
              theme={sheetItem.stack_id ? (stackThemes[sheetItem.stack_id] ?? null) : null}
              close={close}
              onDone={() => close(() => void setDone(sheetItem, !sheetItem.done_at))}
              onSave={(h, n) => saveItem(sheetItem, h, n)}
              onMove={() => close(() => void openMove([sheetItem.id]))}
              onDelete={() => close(() => remove([sheetItem.id]))}
            />
          )}
        </BackOverlay>
      )}
      {sheetFor?.kind === "move" && moving.length > 0 && moveTo && (
        <BackOverlay name="bucketMove" onClosed={() => setSheetFor(null)} returnTo={opener}>
          {(close) => (
            <BucketSheet
              title="Move to a list"
              subtitle={moving.length === 1 ? moving[0].heading : `${moving.length} items`}
              buckets={moveTo}
              lastId={null}
              checked={[]}
              done={false}
              keepSwitch={false}
              close={close}
              onCreated={(bk) => {
                setMoveTo((xs) => [bk, ...(xs ?? [])]);
                reread();
              }}
              onTap={async (bk) => {
                const ids = moving.map((x) => x.id);
                const { error } = await createClient().rpc("move_bucket_items", { p_items: ids, p_bucket: bk.id });
                if (error) return ids.length === 1 ? "Couldn't move it. Try again." : "Couldn't move them. Try again.";
                reread();
                close(() => {
                  setItems((xs) => xs.filter((x) => !ids.includes(x.id)));
                  if (mode === "select") endSelect();
                  toast(ids.length === 1 ? `Moved to ${bk.name}` : `Moved ${ids.length} to ${bk.name}`, undefined, { emoji: bk.emoji, color: bk.color });
                });
                return null;
              }}
            />
          )}
        </BackOverlay>
      )}
      {menu && (
        <BackOverlay name="bucketMenu" onClosed={() => setMenu(false)} returnTo={opener}>
          {(close) => (
            <BucketMenu
              name={bucket.name}
              emoji={emoji}
              color={color}
              unsorted={bucket.unsorted}
              count={shown.length}
              sources={sources}
              saving={sourcesSaving}
              close={close}
              onEdit={() => setEditing(true)}
              onSources={(on) => void setSources(on)}
              visibility={visibility}
              onVisibility={(v) => void setVisibility(v)}
              onShare={() => share()}
              onDelete={deleteBucket}
            />
          )}
        </BackOverlay>
      )}
      {sharing && (
        <BackOverlay name="bucketShare" onClosed={() => setSharing(false)} returnTo={opener}>
          {(close) => <LinkShareSheet title="Share list" path={path} fileBase={`${bucket.slug}-list`} render={renderImages} onClose={() => close()} />}
        </BackOverlay>
      )}
      {editing && bucket.id && (
        <BackOverlay
          name="bucketEdit"
          onClosed={() => {
            setEditing(false);
            if (edited.current) {
              edited.current = false;
              refresh();
            }
          }}
          returnTo={opener}
        >
          {(close) => (
            <BucketEditor
              bucket={{ ...bucket, id: bucket.id! }}
              items={shown}
              handle={owner.handle}
              close={close}
              onSaved={(closed) => {
                // A Save that finished after its sheet closed: show what it committed now. Otherwise when the sheet closes.
                if (closed) refresh();
                else edited.current = true;
              }}
            />
          )}
        </BackOverlay>
      )}
    </main>
  );
}

const noop = () => () => {};
const DONE_HIDDEN = "stack-bucket-done-hidden";
/** How long a delete can be undone (bucket tools § 9). */
const UNDO_MS = 5000;

/** A Private bucket, a deleted one, or someone else's Unsorted. */
function NotAvailable() {
  const back = useBack();
  const router = useRouter();
  return (
    <main className={`${shell.screen} ${b.page}`} data-wide>
      <div className={b.top}>
        <button type="button" onClick={back} className={t.pmEdit}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M14.5 5.5L8 12l6.5 6.5" />
          </svg>
          Back
        </button>
      </div>
      <div className={b.gone}>
        <h1 className={b.goneTitle}>Not available</h1>
        <p className={b.goneText}>This list is private or was deleted.</p>
        <button type="button" className={b.goneHome} onClick={() => router.push("/")}>
          Go home
        </button>
      </div>
    </main>
  );
}

function Check() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}
