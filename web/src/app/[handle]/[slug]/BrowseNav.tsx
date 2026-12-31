"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ThemeEmoji } from "@/components/ThemeEmoji";
import n from "./BrowseNav.module.css";

/** What the buttons move between: Stacks, or lists (the same moves on an open list, Dec 31). */
export type BrowseNoun = "Stack" | "list";
type Step = { prev?: { title: string }; next?: { title: string }; onPrev: () => void; onNext: () => void; noun?: BrowseNoun };

/** A row of the box: its emoji tile, title, the line under it and what's at its end. */
export type BoxRow = { id: string; title: string; emoji: string; color: string; meta: string; end?: React.ReactNode; endLabel?: string };

const Chevron = ({ dir, size }: { dir: "left" | "right" | "up" | "down"; size: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d={{ left: "M14.5 5.5L8 12l6.5 6.5", right: "M9.5 5.5L16 12l-6.5 6.5", up: "M5.5 14.5L12 8l6.5 6.5", down: "M5.5 9.5L12 16l6.5-6.5" }[dir]} />
  </svg>
);

/**
 * Whether the tabs step aside: while a sheet, menu or the keyboard is open (the page is held, a dialog is up, or a text
 * box has focus), and while the page scrolls (back once it stops).
 */
function useTabsAway() {
  const [covered, setCovered] = useState(false);
  const [scrolling, setScrolling] = useState(false);
  useEffect(() => {
    const check = () => {
      const el = document.activeElement as HTMLElement | null;
      const typing = !!el && (el.matches("input:not([type=checkbox]):not([type=radio]), textarea, select") || el.isContentEditable);
      setCovered(document.documentElement.style.overflow === "hidden" || !!document.querySelector('[role="dialog"], [aria-modal="true"]') || typing);
    };
    check();
    const mo = new MutationObserver(check);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["style"] });
    mo.observe(document.body, { childList: true, subtree: true });
    document.addEventListener("focusin", check);
    document.addEventListener("focusout", () => setTimeout(check, 0));
    let t: ReturnType<typeof setTimeout> | undefined;
    const onScroll = () => {
      setScrolling(true);
      clearTimeout(t);
      t = setTimeout(() => setScrolling(false), 250);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      mo.disconnect();
      document.removeEventListener("focusin", check);
      window.removeEventListener("scroll", onScroll);
      clearTimeout(t);
    };
  }, []);
  return { covered, scrolling };
}

/** Phones (Stack browsing pack 01): a slim tab on each edge, halfway down the screen; none past the first or last. */
export function BrowseTabs({ prev, next, onPrev, onNext, noun = "Stack" }: Step) {
  const { covered, scrolling } = useTabsAway();
  return (
    <div className={n.tabs} data-away={covered ? "covered" : scrolling ? "scrolling" : undefined}>
      {prev && (
        <button type="button" className={n.tab} data-side="left" onClick={onPrev} aria-label={`Previous ${noun}: ${prev.title}`} tabIndex={covered ? -1 : undefined}>
          <span className={n.tabFace}>
            <Chevron dir="left" size={16} />
          </span>
        </button>
      )}
      {next && (
        <button type="button" className={n.tab} data-side="right" onClick={onNext} aria-label={`Next ${noun}: ${next.title}`} tabIndex={covered ? -1 : undefined}>
          <span className={n.tabFace}>
            <Chevron dir="right" size={16} />
          </span>
        </button>
      )}
    </div>
  );
}

/**
 * Narrower desktop windows (pack 03): 48px round arrows on either side of the Stack (or the open list, `list`), halfway
 * down the screen. Placed from its own edges, so they follow it as the window changes. A list's box shows from 1100
 * wide (it has no comments beside it), so its arrows stop there; a Stack's at 1252.
 */
