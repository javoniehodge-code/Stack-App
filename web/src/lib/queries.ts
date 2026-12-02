import type { SupabaseClient } from "@supabase/supabase-js";
import type { Author, FeedItem, MyRepost, Profile, Stack, StackRow } from "./types";

// Shared by server pages and client components; pass whichever client applies.

// `*` so newer columns (e.g. description) come through once their migration
// runs, without breaking reads before it does.
const STACK_COLUMNS = "*,author:profiles!author_id(id,handle,name)";
// `*` picks up parent_id once the comment_replies migration has run.
const COMMENTS = "comments(*,author:profiles!author_id(handle))";
export const STACK_SELECT = STACK_COLUMNS;
export const STACK_WITH_COMMENTS = `${STACK_COLUMNS},${COMMENTS}`;

export const PROFILE_SELECT = "id,handle,name,bio,socials,pinned_stack_id,pin_note,featured_link_label,featured_link_url";
const PROFILE_BASICS = "id,handle,name,bio";
const PROFILE_DEFAULTS = { socials: {}, pinned_stack_id: null, pin_note: "", featured_link_label: null, featured_link_url: null };

/**
 * One profile by id or handle. Falls back to fewer columns when the
 * edit_published_stacks or profile_featured migration hasn't been applied yet,
 * so sign-in keeps working.
 */
export async function fetchProfile(sb: SupabaseClient, column: "id" | "handle", value: string) {
  const withLinks = await sb.from("profiles").select(`${PROFILE_SELECT},show_follow_counts,allow_remix,links`).eq(column, value).maybeSingle();
  if (!withLinks.error) return withLinks.data as Profile | null;
  // Before the profile_links migration.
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
    // "*" so this still works before the reposts migration adds the note column.
    sb.from("reposts").select("*").eq("user_id", viewerId).in("stack_id", ids),
  ]);
  const liked = new Set((likes.data ?? []).map((r) => r.stack_id as string));
  const saved = new Set((saves.data ?? []).map((r) => r.stack_id as string));
  const reposted = new Map((reposts.data ?? []).map((r) => [r.stack_id as string, (r.note as string | undefined) ?? ""]));
  return rows.map((r) => ({ ...r, liked: liked.has(r.id), saved: saved.has(r.id), reposted: reposted.has(r.id), repost_note: reposted.get(r.id) ?? "" }));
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
      return q.order(order, { ascending: false }).range(from, from + PAGE_SIZE - 1);
    });
  // Newest first by when each stack entered the feed: feed_at is its publish time, or the time it was shared as an
  // update before that feature was retired (kept, so older Stacks don't re-sort). Edits never move it.
  // Before the edit_published_stacks migration there is no feed_at column.
  let { data, error } = await run("feed_at");
  if (error?.code === "42703") ({ data, error } = await run("published_at"));
  if (error) throw error;
  return withViewerState(sb, viewerId, (data ?? []) as unknown as StackRow[]);
}

type FeedRow = { stack_id: string; activity_at: string; reposter_id: string | null; note: string };

/**
 * Stacks and reposts from people the viewer follows, one entry per stack at its
 * latest activity. Null before the reposts migration adds following_feed.
 */
async function fetchFollowingFeed(sb: SupabaseClient, viewerId: string, page: number): Promise<FeedItem[] | null> {
  const { data, error } = await sb.rpc("following_feed", { p_offset: page * PAGE_SIZE, p_limit: PAGE_SIZE });
  if (error) {
    if (error.code === "PGRST202" || error.code === "42883") return null;
    throw error;
  }
  const rows = (data ?? []) as FeedRow[];
  if (rows.length === 0) return [];
  const reposterIds = [...new Set(rows.flatMap((r) => (r.reposter_id ? [r.reposter_id] : [])))];
  const [stacks, people] = await Promise.all([
    sb.from("stacks").select(STACK_WITH_COMMENTS).in("id", rows.map((r) => r.stack_id)).eq("status", "published"),
    reposterIds.length ? sb.from("profiles").select("id,handle,name").in("id", reposterIds) : Promise.resolve({ data: [] as Author[], error: null }),
  ]);
  if (stacks.error) throw stacks.error;
  const withState = await withViewerState(sb, viewerId, (stacks.data ?? []) as unknown as StackRow[]);
  const byId = new Map(withState.map((s) => [s.id, s]));
  const who = new Map(((people.data ?? []) as Author[]).map((p) => [p.id, p]));
  return rows.flatMap((r) => {
    const st = byId.get(r.stack_id);
    if (!st) return [];
    const by = r.reposter_id ? who.get(r.reposter_id) : undefined;
    return [by ? { ...st, repost: { by, note: r.note ?? "" } } : st];
  });
}

export async function fetchStack(sb: SupabaseClient, viewerId: string | null, id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data } = await sb.from("stacks").select(STACK_WITH_COMMENTS).eq("id", id).eq("status", "published").maybeSingle();
  if (!data) return null;
  const [s] = await withViewerState(sb, viewerId, [data as unknown as StackRow]);
  return withRemixSetting(sb, s);
}

/** The author's "Allow others to remix your stacks" (P1b), for the Stack page's Remix. Read here only, and quietly
 *  allowed when it can't be read (say, before the allow_remix migration), so no other screen depends on it. */
async function withRemixSetting<T extends { author: { id: string; allow_remix?: boolean } }>(sb: SupabaseClient, s: T): Promise<T> {
  const { data, error } = await sb.from("profiles").select("allow_remix").eq("id", s.author.id).maybeSingle();
  return !error && data?.allow_remix === false ? { ...s, author: { ...s.author, allow_remix: false } } : s;
}

