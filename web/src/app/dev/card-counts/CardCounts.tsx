"use client";

import { FeedCard, TrendingCard } from "@/components/StackCards";
import type { Stack } from "@/lib/types";

type Counts = { likes: number; saves: number; reposts: number; comments: number; on?: boolean; picks?: number };

/** The count cases the check covers: all zero, small, wide ("999.9K"), the widest ("88.8M") and pressed states. */
export const CASES: Record<string, Counts> = {
  zero: { likes: 0, saves: 0, reposts: 0, comments: 0 },
  small: { likes: 3, saves: 1, reposts: 2, comments: 4 },
  thousands: { likes: 842_000, saves: 31_000, reposts: 5_800, comments: 1_200, picks: 12 },
  wide: { likes: 999_900, saves: 999_900, reposts: 999_900, comments: 999_900, picks: 99 },
  widest: { likes: 88_800_000, saves: 88_800_000, reposts: 88_800_000, comments: 88_800_000, on: true, picks: 99 },
};

function fake(key: string, c: Counts): Stack {
  const picks = c.picks ?? 3;
  return {
    id: `00000000-0000-4000-8000-${String(Object.keys(CASES).indexOf(key)).padStart(12, "0")}`,
    author_id: "00000000-0000-4000-8000-0000000000aa",
    title: "Mexico City Bars",
    description: "Where I actually drink after three trips.",
    sections: [{ label: null, lines: Array.from({ length: picks }, (_, i) => ({ text: `Place ${i + 1}`, link: null })) }],
    style: "numbered",
    status: "published",
    forked_from_id: null,
    line_count: picks,
    likes_count: c.likes,
    saves_count: c.saves,
    forks_count: 0,
    comments_count: c.comments,
    comment_count: c.comments,
    reposts_count: c.reposts,
    theme_emoji: "🍜",
    theme_color: "#f6c45d",
    slug: `case-${key}`,
    created_at: "2026-12-01T00:00:00Z",
    published_at: "2026-12-01T00:00:00Z",
    author: { id: "00000000-0000-4000-8000-0000000000aa", handle: "renata", name: "Renata Díaz" },
    liked: !!c.on,
    saved: !!c.on,
    reposted: !!c.on,
  } as unknown as Stack;
}

export default function CardCounts() {
  return (
    <div style={{ padding: "14px 12px", display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 24 }}>
      {Object.entries(CASES).map(([key, c]) => (
        <section key={key} data-case={key} style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 12 }}>
          <div data-kind="trending">
            <TrendingCard stack={fake(key, c)} />
          </div>
          <div data-kind="feed" style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
            <FeedCard stack={fake(key, c)} />
          </div>
        </section>
      ))}
    </div>
  );
}
