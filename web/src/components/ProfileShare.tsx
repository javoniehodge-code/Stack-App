"use client";

import { stackTheme } from "@/lib/format";
import { loadPhoto } from "@/lib/photo";
import type { Profile, Stack } from "@/lib/types";
import { drawProfileImage, readFonts, readPalette } from "./LinkShareImages";
import LinkShareSheet from "./LinkShareSheet";
import { TAGLINE } from "./ShareImages";
import { profilePath } from "@/lib/links";

/**
 * Share profile (profile share pack, Dec 22; pictures 01–03): the share screen with the profile image, which looks like
 * the profile page (photo, name, bio, the counts when the profile shows them, Follow and Connect, and up to six Public
 * Stacks two across). `stacks`: their Public Stacks in profile order, pinned first; `counts`: their follower and
 * following counts. Block isn't here: it's in a visitor's ⋯ menu (Javonie, Dec 17).
 */
export function ProfileShareSheet({
  profile,
  stacks,
  counts,
  onClose,
}: {
  profile: Profile;
  stacks: Stack[];
  counts: { followers: number; following: number };
  onClose: () => void;
}) {
  const path = profilePath(profile.handle);
  const render = async () => {
    const photo = await loadPhoto(profile.photo);
    const list = stacks.map((st) => {
      const t = stackTheme(st);
      return { title: st.title, emoji: t.emoji, color: t.color, picks: st.line_count, category: st.categories?.[0] ?? null, pinned: !!st.pin };
    });
    await document.fonts.ready;
    const who = {
      name: profile.name,
      handle: profile.handle,
      bio: profile.bio ?? "",
      photo,
      // Like the page: the box shows only when the profile shows its counts.
      counts: profile.show_follow_counts ? { stacks: stacks.length, ...counts } : null,
    };
    return [drawProfileImage(readPalette(), readFonts(), who, list, TAGLINE.site)];
  };
  return <LinkShareSheet title="Share profile" path={path} fileBase={`${profile.handle}-on-tundra`} render={render} onClose={onClose} />;
}

export function Chevron() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--muted-56)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M9.5 5.5L16 12l-6.5 6.5" />
    </svg>
  );
}
