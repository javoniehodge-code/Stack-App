"use client";

import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useAuth } from "@/components/AppProviders";
import { FeedCard } from "@/components/StackCards";
import shell from "@/components/AppShell.module.css";
import cards from "@/components/Cards.module.css";
import { PAGE_SIZE, fetchFeed } from "@/lib/queries";
import { useVisibilityLookup } from "@/lib/store";
import { createClient } from "@/lib/supabase/client";
import type { FeedItem, Stack } from "@/lib/types";
import type { BucketTile } from "@/lib/buckets";
import SchemeSwitch from "@/components/SchemeSwitch";
import TundraLogo from "@/components/TundraLogo";
import ReadFailed from "@/components/ReadFailed";
import { PlainBucketRow, useHomeBuckets } from "./HomeBuckets";
import s from "./Feed.module.css";
import { useRouter } from "@/lib/router";
import { categoryStyle, EXPLORE_CATS } from "@/lib/format";
import { openFromHome } from "@/lib/exploreVisit";
import { BrowseList, openInReader, rowOf, useLastReadInView } from "@/lib/reader";
import CategoryTile from "@/components/CategoryTile";

/** Explore's 20 categories, in Explore's order, for the desktop's right column. */
const RAIL_CATEGORIES = EXPLORE_CATS.map((name) => ({ name, ...categoryStyle(name) }));

type Tab = "forYou" | "following";
/** `failed`: the last page asked for couldn't be read (Try again asks for it again; what's loaded stays). */
type FeedState = { stacks: FeedItem[]; page: number; done: boolean; loading: boolean; failed?: boolean };
type Place = { tab: Tab; feeds: Record<Tab, FeedState | null>; scroll: number };

// Where the feed was when you left it (which feed, the Stacks loaded so far, how far down), so coming back to it
// with Back (the swipe, or Back on a Stack) lands in the same place. Opening the feed any other way (the tab bar, a
// link) starts at the top, as the spec says for the tab bar. Kept for this tab only.
// Coming back is recognised by the browser's history entry (the Navigation API: Safari 26, Chrome, Firefox 147):
// the place is restored only on the very entry the feed was left from. Without it, right after a Back (once).
type Saved = Place & { entry: string | null };
let place: Saved | null = null;
let lastBack = 0;
if (typeof window !== "undefined") window.addEventListener("popstate", () => (lastBack = Date.now()));
const entryKey = () => (typeof window !== "undefined" && "navigation" in window ? ((window as { navigation?: { currentEntry?: { key?: string } } }).navigation?.currentEntry?.key ?? null) : null);
/** The place to come back to, if this is a return to the feed through Back. */
function placeToRestore() {
  if (!place) return null;
  const now = entryKey();
  const back = now !== null && place.entry !== null ? now === place.entry : Date.now() - lastBack < 3000;
  lastBack = 0;
  return back ? place : null;
}
function rememberPlace(p: Saved) {
  place = p;
}

/** For you's first page as the server read it. */
const firstPage = (initial: Stack[], failed: boolean): FeedState =>
  failed ? { stacks: [], page: 0, done: false, loading: false, failed: true } : { stacks: initial, page: 0, done: initial.length < PAGE_SIZE, loading: false };

