import type { Metadata } from "next";
import { EXPLORE_CATS, categoryStyle, findCategory, plural, stackTheme } from "@/lib/format";
import { stackPath } from "@/lib/links";
import { STACK_SELECT, STACK_WITH_COMMENT_COUNT, fetchCategoryStacks, fetchFollowing, publicOnly, searchStacks, withCommentCount, withViewerState } from "@/lib/queries";
import { createClient, getViewerId } from "@/lib/supabase/server";
import type { StackRow } from "@/lib/types";
import ExploreScreen from "./ExploreScreen";

export const metadata: Metadata = { title: "Explore" };

export default async function ExplorePage({ searchParams }: PageProps<"/explore">) {
  const { q, cat } = await searchParams;
  const query = typeof q === "string" ? q.trim().slice(0, 100) : "";
  // A tapped category (choice 2A): only the Stacks in it. An unknown name is ignored.
  const category = !query && typeof cat === "string" ? findCategory(cat) : null;
  const sb = await createClient();
  const viewerId = await getViewerId(sb);

  // Public stacks only (unlisted and private ones stay out of Explore).
  const published = (pub: boolean, select = STACK_SELECT) => {
    const q = sb.from("stacks").select(select).eq("status", "published");
    return pub ? q.eq("visibility", "public") : q;
  };
  // Search and category results replace Explore's own sections, so Trending (and its viewer state) is only read for
  // Explore itself. Its cards come with how many comments the viewer can see; a card reads them on first open.
  const showResults = !!query || !!category;
  const [trendingRes, recentRes, catsRes, results, following] = await Promise.all([
    showResults
      ? Promise.resolve(null)
      : publicOnly((pub) => {
          const q = published(pub, STACK_WITH_COMMENT_COUNT);
          return (viewerId ? q.neq("author_id", viewerId) : q).order("likes_count", { ascending: false }).limit(4);
        }),
    publicOnly((pub) => published(pub).order("published_at", { ascending: false }).limit(4)),
    sb.rpc("explore_categories", { cats: EXPLORE_CATS }),
    query ? searchStacks(sb, viewerId, query) : category ? fetchCategoryStacks(sb, viewerId, category) : Promise.resolve(null),
    query || category ? fetchFollowing(sb, viewerId) : Promise.resolve([] as string[]),
  ]);

  const trending = trendingRes ? await withViewerState(sb, viewerId, withCommentCount((trendingRes.data ?? []) as unknown as StackRow[])) : null;
  const recent = (recentRes.data ?? []) as unknown as StackRow[];

  const categories = ((catsRes.data ?? []) as { name: string; titles: string[] }[]).map((c) => ({
    name: c.name,
    ...categoryStyle(c.name),
    samples: c.titles.length ? c.titles : ["Nothing here yet", "Be the first to add one"],
  }));

  return (
    <ExploreScreen
      query={query}
      category={category}
      trending={trending}
      categories={categories}
      recent={recent.map((r) => ({
        id: r.id,
        href: stackPath(r),
        title: r.title,
        meta: `${r.author.name} · ${plural(r.line_count, "pick")}`,
        ...stackTheme(r),
        publishedAt: r.published_at,
      }))}
      results={results}
      following={following}
    />
  );
}
