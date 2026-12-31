"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { plural } from "@/lib/format";
import type { BrowseRow, ReaderSequence } from "@/lib/reader";
import { ThemeEmoji } from "@/components/ThemeEmoji";
import { BAR_PATHS } from "@/lib/barIcons";
import n from "./BrowseNav.module.css";

type Step = { prev?: BrowseRow; next?: BrowseRow; onPrev: () => void; onNext: () => void };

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
export function BrowseTabs({ prev, next, onPrev, onNext }: Step) {
  const { covered, scrolling } = useTabsAway();
  return (
    <div className={n.tabs} data-away={covered ? "covered" : scrolling ? "scrolling" : undefined}>
      {prev && (
        <button type="button" className={n.tab} data-side="left" onClick={onPrev} aria-label={`Previous Stack: ${prev.title}`} tabIndex={covered ? -1 : undefined}>
          <span className={n.tabFace}>
            <Chevron dir="left" size={16} />
          </span>
        </button>
      )}
      {next && (
        <button type="button" className={n.tab} data-side="right" onClick={onNext} aria-label={`Next Stack: ${next.title}`} tabIndex={covered ? -1 : undefined}>
          <span className={n.tabFace}>
            <Chevron dir="right" size={16} />
          </span>
        </button>
      )}
    </div>
  );
}

/**
 * Narrower desktop windows (pack 03): 48px round arrows on either side of the Stack, halfway down the screen. Placed
 * from the Stack's own edges, so they follow it as the window changes.
 */
export function BrowseArrows({ prev, next, onPrev, onNext }: Step) {
  const [edges, setEdges] = useState<{ left: number; right: number } | null>(null);
  useLayoutEffect(() => {
    const measure = () => {
      const el = document.querySelector<HTMLElement>("main[data-wide] > :is([data-stack-page], [data-link-card])");
      if (!el) return;
      const box = el.getBoundingClientRect();
      setEdges({ left: box.left, right: box.right });
    };
    measure();
    const ro = new ResizeObserver(measure);
    const el = document.querySelector<HTMLElement>("main[data-wide]");
    if (el) ro.observe(el);
    window.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);
  return (
    <div className={n.arrows} style={edges ? ({ "--l": `${edges.left}px`, "--r": `${edges.right}px` } as React.CSSProperties) : { visibility: "hidden" }}>
      {prev && (
        <button type="button" className={n.arrow} data-side="left" onClick={onPrev} aria-label={`Previous Stack: ${prev.title}`}>
          <Chevron dir="left" size={20} />
        </button>
      )}
      {next && (
        <button type="button" className={n.arrow} data-side="right" onClick={onNext} aria-label={`Next Stack: ${next.title}`}>
          <Chevron dir="right" size={20} />
        </button>
      )}
    </div>
  );
}

/**
 * Wide desktop (pack 02, 05): the top box beside the Stack, the list's Stacks with this one highlighted and kept in
 * view. A row opens its Stack; ⌃ ⌄ move one at a time and dim at the ends. Up to about half the height, then it
 * scrolls inside.
 */
export function BrowseBox({ seq, rows, cur, onOpen }: { seq: ReaderSequence; rows: BrowseRow[]; cur: string; onOpen: (r: BrowseRow) => void }) {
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
    <section className={n.box} aria-labelledby="browse-heading">
      <div className={n.boxHead}>
        <h2 id="browse-heading" className={n.boxTitle}>
          {seq.heading}
        </h2>
        <div className={n.boxSteps}>
          <button type="button" className={n.step} disabled={i <= 0} onClick={() => onOpen(rows[i - 1])} aria-label={i > 0 ? `Previous Stack: ${rows[i - 1].title}` : "Previous Stack"}>
            <Chevron dir="up" size={16} />
          </button>
          <button type="button" className={n.step} disabled={i < 0 || i >= rows.length - 1} onClick={() => onOpen(rows[i + 1])} aria-label={i >= 0 && i < rows.length - 1 ? `Next Stack: ${rows[i + 1].title}` : "Next Stack"}>
            <Chevron dir="down" size={16} />
          </button>
        </div>
      </div>
      <div ref={list} className={n.rows}>
        {rows.map((r) => {
          const meta = seq.creator ? `${r.author.name} · ${plural(r.picks, "pick")}` : [plural(r.picks, "pick"), r.category].filter(Boolean).join(" · ");
          return (
            <button key={r.id} type="button" className={n.row} aria-current={r.id === cur ? "true" : undefined} onClick={() => onOpen(r)}>
              <span className={n.rowSig} style={{ background: r.color }} aria-hidden>
                <ThemeEmoji e={r.emoji} />
              </span>
              <span className={n.rowMain}>
                <span className={n.rowTitle}>{r.title}</span>
                <span className={n.rowMeta}>{meta}</span>
              </span>
              <span className={n.rowCount} aria-label={plural(r.comments, "comment")}>
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden>
                  <path d={BAR_PATHS.comment} stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" />
                </svg>
                {r.comments}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
