"use client";

import { useEffect, useId, useRef, useState } from "react";
import { AddToCalendar, DateGutter, DateRange, TimeLine } from "./PickDates";
import { DescriptionText, LineMarker, LinkedText, PickHead, type ViewLine } from "@/components/StackView";
import type { Mention } from "@/lib/types";
import { stackDates, TAG_ORDER, tagInfo } from "@/lib/format";
import { dateRange, dayName, stampOf } from "@/lib/dates";
import { useBarHide } from "@/lib/useBarHide";
import { usePageColor } from "@/lib/usePageColor";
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
  /** Picks in your bucket list: a check in the Stack's colour in place of the number (Stack page only). */
  marked?: (ln: ViewLine) => boolean;
  /** Select mode: every pick gets a round checkbox, tapping it ticks it (pink), and the bar stays put. */
  select?: { selected: Set<string>; toggle: (id: string) => void };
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
  /** Plain look only: each pick's bookmark (its bucket-list menu). */
  onBookmark?: (ln: ViewLine) => void;
}) {
  const all = sections.flatMap((sec) => sec.lines.map((ln, i) => ({ ln, label: i === 0 ? sec.label : null, sectionEnd: i === sec.lines.length - 1 })));
  // Dates (10g): a Stack with none looks exactly as before.
  const dates = stackDates(all.map(({ ln }) => ln));
  // The action bar follows your scroll out of the way and back (Dec 4; the setting is in useBarHide).
  const dockRef = useRef<HTMLDivElement>(null);
  // The Stack's colour to every edge of the screen, browser toolbars included (not in Finalize's preview).
  usePageColor(preview || reader ? null : color);
  const screenRef = useRef<HTMLDivElement>(null);
  // Sheets opened from the bar (Share, Repost) are drawn here, outside the moving dock (OverlayHost).
  const [overlays, setOverlays] = useState<HTMLDivElement | null>(null);
  useBarHide(!!footer && !!atBottom && !preview && !select, dockRef, reader ? screenRef : undefined);
  // Plain look (pack 04, 05, 23): jump chips to each section, and a small header with the title once it scrolls away.
  const uid = useId();
  const secId = (i: number) => `sec${uid.replace(/:/g, "")}-${i}`;
  const titleRef = useRef<HTMLHeadingElement>(null);
  const [scrolled, setScrolled] = useState<{ past: boolean; at: number }>({ past: false, at: 0 });
  const info = sections.map((sec) => sectionInfo(sec));
  const chips = !preview && sections.length > 1;
  useEffect(() => {
    if (preview) return;
    let raf = 0;
    const measure = () => {
      raf = 0;
      const past = !!titleRef.current && titleRef.current.getBoundingClientRect().bottom < 56;
      let at = 0;
      sections.forEach((_, i) => {
        const el = document.getElementById(secId(i));
        if (el && el.getBoundingClientRect().top < window.innerHeight * 0.4) at = i;
      });
      setScrolled((s) => (s.past === past && s.at === at ? s : { past, at }));
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- secId is stable for this Stack
  }, [preview, sections.length]);
  const current = info[scrolled.at];
  const jump = (i: number) => document.getElementById(secId(i))?.scrollIntoView({ behavior: "smooth", block: "start" });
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
    >
      {/* Plain look only: the title and the section you're in, once the title has scrolled away (pack 05). */}
      {!preview && !reader && (
        <div className={t.plCompact} data-show={scrolled.past || undefined}>
          <OverlayHostProvider value={overlays}>{top}</OverlayHostProvider>
          <div className={t.plCompactText}>
            <div className={t.plCompactTitle}>{title}</div>
            {current?.label || current?.date ? (
              <div className={t.plCompactSub}>{[current.label, current.dateText].filter(Boolean).join(" · ")}</div>
            ) : null}
          </div>
        </div>
      )}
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
            <h1 ref={titleRef} className={t.pmTitle}>
              {title}
            </h1>
            {description && (
              <p className={t.pmDesc}>
                <DescriptionText text={description} mentions={descriptionMentions} />
              </p>
            )}
            <DateRange text={dates} />
            {byline && !preview && (
              // The remix card opens under this row (RemixMark), as it does under the band.
              <div className={t.plByline} data-remix-anchor>
                {byline}
              </div>
            )}
            {chips && (
              <div className={t.plChips} role="navigation" aria-label="Sections">
                {info.map((x, i) => (
                  <button key={i} type="button" className={t.plChip} aria-current={scrolled.at === i || undefined} onClick={() => jump(i)}>
                    {x.chip} · {x.count}
                  </button>
                ))}
              </div>
            )}
            <div style={{ height: 22 }} />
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
                <div key={i}>
                  {label && (
                    <div className={t.pmSecHead} data-first={i === 0 || undefined}>
                      <span className={t.pmSecBar} />
                      <h2 className={t.pmSecLabel}>{label}</h2>
                    </div>
                  )}
                  <div
                    className={t.pmLine}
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
                        <div className={ln.format === "text" ? t.pmPara : t.pmHead}>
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
                      <button type="button" role="checkbox" aria-checked={select.selected.has(ln.id)} aria-label={ln.head} className={t.pmCheck}>
                        {select.selected.has(ln.id) && (
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                            <path d="M5 12.5l4.5 4.5L19 7.5" />
                          </svg>
                        )}
                      </button>
                    ) : marked?.(ln) ? (
                      // In your bucket list (Dec 9; on the right since Dec 13): a check in the Stack's colour.
                      <span className={t.pmBucketCheck} role="img" aria-label="In your bucket list" title="In your bucket list">
                        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                          <path d="M5 12.5l4.5 4.5L19 7.5" />
                        </svg>
                      </span>
                    ) : null}
                    {/* Plain look only: the pick's bookmark (pack 04), filled once it's in your bucket list. */}
                    {onBookmark && ln.id && !select && (
                      <button
                        type="button"
                        className={t.plBookmark}
                        data-on={marked?.(ln) || undefined}
                        aria-label={marked?.(ln) ? `${ln.head || "Pick"}: in your bucket list` : `Add ${ln.head || "this pick"} to your bucket list`}
                        onClick={(e) => (e.stopPropagation(), onBookmark(ln))}
                      >
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" aria-hidden>
                          <path d="M6.5 3.5h11v17l-5.5-4-5.5 4z" />
                        </svg>
                      </button>
                    )}
                  </div>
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
  const first = sec.lines.map((ln) => ln.when?.date).filter((d): d is string => !!d).sort()[0];
  const date = first ? `${dayName(first)} ${stampOf(first).day}` : "";
  return { label: sec.label || "", date, dateText: first ? dateRange([first]) : "", chip: date || sec.label || "Picks", count: sec.lines.length };
}

export const themed = t;
