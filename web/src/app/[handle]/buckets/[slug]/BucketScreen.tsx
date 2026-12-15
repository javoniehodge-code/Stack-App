"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useAuth, useBack, useToast } from "@/components/AppProviders";
import BackOverlay from "@/components/BackOverlay";
import BucketEditor from "@/components/BucketEditor";
import BucketItemSheet from "@/components/BucketItemSheet";
import BucketSheet, { type SheetBucket } from "@/components/BucketSheet";
import shell from "@/components/AppShell.module.css";
import t from "@/components/ThemedStack.module.css";
import b from "@/components/Buckets.module.css";
import { type BucketItem, type BucketPage, BUCKET_VISIBILITY, bucketPath, fetchBucketTiles, sortItems, tileColor, UNSORTED_EMOJI } from "@/lib/buckets";
import { stackTheme } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";
import Avatar from "@/components/Avatar";

/**
 * A bucket's page (handoff § 5, screenshots 04, 05): the band in the bucket's colour with its emoji wallpaper (Back;
 * for the owner, "{who can see it} · Edit" and copy link), the emoji tile, "✅ BUCKET LIST", the name and the owner;
 * the progress bar; TO DO and DONE cards. Tapping a row opens the item's sheet (bucket tools § 2), where its Stack is
 * one tap further (Open); the owner ticks items, and edits, moves and deletes them (with Undo) from the sheet. Anyone
 * else only reads. `page` null: not there, or not theirs to see.
 */
export default function BucketScreen({ page }: { page: BucketPage | null }) {
  if (!page) return <NotAvailable />;
  // Keyed by the bucket only: a refresh brings new data into the same screen (an open Edit sheet stays open).
  return <Bucket key={`${page.owner.id}:${page.bucket.id ?? "unsorted"}`} page={page} />;
}

