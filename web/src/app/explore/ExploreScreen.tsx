"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useLayoutEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { SearchIcon } from "@/components/icons";
import { FeedCard, TrendingCard } from "@/components/StackCards";
import shell from "@/components/AppShell.module.css";
import cards from "@/components/Cards.module.css";
import { categoryStyle, findCategory, plural, timeAgo } from "@/lib/format";
import { exploreList, recentRow, type ExploreList, type Recent } from "@/lib/explore";
import type { Stack } from "@/lib/types";
import s from "./Explore.module.css";
import { ThemeEmoji } from "@/components/ThemeEmoji";

type Category = { name: string; emoji: string; color: string };

const LIST_TITLES: Record<ExploreList, string> = { trending: "Trending", recent: "Recently added" };
/** More categories' three small squares (pack 01, 03): from the hidden ones. */
const MORE_PREVIEW = ["Music", "Nature", "Travel"];
/** Categories shown before More categories (pack 01). */
const CATS_SHOWN = 10;

/** Recently added (pack 01): rows with the theme tile, title, "creator · category" and how long ago; dividers between. */
function RecentList({ recent }: { recent: Recent[] }) {
  return (
    <div className={s.recentList}>
      {recent.map((r) => (
        <Link key={r.id} href={r.href} className={s.recentStack}>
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

// Kept between visits to Explore in this tab, so Back lands where you left off: how far Explore was scrolled and
// whether all 20 categories were open (`returning`: a search or category was opened from Explore), and whether the
// search or category on screen was opened from Explore (Back then goes back in the history to it).
const visit = { savedScroll: 0, savedAllCats: false, returning: false, openedFromExplore: false };
/** Leaving Explore for a search or category opened from it. */
function leaveExplore(scroll: number) {
  visit.savedScroll = scroll;
  visit.returning = true;
  visit.openedFromExplore = true;
}
/** Back on Explore: the scroll to restore, if coming back from a search or category (then forgotten). */
function backOnExplore() {
  const scroll = visit.returning ? visit.savedScroll : null;
  visit.returning = false;
  visit.openedFromExplore = false;
  return scroll;
}
function rememberAllCats(v: boolean) {
  visit.savedAllCats = v;
}

export default function ExploreScreen({
  query,
  category,
  list,
  trending,
  categories,
  recent,
  results,
  following,
}: {
  query: string;
  /** The category open (tapped in Explore), or null. */
  category: string | null;
  /** A See all list open (Trending or Recently added), or null. */
  list: ExploreList | null;
  /** Null while search or category results are shown (not read then); Explore keeps showing the last ones it had. */
  trending: Stack[] | null;
  categories: Category[];
  recent: Recent[];
  results: Stack[] | null;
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
  // Trending as last read: a search or category doesn't read it, and Back to Explore shows these again.
  const [shownTrending, setShownTrending] = useState<Stack[]>(trending ?? []);
  if (trending && trending !== shownTrending) setShownTrending(trending);
  const [pending, startTransition] = useTransition();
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
    startTransition(() => router.refresh());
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
    if (visit.openedFromExplore) window.history.back();
    else router.replace("/explore");
  }

  const resultsReady = showResults && results !== null && !pending && (urlList ? list === urlList : urlCat ? category === urlCat : query === urlQuery);
  const shownCats = allCats ? categories : categories.slice(0, CATS_SHOWN);
  // Recent searches drop down under the search box while you're in it (like Google): all of them, or as you type,
  // the ones containing what you've typed.
  const typed = input.trim().toLowerCase();
  const suggestions = recents.filter((r) => !typed || (r.toLowerCase().includes(typed) && r.toLowerCase() !== typed));
  const showRecents = focused && suggestions.length > 0;

  return (
    <main className={shell.screen}>
      <header className={s.header}>
        <h1 className={s.title}>Explore</h1>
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
          {shownTrending.length > 0 && (
            <section>
              <div className={s.sectionHead}>
                <h2 className={s.sectionTitle}>Trending</h2>
                <button type="button" className={s.seeAll} onClick={() => go("/explore?list=trending")}>
                  See all
                </button>
              </div>
              <div className={`${cards.trendingRow} ${s.trendingRow}`}>
                {shownTrending.map((st, i) => (
                  <TrendingCard key={st.id} stack={st} rank={i + 1} />
                ))}
              </div>
            </section>
          )}

          {/* Categories (Explore pack § 2, 01-03): 2 per row, the first 10, then More categories for all 20. */}
          <section ref={catsRef} style={{ scrollMarginTop: 8 }}>
            <div className={s.sectionHead}>
              <h2 className={s.sectionTitle}>Categories</h2>
            </div>
            <div className={s.catGrid}>
              {shownCats.map((c) => (
                <button key={c.name} type="button" className={s.catTile} onClick={() => openCategory(c.name)}>
                  <span className={s.catEmoji} style={{ background: c.color }} aria-hidden>
                    <ThemeEmoji e={c.emoji} />
                  </span>
                  <span className={s.catName}>{c.name}</span>
                </button>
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
              <RecentList recent={recent} />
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
          ) : (
            <>
              {!urlList && <div className={s.resultCount}>{plural(results.length, "stack")}</div>}
              {urlList === "recent" ? (
                <RecentList recent={results.map(recentRow)} />
              ) : (
                results.map((st) => <FeedCard key={st.id} stack={st} following={following.includes(st.author.id)} />)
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
