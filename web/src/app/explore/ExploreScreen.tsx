"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useRouter } from "@/lib/router";
import { useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { SearchIcon } from "@/components/icons";
import { FeedCard } from "@/components/StackCards";
import ReadFailed from "@/components/ReadFailed";
import { useAuth } from "@/components/AppProviders";
import shell from "@/components/AppShell.module.css";
import { categoryStyle, findCategory, plural, timeAgo } from "@/lib/format";
import { backOnExplore, leaveExplore, rememberAllCats, visit } from "@/lib/exploreVisit";
import CategoryTile from "@/components/CategoryTile";
import { BrowseList, openInReader, rowOf } from "@/lib/reader";
import { exploreList, recentRow, type ExploreList, type Recent } from "@/lib/explore";
import { matchedPick, queryWords } from "@/lib/searchMatch";
import { type ExploreBatch, fetchCategoryStacks, fetchRecentStacks, searchStacks } from "@/lib/queries";
import { createClient } from "@/lib/supabase/client";
import type { Stack } from "@/lib/types";
import s from "./Explore.module.css";
import { ThemeEmoji } from "@/components/ThemeEmoji";

type Category = { name: string; emoji: string; color: string };

/**
 * The batches Load more added to the results the server read (`base`, its first batch). Reset when `base` changes (a
 * new search, category or list, or Try again), and a batch that arrives for an older `base` is dropped, so an earlier
 * request can never add to newer results. `read`: how many rows the batches had, where the next one starts.
 */
type More = { base: Stack[] | null; stacks: Stack[]; read: number; done: boolean; loading: boolean; failed: boolean };
const moreFor = (base: Stack[] | null, done: boolean): More => ({ base, stacks: [], read: 0, done, loading: false, failed: false });

const LIST_TITLES: Record<ExploreList, string> = { recent: "Recently added" };
/** More categories' three small squares (pack 01, 03): from the hidden ones. */
const MORE_PREVIEW = ["Music", "Nature", "Travel"];
/** Categories shown before More categories (pack 01). */
const CATS_SHOWN = 10;

/** Recently added (pack 01): rows with the theme tile, title, "creator · category" and how long ago; dividers between. */
function RecentList({ recent, heading }: { recent: Recent[]; heading: string }) {
  const router = useRouter();
  // Opened with this list as its sequence (Stack browsing pack); a new-tab click stays a link.
  const open = (e: React.MouseEvent, r: Recent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    openInReader(router, { id: r.id }, { rows: recent.map((x) => x.row), heading, creator: true, origin: "/explore" }, r.href);
  };
  return (
    <div className={s.recentList}>
      {recent.map((r) => (
        <Link key={r.id} href={r.href} className={s.recentStack} onClick={(e) => open(e, r)}>
          <span className={s.recentSig} style={{ background: r.color }} aria-hidden>
            <ThemeEmoji e={r.emoji} />
          </span>
          <span className={s.recentMain}>
            <span className={s.recentTitle}>{r.title}</span>
            <span className={s.recentMeta}>{r.meta}</span>
          </span>
          <span className={s.recentWhen}>{timeAgo(r.publishedAt)}</span>
        </Link>
      ))}
    </div>
  );
}

const RECENTS_KEY = "stack.recentSearches";

// Recent searches live in this browser only.
const NONE: string[] = [];
let cachedRaw: string | null = null;
let cached: string[] = NONE;
const recentsListeners = new Set<() => void>();

function readRecents(): string[] {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(RECENTS_KEY);
  } catch {
    // Storage disabled: recents just won't persist.
  }
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    try {
      const v = JSON.parse(raw ?? "[]");
      cached = Array.isArray(v) ? v.filter((x) => typeof x === "string").slice(0, 5) : NONE;
    } catch {
      cached = NONE;
    }
  }
  return cached;
}
function writeRecents(v: string[]) {
  try {
    localStorage.setItem(RECENTS_KEY, JSON.stringify(v));
  } catch {
    cachedRaw = null;
    cached = v;
  }
  recentsListeners.forEach((l) => l());
}
function subscribeRecents(l: () => void) {
  recentsListeners.add(l);
  window.addEventListener("storage", l);
  return () => {
    recentsListeners.delete(l);
    window.removeEventListener("storage", l);
  };
}

