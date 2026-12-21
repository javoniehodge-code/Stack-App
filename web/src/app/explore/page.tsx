import type { Metadata } from "next";
import { EXPLORE_CATS, categoryStyle, findCategory } from "@/lib/format";
import { exploreList, recentRow, SEE_ALL_LIMIT } from "@/lib/explore";
import { STACK_SELECT, fetchCategoryStacks, fetchFollowing, publicOnly, searchStacks, withViewerState } from "@/lib/queries";
import { createClient, getViewerId } from "@/lib/supabase/server";
import type { Stack, StackRow } from "@/lib/types";
import ExploreScreen from "./ExploreScreen";

export const metadata: Metadata = { title: "Explore" };

export default async function ExplorePage({ searchParams }: PageProps<"/explore">) {
  const { q, cat, list: listParam } = await searchParams;
  const query = typeof q === "string" ? q.trim().slice(0, 100) : "";
  // A tapped category (choice 2A): only the Stacks in it. An unknown name is ignored; an old one maps to its new name.
  const category = !query && typeof cat === "string" ? findCategory(cat) : null;
  // A See all list (Explore pack § 2): Recently added, as a longer list.
  const list = !query && !category ? exploreList(listParam) : null;
  const sb = await createClient();
  const viewerId = await getViewerId(sb);

  // Public stacks only (unlisted and private ones stay out of Explore).
  const published = (pub: boolean) => {
    const q = sb.from("stacks").select(STACK_SELECT).eq("status", "published");
    return pub ? q.eq("visibility", "public") : q;
  };
  const recentQuery = (limit: number) => publicOnly((pub) => published(pub).order("published_at", { ascending: false }).limit(limit));
  const listStacks = async () => {
    const res = await recentQuery(SEE_ALL_LIMIT);
    if (res.error) throw res.error;
    return withViewerState(sb, viewerId, (res.data ?? []) as unknown as StackRow[]);
  };
  // Recently added is read on every Explore address, results included. Opening a search, category or See all refreshes
  // the page in place, and the phone's back gesture shows that same refreshed page for /explore again: leaving
  // Recently added out of results made it disappear from Explore after Back (Dec 17).
  const [recentRes, results, following] = await Promise.all([
    recentQuery(4),
    // A failed read shows "Couldn't load" with Try again in place of the results ("failed"), not an error page.
    (query ? searchStacks(sb, viewerId, query) : category ? fetchCategoryStacks(sb, viewerId, category) : list ? listStacks() : Promise.resolve(null)).catch(() => "failed" as const),
    query || category ? fetchFollowing(sb, viewerId) : Promise.resolve([] as string[]),
  ]);

  const recent = ((recentRes?.data ?? []) as unknown as StackRow[]).map((r) => recentRow(r as unknown as Stack));
  // All 20, in their order (Explore pack § 2), whether or not they have Stacks yet.
  const categories = EXPLORE_CATS.map((name) => ({ name, ...categoryStyle(name) }));

  return (
    <ExploreScreen query={query} category={category} list={list} categories={categories} recent={recent} results={results === "failed" ? null : results} failed={results === "failed"} following={following} />
  );
}
