"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Profile } from "@/lib/types";
import { profileLinks } from "./ProfileHead";
import t from "./ProfileTabs.module.css";

const reduceMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * The profile's tab bar (Profile v2, P2; 02 §1.3, screenshots 01, 23): a pill bar that scrolls sideways, with a fading
 * ‹ or › at an end while tabs are hidden there. An arrow slides the row about 60% of its width; choosing a tab
 * selects it and brings it into view (centred where possible). With Reduce Motion it jumps.
 */
export function ProfileTabs<K extends string>({ tabs, selected, onSelect }: { tabs: { key: K; label: string }[]; selected: K; onSelect: (k: K) => void }) {
  const row = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ left: false, right: false });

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
    <div className={t.wrap}>
      <div className={t.bar}>
        <div ref={row} className={t.row} role="tablist" aria-label="Profile">
          {tabs.map(({ key, label }) => (
            <button
              key={key}
              type="button"
              role="tab"
              data-tab={key}
              aria-selected={selected === key}
              className={t.tab}
              onClick={() => {
                onSelect(key);
                reveal(key, true);
              }}
            >
              {label}
            </button>
          ))}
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
    </div>
  );
}

function Chevron({ left }: { left?: boolean }) {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={left ? "M15 6l-6 6 6 6" : "M9 6l6 6-6 6"} />
    </svg>
  );
}

/** Each link's icon tile (03: a coloured 36 px tile). */
const ICONS: Record<string, { icon: string; bg: string }> = {
  x: { icon: "𝕏", bg: "oklch(90% 0.01 80)" },
  instagram: { icon: "📸", bg: "oklch(85% 0.1 340)" },
  tiktok: { icon: "🎵", bg: "oklch(85% 0.1 160)" },
  facebook: { icon: "👥", bg: "oklch(84% 0.09 260)" },
  youtube: { icon: "▶️", bg: "oklch(84% 0.12 40)" },
  email: { icon: "✉️", bg: "oklch(88% 0.12 110)" },
  newsletter: { icon: "📰", bg: "oklch(90% 0.08 95)" },
  bookings: { icon: "📅", bg: "oklch(86% 0.08 200)" },
  website: { icon: "🌐", bg: "oklch(86% 0.13 85)" },
  shop: { icon: "🛍️", bg: "oklch(86% 0.1 20)" },
  portfolio: { icon: "🎨", bg: "oklch(86% 0.1 300)" },
  podcast: { icon: "🎙️", bg: "oklch(85% 0.09 140)" },
};
/** Your profile's Connect tab (P3; 02 §1.10, screenshot 23): your links in a card, then Edit links. No Message button. */
export function ConnectTab({ profile, onEditLinks }: { profile: Profile; onEditLinks: () => void }) {
  const links = profileLinks(profile);
  return (
    <div className={t.panel}>
      {links.length ? (
        <div className={t.card}>
          {links.map((l) => {
            const look = ICONS[l.key] ?? ICONS.website;
            const web = l.key !== "email";
            return (
              <a key={l.key} className={t.link} href={l.href} target={web ? "_blank" : undefined} rel={web ? "noopener noreferrer nofollow" : undefined}>
                <span className={t.icon} style={{ background: look.bg }} aria-hidden>
                  {look.icon}
                </span>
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
      <button type="button" className={t.editLinks} onClick={onEditLinks}>
        Edit links
      </button>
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