/** A published Stack by its readable address: its author's id and its slug. */
export async function fetchStackBySlug(sb: SupabaseClient, viewerId: string | null, authorId: string, slug: string) {
  if (!/^[a-z0-9-]{1,80}$/.test(slug)) return null;
  const { data } = await sb.from("stacks").select(STACK_WITH_COMMENTS).eq("author_id", authorId).eq("slug", slug).eq("status", "published").maybeSingle();
  if (!data) return null;
  const [s] = await withViewerState(sb, viewerId, [data as unknown as StackRow]);
  return withRemixSetting(sb, s);
}

/**
 * A published Stack by its readable address, /{username}/{slug}, in one request: the author is matched by username in
 * the same query, which also brings their remix setting (fetchStackBySlug needs the profile first, then the Stack,
 * then the setting). Same rows and filters, so the same privacy: a Stack whose author's profile can't be read isn't
 * returned. Before the allow_remix migration it falls back to the older three-step reads.
 */
export async function fetchStackByHandle(sb: SupabaseClient, viewerId: string | null, handle: string, slug: string) {
  if (!/^[a-z0-9-]{1,80}$/.test(slug)) return null;
  const { data, error } = await sb
    .from("stacks")
    .select(`*,author:profiles!author_id!inner(id,handle,name,allow_remix),${COMMENTS}`)
    .eq("author.handle", handle.toLowerCase())
    .eq("slug", slug)
    .eq("status", "published")
    .maybeSingle();
  if (error) {
    const profile = await fetchProfileByHandle(sb, handle);
    return profile ? fetchStackBySlug(sb, viewerId, profile.id, slug) : null;
  }
  if (!data) return null;
  const [s] = await withViewerState(sb, viewerId, [data as unknown as StackRow]);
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

export type FollowPerson = { id: string; handle: string; name: string; bio: string };

/** Who follows `userId` ("followers") or whom they follow ("following"), newest first. */
export async function fetchFollowList(sb: SupabaseClient, userId: string, kind: "followers" | "following") {
  const [match, person] =
    kind === "followers" ? ["followee_id", "profiles!follows_follower_id_fkey"] : ["follower_id", "profiles!follows_followee_id_fkey"];
  const { data } = await sb
    .from("follows")
    .select(`created_at, person:${person}(id,handle,name,bio)`)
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

async function authorStackRows(sb: SupabaseClient, viewerId: string | null, authorId: string, strict = false) {
  const own = viewerId === authorId;
  const run = (pub: boolean) => {
    const q = sb.from("stacks").select(STACK_SELECT).eq("author_id", authorId).eq("status", "published");
    return (pub ? q.eq("visibility", "public") : q).order("published_at", { ascending: false, nullsFirst: false }).order("id", { ascending: false });
  };
  const [{ data, error }, pins] = await Promise.all([own ? run(false) : publicOnly(run), fetchPins(sb, authorId, strict)]);
  if (error && strict) throw error;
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

/**
 * Someone's profile lists (their Stacks and reposts), with the viewer's likes, saves and reposts read once for both
 * (reading them per list took six requests instead of three).
 */
export async function fetchProfileLists(sb: SupabaseClient, viewerId: string | null, userId: string) {
  const [stackRows, reposted] = await Promise.all([authorStackRows(sb, viewerId, userId), repostRows(sb, userId)]);
  const all = await withViewerState(sb, viewerId, [...stackRows, ...reposted.map((r) => r.stack)]);
  return { stacks: all.slice(0, stackRows.length), reposts: all.slice(stackRows.length) };
}

async function repostRows(sb: SupabaseClient, userId: string, strict = false) {
  // "*" so this still works before the reposts migration adds the note column.
  const { data, error } = await sb.from("reposts").select(`*, stack:stacks(${STACK_SELECT})`).eq("user_id", userId).order("created_at", { ascending: false });
  if (error && strict) throw error;
  return ((data ?? []) as unknown as { note?: string; stack: StackRow | null }[]).filter((r): r is { note?: string; stack: StackRow } => !!r.stack);
}

/** Your own reposts, newest first, with the notes you added. `strict` as in fetchAuthorStacks. */
export async function fetchMyReposts(sb: SupabaseClient, viewerId: string, strict = false): Promise<MyRepost[]> {
  const rows = await repostRows(sb, viewerId, strict);
  const stacks = await withViewerState(sb, viewerId, rows.map((r) => r.stack));
  return stacks.map((stack, i) => ({ stack, note: rows[i].note ?? "" }));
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

export async function searchStacks(sb: SupabaseClient, viewerId: string | null, q: string) {
  // With their comments, like the feed: results are feed cards, whose discussion opens inline.
  const { data, error } = await sb.rpc("search_stacks", { q }).select(STACK_WITH_COMMENTS);
  if (error) throw error;
  return withViewerState(sb, viewerId, (data ?? []) as unknown as StackRow[]);
}

/** The Stacks in one of the 12 categories (Explore, when a category is tapped), with comments like the feed. */
export async function fetchCategoryStacks(sb: SupabaseClient, viewerId: string | null, category: string) {
  const { data, error } = await sb.rpc("category_stacks", { cat: category }).select(STACK_WITH_COMMENTS);
  if (error) throw error;
  return withViewerState(sb, viewerId, (data ?? []) as unknown as StackRow[]);
}