export function BrowseArrows({ prev, next, onPrev, onNext, noun = "Stack" }: Step) {
  const [edges, setEdges] = useState<{ left: number; right: number } | null>(null);
  useLayoutEffect(() => {
    const measure = () => {
      const el = document.querySelector<HTMLElement>("main[data-wide] > :is([data-stack-page], [data-link-card]), main[data-wide][data-list-page], [data-browse-edge]");
      if (!el) return;
      const box = el.getBoundingClientRect();
      setEdges({ left: box.left, right: box.right });
    };
    measure();
    const ro = new ResizeObserver(measure);
    const el = document.querySelector<HTMLElement>("main");
    if (el) ro.observe(el);
    window.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);
  return (
    <div className={n.arrows} data-noun={noun} style={edges ? ({ "--l": `${edges.left}px`, "--r": `${edges.right}px` } as React.CSSProperties) : { visibility: "hidden" }}>
      {prev && (
        <button type="button" className={n.arrow} data-side="left" onClick={onPrev} aria-label={`Previous ${noun}: ${prev.title}`}>
          <Chevron dir="left" size={20} />
        </button>
      )}
      {next && (
        <button type="button" className={n.arrow} data-side="right" onClick={onNext} aria-label={`Next ${noun}: ${next.title}`}>
          <Chevron dir="right" size={20} />
        </button>
      )}
    </div>
  );
}

/**
 * Wide desktop (pack 02, 05): the box beside the Stack (or the open list), the list's Stacks with this one highlighted
 * and kept in view. A row opens its Stack; ⌃ ⌄ move one at a time and dim at the ends. Up to about half the height,
 * then it scrolls inside. `after`: a last row of its own (a list's New list).
 */
export function BrowseBox({ heading, rows, cur, onOpen, noun = "Stack", after, className }: { heading: string; rows: BoxRow[]; cur: string; onOpen: (id: string) => void; noun?: BrowseNoun; after?: React.ReactNode; className?: string }) {
  const list = useRef<HTMLDivElement>(null);
  const i = rows.findIndex((r) => r.id === cur);
  useEffect(() => {
    const box = list.current;
    const el = box?.querySelector<HTMLElement>('[aria-current="true"]');
    if (!box || !el) return;
    const top = el.offsetTop - box.offsetTop;
    if (top < box.scrollTop) box.scrollTop = top;
    else if (top + el.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = top + el.offsetHeight - box.clientHeight;
  }, [cur, rows.length]);
  return (
    <section className={className ? `${n.box} ${className}` : n.box} aria-labelledby="browse-heading">
      <div className={n.boxHead}>
        <h2 id="browse-heading" className={n.boxTitle}>
          {heading}
        </h2>
        <div className={n.boxSteps}>
          <button type="button" className={n.step} disabled={i <= 0} onClick={() => onOpen(rows[i - 1].id)} aria-label={i > 0 ? `Previous ${noun}: ${rows[i - 1].title}` : `Previous ${noun}`}>
            <Chevron dir="up" size={16} />
          </button>
          <button type="button" className={n.step} disabled={i < 0 || i >= rows.length - 1} onClick={() => onOpen(rows[i + 1].id)} aria-label={i >= 0 && i < rows.length - 1 ? `Next ${noun}: ${rows[i + 1].title}` : `Next ${noun}`}>
            <Chevron dir="down" size={16} />
          </button>
        </div>
      </div>
      <div ref={list} className={n.rows}>
        {rows.map((r) => (
          <button key={r.id} type="button" className={n.row} aria-current={r.id === cur ? "true" : undefined} onClick={() => onOpen(r.id)}>
            <span className={n.rowSig} style={{ background: r.color }} aria-hidden>
              <ThemeEmoji e={r.emoji} />
            </span>
            <span className={n.rowMain}>
              <span className={n.rowTitle}>{r.title}</span>
              <span className={n.rowMeta}>{r.meta}</span>
            </span>
            {r.end != null && (
              <span className={n.rowCount} aria-label={r.endLabel}>
                {r.end}
              </span>
            )}
          </button>
        ))}
        {after}
      </div>
    </section>
  );
}
