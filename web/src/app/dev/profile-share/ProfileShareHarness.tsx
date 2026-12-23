"use client";

import { useState, useSyncExternalStore } from "react";
import { ProfileShareSheet } from "@/components/ProfileShare";
import type { Profile, Stack } from "@/lib/types";

/*
 * Made-up profiles (the profile share pack's Renata, picture 01, and the spec's checks: 0, 3, 6 and 14 Stacks, pinned,
 * no bio, a long bio, counts hidden) opened in the real Share profile sheet. For e2e/profile-share.e2e.mjs; served only
 * with CARD_HARNESS=1.
 */
const RENATA: [string, string, string, number, string][] = [
  ["Mexico City Bars", "🍜", "#f6c45d", 7, "Food & Drink"],
  ["Tacos worth the line", "🍜", "#ffb199", 9, "Food & Drink"],
  ["CDMX in 4 days", "✈️", "#ff9d94", 12, "Travel"],
  ["Small museums, big rooms", "🎨", "#c9b8ff", 6, "Art & Design"],
  ["Markets I go back to", "👗", "#8fe0b8", 5, "Fashion & Beauty"],
  ["Cafés to work from", "🍜", "#a9c7ff", 8, "Food & Drink"],
  ["Mezcal bars", "🍜", "#f6c45d", 4, "Food & Drink"],
  ["Rooftops", "✈️", "#ffb199", 6, "Travel"],
  ["Bookshops", "📚", "#c9b8ff", 5, "Books & Writing"],
  ["Day trips", "✈️", "#8fe0b8", 7, "Travel"],
  ["Parks", "🌿", "#8fe0b8", 3, "Nature"],
  ["Lucha libre nights", "⚾🏈🏀", "#ff9d94", 2, "Sports"],
  ["Ice cream", "🍜", "#ffb199", 6, "Food & Drink"],
  ["Live music", "🎧", "#a9c7ff", 9, "Music"],
];

function stacks(n: number, pinned = 1): Stack[] {
  return RENATA.slice(0, n).map(([title, emoji, color, picks, category], i) => ({
    id: `00000000-0000-4000-8000-0000000001${String(i).padStart(2, "0")}`,
    title,
    theme_emoji: emoji,
    theme_color: color,
    line_count: picks,
    categories: [category],
    visibility: "public",
    pin: i < pinned ? i + 1 : undefined,
  })) as unknown as Stack[];
}

const profile = (o: Partial<Profile> = {}): Profile =>
  ({
    id: "00000000-0000-4000-8000-0000000000bb",
    handle: "renata",
    name: "Renata Díaz",
    bio: "Bars, tacos and museums. Three trips a year, one long list.",
    photo: null,
    socials: {},
    featured_link_label: null,
    featured_link_url: null,
    show_follow_counts: true,
    ...o,
  }) as Profile;

const CASES: Record<string, () => { profile: Profile; stacks: Stack[]; counts: { followers: number; following: number } }> = {
  renata: () => ({ profile: profile(), stacks: stacks(14), counts: { followers: 8400, following: 212 } }),
  none: () => ({ profile: profile(), stacks: [], counts: { followers: 3, following: 1 } }),
  three: () => ({ profile: profile(), stacks: stacks(3, 0), counts: { followers: 1, following: 0 } }),
  six: () => ({ profile: profile(), stacks: stacks(6, 3), counts: { followers: 52, following: 40 } }),
  nobio: () => ({ profile: profile({ bio: "" }), stacks: stacks(5), counts: { followers: 12, following: 9 } }),
  longbio: () => ({
    profile: profile({
      name: "Maximiliana Bartholomew-Fitzgerald de la Cruz",
      handle: "maximiliana_bartholomew",
      bio: "Bars, tacos and museums. Three trips a year, one long list. Ask me about the best mezcal in Oaxaca, the quietest gallery in Roma Norte, or where to get breakfast at 6 in the morning.",
    }),
    stacks: stacks(9, 2),
    counts: { followers: 1_250_000, following: 1 },
  }),
  hidden: () => ({ profile: profile({ show_follow_counts: false }), stacks: stacks(4), counts: { followers: 8400, following: 212 } }),
};

export default function ProfileShareHarness({ which }: { which: string }) {
  const [c] = useState(() => (CASES[which] ?? CASES.renata)());
  const [closed, setClosed] = useState(false);
  // The sheet reads the address, so it's only drawn in the browser.
  const ready = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  // Counts the closes, so the test can tell that one tap on ✕ closes the sheet once.
  const onClose = () => {
    const w = window as Window & { __shareCloses?: number };
    w.__shareCloses = (w.__shareCloses ?? 0) + 1;
    setClosed(true);
  };
  if (closed) return <p>Closed</p>;
  return ready ? <ProfileShareSheet profile={c.profile} stacks={c.stacks} counts={c.counts} onClose={onClose} /> : null;
}
