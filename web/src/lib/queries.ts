import type { SupabaseClient } from "@supabase/supabase-js";
import type { Author, FeedItem, Profile, Stack, StackRow } from "./types";

// Shared by server pages and client components; pass whichever client applies.

// `*` so newer columns (e.g. description) come through once their migration
// runs, without breaking reads before it does.
// allow_remix: whether the Repost-or-Remix sheet offers Remix (10i; the column is in production since Dec 1).
const STACK_COLUMNS = "*,author:profiles!author_id(id,handle,name,photo,allow_remix)";
// `*` picks up parent_id once the comment_replies migration has run.
const COMMENTS = "comments(*,author:profiles!author_id(handle,name,photo))";
export const STACK_SELECT = STACK_COLUMNS;
export const STACK_WITH_COMMENTS = `${STACK_COLUMNS},${COMMENTS}`;
/** With only the number of comments the viewer can see (the same rules as reading them), not the threads. */
export const STACK_WITH_COMMENT_COUNT = `${STACK_COLUMNS},comment_count:comments(count)`;

/** Flattens STACK_WITH_COMMENT_COUNT's `comment_count: [{ count }]` to a number. */
export function withCommentCount(rows: StackRow[]) {
  return rows.map((r) => {
    const c = r.comment_count as unknown as { count: number }[] | number | undefined;
    return { ...r, comment_count: Array.isArray(c) ? (c[0]?.count ?? 0) : (c ?? 0) };
  });
}

// Never the retired featured Stack (pinned_stack_id) or its caption (pin_note): P5a's pins replaced them, and a featured
// Stack may since have been made Private or Invite Only, so neither is read or sent to anyone (P9).
export const PROFILE_SELECT = "id,handle,name,bio,socials,featured_link_label,featured_link_url";
const PROFILE_BASICS = "id,handle,name,bio";
const PROFILE_DEFAULTS = { socials: {}, featured_link_label: null, featured_link_url: null };

/**
 * One profile by id or handle. Falls back to fewer columns when the
 * edit_published_stacks or profile_featured migration hasn't been applied yet,
 * so sign-in keeps working.
 */
export async function fetchProfile(sb: SupabaseClient, column: "id" | "handle", value: string) {
  const withDetails = await sb.from("profiles").select(`${PROFILE_SELECT},show_follow_counts,allow_remix,links,photo,profession,location_name`).eq(column, value).maybeSingle();
  if (!withDetails.error) return withDetails.data as Profile | null;
  // Before the profile_details migration (profession and location).
  const withLinks = await sb.from("profiles").select(`${PROFILE_SELECT},show_follow_counts,allow_remix,links,photo`).eq(column, value).maybeSingle();
  if (!withLinks.error) return withLinks.data as Profile | null;
  // Before the profile_photo migration (9c), or the profile_links one.
  const withRemix = await sb.from("profiles").select(`${PROFILE_SELECT},show_follow_counts,allow_remix`).eq(column, value).maybeSingle();
  if (!withRemix.error) return withRemix.data as Profile | null;
  // Before the allow_remix migration.
  const withCounts = await sb.from("profiles").select(`${PROFILE_SELECT},show_follow_counts`).eq(column, value).maybeSingle();
  if (!withCounts.error) return withCounts.data as Profile | null;
  const full = await sb.from("profiles").select(PROFILE_SELECT).eq(column, value).maybeSingle();
  if (!full.error) return full.data as Profile | null;
  const basic = await sb.from("profiles").select(PROFILE_BASICS).eq(column, value).maybeSingle();
  return basic.data ? ({ ...PROFILE_DEFAULTS, ...basic.data } as Profile) : null;
}

export const PAGE_SIZE = 12;

type Result = { data: unknown; error: { code?: string } | null };

/**
 * Runs a stacks query limited to public stacks (unlisted and private ones stay
 * out of feeds and other people's profiles). Before the stack_visibility
 * migration there is no visibility column, so it runs without the filter.
 */