export default function FeedScreen({
  initial,
  initialFailed = false,
  following = [],
  buckets = [],
  bucketsOwner = null,
}: {
  initial: Stack[];
  /** The server couldn't read the first page: the feed says so, with Try again. */
  initialFailed?: boolean;
  following?: string[];
  buckets?: BucketTile[];
  /** Whose buckets `buckets` are (the viewer the server read them for). */
  bucketsOwner?: string | null;
}) {
  const { viewer } = useAuth();
  const router = useRouter();
  // Your bucket list above the feed (Phase 4, PR 4; signed out there's none, Q-2).
  const home = useHomeBuckets(viewer?.id ?? null, buckets, bucketsOwner);
  // Who the viewer follows when the page loaded (Follow on a card updates it from there). A card's Follow is for its
  // author, who for a repost in Following may be someone the viewer doesn't follow.
  const followed = new Set(following);
  // Stacks made invite only or private in this session leave the feed right away.
  const visOf = useVisibilityLookup();
  const [restored] = useState(placeToRestore);
  const [tab, setTab] = useState<Tab>(restored?.tab ?? "forYou");
  const [feeds, setFeeds] = useState<Record<Tab, FeedState | null>>(() => {
    if (!restored) return { forYou: firstPage(initial, initialFailed), following: null };
    // A first page that hadn't arrived when the feed was left loads again (below).
    if (restored.feeds[restored.tab] === null) return { ...restored.feeds, [restored.tab]: { stacks: [], page: 0, done: false, loading: true } };
    return restored.feeds;
  });
  const sentinelRef = useRef<HTMLDivElement>(null);

  // Server data changes when the viewer signs in or out (router.refresh): the feed starts over. When it changes for
  // the same viewer (say, after Save & exit, which refreshes the page it lands on), the feed keeps its place and
  // reloads the pages it has, so the saved changes show wherever the Stack is.
  const viewerId = viewer?.id ?? null;
  const [prev, setPrev] = useState({ initial, viewerId });
  const [stale, setStale] = useState(0);
  if (initial !== prev.initial || viewerId !== prev.viewerId) {
    setPrev({ initial, viewerId });
    if (viewerId === prev.viewerId) setStale((n) => n + 1);
    else {
      setFeeds({ forYou: firstPage(initial, initialFailed), following: null });
      setTab("forYou");
    }
  }

  const feed = feeds[tab];

  // Back on the feed: the same place. Leaving it: remember the place.
  const latest = useRef({ tab, feeds, scroll: restored?.scroll ?? 0, entry: null as string | null });
  useEffect(() => {
    // The feed's own history entry, read while the feed is on screen.
    latest.current = { ...latest.current, tab, feeds, entry: entryKey() };
  });
  // The feed scrolls as the page (Dec 4).
  useLayoutEffect(() => {
    if (restored) window.scrollTo(0, restored.scroll);
    const onScroll = () => (latest.current.scroll = window.scrollY);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      const { tab, feeds, scroll, entry } = latest.current;
      // A page still loading is left to load again: a first page still on its way is kept as not loaded (it loads
      // on the way back), a later one as not yet asked for (it loads when the end of the feed comes into view).
      const settled = (f: FeedState | null) => (f && f.loading && f.stacks.length === 0 ? null : f && { ...f, loading: false });
      rememberPlace({ tab, feeds: { forYou: settled(feeds.forYou), following: settled(feeds.following) }, scroll, entry });
    };
  }, [restored]);

  async function load(which: Tab, page: number) {
    setFeeds((f) => ({ ...f, [which]: { ...(f[which] ?? { stacks: [], page: 0, done: false }), loading: true, failed: false } }));
    await fetchPage(which, page);
  }

  /** Fetches a page and adds it (the first page replaces what's there). */
  async function fetchPage(which: Tab, page: number) {
    try {
      const more = await fetchFeed(createClient(), viewer?.id ?? null, { page, following: which === "following" });
      setFeeds((f) => {
        const prev = page === 0 ? [] : (f[which]?.stacks ?? []);
        const seen = new Set(prev.map((x) => x.id));
        return { ...f, [which]: { stacks: [...prev, ...more.filter((x) => !seen.has(x.id))], page, done: more.length < PAGE_SIZE, loading: false } };
      });
    } catch {
      // Not the end of the feed and not empty: says it couldn't load, with Try again for the same page.
      setFeeds((f) => ({ ...f, [which]: { ...(f[which] ?? { stacks: [], page: 0, done: false }), loading: false, failed: true } }));
    }
  }

  /** Reloads the pages a feed already has (0 to `upTo`), in place: same feed, same Stacks, newest content. */
  async function reload(which: Tab, upTo: number) {
    setFeeds((f) => (f[which] ? { ...f, [which]: { ...f[which], loading: true } } : f));
    try {
      const sb = createClient();
      const pages = await Promise.all(Array.from({ length: upTo + 1 }, (_, page) => fetchFeed(sb, viewerId, { page, following: which === "following" })));
      const seen = new Set<string>();
      const stacks = pages.flat().filter((x) => !seen.has(x.id) && !!seen.add(x.id));
      setFeeds((f) => ({ ...f, [which]: { stacks, page: upTo, done: pages[upTo].length < PAGE_SIZE, loading: false } }));
    } catch {
      // What's on screen stays as it was.
      setFeeds((f) => (f[which] ? { ...f, [which]: { ...f[which], loading: false } } : f));
    }
  }

  // Refreshed for the same viewer: reload what's loaded, keeping the place.
  useEffect(() => {
    if (!stale) return;
    const { feeds } = latest.current;
    for (const t of ["forYou", "following"] as const) {
      const f = feeds[t];
      if (f) reload(t, f.page);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stale]);

  // Back on a feed whose first page hadn't arrived when it was left: load it now.
  useEffect(() => {
    if (restored && restored.feeds[restored.tab] === null) fetchPage(restored.tab, 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restored]);

  function selectTab(t: Tab) {
    if (t === tab) return;
    setTab(t);
    window.scrollTo({ top: 0 });
    latest.current.scroll = 0;
    if (feeds[t] === null) load(t, 0);
  }

  // Load the next page when the last card comes into view.
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !feed || feed.done || feed.failed) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && !feed.loading) load(tab, feed.page + 1);
      },
      { rootMargin: "0px 0px 100% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [feed, tab]);

  const shown = feed?.stacks.filter((st) => visOf(st) === "public") ?? [];

  // Back from browsing the feed's Stacks (Stack browsing pack): the card of the last one open comes into view.
  useLastReadInView(!!restored);

  // A card opened from the feed carries the feed (Stack browsing pack): its Stacks in this order, fixed while browsing,
  // and the next page read as the reader nears the end. Those pages join the feed kept for Back, so the last Stack
  // open is there to come back to.
  const openFromFeed = (st: Stack) => {
    const which = tab;
    const f = feeds[which];
    if (!f) return;
    let page = f.page;
    let done = f.done;
    openInReader(router, st, {
      rows: shown.map(rowOf),
      heading: "In your feed",
      creator: true,
      origin: "/",
      more: async () => {
        if (done) return [];
        const got = await fetchFeed(createClient(), viewerId, { page: page + 1, following: which === "following" });
        page += 1;
        done = got.length < PAGE_SIZE;
        const kept = place?.feeds[which];
        if (place && kept) {
          const seen = new Set(kept.stacks.map((x) => x.id));
          place = { ...place, feeds: { ...place.feeds, [which]: { ...kept, stacks: [...kept.stacks, ...got.filter((x) => !seen.has(x.id))], page, done } } };
        }
        return got.filter((x) => visOf(x) === "public").map(rowOf);
      },
    });
  };
  const empty = feed && !feed.loading && !feed.failed && shown.length === 0;

  return (
    <main className={`${shell.screen} ${s.page}`} data-wide>
      <header className={s.header}>
        <div className={s.bar}>
          <TundraLogo as="h1" size={24} home />
          <SchemeSwitch />
        </div>
      </header>
      {/* Plain look (pack 01; Javonie, Dec 15): your buckets as one row of cards above the feed, and nothing at all
          until you have one. */}
      {viewer && home.tiles.length > 0 && (
        <div className={s.plOnly}>
          <PlainBucketRow tiles={home.tiles} handle={viewer.handle} ownerId={viewer.id} />
        </div>
      )}
      <div className={s.stacksHead}>
        <div className={s.toggle} role="tablist" aria-label="Feed">
          {(["forYou", "following"] as const).map((t) => (
            <button key={t} type="button" role="tab" aria-selected={tab === t} className={s.toggleBtn} onClick={() => selectTab(t)}>
              {t === "forYou" ? "For you" : "Following"}
            </button>
          ))}
        </div>
      </div>

      {empty ? (
        <div className={s.empty}>
          <div className={s.emptyTitle}>Nothing here yet</div>
          <div className={s.emptyText}>{tab === "following" ? "Follow people whose taste you trust and their stacks land here." : "No stacks have been published yet. Be the first."}</div>
          <Link href={tab === "following" ? "/explore" : "/new"} className={s.emptyCta}>
            {tab === "following" ? "Find people" : "Create a stack"}
          </Link>
        </div>
      ) : (
        <div className={cards.feedScroll}>
          <BrowseList.Provider value={openFromFeed}>
            {shown.map((st) => (
              <FeedCard key={st.id} stack={st} following={followed.has(st.author.id)} />
            ))}
          </BrowseList.Provider>
          {feed?.failed && <ReadFailed what="stacks" onRetry={() => load(tab, feed.page + (feed.stacks.length ? 1 : 0))} />}
          {feed && !feed.done && !feed.failed && (
            <div ref={sentinelRef} className={cards.feedLoading}>
              Loading…
            </div>
          )}
          {!feed && <div className={cards.feedLoading}>Loading…</div>}
        </div>
      )}
      {/* Desktop from 1240 wide (desktop pack 01): all 20 categories on the right, more across as they get room, signed in
          or out. Hidden on a phone and in narrower windows (they're on Explore). */}
      <aside className={s.rail} aria-labelledby="home-categories">
        <h2 id="home-categories" className={s.railTitle}>
          Categories
        </h2>
        <div className={s.railGrid}>
          {RAIL_CATEGORIES.map((c) => (
            <CategoryTile key={c.name} category={c} onPick={(name) => {
                openFromHome();
                router.push(`/explore?cat=${encodeURIComponent(name)}`);
              }} />
          ))}
        </div>
      </aside>
    </main>
  );
}
