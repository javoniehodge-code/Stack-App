"use client";

import { stackTheme } from "@/lib/format";
import { loadPhoto } from "@/lib/photo";
import type { Profile, Stack } from "@/lib/types";
import { drawProfileImage, readFonts, readPalette } from "./LinkShareImages";
import LinkShareSheet from "./LinkShareSheet";
import ps from "./ProfileShare.module.css";
import { profilePath } from "@/lib/links";

/**
 * Share profile (sharing pack § 1, 2; pictures 01–03): the share screen with the profile image (the first four Public
 * Stacks in profile order, pinned first, and the Stack count, which shows even when the profile hides its counts) and
 * the Link tab's preview of the signed-out profile page. `stacks`: their Public Stacks in profile order. `onBlock`: a
 * visitor's Block row under the buttons (it closes the sheet itself).
 */
export function ProfileShareSheet({ profile, stacks, onBlock, onClose }: { profile: Profile; stacks: Stack[]; onBlock?: () => void; onClose: () => void }) {
  const path = profilePath(profile.handle);
  const render = async () => {
    const photo = await loadPhoto(profile.photo);
    const shortUrl = `${window.location.host}${path}`;
    const list = stacks.map((st) => {
      const t = stackTheme(st);
      return { title: st.title, emoji: t.emoji, color: t.color, picks: st.line_count, category: st.categories?.[0] ?? null };
    });
    await document.fonts.ready;
    return [drawProfileImage(readPalette(), readFonts(), { name: profile.name, handle: profile.handle, photo }, list, shortUrl)];
  };
  return (
    <LinkShareSheet
      title="Share profile"
      path={path}
      fileBase={`${profile.handle}-on-stack`}
      render={render}
      shareTitle={`${profile.name} (@${profile.handle}) on Stack`}
      onClose={onClose}
      below={
        onBlock && (
          <div className={ps.blockRow}>
            <Action label="Block" danger onClick={onBlock}>
              <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="var(--danger)" strokeWidth="2" strokeLinecap="round" aria-hidden>
                <circle cx="12" cy="12" r="8" />
                <path d="M6.5 6.5l11 11" />
              </svg>
            </Action>
          </div>
        )
      }
    />
  );
}

function Action({ label, onClick, danger, children }: { label: string; onClick: () => void; danger?: boolean; children: React.ReactNode }) {
  return (
    <button className={ps.action} onClick={onClick}>
      <span className={`${ps.actionIcon} ${danger ? ps.actionIconDanger : ""}`}>{children}</span>
      <span className={`${ps.actionLabel} ${danger ? ps.danger : ""}`}>{label}</span>
    </button>
  );
}

export function Chevron() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--muted-56)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M9.5 5.5L16 12l-6.5 6.5" />
    </svg>
  );
}