export async function publicOnly<R extends Result>(run: (publicOnly: boolean) => PromiseLike<R>): Promise<R> {
  const r = await run(true);
  return r.error?.code === "42703" ? run(false) : r;
}

function orderComments(rows: StackRow[]) {
  for (const r of rows) r.comments?.sort((a, b) => a.created_at.localeCompare(b.created_at));
  return rows;
}

/** Adds the viewer's liked/saved flags to stack rows. */
export async function withViewerState(sb: SupabaseClient, viewerId: string | null, rows: StackRow[]): Promise<Stack[]> {
  orderComments(rows);
  if (!viewerId || rows.length === 0) return rows.map((r) => ({ ...r, liked: false, saved: false, reposted: false }));
  const ids = rows.map((r) => r.id);
  const [likes, saves, reposts] = await Promise.all([
    sb.from("likes").select("stack_id").eq("user_id", viewerId).in("stack_id", ids),
    sb.from("saves").select("stack_id").eq("user_id", viewerId).in("stack_id", ids),
    sb.from("reposts").select("stack_id").eq("user_id", viewerId).in("stack_id", ids),
  ]);
  const liked = new Set((likes.data ?? []).map((r) => r.stack_id as string));
  const saved = new Set((saves.data ?? []).map((r) => r.stack_id as string));
  const reposted = new Set((reposts.data ?? []).map((r) => r.stack_id as string));
  return rows.map((r) => ({ ...r, liked: liked.has(r.id), saved: saved.has(r.id), reposted: reposted.has(r.id) }));
}

export async function fetchFeed(sb: SupabaseClient, viewerId: string | null, opts: { page: number; following: boolean }): Promise<FeedItem[]> {
  if (opts.following && viewerId) {
    const items = await fetchFollowingFeed(sb, viewerId, opts.page);
    if (items) return items;
  }
  let ids: string[] | null = null;
  if (opts.following) {
    if (!viewerId) return [];
    const { data: f } = await sb.from("follows").select("followee_id").eq("follower_id", viewerId);
    ids = (f ?? []).map((r) => r.followee_id as string);
    if (ids.length === 0) return [];
  }
  const from = opts.page * PAGE_SIZE;
  const run = (order: "feed_at" | "published_at") =>
    publicOnly((pub) => {
      let q = sb.from("stacks").select(STACK_WITH_COMMENTS).eq("status", "published");
      if (pub) q = q.eq("visibility", "public");
      if (ids) q = q.in("author_id", ids);
      // Then by id, so Stacks with the same time keep one order from page to page (none repeated or skipped).
      return q.order(order, { ascending: false }).order("id", { ascending: false }).range(from, from + PAGE_SIZE - 1);
    });
  // Newest first by when each stack entered the feed: feed_at is its publish time, or the time it was shared as an
  // update before that feature was retired (kept, so older Stacks don't re-sort). Edits never move it.
  // Before the edit_published_stacks migration there is no feed_at column.
  let { data, error } = await run("feed_at");
  if (error?.code === "42703") ({ data, error } = await run("published_at"));
  if (error) throw error;
  return withViewerState(sb, viewerId, (data ?? []) as unknown as StackRow[]);
}

type FeedRow = { stack_id: string; activity_at: string; reposter_id: string | null };

/**
 * Stacks and reposts from people the viewer follows, one entry per stack at its latest activity, each with everyone
 * the viewer follows who reposted it (newest first), or the viewer alone when only they did. Null before the reposts
 * migration adds following_feed.
 */
