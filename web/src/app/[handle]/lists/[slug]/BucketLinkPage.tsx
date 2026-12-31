"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/components/AppProviders";
import Avatar from "@/components/Avatar";
import BackOverlay from "@/components/BackOverlay";
import BucketItemSheet from "@/components/BucketItemSheet";
import { JoinBar, LinkTop } from "@/components/LinkChrome";
import lc from "@/components/LinkChrome.module.css";
import { type BucketItem, type BucketPage, sortItems, tileColor } from "@/lib/buckets";
import { shortDate, stackTheme } from "@/lib/format";
import { profilePath } from "@/lib/links";
import { useIsFollowing } from "@/lib/store";
import { createClient } from "@/lib/supabase/client";
import { useStackActions } from "@/lib/useStackActions";
import { listKey } from "@/lib/reader";
import { BrowseArrows, BrowseTabs } from "../../[slug]/BrowseNav";
import s from "./BucketLinkPage.module.css";
import ListsBox from "./ListsBox";
import { useListBrowse } from "./useListBrowse";
import { useMediaQuery } from "@/lib/useMediaQuery";
import { ThemeEmoji } from "@/components/ThemeEmoji";

/**
 * A bucket's link page (sharing pack § 5, picture 08): what its link opens for someone signed out, and what the share
 * screen's Link tab shows (`preview`). Logo and Sign in on top; the owner (photo, name, "· List", Follow, which
 * asks to sign in and then follows); the emoji tile, the name, the item count and the progress bar; To do with empty
 * checks, then Done with filled checks in the bucket's colour and the date each was done, never struck through (the
 * point is what they actually did). Tapping an item opens its sheet with only the From card. The floating Join free
 * bar at the bottom. In the preview nothing does anything.
 */
export default function BucketLinkPage({ page, preview }: { page: BucketPage; preview: boolean }) {
  // The owner's other public lists, as on a Stack's link page (Dec 31); none in the share sheet's preview.
  const b = useListBrowse(page, preview);
  const cur = b.current;
  // Room for the box (from 1100): the page opens up beside the sidebar instead of staying a phone column.
  const wide = useMediaQuery("(min-width: 1100px)") && b.nav;
  return <LinkList key={listKey(cur.bucket)} page={cur} preview={preview} b={b} wide={wide} />;
}

