"use client";

import { useRef, useState } from "react";
import { AddToCalendar, DateGutter, DateRange, TimeLine } from "./PickDates";
import { DescriptionText, LineMarker, LinkedText, PickHead, type ViewLine } from "@/components/StackView";
import type { Mention } from "@/lib/types";
import { stackDates, TAG_ORDER, tagInfo } from "@/lib/format";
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
  const wall = (
    <div className={t.pmWallLong} aria-hidden>
      {Array(240).fill(emoji).join("")}
    </div>
  );

  return (
    <div ref={screenRef} className={t.pmScreen} style={{ background: color, "--frame": color } as React.CSSProperties} data-bottom={atBottom || undefined} data-reader={reader || undefined}>
      {/* In the reader the wallpaper stays put on screen only while this Stack is there (sticky in a track as tall as
          the Stack), not behind the others. */}
      {reader ? <div className={t.pmWallTrack}>{wall}</div> : wall}
      <div className={t.pmTop}>{top}</div>
      <div className={t.pmCardWrap}>
        <article className={t.pmCard}>
          {band}
          <div className={t.pmBody}>
            <h1 className={t.pmTitle}>{title}</h1>
            {description && (
              <p className={t.pmDesc}>
                <DescriptionText text={description} mentions={descriptionMentions} />
              </p>
            )}
            <DateRange text={dates} />
            <div style={{ height: 22 }} />
            {all.map(({ ln, label, sectionEnd }, i) => {
              const last = i === all.length - 1 || sectionEnd;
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
                  </div>
                </div>
              );
            })}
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


export const themed = t;
