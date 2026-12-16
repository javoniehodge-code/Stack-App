"use client";

import { useEffect, useRef } from "react";
import { FOCUSABLE } from "@/components/AuthSheet";
import { useBackClose } from "@/lib/useBackClose";
import type { Profile } from "@/lib/types";
import { SocialIcon } from "@/components/SocialLinks";
import { LINK_TYPES, SOCIAL_FIELDS } from "@/lib/socials";
import { profileLinks } from "./ProfileHead";
import t from "./ProfileTabs.module.css";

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
    <button type="button" role={checked === undefined ? "menuitem" : "menuitemradio"} aria-checked={checked} className={t.menuRow} data-checked={checked || undefined} onClick={onClick}>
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