function Bucket({ page }: { page: BucketPage }) {
  const back = useBack();
  const toast = useToast();
  const { viewer } = useAuth();
  const { bucket, owner, mine } = page;
  const [items, setItems] = useState(() => sortItems(page.items));
  // Newer data from the server (a refresh after Edit): its items replace the ones shown.
  const [shownPage, setShownPage] = useState(page);
  if (shownPage !== page) {
    setShownPage(page);
    setItems(sortItems(page.items));
  }
  const [editing, setEditing] = useState(false);
  // Set once Edit has saved anything; the page is read again when the sheet closes, however it closes.
  const edited = useRef(false);
  const router = useRouter();
  const editBtn = useRef<HTMLButtonElement>(null);
  // The address with the site's own host, once in the browser.
  const host = useSyncExternalStore(noop, () => window.location.host, () => "");
  // Only one change per item at a time.
  const busy = useRef(new Set<string>());

  const path = bucketPath(owner.handle, bucket.slug);
  const color = tileColor(bucket);
  const emoji = bucket.unsorted ? UNSORTED_EMOJI : bucket.emoji;
  // Deleted items wait out their Undo hidden here, and are removed for good once it ends (bucket tools § 9).
  const [hidden, setHidden] = useState<ReadonlySet<string>>(() => new Set());
  const shown = items.filter((i) => !hidden.has(i.id));
  const todo = shown.filter((i) => !i.done_at);
  const done = shown.filter((i) => i.done_at);
  const total = shown.length;
  // "Show where picks came from" (§ 8, off by default): the source Stack under each pick.
  const sources = !!bucket.show_sources;
  const vis = BUCKET_VISIBILITY[bucket.visibility];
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
        type Row = { id: string; title: string; theme_color: string | null; theme_emoji: string | null };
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
    const { data, error } = await createClient().rpc("set_bucket_item_done", { p_item: item.id, p_done: on });
    busy.current.delete(item.id);
    if (error) {
      setItems((xs) => sortItems(xs.map((x) => (x.id === item.id ? { ...x, done_at: before } : x))));
      toast("Couldn't save that. Try again.");
      return;
    }
    setItems((xs) => sortItems(xs.map((x) => (x.id === item.id ? { ...x, done_at: (data as string | null) ?? null } : x))));
  }

  // The delete waiting out its Undo. A new delete, the end of the toast, or leaving the screen removes it for good.
  const pending = useRef<{ ids: string[]; timer: ReturnType<typeof setTimeout> } | null>(null);
  const flush = useCallback(() => {
    const p = pending.current;
    if (!p) return;
    pending.current = null;
    clearTimeout(p.timer);
    void createClient()
      .rpc("remove_bucket_items", { p_items: p.ids })
      .then(({ error }) => {
        if (error) {
          setHidden((h) => new Set([...h].filter((id) => !p.ids.includes(id))));
          toast("Couldn't remove it. Try again.");
          return;
        }
        setItems((xs) => xs.filter((x) => !p.ids.includes(x.id)));
      });
  }, [toast]);
  useEffect(() => {
    const hide = () => {
      if (document.visibilityState === "hidden") flush();
    };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", hide);
    return () => {
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", hide);
      flush();
    };
  }, [flush]);

  function remove(ids: string[]) {
    flush();
    setHidden((h) => new Set([...h, ...ids]));
    const mark = { ids, timer: setTimeout(flush, UNDO_MS) };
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
    const { error } = await createClient().rpc("update_bucket_item", { p_item: item.id, p_heading: heading, p_note: note });
    if (error) return "Couldn't save that. Try again.";
    setItems((xs) => xs.map((x) => (x.id === item.id ? { ...x, heading, note: note || null } : x)));
    return null;
  }

  // The item sheet, or Move's bucket sheet, for one item.
  const [sheetFor, setSheetFor] = useState<{ kind: "item" | "move"; id: string } | null>(null);
  const sheetItem = sheetFor ? items.find((x) => x.id === sheetFor.id) : undefined;
  const [moveTo, setMoveTo] = useState<SheetBucket[] | null>(null);
  async function openMove(item: BucketItem) {
    const tiles = await fetchBucketTiles(createClient(), owner.id).catch(() => []);
    setMoveTo(
      tiles
        .filter((x) => x.id && x.id !== bucket.id)
        .map((x) => ({ id: x.id!, name: x.name, emoji: x.emoji, color: tileColor(x), left: x.left_count, done: x.done_count })),
    );
    setSheetFor({ kind: "move", id: item.id });
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.origin + path);
      toast("Link copied");
    } catch {
      toast("Couldn't copy the link");
    }
  }

  const row = (item: BucketItem) => {
    const author = item.stack_path && viewer && item.stack_path.startsWith(`/${viewer.handle.toLowerCase()}/`) ? "You" : item.author;
    const status = item.state === "unavailable" ? "Stack no longer available" : item.state === "removed" ? "No longer in this Stack" : null;
    // Party: "from {Stack} · {who}" under the pick, only with sources on.
    const meta = sources ? [item.stack_title && `from ${item.stack_title}`, item.stack_title && author, status].filter(Boolean).join(" · ") : "";
    const isDone = !!item.done_at;
    const theme = item.stack_id ? stackThemes[item.stack_id] : undefined;
    const tag = sources && !isDone && item.kind !== "note" && item.stack_title;
    return (
      <li key={item.id} className={b.row} data-bucket-item={item.id}>
        {mine ? (
          <button type="button" className={b.tick} data-done={isDone || undefined} aria-pressed={isDone} aria-label={`Done: ${item.heading}`} onClick={() => setDone(item, !isDone)}>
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
                opener.current = e.currentTarget;
                setSheetFor({ kind: "item", id: item.id });
              }}
            >
              <span className={b.rowHead} data-done={isDone || undefined}>
                {item.heading}
              </span>
              {!isDone && item.note && <span className={b.rowNote}>{item.note}</span>}
              {meta && <span className={b.rowMeta}>{meta}</span>}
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
      </li>
    );
  };

  return (
    <main className={`${shell.screen} ${b.page}`} style={{ "--tile": color } as React.CSSProperties}>
      <header className={b.band} style={{ background: color }}>
        <div className={b.wall} aria-hidden>
          {Array(60).fill(emoji).join("")}
        </div>
        <div className={b.top}>
          <button type="button" onClick={back} className={`${t.pmEdit} ${b.plBack}`} aria-label="Back">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M14.5 5.5L8 12l6.5 6.5" />
            </svg>
            <span className={b.plBackText}>Back</span>
          </button>
          {mine && (
            <span className={b.topRight}>
              {!bucket.unsorted && (
                <button
                  type="button"
                  className={b.plMore}
                  aria-label="Edit bucket"
                  onClick={(e) => {
                    opener.current = e.currentTarget;
                    setEditing(true);
                  }}
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                    <circle cx="5" cy="12" r="2" />
                    <circle cx="12" cy="12" r="2" />
                    <circle cx="19" cy="12" r="2" />
                  </svg>
                </button>
              )}
              {!bucket.unsorted && (
                <button
                  ref={editBtn}
                  type="button"
                  className={b.visPill}
                  onClick={(e) => {
                    opener.current = e.currentTarget;
                    setEditing(true);
                  }}
                  aria-label={`${vis.label} · Edit bucket`}
                >
                  <span aria-hidden>{vis.icon}</span> {vis.label} <span className={b.visEdit}>· Edit</span>
                </button>
              )}
              <button type="button" className={b.linkBtn} onClick={copyLink} aria-label="Copy link">
                <LinkIcon />
              </button>
            </span>
          )}
        </div>
        <div className={b.head}>
          <span className={b.emojiTile} aria-hidden>
            {emoji}
          </span>
          <div className={b.headText}>
            <div className={b.kicker}>✅ Bucket list</div>
            <h1 className={b.name}>{bucket.name}</h1>
            {/* Plain look (pack 13): who sees it and what's in it, under the title. */}
            <div className={b.plInfo}>
              {/* Unsorted is the owner's only; every other bucket opens for anyone with its link (Javonie, Dec 15). */}
              {mine ? (bucket.unsorted ? "🔒 Only you · " : "🔗 Anyone with the link · ") : ""}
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
            <span className={b.progressText}>
              {todo.length} to do · {done.length} done
            </span>
            <span className={b.plProgressText}>
              {done.length} of {total} done
            </span>
          </div>
        )}
        {total === 0 && <div className={b.emptyBox}>Nothing in this bucket yet.</div>}
        {total > 0 && (
          <section aria-labelledby="todo-label">
            <h2 id="todo-label" className={b.section}>
              To do · {todo.length}
            </h2>
            {todo.length > 0 ? <ul className={b.card}>{todo.map(row)}</ul> : <div className={b.allDone}>🎉 Everything here is done.</div>}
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
        <p className={b.foot}>{mine ? (bucket.unsorted ? "Only you can see this bucket." : vis.foot) : "Tap a pick to see where it's from. Save it from its Stack to add it to your own bucket list."}</p>
        {bucket.visibility !== "private" && host && (
          <p className={b.footLink}>
            <span aria-hidden>🔗</span> {host}
            {path}
          </p>
        )}
      </div>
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
              onMove={() => close(() => void openMove(sheetItem))}
              onDelete={() => close(() => remove([sheetItem.id]))}
            />
          )}
        </BackOverlay>
      )}
      {sheetFor?.kind === "move" && sheetItem && moveTo && (
        <BackOverlay name="bucketMove" onClosed={() => setSheetFor(null)} returnTo={opener}>
          {(close) => (
            <BucketSheet
              title="Move to a bucket"
              subtitle={sheetItem.heading}
              buckets={moveTo}
              lastId={null}
              checked={[]}
              done={false}
              keepSwitch={false}
              close={close}
              onCreated={(bk) => setMoveTo((xs) => [bk, ...(xs ?? [])])}
              onTap={async (bk) => {
                const { error } = await createClient().rpc("move_bucket_items", { p_items: [sheetItem.id], p_bucket: bk.id });
                if (error) return "Couldn't move it. Try again.";
                const id = sheetItem.id;
                close(() => {
                  setItems((xs) => xs.filter((x) => x.id !== id));
                  toast(`Moved to ${bk.name}`, undefined, { emoji: bk.emoji, color: bk.color });
                });
                return null;
              }}
            />
          )}
        </BackOverlay>
      )}
      {editing && bucket.id && (
        <BackOverlay
          name="bucketEdit"
          onClosed={() => {
            setEditing(false);
            if (edited.current) {
              edited.current = false;
              router.refresh();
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
                if (closed) router.refresh();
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
    <main className={`${shell.screen} ${b.page}`}>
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
        <p className={b.goneText}>This bucket is private or was deleted.</p>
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

function LinkIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M10 14a4.5 4.5 0 006.4 0l3-3a4.5 4.5 0 00-6.4-6.4l-1 1" />
      <path d="M14 10a4.5 4.5 0 00-6.4 0l-3 3a4.5 4.5 0 006.4 6.4l1-1" />
    </svg>
  );
}
