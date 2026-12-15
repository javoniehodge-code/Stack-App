"use client";

import { useEffect, useRef, useState } from "react";
import BackOverlay from "@/components/BackOverlay";
import sh from "@/components/Sheet.module.css";
import { fetchBucketTiles } from "@/lib/buckets";
import { currentLook, LOOK_EVENT } from "@/lib/look";
import { createClient } from "@/lib/supabase/client";
import type { Profile } from "@/lib/types";
import { SearchIcon } from "@/components/icons";
import { ConnectTab } from "./ProfileTabs";
import p from "./Profile.module.css";

/**
 * The plain look's pieces of your profile (pack 03, plan PR 11). Each is in the page in both looks and hidden in Party
 * (the pl* classes), so Party stays exactly as it was.
 */

/** Whether the page is in the plain look now (false until mounted, and on the server). For things only one look may
 *  have open at once, such as a tab's menu. */
export function usePlainLook() {
  const [plain, setPlain] = useState(false);
  useEffect(() => {
    const read = () => setPlain(currentLook().look === "plain");
    read();
    window.addEventListener(LOOK_EVENT, read);
    return () => window.removeEventListener(LOOK_EVENT, read);
  }, []);
  return plain;
}

/** Edit profile and Connect, side by side under the bio. Connect opens your links in a sheet. */
export function PlainActions({ profile, onEdit, onEditLinks }: { profile: Profile; onEdit: () => void; onEditLinks: () => void }) {
  return (
    <div className={p.plActions}>
      <button type="button" className={p.plPrimary} onClick={onEdit}>
        Edit profile
      </button>
      <PlainConnect profile={profile} onEditLinks={onEditLinks} />
    </div>
  );
}

/** Connect ▾: the profile's links in a sheet (with Edit links on your own). */
export function PlainConnect({ profile, onEditLinks }: { profile: Profile; onEditLinks?: () => void }) {
  const [connect, setConnect] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button ref={button} type="button" className={p.plSecondary} aria-haspopup="dialog" onClick={() => setConnect(true)}>
        Connect
        <Caret />
      </button>
      {connect && (
        <BackOverlay name="profileConnect" onClosed={() => setConnect(false)} returnTo={button}>
          {(close) => (
            <div className={sh.scrim} onClick={() => close()}>
              <div className={`${sh.sheet} ${p.plConnectSheet}`} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="pl-connect-title">
                <div className={sh.grabber} />
                <div id="pl-connect-title" className={p.plSheetTitle}>
                  Connect
                </div>
                <ConnectTab profile={profile} onEditLinks={onEditLinks && (() => close(onEditLinks))} />
              </div>
            </div>
          )}
        </BackOverlay>
      )}
    </>
  );
}

export type PrivateKey = "buckets" | "saved" | "drafts" | "private";
export const PRIVATE_LABEL: Record<PrivateKey, string> = { buckets: "✅ Buckets", saved: "🔖 Saved", drafts: "📝 Drafts", private: "🔒 Private" };

/** Items still to do across your buckets (null until read). Read only in the plain look: Party never shows it. */
export function useBucketsToDo(ownerId: string) {
  const [toDo, setToDo] = useState<number | null>(null);
  useEffect(() => {
    if (!ownerId || currentLook().look !== "plain") return;
    let live = true;
    fetchBucketTiles(createClient(), ownerId)
      .then((tiles) => live && setToDo(tiles.reduce((n, t) => n + (t.left_count ?? 0), 0)))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [ownerId]);
  return toDo;
}

/** "Only you see this": Buckets, Saved, Drafts and Private as four tiles. Tapping one opens it as the third pill. */
export function PrivateTiles({
  toDo,
  saved,
  drafts,
  hidden,
  selected,
  onPick,
}: {
  toDo: number | null;
  saved: number;
  drafts: number;
  hidden: number;
  selected: PrivateKey | null;
  onPick: (k: PrivateKey) => void;
}) {
  const tiles: { key: PrivateKey; emoji: string; label: string; sub: string }[] = [
    { key: "buckets", emoji: "✅", label: "Buckets", sub: toDo === null ? " " : `${toDo} to do` },
    { key: "saved", emoji: "🔖", label: "Saved", sub: String(saved) },
    { key: "drafts", emoji: "📝", label: "Drafts", sub: String(drafts) },
    { key: "private", emoji: "🔒", label: "Private", sub: hidden === 1 ? "1 Stack" : `${hidden} Stacks` },
  ];
  return (
    <section className={p.plPrivate} aria-label="Only you see this">
      <div className={p.plPrivateHead}>
        <span>Only you see this</span>
        <span aria-hidden>🔒</span>
      </div>
      <div className={p.plPrivateTiles}>
        {tiles.map((t) => (
          <button key={t.key} type="button" className={p.plPrivateTile} aria-pressed={selected === t.key} onClick={() => onPick(t.key)}>
            <span className={p.plPrivateEmoji} aria-hidden>
              {t.emoji}
            </span>
            <span className={p.plPrivateLabel}>{t.label}</span>
            <span className={p.plPrivateSub}>{t.sub}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

/** The plain look's pills: Stacks and Reposts, and a private tile's pill as the third while it's open. */
export function PlainTabs<K extends string>({
  tabs,
  selected,
  onSelect,
  menu,
  hint,
  onSearch,
  searchOpen = false,
}: {
  /** The magnifier on the right, for lists with a search; it opens the search bar. */
  onSearch?: () => void;
  searchOpen?: boolean;
  /** On the right of the pills: a note on the open tile ("16 to do", "Not published", "Only you"). */
  hint?: string;
  tabs: { key: K; label: string; menu?: boolean }[];
  selected: K;
  onSelect: (k: K) => void;
  menu?: React.ReactNode;
}) {
  return (
    <div className={p.plTabsWrap}>
      <div className={p.plTabs} role="tablist" aria-label="Profile">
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
              className={p.plTab}
              onClick={() => onSelect(key)}
            >
              {label}
              {withMenu && <Caret open={!!menu} />}
            </button>
          );
        })}
      </div>
      {onSearch && (
        <button type="button" className={p.plSearchButton} aria-label="Search" aria-pressed={searchOpen} onClick={onSearch}>
          <SearchIcon size={18} color="currentColor" width={2} />
        </button>
      )}
      {hint && <span className={p.plTabsHint} data-below={onSearch ? "" : undefined}>{hint}</span>}
      {menu && <div className={p.plMenuAnchor}>{menu}</div>}
    </div>
  );
}

/** ▾ beside a label that opens a menu or sheet (Connect, the selected Stacks, Drafts or Private pill); it turns up
 *  while the menu is open. */
function Caret({ open = false }: { open?: boolean }) {
  return (
    <svg className={p.plCaret} data-open={open || undefined} width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M6 9l6 6 6-6" />
    </svg>
  );
}
