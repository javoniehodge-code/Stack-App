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
import { useSearchParams } from "next/navigation";
import HomeBuckets, { BucketRing, PlainBuckets, useHomeBuckets } from "./HomeBuckets";
import s from "./Feed.module.css";

type Tab = "forYou" | "following";
type FeedState = { stacks: FeedItem[]; page: number; done: boolean; loading: boolean };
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

export default function FeedScreen({
  initial,
  following = [],
  buckets = [],
  bucketsOwner = null,
}: {
  initial: Stack[];
  following?: string[];
  buckets?: BucketTile[];
  /** Whose buckets `buckets` are (the viewer the server read them for). */
  bucketsOwner?: string | null;
}) {
  const { viewer } = useAuth();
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
    if (!restored) return { forYou: { stacks: initial, page: 0, done: initial.length < PAGE_SIZE, loading: false }, following: null };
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
      setFeeds({ forYou: { stacks: initial, page: 0, done: initial.length < PAGE_SIZE, loading: false }, following: null });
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
    setFeeds((f) => ({ ...f, [which]: { ...(f[which] ?? { stacks: [], page: 0, done: false }), loading: true } }));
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
      setFeeds((f) => ({ ...f, [which]: { ...(f[which] ?? { stacks: [], page: 0 }), done: true, loading: false } }));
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
    if (!el || !feed || feed.done) return;
    const io = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting && !feed.loading) load(tab, feed.page + 1);
    }, { rootMargin: "0px 0px 100% 0px" });
    io.observe(el);
    return () => io.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [feed, tab]);

  // Plain look (pack 14, plan PR 13): Buckets is a third tab beside For you and Following (?tab=buckets, so Back from
  // a bucket comes back to it). Party keeps its bucket row above the feed and never reads it.
  const params = useSearchParams();
  const bucketsOpen = !!viewer && params.get("tab") === "buckets";
  const setBuckets = (open: boolean) => {
    const url = new URL(window.location.href);
    if (open) url.searchParams.set("tab", "buckets");
    else url.searchParams.delete("tab");
    window.history.replaceState(null, "", url.pathname + url.search + url.hash);
    window.scrollTo({ top: 0 });
  };
  const pickPlain = (t: Tab | "buckets") => {
    if (t === "buckets") return bucketsOpen || setBuckets(true);
    if (bucketsOpen) setBuckets(false);
    selectTab(t);
  };

  const shown = feed?.stacks.filter((st) => visOf(st) === "public") ?? [];
  const empty = feed && !feed.loading && shown.length === 0;

  return (
    <main className={shell.screen}>
      <header className={s.header}>
        <div className={s.bar}>
          <h1 className={s.wordmark}>
            stack<span className={s.dot}>.</span>
          </h1>
          {viewer && <BucketRing totals={home.totals} onClick={() => pickPlain("buckets")} />}
        </div>
      </header>
      <div className={s.plOnly}>
        <div className={s.plTabs} role="tablist" aria-label="Home">
          {(["forYou", "following", ...(viewer ? (["buckets"] as const) : [])] as const).map((t) => (
            <button key={t} type="button" role="tab" aria-selected={t === "buckets" ? bucketsOpen : !bucketsOpen && tab === t} className={s.plTab} onClick={() => pickPlain(t)}>
              {t === "forYou" ? "For you" : t === "following" ? "Following" : "Buckets"}
            </button>
          ))}
        </div>
        {viewer && bucketsOpen && <PlainBuckets tiles={home.tiles} totals={home.totals} handle={viewer.handle} reload={home.reload} />}
      </div>
      <div className={s.partyOnly}>
        {viewer && <HomeBuckets tiles={home.tiles} totals={home.totals} handle={viewer.handle} reload={home.reload} />}
      </div>
      <div className={`${s.stacksHead} ${s.partyOnly}`}>
        <h2 className={s.stacksTitle}>Stacks</h2>
        <div className={s.toggle} role="tablist" aria-label="Feed">
          {(["forYou", "following"] as const).map((t) => (
            <button key={t} type="button" role="tab" aria-selected={tab === t} className={s.toggleBtn} onClick={() => selectTab(t)}>
              {t === "forYou" ? "For you" : "Following"}
            </button>
          ))}
        </div>
      </div>

      <div className={s.feedArea} data-pl-hidden={bucketsOpen || undefined}>
      {empty ? (
        <div className={s.empty}>
          <div className={s.emptyTitle}>Nothing here yet</div>
          <div className={s.emptyText}>
            {tab === "following" ? "Follow people whose taste you trust and their stacks land here." : "No stacks have been published yet. Be the first."}
          </div>
          <Link href={tab === "following" ? "/explore" : "/new"} className={s.emptyCta}>
            {tab === "following" ? "Find people" : "Create a stack"}
          </Link>
        </div>
      ) : (
        <div className={cards.feedScroll}>
          {shown.map((st) => <FeedCard key={st.id} stack={st} following={followed.has(st.author.id)} />)}
          {feed && !feed.done && (
            <div ref={sentinelRef} className={cards.feedLoading}>
              Loading…
            </div>
          )}
          {!feed && <div className={cards.feedLoading}>Loading…</div>}
        </div>
      )}
      </div>
    </main>
  );
}
