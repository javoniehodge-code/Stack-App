import { plural, stackTheme } from "./format";
import { stackPath } from "./links";
import type { Stack } from "./types";
import { type BrowseRow, rowOf } from "./browseRow";

/** Explore's See all list (Explore pack § 2): /explore?list=recent. Trending was removed from Explore (Javonie, Dec 17),
 *  so an old ?list=trending address shows Explore. */
export type ExploreList = "recent";
export const exploreList = (v: unknown): ExploreList | null => (v === "recent" ? v : null);

export type Recent = { id: string; href: string; title: string; meta: string; emoji: string; color: string; publishedAt: string | null; row: BrowseRow };

/** A Stack as a Recently added row (pack 01): its theme, title, "creator · category" and how long ago. */
export function recentRow(st: Stack): Recent {
  const cat = st.categories?.[0];
  return {
    id: st.id,
    href: stackPath(st),
    title: st.title,
    meta: `${st.author.name} · ${cat ?? plural(st.line_count, "pick")}`,
    ...stackTheme(st),
    publishedAt: st.published_at,
    row: rowOf(st),
  };
}
