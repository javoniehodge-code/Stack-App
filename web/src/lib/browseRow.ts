import { flatten, stackTheme } from "./format";
import type { Stack } from "./types";

/** One Stack in the list, as the desktop's "In your feed" box shows it. */
export type BrowseRow = {
  id: string;
  title: string;
  emoji: string;
  color: string;
  author: { id: string; name: string; handle: string };
  picks: number;
  comments: number;
  category: string | null;
  /** Only to tell the reader which ones it may show: anything but public is skipped unless it's the viewer's own. */
  visibility: string;
};

/** A Stack as a row of the list. */
export function rowOf(st: Stack): BrowseRow {
  const theme = stackTheme(st);
  return {
    id: st.id,
    title: st.title,
    emoji: theme.emoji,
    color: theme.color,
    author: { id: st.author.id, name: st.author.name, handle: st.author.handle },
    picks: flatten(st).length,
    comments: st.comment_count ?? st.comments?.length ?? st.comments_count ?? 0,
    category: st.categories?.[0] ?? null,
    visibility: st.visibility ?? "public",
  };
}