async function fetchFollowingFeed(sb: SupabaseClient, viewerId: string, page: number): Promise<FeedItem[] | null> {
  const { data, error } = await sb.rpc("following_feed", { p_offset: page * PAGE_SIZE, p_limit: PAGE_SIZE });
  if (error) {
    if (error.code === "PGRST202" || error.code === "42883") return null;
    throw error;
  }
  const rows = (data ?? []) as FeedRow[];
  if (rows.length === 0) return [];
  const stackIds = rows.map((r) => r.stack_id);
  // following_feed names one reposter per entry; the labels name them all, so read this page's reposts and who the
  // viewer follows alongside the Stacks.
  const [stacks, reposts, follows] = await Promise.all([
    sb.from("stacks").select(STACK_WITH_COMMENTS).in("id", stackIds).eq("status", "published"),
    sb.from("reposts").select("stack_id,user_id,created_at").in("stack_id", stackIds).order("created_at", { ascending: false }),
    sb.from("follows").select("followee_id").eq("follower_id", viewerId),
  ]);
  if (stacks.error) throw stacks.error;
  const followed = new Set((follows.data ?? []).map((f) => f.followee_id as string));
  const reposters = new Map<string, string[]>();
  const viewerReposted = new Set<string>();
  for (const r of (reposts.data ?? []) as { stack_id: string; user_id: string }[]) {
    if (r.user_id === viewerId) viewerReposted.add(r.stack_id);
    if (!followed.has(r.user_id)) continue;
    reposters.set(r.stack_id, [...(reposters.get(r.stack_id) ?? []), r.user_id]);
  }
  // If the reposts read failed, still name the one reposter following_feed gave.
  for (const r of rows) if (r.reposter_id && !reposters.has(r.stack_id)) reposters.set(r.stack_id, [r.reposter_id]);
  const youOnly = stackIds.filter((id) => !reposters.has(id) && viewerReposted.has(id));
  const personIds = [...new Set([...[...reposters.values()].flat(), ...(youOnly.length ? [viewerId] : [])])];
  const [withState, people] = await Promise.all([
    withViewerState(sb, viewerId, (stacks.data ?? []) as unknown as StackRow[]),
    personIds.length ? sb.from("profiles").select("id,handle,name,photo").in("id", personIds) : Promise.resolve({ data: [] as Author[], error: null }),
  ]);
  const byId = new Map(withState.map((s) => [s.id, s]));
  const who = new Map(((people.data ?? []) as Author[]).map((p) => [p.id, p]));
  return rows.flatMap((r) => {
    const st = byId.get(r.stack_id);
    if (!st) return [];
    const by = (reposters.get(r.stack_id) ?? []).flatMap((id) => (who.has(id) ? [who.get(id)!] : []));
    if (by.length) return [{ ...st, repost: { by } }];
    const me = youOnly.includes(r.stack_id) ? who.get(viewerId) : undefined;
    return [me ? { ...st, repost: { by: [me], you: true } } : st];
  });
}

export async function fetchStack(sb: SupabaseClient, viewerId: string | null, id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data } = await sb.from("stacks").select(STACK_WITH_COMMENTS).eq("id", id).eq("status", "published").maybeSingle();
  if (!data) return null;
  const [s] = await withViewerState(sb, viewerId, [data as unknown as StackRow]);
  return s;
}

/** How a Stack comes with its comments: every thread (the Stack page), or only how many the viewer may see (the
 *  signed-out link page and the page's metadata; the link page reads the threads when they're opened). */
export type CommentLoad = "threads" | "count";

/** A published Stack by its readable address: its author's id and its slug. */
export async function fetchStackBySlug(sb: SupabaseClient, viewerId: string | null, authorId: string, slug: string, comments: CommentLoad = "threads") {
  if (!/^[a-z0-9-]{1,80}$/.test(slug)) return null;
  const { data } = await sb.from("stacks").select(comments === "count" ? STACK_WITH_COMMENT_COUNT : STACK_WITH_COMMENTS).eq("author_id", authorId).eq("slug", slug).eq("status", "published").maybeSingle();
  if (!data) return null;
  const row = data as unknown as StackRow;
  const [s] = await withViewerState(sb, viewerId, comments === "count" ? withCommentCount([row]) : [row]);
  return s;
}

