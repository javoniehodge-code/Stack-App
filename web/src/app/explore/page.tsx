import type { Metadata } from "next";
import { EXPLORE_CATS, categoryStyle, findCategory } from "@/lib/format";
import { exploreList, recentRow, SEE_ALL_LIMIT, type ExploreList } from "@/lib/explore";
import { STACK_SELECT, STACK_WITH_COMMENT_COUNT, fetchCategoryStacks, fetchFollowing, publicOnly, searchStacks, withCommentCount, withViewerState } from "@/lib/queries";
import { createClient, getViewerId } from "@/lib/supabase/server";
import type { Stack, StackRow } from "@/lib/types";
import ExploreScreen from "./ExploreScreen";

export const metadata: Metadata = { title: "Explore" };

export default async function ExplorePage({ searchParams }: PageProps<"/explore">) {
  const { q, cat, list: listParam } = await searchParams;
  const query = typeof q === "string" ? q.trim().slice(0, 100) : "";
  // A tapped category (choice 2A): only the Stacks in it. An unknown name is ignored; an old one maps to its new name.
  const category = !query && typeof cat === "string" ? findCategory(cat) : null;
  // A See all list (Explore pack § 2): Trending or Recently added, as a longer list.
  const list = !query && !category ? exploreList(listParam) : null;
  const sb = await createClient();
  const viewerId = await getViewerId(sb);

  // Public stacks only (unlisted and private ones stay out of Explore).
  const published = (pub: boolean, select = STACK_SELECT) => {
    const q = sb.from("stacks").select(select).eq("status", "published");
    return pub ? q.eq("visibility", "public") : q;
  };
  // Trending: the most liked public Stacks that aren't the viewer's, with how many comments the viewer can see.
  const trendingQuery = (limit: number) =>
    publicOnly((pub) => {
      const q = published(pub, STACK_WITH_COMMENT_COUNT);
      return (viewerId ? q.neq("author_id", viewerId) : q).order("likes_count", { ascending: false }).limit(limit);
    });
  const recentQuery = (limit: number) => publicOnly((pub) => published(pub).order("published_at", { ascending: false }).limit(limit));
  const listStacks = async (l: ExploreList) => {
    const res = l === "trending" ? await trendingQuery(SEE_ALL_LIMIT) : await recentQuery(SEE_ALL_LIMIT);
    const rows = (res.data ?? []) as unknown as StackRow[];
    return withViewerState(sb, viewerId, l === "trending" ? withCommentCount(rows) : rows);
  };
  // Search, category and list results replace Explore's own sections, so Trending (and its viewer state) is only read
  // for Explore itself.
  const showResults = !!query || !!category || !!list;
  const [trendingRes, recentRes, results, following] = await Promise.all([
    showResults ? Promise.resolve(null) : trendingQuery(4),
    showResults ? Promise.resolve(null) : recentQuery(4),
    query ? searchStacks(sb, viewerId, query) : category ? fetchCategoryStacks(sb, viewerId, category) : list ? listStacks(list) : Promise.resolve(null),
    query || category || list === "trending" ? fetchFollowing(sb, viewerId) : Promise.resolve([] as string[]),
  ]);

  const trending = trendingRes ? await withViewerState(sb, viewerId, withCommentCount((trendingRes.data ?? []) as unknown as StackRow[])) : null;
  const recent = ((recentRes?.data ?? []) as unknown as StackRow[]).map((r) => recentRow(r as unknown as Stack));
  // All 20, in their order (Explore pack § 2), whether or not they have Stacks yet.
  const categories = EXPLORE_CATS.map((name) => ({ name, ...categoryStyle(name) }));

  return (
    <ExploreScreen query={query} category={category} list={list} trending={trending} categories={categories} recent={recent} results={results} following={following} />
  );
}
