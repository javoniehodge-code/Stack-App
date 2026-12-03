"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { FOCUSABLE } from "@/components/AuthSheet";
import { useBackClose } from "@/lib/useBackClose";
import type { Profile } from "@/lib/types";
import { SocialIcon } from "@/components/SocialLinks";
import { LINK_TYPES, SOCIAL_FIELDS } from "@/lib/socials";
import { profileLinks } from "./ProfileHead";
import t from "./ProfileTabs.module.css";

const reduceMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * The profile's tab bar (Profile v2, P2; 02 §1.3, screenshots 01, 23): a pill bar that scrolls sideways, with a fading
 * ‹ or › at an end while tabs are hidden there. An arrow slides the row about 60% of its width; choosing a tab
 * selects it and brings it into view (centred where possible). With Reduce Motion it jumps.
 */
export function ProfileTabs<K extends string>({
  tabs,
  selected,
  onSelect,
  menu,
  fill = false,
}: {
  /** Tabs share the bar's width equally (a visitor's Stacks and Connect, P9). */
  fill?: boolean;
  /** `menu`: the tab has a ▾ menu (Stacks, Drafts), shown while it's selected; tapping it again opens the menu. */
  tabs: { key: K; label: string; menu?: boolean }[];
  selected: K;
  onSelect: (k: K) => void;
  /** The open menu (a TabMenu), placed under the selected tab. */
  menu?: React.ReactNode;
}) {
  const row = useRef<HTMLDivElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ left: false, right: false });
  const [anchor, setAnchor] = useState<{ left: number; top: number } | null>(null);
  // The menu opens under its tab (screenshots 02, 15), kept inside the page's 20 px margins.
  useLayoutEffect(() => {
    const tab = row.current?.querySelector<HTMLElement>(`[data-tab="${selected}"]`);
    const box = wrap.current;
    if (!menu || !tab || !box) return setAnchor(null);
    const r = tab.getBoundingClientRect(), b = box.getBoundingClientRect();
    setAnchor({ left: Math.max(20, Math.min(r.left - b.left - 4, b.width - 20 - MENU_WIDTH)), top: r.bottom - b.top + 10 });
  }, [menu, selected]);

  const measure = useCallback(() => {
    const el = row.current;
    if (!el) return;
    setEdges({ left: el.scrollLeft > 2, right: el.scrollLeft + el.clientWidth < el.scrollWidth - 2 });
  }, []);
  // Scrolls the row to x, never past either end (some phone browsers overshoot and leave a gap otherwise).
  const go = useCallback((x: number, smooth: boolean) => {
    const el = row.current;
    if (!el) return;
    const left = Math.round(Math.max(0, Math.min(x, el.scrollWidth - el.clientWidth)));
    el.scrollTo({ left, behavior: smooth && !reduceMotion() ? "smooth" : "auto" });
  }, []);
  // Centres a tab where possible; at the ends the row stops flush with the first or last tab.
  const reveal = useCallback(
    (k: string, smooth: boolean) => {
      const el = row.current;
      const tab = el?.querySelector<HTMLElement>(`[data-tab="${k}"]`);
      if (!el || !tab) return;
      const r = tab.getBoundingClientRect(), box = el.getBoundingClientRect();
      go(r.left - box.left + el.scrollLeft + r.width / 2 - el.clientWidth / 2, smooth);
    },
    [go],
  );

  useEffect(() => {
    const el = row.current;
    if (!el) return;
    measure();
    el.addEventListener("scroll", measure, { passive: true });
    const sizes = new ResizeObserver(measure);
    sizes.observe(el);
    return () => {
      el.removeEventListener("scroll", measure);
      sizes.disconnect();
    };
  }, [measure]);
  // Opened on a tab that's off to the side (say ?tab=connect): bring it into view, without animating.
  useEffect(() => {
    reveal(selected, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const slide = (dir: 1 | -1) => {
    const el = row.current;
    if (el) go(el.scrollLeft + dir * el.clientWidth * 0.6, true);
  };

  return (
    <div ref={wrap} className={t.wrap}>
      <div className={t.bar}>
        <div ref={row} className={t.row} data-fill={fill || undefined} role="tablist" aria-label="Profile">
          {tabs.map(({ key, label, menu: hasMenu }) => {
            const withMenu = hasMenu && selected === key;
            return (
              <button
                key={key}
                type="button"
                role="tab"
                data-tab={key}
                aria-selected={selected === key}
                aria-haspopup={withMenu ? "menu" : undefined}
                aria-expanded={withMenu ? !!menu : undefined}
                className={t.tab}
                onClick={() => {
                  onSelect(key);
                  reveal(key, true);
                }}
              >
                {label}
                {withMenu && (
                  <svg className={t.caret} data-open={!!menu || undefined} width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <path d="M6 9l6 6 6-6" />
                  </svg>
                )}
              </button>
            );
          })}
        </div>
        {edges.left && (
          <button type="button" className={`${t.edge} ${t.edgeLeft}`} aria-label="Show earlier tabs" onClick={() => slide(-1)}>
            <Chevron left />
          </button>
        )}
        {edges.right && (
          <button type="button" className={`${t.edge} ${t.edgeRight}`} aria-label="Show more tabs" onClick={() => slide(1)}>
            <Chevron />
          </button>
        )}
      </div>
      {menu && anchor && (
        <div className={t.menuAnchor} style={anchor}>
          {menu}
        </div>
      )}
    </div>
  );
}

// Stacks ▾ is about 290 px wide (250 in the design, which says "Private & unlisted").
const MENU_WIDTH = 290;

/**
 * A tab's ▾ menu (Stacks ▾, Drafts ▾; 02 §1.3–1.4, 03 "Menus"): a 250 px popover. Tapping outside, Escape, Back or
 * choosing a row closes it (Back rule 1). Focus starts on the first row, stays inside, and goes back to the tab.
 */
export function TabMenu({ label, onClose, children }: { label: string; onClose: () => void; children: (close: (then?: () => void) => void) => React.ReactNode }) {
  const close = useBackClose("tabMenu", onClose);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    box.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus();
    return () => {
      if (!document.activeElement || document.activeElement === document.body) opener?.focus();
    };
  }, []);
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      close();
      return;
    }
    const items = Array.from(box.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []);
    const i = items.indexOf(document.activeElement as HTMLElement);
    const step = e.key === "ArrowDown" || (e.key === "Tab" && !e.shiftKey) ? 1 : e.key === "ArrowUp" || (e.key === "Tab" && e.shiftKey) ? -1 : 0;
    if (!step || !items.length) return;
    e.preventDefault();
    items[(i + step + items.length) % items.length].focus();
  };
  return (
    <>
      <div className={t.menuScrim} onClick={() => close()} aria-hidden />
      <div ref={box} className={t.menu} role="menu" aria-label={label} onKeyDown={onKeyDown}>
        {children(close)}
      </div>
    </>
  );
}