/**
 * A published Stack by its readable address, /{username}/{slug}, in one request: the author is matched by username in
 * the same query (fetchStackBySlug needs the profile first, then the Stack). Same rows and filters, so the same
 * privacy: a Stack whose author's profile can't be read isn't returned. If that query fails it falls back to the two
 * reads.
 */
export async function fetchStackByHandle(sb: SupabaseClient, viewerId: string | null, handle: string, slug: string, comments: CommentLoad = "threads") {
  if (!/^[a-z0-9-]{1,80}$/.test(slug)) return null;
  const { data, error } = await sb
    .from("stacks")
    .select(`*,author:profiles!author_id!inner(id,handle,name,photo,allow_remix),${comments === "count" ? "comment_count:comments(count)" : COMMENTS}`)
    .eq("author.handle", handle.toLowerCase())
    .eq("slug", slug)
    .eq("status", "published")
    .maybeSingle();
  if (error) {
    const profile = await fetchProfileByHandle(sb, handle);
    return profile ? fetchStackBySlug(sb, viewerId, profile.id, slug, comments) : null;
  }
  if (!data) return null;
  const row = data as unknown as StackRow;
  const [s] = await withViewerState(sb, viewerId, comments === "count" ? withCommentCount([row]) : [row]);
  return s;
}

/** The current username for one someone used to have (their old links forward), or null. */
export async function fetchCurrentHandle(sb: SupabaseClient, handle: string) {
  const { data } = await sb.rpc("current_handle", { p_handle: handle.toLowerCase() });
  return typeof data === "string" && data ? data : null;
}

export async function fetchFollowing(sb: SupabaseClient, viewerId: string | null) {
  if (!viewerId) return [] as string[];
  const { data } = await sb.from("follows").select("followee_id").eq("follower_id", viewerId);
  return (data ?? []).map((r) => r.followee_id as string);
}

export async function fetchProfileByHandle(sb: SupabaseClient, handle: string) {
  return fetchProfile(sb, "handle", handle.toLowerCase());
}

export async function fetchFollowCounts(sb: SupabaseClient, userId: string) {
  const [followers, following] = await Promise.all([
    sb.from("follows").select("*", { count: "exact", head: true }).eq("followee_id", userId),
    sb.from("follows").select("*", { count: "exact", head: true }).eq("follower_id", userId),
  ]);
  return { followers: followers.count ?? 0, following: following.count ?? 0 };
}

export type FollowPerson = { id: string; handle: string; name: string; bio: string; photo?: string | null };

/** Who follows `userId` ("followers") or whom they follow ("following"), newest first. */
export async function fetchFollowList(sb: SupabaseClient, userId: string, kind: "followers" | "following") {
  const [match, person] =
    kind === "followers" ? ["followee_id", "profiles!follows_follower_id_fkey"] : ["follower_id", "profiles!follows_followee_id_fkey"];
  const { data } = await sb
    .from("follows")
    .select(`created_at, person:${person}(id,handle,name,bio,photo)`)
    .eq(match, userId)
    .order("created_at", { ascending: false })
    .limit(500);
  return ((data ?? []) as unknown as { person: FollowPerson | null }[]).map((r) => r.person).filter((x): x is FollowPerson => !!x);
}

/**
 * An author's published stacks in profile order (P5a): their pins first, in the order they set, then the rest newest
 * first by the date each was first published (an edit doesn't move it), then by id. All of them for the author, public
 * ones for everyone else. Only the profile uses this order; For you, Following and Explore keep their own.
 * `strict`: a failed read throws instead of coming back empty (your profile shows "Couldn't load", not "No stacks").
 */
export async function fetchAuthorStacks(sb: SupabaseClient, viewerId: string | null, authorId: string, strict = false) {
  return withViewerState(sb, viewerId, await authorStackRows(sb, viewerId, authorId, strict));
}

