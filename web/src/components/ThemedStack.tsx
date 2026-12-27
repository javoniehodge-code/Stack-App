"use client";

import { useEffect, useId, useRef, useState } from "react";
import { AddToCalendar, DateGutter, DateRange, TimeLine } from "./PickDates";
import { DescriptionText, LineMarker, LinkedText, PickHead, type ViewLine } from "@/components/StackView";
import type { Mention } from "@/lib/types";
import { stackDates, stackDays, TAG_ORDER, tagInfo } from "@/lib/format";
import { dateRange, dayName, stampOf } from "@/lib/dates";
import { OverlayHostProvider } from "./OverlayHost";
import t from "./ThemedStack.module.css";

/** A section of picks: its heading (null or "" for none) and its lines. */
export type ThemedSection = { key: string; label: string | null; lines: ViewLine[] };

// Tags show in the tray's order: Highlight, Price, Good for, Know before, When, then typed ones.
// Picker order (owner, Dec 11): screen by screen, row by row; old and typed tags after.
const ORDER = new Map(TAG_ORDER.map((name, i) => [name.toLowerCase(), i]));
const rank = (tag: string) => ORDER.get(tagInfo(tag).name.toLowerCase()) ?? 1e6;
export const sortTags = (tags: string[]) => [...tags].sort((a, b) => rank(a) - rank(b));
const tagText = (tag: string) => {
  const info = tagInfo(tag);
  return `${info.emoji ? `${info.emoji} ` : ""}${info.name}`;
};

/**
 * A Stack in its theme, as in the design: the theme colour with its emoji wallpaper behind everything, a top row,
 * and the card: a band with the picks count, the author, title, description, the picks (no Send button since Dec 4),
 * then a small row with the city and date at the very bottom. Used by the Stack page and Finalize ›
 * Preview, so the two always match. In the Preview (`preview`) nothing under the title can be tapped.
 */