/** A row in a TabMenu: an icon, the label, an optional count and a ✓ when it's the chosen list. */
export function TabMenuRow({ icon, label, count, checked, onClick }: { icon: React.ReactNode; label: string; count?: number; checked?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      role={checked === undefined ? "menuitem" : "menuitemradio"}
      aria-checked={checked}
      className={t.menuRow}
      data-checked={checked || undefined}
      onClick={onClick}
    >
      <span className={t.menuIcon} aria-hidden>
        {icon}
      </span>
      <span className={t.menuLabel}>{label}</span>
      {count !== undefined && <span className={t.menuCount}>{count}</span>}
      {checked !== undefined && (
        <span className={t.menuCheck} aria-hidden>
          {checked && (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
              <path d="M5 12.5l4.5 4.5L19 7.5" />
            </svg>
          )}
        </span>
      )}
    </button>
  );
}

export const TabMenuDivider = () => <div className={t.menuDivider} role="separator" />;

/** Show as list ☰ / Show as grid ⊞ icons for the menus. */
export function LayoutIcon({ list }: { list: boolean }) {
  return list ? (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
      <path d="M5 7h14M5 12h14M5 17h14" />
    </svg>
  ) : (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round">
      <rect x="4" y="4" width="7" height="7" rx="1.5" />
      <rect x="13" y="4" width="7" height="7" rx="1.5" />
      <rect x="4" y="13" width="7" height="7" rx="1.5" />
      <rect x="13" y="13" width="7" height="7" rx="1.5" />
    </svg>
  );
}

function Chevron({ left }: { left?: boolean }) {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={left ? "M15 6l-6 6 6 6" : "M9 6l6 6-6 6"} />
    </svg>
  );
}

/** A link's 36 px icon tile (03; the Edit links handoff's colours): platform glyphs for socials, emoji for the rest. */
export function LinkTile({ k }: { k: string }) {
  const social = SOCIAL_FIELDS.find((f) => f.key === k);
  const custom = LINK_TYPES.find((t) => t.key === k);
  return (
    <span className={t.icon} style={{ background: social?.bg ?? custom?.bg ?? LINK_TYPES[2].bg }} aria-hidden>
      {social && k !== "email" ? <SocialIcon name={social.key} size={17} /> : k === "email" ? "✉️" : (custom?.icon ?? "🌐")}
    </span>
  );
}

/** Your profile's Connect tab (P3; 02 §1.10, screenshot 23): your links in a card, then Edit links. No Message button. */
export function ConnectTab({ profile, onEditLinks }: { profile: Profile; onEditLinks?: () => void }) {
  const links = profileLinks(profile);
  return (
    <div className={t.panel}>
      {links.length ? (
        <div className={t.card}>
          {links.map((l) => {
            const web = l.key !== "email";
            return (
              <a key={l.key} className={t.link} href={l.href} target={web ? "_blank" : undefined} rel={web ? "noopener noreferrer nofollow" : undefined}>
                <LinkTile k={l.key} />
                <span className={t.names}>
                  <span className={t.name}>{l.label}</span>
                  <span className={t.handle}>{l.sub}</span>
                </span>
                <span className={t.out} aria-hidden>
                  ↗
                </span>
              </a>
            );
          })}
        </div>
      ) : (
        <div className={t.none}>No links yet</div>
      )}
      {onEditLinks && (
        <button type="button" className={t.editLinks} onClick={onEditLinks}>
          Edit links
        </button>
      )}
    </div>
  );
}

/** Your profile's Buckets tab: buckets aren't built yet (decision 9, amended Dec 1), so it says so. No fake data. */
export function BucketsSoon() {
  return (
    <div className={t.panel}>
      <div className={t.soon}>
        <div className={t.soonTitle}>Buckets are coming soon</div>
        <div className={t.soonText}>You&apos;ll be able to keep lists of picks here.</div>
      </div>
    </div>
  );
}