/** `strict` as in fetchAuthorStacks; `strictRows`: only a failed read of the Stacks themselves throws (pins stay lenient). */
async function authorStackRows(sb: SupabaseClient, viewerId: string | null, authorId: string, strict = false, strictRows = strict) {
  const own = viewerId === authorId;
  const run = (pub: boolean) => {
    const q = sb.from("stacks").select(STACK_SELECT).eq("author_id", authorId).eq("status", "published");
    return (pub ? q.eq("visibility", "public") : q).order("published_at", { ascending: false, nullsFirst: false }).order("id", { ascending: false });
  };
  const [{ data, error }, pins] = await Promise.all([own ? run(false) : publicOnly(run), fetchPins(sb, authorId, strict)]);
  if (error && strictRows) throw error;
  const rows = ((data ?? []) as unknown as StackRow[]).map((r) => (pins.has(r.id) ? { ...r, pin: pins.get(r.id) } : r));
  // Pins first, in their order; the rest keep the date order (Array sort is stable).
  return rows.sort((a, b) => (a.pin ?? 4) - (b.pin ?? 4));
}

/**
 * An author's pins: Stack id → place (1–3). Before the profile_pins migration (no table) there are none. Any other
 * failure: with `strict` (your own profile) it throws, so the list shows "Couldn't load", never a list without its
 * pins; otherwise (someone else's profile, other lists) it's logged and the list shows in date order without pins.
 */
async function fetchPins(sb: SupabaseClient, ownerId: string, strict = false) {
  const { data, error } = await sb.from("profile_pins").select("stack_id,position").eq("owner_id", ownerId);
  if (error) {
    if (error.code === "PGRST205" || error.code === "42P01") return new Map<string, number>();
    if (strict) throw error;
    console.error("profile pins couldn't be read", error.code, error.message);
    return new Map<string, number>();
  }
  return new Map(((data ?? []) as { stack_id: string; position: number }[]).map((p) => [p.stack_id, p.position]));
}

/** Someone else's profile (P9): their Public Stacks in profile order (pins first), with the viewer's likes and saves.
 *  A failed read throws (the profile shows "Couldn't load", not "No stacks yet"); pins that can't be read are left out. */
export async function fetchVisitorStacks(sb: SupabaseClient, viewerId: string | null, userId: string) {
  return withViewerState(sb, viewerId, await authorStackRows(sb, viewerId, userId, false, true));
}

async function repostRows(sb: SupabaseClient, userId: string, strict = false) {
  const { data, error } = await sb.from("reposts").select(`stack:stacks(${STACK_SELECT})`).eq("user_id", userId).order("created_at", { ascending: false });
  if (error && strict) throw error;
  return ((data ?? []) as unknown as { stack: StackRow | null }[]).flatMap((r) => (r.stack ? [r.stack] : []));
}

/** Your own reposts, newest first. `strict` as in fetchAuthorStacks. */
export async function fetchMyReposts(sb: SupabaseClient, viewerId: string, strict = false): Promise<Stack[]> {
  return withViewerState(sb, viewerId, await repostRows(sb, viewerId, strict));
}

/** Someone else's reposts, newest first (plain look, pack 22): reposts of published Stacks are public. A failed read
 *  throws. */
export async function fetchUserReposts(sb: SupabaseClient, viewerId: string | null, userId: string): Promise<Stack[]> {
  return withViewerState(sb, viewerId, await repostRows(sb, userId, true));
}

/** `strict` as in fetchAuthorStacks. */
export async function fetchSaved(sb: SupabaseClient, viewerId: string, strict = false) {
  const { data, error } = await sb
    .from("saves")
    .select(`created_at, stack:stacks(${STACK_SELECT})`)
    .eq("user_id", viewerId)
    .order("created_at", { ascending: false });
  if (error && strict) throw error;
  const rows = (data ?? []).map((r) => (r as unknown as { stack: StackRow | null }).stack).filter((s): s is StackRow => !!s);
  return withViewerState(sb, viewerId, rows);
}

/** How many Stacks Explore's search, category and See all lists read per batch (Load more reads the next one). */
export const EXPLORE_PAGE = 20;