export function ThemedStack({
  emoji,
  color,
  top,
  band,
  title,
  description,
  descriptionMentions,
  sections,
  meta,
  footer,
  atBottom,
  preview,
  pickProps,
  marked,
  select,
  reader,
  after,
  calendar,
  head,
  byline,
  onBookmark,
  bookmarkColor,
  swipe,
  swipeBack,
  bookmarkOnHover,
}: {
  emoji: string;
  color: string;
  top: React.ReactNode;
  /** The coloured band at the top of the card (the cards' band since Dec 12: creator, count and follow). */
  band: React.ReactNode;
  title: string;
  description?: string;
  /** Its @mentions (lib/mentions.ts), shown as profile links. */
  descriptionMentions?: Mention[] | null;
  sections: ThemedSection[];
  /** The row after the last pick: "Published Nov 24 · Food & Drink · 📍 Mexico City". */
  meta: string;
  /** The card's bottom bar. */
  footer?: React.ReactNode;
  /** The card sits at the bottom of the screen, with nothing under it (the Stack page). */
  atBottom?: boolean;
  preview?: boolean;
  /** Extra handlers for a pick's row (the Stack page: press and hold for its menu, Phase 4). */
  pickProps?: (ln: ViewLine) => React.HTMLAttributes<HTMLDivElement> | undefined;
  /** Picks in your bucket list: a bookmark on the right (Stack page only). */
  marked?: (ln: ViewLine) => boolean;
  /** Select mode (stack-page pack § 2): every pick gets a round check on the right, a tap anywhere on the row ticks
   *  it (pink tint), links don't open, and the head shrinks to the category line and title. */
  /** Select mode: the picks selected, and the saved ones showing a filled check without being selected. */
  select?: { selected: Set<string>; saved?: Set<string>; toggle: (id: string) => void };
  /** One of several Stacks on the page (Task 9b): the reader sets the page's colour, the wallpaper stays inside this
   * Stack, and the bar's "top" is this Stack's own top. */
  reader?: boolean;
  /** Right under the card (the reader's way to the next Stack). */
  after?: React.ReactNode;
  /** Add to calendar for a dated pick (10g; the Stack page only): its link under the note, and its stamp. */
  calendar?: (ln: ViewLine) => void;
  /** Plain look only (pack 04, 23): above the title, the emoji tile and "CATEGORY · N PICKS · 📍 CITY". */
  head?: React.ReactNode;
  /** Plain look only: under the title, the creator with follow. */
  byline?: React.ReactNode;
  /** A saved pick's bookmark: its buckets (every look). */
  onBookmark?: (ln: ViewLine) => void;
  /** The bucket colour a saved pick's bookmark fills with. */
  bookmarkColor?: (ln: ViewLine) => string | undefined;
  /** The pick being swiped (stack-page pack § 6): it slides by `dx`, and `swipeBack` shows behind it. */
  swipe?: { id: string; dx: number; dragging: boolean } | null;
  swipeBack?: (ln: ViewLine, dx: number) => React.ReactNode;
  /** Desktop (Javonie, Dec 23): an unsaved pick shows an outline bookmark in the saved one's spot on hover or keyboard
   *  focus; it opens the same Save to… as the phone's swipe. CSS hides it on a phone. */
  bookmarkOnHover?: boolean;
}) {
  const all = sections.flatMap((sec) => sec.lines.map((ln, i) => ({ ln, label: i === 0 ? sec.label : null, sectionEnd: i === sec.lines.length - 1 })));
  // Dates (10g): a Stack with none looks exactly as before.
  const dates = stackDates(all.map(({ ln }) => ln));
  // The action bar stays on screen on every Stack (owner, Dec 15).
  const dockRef = useRef<HTMLDivElement>(null);
  const screenRef = useRef<HTMLDivElement>(null);
  // Sheets opened from the bar (Share, Repost) are drawn here, outside the moving dock (OverlayHost).
  const [overlays, setOverlays] = useState<HTMLDivElement | null>(null);
  // Plain look (pack 04, 23): jump chips to each section, the one you're in dark. (No small header with the title on
  // scroll: Stacks aren't long enough for it, owner Dec 15.) The chips stay at the top of the screen while the Stack
  // scrolls, and slide sideways to keep the dark one in view (Javonie, Dec 17: they scrolled away, so the change of
  // colour was never seen).
  const uid = useId();
  const secId = (i: number) => `sec${uid.replace(/:/g, "")}-${i}`;
  const [scrolled, setScrolled] = useState<{ at: number; stuck: boolean }>({ at: 0, stuck: false });
  const chipsRef = useRef<HTMLDivElement>(null);
  // A tapped chip stays dark while the page glides to its section (and after, at the bottom of the page, where a
  // short last section can't reach the top), until the next scroll of the person's own.
  const tapped = useRef<{ i: number; until: number } | null>(null);
  const info = sections.map((sec) => sectionInfo(sec));
  const chips = !preview && !select && sections.length > 1;
  useEffect(() => {
    if (preview) return;
    let raf = 0;
    const measure = () => {
      raf = 0;
      const bar = chipsRef.current;
      const barRect = bar?.getBoundingClientRect();
      const safeTop = bar ? parseFloat(getComputedStyle(bar).top) || 0 : 0;
      const stuck = !!barRect && barRect.top <= safeTop + 0.5 && document.getElementById(secId(0))!.getBoundingClientRect().top < barRect.bottom + 1;
      // The section you're reading: the last one whose heading has come up past the chips (or past 40% of the
      // screen before they stick); at the very bottom of the page, the last section.
      const line = Math.max(barRect ? barRect.bottom + 24 : 0, window.innerHeight * 0.4);
      let at = 0;
      sections.forEach((_, i) => {
        const el = document.getElementById(secId(i));
        if (el && el.getBoundingClientRect().top < line) at = i;
      });
      const end = document.documentElement.scrollHeight - window.innerHeight;
      if (end > 0 && window.scrollY >= end - 2) at = sections.length - 1;
      const tap = tapped.current;
      if (tap) {
        if (Date.now() < tap.until) at = tap.i;
        else tapped.current = null;
      }
      setScrolled((s) => (s.at === at && s.stuck === stuck ? s : { at, stuck }));
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(measure);
    };
    // A finger or wheel on the page is the person scrolling: a tapped chip no longer holds.
    const onUser = () => {
      if (tapped.current) tapped.current.until = 0;
    };
    measure();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    window.addEventListener("touchstart", onUser, { passive: true });
    window.addEventListener("wheel", onUser, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      window.removeEventListener("touchstart", onUser);
      window.removeEventListener("wheel", onUser);
      if (raf) cancelAnimationFrame(raf);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- secId is stable for this Stack
  }, [preview, sections.length]);
  // The dark chip slides into view in the row (centred where the row can scroll that far), without moving the page.
  useEffect(() => {
    const bar = chipsRef.current;
    const chip = bar?.children[scrolled.at] as HTMLElement | undefined;
    if (!bar || !chip) return;
    const left = chip.offsetLeft - (bar.clientWidth - chip.offsetWidth) / 2;
    bar.scrollTo({ left: Math.max(0, left), behavior: "smooth" });
  }, [scrolled.at, chips]);
  const jump = (i: number) => {
    tapped.current = { i, until: Number.MAX_SAFE_INTEGER };
    setScrolled((s) => ({ ...s, at: i }));
    document.getElementById(secId(i))?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const wall = (
    <div className={t.pmWallLong} aria-hidden>
      {Array(240).fill(emoji).join("")}
    </div>
  );

  return (
    <div
      ref={screenRef}
      className={t.pmScreen}
      style={{ background: color, "--frame": color, "--stack": color } as React.CSSProperties}
      data-bottom={atBottom || undefined}
      data-reader={reader || undefined}
      data-stack-page={!preview || undefined}
      data-selecting={select ? true : undefined}
    >
      {/* In the reader the wallpaper stays put on screen only while this Stack is there (sticky in a track as tall as
          the Stack), not behind the others. */}
      {reader ? <div className={t.pmWallTrack}>{wall}</div> : wall}
      {/* Sheets opened from up here (the plain look's Share) are drawn outside the top row too, over the bar. */}
      <div className={t.pmTop}>
        <OverlayHostProvider value={overlays}>{top}</OverlayHostProvider>
      </div>
      <div className={t.pmCardWrap}>
        <article className={t.pmCard}>
          {band}
          <div className={t.pmBody}>
            {head && !preview && <div className={t.plHead}>{head}</div>}
            <h1 className={t.pmTitle}>{title}</h1>
            {description && !select && (
              <p className={t.pmDesc}>
                <DescriptionText text={description} mentions={descriptionMentions} />
              </p>
            )}
            {!select && <DateRange text={dates} days={stackDays(all.map(({ ln }) => ln))} />}
            {byline && !preview && !select && (
              // The remix card opens under this row (RemixMark), as it does under the band.
              <div className={t.plByline} data-remix-anchor>
                {byline}
              </div>
            )}
            {chips && (
              <div ref={chipsRef} className={t.plChips} role="navigation" aria-label="Sections" data-stuck={scrolled.stuck || undefined}>
                {info.map((x, i) => (
                  <button key={i} type="button" className={t.plChip} aria-current={scrolled.at === i || undefined} onClick={() => jump(i)}>
                    {x.chip} · {x.count}
                  </button>
                ))}
              </div>
            )}
            <div style={{ height: select ? 14 : chips ? 16 : 22 }} />
            {sections.map((sec, si) => (
              <section key={sec.key} id={secId(si)} className={t.plSection}>
                {!preview && (sec.label || info[si].dateText) ? (
                  <div className={t.plSecHead}>
                    <h2 className={t.plSecLabel}>{sec.label || info[si].chip}</h2>
                    <span className={t.plSecInfo}>{[info[si].dateText, `${info[si].count} ${info[si].count === 1 ? "pick" : "picks"}`].filter(Boolean).join(" · ")}</span>
                  </div>
                ) : null}
                <div className={t.plSecCard}>
                  {sec.lines.map((ln, li) => {
                    const i = sections.slice(0, si).reduce((n, x) => n + x.lines.length, 0) + li;
                    const label = li === 0 ? sec.label : null;
                    const last = i === all.length - 1 || li === sec.lines.length - 1;
                    return (
                      <div key={i} className={t.plRow}>
                        {label && (
                          <div className={t.pmSecHead} data-first={i === 0 || undefined}>
                            <span className={t.pmSecBar} />
                            <h2 className={t.pmSecLabel}>{label}</h2>
                          </div>
                        )}
                        <div
                          className={t.pmLine}
                          data-pick={ln.id}
                          data-swiped={(swipe && swipe.id === ln.id) || undefined}
                          data-swipe-row={(swipeBack && !select && ln.id) || undefined}
                          style={
                            swipe && swipe.id === ln.id
                              ? { transform: `translateX(${swipe.dx}px)`, transition: swipe.dragging ? "none" : undefined }
                              : undefined
                          }
                          data-last={last || undefined}
                          data-selected={(select && ln.id && select.selected.has(ln.id)) || undefined}
                          data-selecting={(select && ln.id) || undefined}
                          {...(select
                            ? ln.id
                              ? {
                                  // The whole row ticks it; its links don't open while selecting.
                                  onClickCapture: (e: React.MouseEvent) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    select.toggle(ln.id!);
                                  },
                                }
                              : {}
                            : pickProps?.(ln))}
                        >
                          {/* The number or bullet always stays (owner, Dec 13: dates will take its place); the bucket marks
                        are on the right. */}
                          {dates ? (
                            <DateGutter ln={ln} numClass={t.pmNum} bulletClass={t.pmBullet} onStamp={calendar && ln.when && !select ? () => calendar(ln) : undefined} />
                          ) : (
                            <LineMarker ln={ln} numClass={t.pmNum} bulletClass={t.pmBullet} />
                          )}
                          <div className={t.pmLineBody}>
                            {ln.head && (
                              <div className={ln.format === "text" ? t.pmPara : t.pmHead} data-regular={ln.regular || undefined}>
                                <PickHead ln={ln} />
                              </div>
                            )}
                            <TimeLine ln={ln} />
                            {/* Links sit in the text (owner, Dec 13): no pills under the pick. */}
                            {(ln.note || !!ln.noteParts?.length) && (
                              <div className={t.pmSub}>
                                <LinkedText parts={ln.noteParts} text={ln.note} bold={false} />
                              </div>
                            )}
                            {calendar && ln.when && !select && <AddToCalendar onAdd={() => calendar(ln)} />}
                            {!!ln.tags?.length && (
                              <div className={t.pmTags}>
                                {sortTags(ln.tags).map((tag) => (
                                  <span key={tag} className={t.pmTag} data-group={tagInfo(tag).group || "own"}>
                                    {tagText(tag)}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                          {select && ln.id ? (
                            <button
                              type="button"
                              role="checkbox"
                              aria-checked={select.selected.has(ln.id) || !!select.saved?.has(ln.id)}
                              aria-label={select.saved?.has(ln.id) ? `${ln.head}: saved` : ln.head}
                              className={t.pmCheck}
                            >
                              {(select.selected.has(ln.id) || select.saved?.has(ln.id)) && (
                                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                                  <path d="M5 12.5l4.5 4.5L19 7.5" />
                                </svg>
                              )}
                            </button>
                          ) : onBookmark && ln.id && marked?.(ln) ? (
                            // A saved pick (stack-page pack § 4, 5): a bookmark filled in its newest bucket's colour; a tap
                            // opens its buckets. Unsaved picks have nothing here.
                            <button
                              type="button"
                              className={t.plBookmark}
                              data-on
                              style={bookmarkColor?.(ln) ? ({ "--bk": bookmarkColor(ln) } as React.CSSProperties) : undefined}
                              aria-label={`${ln.head || "Pick"}: in your lists`}
                              onClick={(e) => (e.stopPropagation(), onBookmark(ln))}
                            >
                              <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                                <path d="M5 2.5h14v19l-7-4.8-7 4.8z" />
                              </svg>
                            </button>
                          ) : bookmarkOnHover && onBookmark && ln.id ? (
                            <button type="button" className={t.plBookmark} data-hover="" aria-label={`Save ${ln.head || "pick"} to…`} title="Save to…" onClick={(e) => (e.stopPropagation(), onBookmark(ln))}>
                              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden>
                                <path d="M5 2.5h14v19l-7-4.8-7 4.8z" />
                              </svg>
                            </button>
                          ) : null}
                        </div>
                        {swipe && swipe.id === ln.id && swipe.dx !== 0 && swipeBack?.(ln, swipe.dx)}
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}
            {meta && <div className={t.pmMeta}>{meta}</div>}
          </div>
        </article>
        {/* The action bar and the frame below it, one piece, so nothing of the Stack shows under it as it moves. */}
        {footer && (
          <div ref={dockRef} className={t.pmDock}>
            <OverlayHostProvider value={overlays}>
              <div className={t.pmBar}>{footer}</div>
            </OverlayHostProvider>
          </div>
        )}
        {/* The card's bottom edge and the frame below it, pinned to the bottom of the screen while the card carries on
            below it (the bar away in the middle of a long Stack). It sits exactly under the bar, so the bar covers it
            at the top and at the end. */}
        {footer && <div className={t.pmEdge} aria-hidden />}
        <div ref={setOverlays} />
      </div>
      {after}
    </div>
  );
}

/** A section's chip and heading info (plain look): its first date as "Sat 19" and "Dec 19", else its name, and the
 *  number of picks. */
function sectionInfo(sec: ThemedSection) {
  const first = sec.lines
    .map((ln) => ln.when?.date)
    .filter((d): d is string => !!d)
    .sort()[0];
  const date = first ? `${dayName(first)} ${stampOf(first).day}` : "";
  return { label: sec.label || "", date, dateText: first ? dateRange([first]) : "", chip: date || sec.label || "Picks", count: sec.lines.length };
}

export const themed = t;