export default function ExploreScreen({
  query,
  category,
  list,
  categories,
  recent,
  results,
  resultsDone = true,
  failed = false,
  following,
}: {
  query: string;
  /** The category open (tapped in Explore), or null. */
  category: string | null;
  /** A See all list open (Recently added), or null. */
  list: ExploreList | null;
  categories: Category[];
  recent: Recent[];
  results: Stack[] | null;
  /** `results` is the whole list (no Load more). */
  resultsDone?: boolean;
  /** The results couldn't be read: "Couldn't load" with Try again, never "No results". */
  failed?: boolean;
  following: string[];
}) {
  const router = useRouter();
  const params = useSearchParams();
  // What's open comes from the address, which changes the moment you tap; its Stacks follow when they load.
  const urlQuery = (params.get("q") ?? "").trim().slice(0, 100);
  const urlCat = urlQuery ? null : findCategory(params.get("cat") ?? "");
  const urlList = urlQuery || urlCat ? null : exploreList(params.get("list"));
  const showResults = urlQuery !== "" || urlCat !== null || urlList !== null;
  const [input, setInput] = useState(urlQuery);
  const [prevUrlQuery, setPrevUrlQuery] = useState(urlQuery);
  if (urlQuery !== prevUrlQuery) {
    setPrevUrlQuery(urlQuery);
    setInput(urlQuery);
  }
  const recents = useSyncExternalStore(subscribeRecents, readRecents, () => NONE);
  const [pending, startTransition] = useTransition();
  const { viewer } = useAuth();
  const [more, setMore] = useState(() => moreFor(results, resultsDone));
  if (more.base !== results) setMore(moreFor(results, resultsDone));
  const [allCats, setAllCatsState] = useState(() => visit.returning && visit.savedAllCats);
  const setAllCats = (v: boolean) => {
    rememberAllCats(v);
    setAllCatsState(v);
  };
  const [focused, setFocused] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const catsRef = useRef<HTMLElement>(null);

  // Coming back to Explore: the same place on the page, with the same categories open.
  useLayoutEffect(() => {
    // Explore scrolls as the page (Dec 4): results start at the top; Explore again, where you were.
    if (showResults) {
      window.scrollTo(0, 0);
      return;
    }
    const scroll = backOnExplore();
    if (scroll !== null) window.scrollTo(0, scroll);
  }, [showResults]);

  const updateRecents = writeRecents;

  /**
   * Opens a search or a category. Its place in the history is added right away, so the phone's back gesture returns
   * to Explore even while it's loading; then its Stacks load. A second search replaces the first, so Back always
   * leads to Explore.
   */
  function go(url: string) {
    if (showResults) {
      window.history.replaceState(null, "", url);
    } else {
      leaveExplore(window.scrollY);
      window.history.pushState(null, "", url);
    }
    // A navigation to the address now shown, not a refresh: the app keeps pages for 30 s (next.config.ts), and a
    // refresh read under a changed address left Explore's kept page out of step, so a later tap on Explore did
    // nothing (Dec 22).
    startTransition(() => router.replace(url, { scroll: false }));
  }

  function submit(term: string) {
    const t = term.trim();
    if (!t) return;
    setInput(t);
    setFocused(false);
    inputRef.current?.blur();
    updateRecents([t, ...recents.filter((r) => r.toLowerCase() !== t.toLowerCase())].slice(0, 5));
    go(`/explore?q=${encodeURIComponent(t)}`);
  }

  /** Tapping a category chip or box: only the Stacks in that category (choice 2A). */
  function openCategory(name: string) {
    setInput("");
    go(`/explore?cat=${encodeURIComponent(name)}`);
  }

  /** Back: returns to Explore, where you were. Opened from Explore, it goes back in the history (like the phone's
   *  back gesture); opened from a link, it replaces it with Explore. With only typed text, it clears it. */
  function back() {
    setInput("");
    setFocused(false);
    inputRef.current?.blur();
    if (!showResults) return;
    if (visit.openedFromExplore || visit.openedFromHome) window.history.back();
    else router.replace("/explore");
  }

  /** Load more (search, a category, See all): the next batch, in the same order, after everything shown. */
  async function loadMore() {
    if (!results || more.loading || more.done) return;
    const base = results;
    const shown = [...results, ...more.stacks];
    const last = shown[shown.length - 1];
    setMore((m) => ({ ...m, loading: true, failed: false }));
    try {
      const sb = createClient();
      const vid = viewer?.id ?? null;
      const batch: ExploreBatch = urlList
        ? await fetchRecentStacks(sb, vid, last?.published_at ? { published_at: last.published_at, id: last.id } : null)
        : urlCat
          ? await fetchCategoryStacks(sb, vid, urlCat, results.length + more.read)
          : await searchStacks(sb, vid, urlQuery, results.length + more.read);
      setMore((m) => {
        if (m.base !== base) return m;
        const seen = new Set([...base, ...m.stacks].map((x) => x.id));
        return { ...m, stacks: [...m.stacks, ...batch.stacks.filter((x) => !seen.has(x.id))], read: m.read + batch.stacks.length, done: batch.done, loading: false };
      });
    } catch {
      setMore((m) => (m.base === base ? { ...m, loading: false, failed: true } : m));
    }
  }

  const allResults = results ? (more.stacks.length ? [...results, ...more.stacks] : results) : [];
  const resultsReady = showResults && (results !== null || failed) && !pending && (urlList ? list === urlList : urlCat ? category === urlCat : query === urlQuery);
  // A search's words, once, for the matched pick under each result's title (search results only, not a category or list).
  const searchWords = useMemo(() => (urlQuery && !urlCat && !urlList ? queryWords(urlQuery) : null), [urlQuery, urlCat, urlList]);
  // Recent searches drop down under the search box while you're in it (like Google): all of them, or as you type,
  // the ones containing what you've typed.
  const typed = input.trim().toLowerCase();
  const suggestions = recents.filter((r) => !typed || (r.toLowerCase().includes(typed) && r.toLowerCase() !== typed));
  const showRecents = focused && suggestions.length > 0;

  return (
    <main className={`${shell.screen} ${s.page}`} data-wide>
      <header className={s.header}>
        {/* No visible title (Javonie, Dec 28): the search bar is the top of the page; the heading stays for screen readers. */}
        <h1 className="sr-only">Explore</h1>
        <div className={s.searchRow}>
          {(input.length > 0 || showResults) && (
            <button className={s.back} onClick={back} aria-label="Back to Explore">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M15 18l-6-6 6-6" />
              </svg>
              Back
            </button>
          )}
          <form
            className={s.search}
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              submit(input);
            }}
          >
            <SearchIcon size={18} color="oklch(22% 0.04 300)" width={2.4} />
            <input
              ref={inputRef}
              type="search"
              enterKeyHint="search"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              onKeyDown={(e) => e.key === "Escape" && inputRef.current?.blur()}
              placeholder="Search Stacks, people, places"
              aria-label="Search stacks"
            />
          </form>
        </div>
        {showRecents && (
          // Tapping in the list keeps the search box focused (so it stays open while you remove one).
          <div id="recent-searches" className={s.recentsPop} onMouseDown={(e) => e.preventDefault()}>
            <div className={s.recentsHead}>
              <span className={s.recentsLabel}>Recent searches</span>
              <button className={s.clearRecents} onClick={() => updateRecents([])}>
                Clear
              </button>
            </div>
            {suggestions.map((term) => (
              <div key={term} className={s.recentRow}>
                <button className={s.recentTerm} onClick={() => submit(term)}>
                  <span aria-hidden className={s.recentIcon}>
                    ↺
                  </span>
                  {term}
                </button>
                <button className={s.recentRemove} aria-label={`Remove ${term}`} onClick={() => updateRecents(recents.filter((r) => r !== term))}>
                  ×
                </button>
              </div>
            ))}
          </div>
        )}
      </header>

      {!showResults ? (
        <div className={s.body}>
          {/* Categories (Explore pack § 2, 01-03): 2 per row, the first 10, then More categories for all 20. All 20 are
              rendered; the rest stay hidden on a phone until More categories (desktop pack 04: all 20, no button). */}
          <section ref={catsRef} style={{ scrollMarginTop: 8 }}>
            <div className={s.sectionHead}>
              <h2 className={s.sectionTitle}>Categories</h2>
            </div>
            <div className={s.catGrid}>
              {categories.map((c, i) => (
                <CategoryTile key={c.name} category={c} extra={!allCats && i >= CATS_SHOWN} onPick={openCategory} />
              ))}
            </div>
            {categories.length > CATS_SHOWN && (
              <div className={s.catsMoreWrap}>
                <button type="button" className={s.catsMore} onClick={() => setAllCats(!allCats)} aria-expanded={allCats}>
                  {allCats ? (
                    <>
                      Show fewer
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                        <path d="M6 15l6-6 6 6" />
                      </svg>
                    </>
                  ) : (
                    <>
                      <span className={s.moreEmojis} aria-hidden>
                        {MORE_PREVIEW.map((name) => (
                          <span key={name} className={s.moreEmoji} style={{ background: categoryStyle(name).color }}>
                            <ThemeEmoji e={categoryStyle(name).emoji} />
                          </span>
                        ))}
                      </span>
                      More categories · {categories.length - CATS_SHOWN} more
                    </>
                  )}
                </button>
              </div>
            )}
          </section>

          {recent.length > 0 && (
            <section>
              <div className={s.sectionHead}>
                <h2 className={s.sectionTitle}>Recently added</h2>
                <button type="button" className={s.seeAll} onClick={() => go("/explore?list=recent")}>
                  See all
                </button>
              </div>
              <RecentList recent={recent} heading="Recently added" />
            </section>
          )}
        </div>
      ) : (
        <div className={s.results}>
          {urlList && <h2 className={s.catHeading}>{LIST_TITLES[urlList]}</h2>}
          {urlCat && (
            <h2 className={s.catHeading}>
              <span className={s.catHeadingSig} style={{ background: categoryStyle(urlCat).color }} aria-hidden>
                <ThemeEmoji e={categoryStyle(urlCat).emoji} />
              </span>
              {urlCat}
            </h2>
          )}
          {!resultsReady ? (
            <div className={s.resultCount}>{urlCat || urlList ? "Loading…" : "Searching…"}</div>
          ) : results === null ? (
            <ReadFailed what={urlList ? "Stacks" : urlCat ? `${urlCat} Stacks` : "results"} />
          ) : (
            <>
              {/* "20+ stacks" while Load more has more to read. */}
              {!urlList && <div className={s.resultCount}>{more.done ? plural(allResults.length, "stack") : `${allResults.length}+ stacks`}</div>}
              {urlList === "recent" ? (
                <RecentList recent={allResults.map(recentRow)} heading="Recently added" />
              ) : (
                <BrowseList.Provider
                  value={(st) =>
                    openInReader(router, st, {
                      rows: allResults.map(rowOf),
                      heading: urlCat || (urlQuery ? `Results for “${urlQuery}”` : "Explore"),
                      creator: true,
                      origin: "/explore",
                    })
                  }
                >
                  {allResults.map((st) => (
                    <FeedCard key={st.id} stack={st} following={following.includes(st.author.id)} match={searchWords ? matchedPick(st, searchWords) : null} />
                  ))}
                </BrowseList.Provider>
              )}
              {more.failed ? (
                <ReadFailed what="more" onRetry={loadMore} />
              ) : (
                !more.done && (
                  <button type="button" className={s.loadMore} disabled={more.loading} onClick={loadMore}>
                    {more.loading ? "Loading…" : "Load more"}
                  </button>
                )
              )}
              {results.length === 0 && (
                <div className={s.noResults}>
                  <div className={s.noResultsTitle}>{urlList ? "Nothing here yet" : urlCat ? `Nothing in ${urlCat} yet` : `No results for “${urlQuery}”`}</div>
                  <div className={s.noResultsText}>{urlList ? "Public Stacks show up here once they're published." : urlCat ? "Pick it in Finalize when you publish a Stack, and it shows up here." : "Try a different word, or browse a topic instead."}</div>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </main>
  );
}