/** One batch of an Explore list, and whether it was the last. */
export type ExploreBatch = { stacks: Stack[]; done: boolean };

/** Where the next See all batch starts: the last Stack shown. */
export type RecentCursor = { published_at: string; id: string };

/**
 * One batch from search_stacks or category_stacks, in their order, starting at `offset`. One more row than a batch is
 * asked for, so the last batch is known without an empty extra one. Before the explore_paging migration (the functions
 * take no p_offset/p_limit) it reads the first 50 in one go, with no Load more, as before.
 */
async function exploreRpc(sb: SupabaseClient, viewerId: string | null, fn: string, args: Record<string, string>, offset: number): Promise<ExploreBatch> {
  // Results are feed cards with how many comments the viewer can see; a card reads them on its first 💬.
  let { data, error } = await sb.rpc(fn, { ...args, p_offset: offset, p_limit: EXPLORE_PAGE + 1 }).select(STACK_WITH_COMMENT_COUNT);
  let paged = true;
  if (error?.code === "PGRST202" || error?.code === "42883") {
    if (offset > 0) return { stacks: [], done: true };
    ({ data, error } = await sb.rpc(fn, args).select(STACK_WITH_COMMENT_COUNT));
    paged = false;
  }
  if (error) throw error;
  const rows = (data ?? []) as unknown as StackRow[];
  const done = !paged || rows.length <= EXPLORE_PAGE;
  const stacks = await withViewerState(sb, viewerId, withCommentCount(paged ? rows.slice(0, EXPLORE_PAGE) : rows));
  return { stacks, done };
}

/** A batch of Explore search results, best match first. */
export function searchStacks(sb: SupabaseClient, viewerId: string | null, q: string, offset = 0) {
  return exploreRpc(sb, viewerId, "search_stacks", { q }, offset);
}

/** A batch of the Stacks in one of the categories (Explore, when a category is tapped), most liked first. */
export function fetchCategoryStacks(sb: SupabaseClient, viewerId: string | null, category: string, offset = 0) {
  return exploreRpc(sb, viewerId, "category_stacks", { cat: category }, offset);
}

/**
 * A batch of Explore's See all list (Recently added): Public Stacks, newest first, then by id so Stacks published at
 * the same moment keep one order. `after`: the last Stack already shown (null for the first batch); the next batch
 * starts strictly after it, so new Stacks published meanwhile can't repeat or push others out of it.
 */
export async function fetchRecentStacks(sb: SupabaseClient, viewerId: string | null, after: RecentCursor | null): Promise<ExploreBatch> {
  const res = await publicOnly((pub) => {
    let q = sb.from("stacks").select(STACK_SELECT).eq("status", "published").not("published_at", "is", null);
    if (pub) q = q.eq("visibility", "public");
    if (after) {
      const at = `"${after.published_at}"`;
      q = q.or(`published_at.lt.${at},and(published_at.eq.${at},id.lt.${after.id})`);
    }
    return q.order("published_at", { ascending: false }).order("id", { ascending: false }).limit(EXPLORE_PAGE + 1);
  });
  if (res.error) throw res.error;
  const rows = (res.data ?? []) as unknown as StackRow[];
  return { stacks: await withViewerState(sb, viewerId, rows.slice(0, EXPLORE_PAGE)), done: rows.length <= EXPLORE_PAGE };
}

/** Stacks by id, with the viewer's flags and only the number of comments they can see (Task 9b's next Stacks). */
export async function fetchStacksByIds(sb: SupabaseClient, viewerId: string | null, ids: string[]): Promise<Stack[]> {
  if (!ids.length) return [];
  const { data, error } = await sb.from("stacks").select(STACK_WITH_COMMENT_COUNT).in("id", ids).eq("status", "published");
  if (error) throw error;
  return withViewerState(sb, viewerId, withCommentCount((data ?? []) as unknown as StackRow[]));
}