function LinkList({ page, preview, b, wide }: { page: BucketPage; preview: boolean; b: ReturnType<typeof useListBrowse>; wide: boolean }) {
  const a = useStackActions();
  const { viewer } = useAuth();
  const { bucket, owner } = page;
  const items = useMemo(() => sortItems(page.items), [page.items]);
  const todo = items.filter((i) => !i.done_at);
  const done = items.filter((i) => i.done_at);
  const color = tileColor(bucket);
  const isFollowing = useIsFollowing(owner.id, false);
  // Back from a Google sign-in started by Follow, the page is the app's bucket screen: ActionResumers (in the layout)
  // finishes the follow there.
  const opener = useRef<HTMLElement | null>(null);
  const [sheetItem, setSheetItem] = useState<BucketItem | null>(null);

  // The source Stacks' tiles for the item sheet's From card.
  const [themes, setThemes] = useState<Record<string, { emoji: string; color: string }>>({});
  const idsKey = [...new Set(items.flatMap((i) => (i.stack_id ? [i.stack_id] : [])))].join(",");
  useEffect(() => {
    if (!idsKey || preview) return;
    let live = true;
    createClient()
      .from("stacks")
      .select("id, title, theme_color, theme_emoji")
      .in("id", idsKey.split(","))
      .then(({ data }) => {
        if (!live || !data) return;
        type Row = { id: string; title: string; theme_color: string | null; theme_emoji: string | null };
        setThemes(Object.fromEntries((data as Row[]).map((r) => [r.id, stackTheme(r)])));
      });
    return () => {
      live = false;
    };
  }, [idsKey, preview]);

  const open = (item: BucketItem, e: React.MouseEvent<HTMLElement>) => {
    if (preview) return;
    opener.current = e.currentTarget;
    setSheetItem(item);
  };
  const row = (item: BucketItem, isDone: boolean) => (
    <li key={item.id}>
      <button type="button" className={s.row} data-bucket-item={item.id} onClick={(e) => open(item, e)} tabIndex={preview ? -1 : undefined}>
        <span className={s.check} data-done={isDone || undefined} aria-hidden>
          {isDone && (
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round">
              <path d="M5 12.5l4.5 4.5L19 7.5" />
            </svg>
          )}
        </span>
        <span className={s.text}>
          <span className={s.heading}>{item.heading}</span>
          {item.note && <span className={s.note}>{item.note}</span>}
        </span>
        {isDone && <span className={s.date}>{shortDate(item.done_at)}</span>}
      </button>
    </li>
  );

  return (
    <main className={s.page} data-link-page={preview ? "preview" : "out"} data-wide={wide || undefined} data-list-browse={wide || undefined} style={{ "--bucket": color } as React.CSSProperties}>
      <LinkTop preview={preview} />
      <div className={s.body} data-browse-edge>
        <ListsBox b={b} live={{ left: todo.length, done: done.length }} read={0} mine={false} />
        <div className={s.owner}>
          <a href={preview ? undefined : profilePath(owner.handle)} className={s.ownerLink} tabIndex={preview ? -1 : undefined}>
            <Avatar className={s.ownerPhoto} name={owner.name} photo={owner.photo ?? null} alt="" />
            <span className={s.ownerName}>{owner.name}</span>
          </a>
          <span className={s.ownerKind}>· List</span>
          {viewer?.id !== owner.id && (
            <button
              type="button"
              className={s.follow}
              data-following={isFollowing || undefined}
              aria-pressed={isFollowing}
              tabIndex={preview ? -1 : undefined}
              onClick={() => !preview && a.toggleFollow(owner, isFollowing)}
            >
              {isFollowing ? "Following" : "Follow"}
            </button>
          )}
        </div>
        <span className={s.tile} aria-hidden>
          <ThemeEmoji e={bucket.emoji} />
        </span>
        <h1 className={s.name}>{bucket.name}</h1>
        <div className={s.count}>{items.length === 1 ? "1 item" : `${items.length} items`}</div>
        {items.length > 0 && (
          <div className={s.progress}>
            <span className={s.track}>
              <span className={s.fill} style={{ width: `${(done.length / items.length) * 100}%` }} />
            </span>
            <span className={s.progressText}>
              {done.length} of {items.length} done
            </span>
          </div>
        )}
        {items.length === 0 && <p className={s.empty}>Nothing in this list yet.</p>}
        {todo.length > 0 && (
          <section>
            <h2 className={s.section}>To do · {todo.length}</h2>
            <ul className={s.list}>{todo.map((i) => row(i, false))}</ul>
          </section>
        )}
        {done.length > 0 && (
          <section>
            <h2 className={s.section}>Done · {done.length}</h2>
            <ul className={s.list}>{done.map((i) => row(i, true))}</ul>
          </section>
        )}
        <div className={lc.room} />
      </div>
      <JoinBar what="list" preview={preview} />
      {b.nav && (
        <>
          <BrowseTabs noun="list" prev={b.prev && { title: b.prev.name }} next={b.next && { title: b.next.name }} onPrev={() => b.show(b.prev, -1)} onNext={() => b.show(b.next, 1)} />
          <BrowseArrows noun="list" prev={b.prev && { title: b.prev.name }} next={b.next && { title: b.next.name }} onPrev={() => b.show(b.prev, -1)} onNext={() => b.show(b.next, 1)} />
        </>
      )}
      {sheetItem && (
        <BackOverlay name="bucketItem" onClosed={() => setSheetItem(null)} returnTo={opener}>
          {(close) => (
            <BucketItemSheet
              item={sheetItem}
              mine={false}
              theme={sheetItem.stack_id ? (themes[sheetItem.stack_id] ?? null) : null}
              close={close}
              onDone={() => {}}
              onSave={async () => null}
              onMove={() => {}}
              onDelete={() => {}}
            />
          )}
        </BackOverlay>
      )}
    </main>
  );
}
