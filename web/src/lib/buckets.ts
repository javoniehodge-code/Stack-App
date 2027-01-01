// Buckets (party-mode-build-plan.md › Phase 4; the database is 20261213000000_buckets.sql). Every change goes through
// the database functions; nothing here writes a table directly.
import type { SupabaseClient } from "@supabase/supabase-js";
import { THEME_COLORS } from "./format";

/** Public: on its owner's profile. Private: not on it. Either way anyone with its link can open it (profile tabs pack). */
export type BucketVisibility = "public" | "private";

/** A tile: one of a person's buckets with its counts (bucket_tiles). Unsorted has no id. */
export type BucketTile = {
  id: string | null;
  name: string;
  emoji: string;
  color: string | null;
  visibility: BucketVisibility;
  slug: string;
  created_at: string | null;
  left_count: number;
  done_count: number;
  unsorted: boolean;
};

/** ok: its Stack is there and has the pick; removed: the pick isn't in it any more; unavailable: deleted or not open to you. */
export type BucketItemState = "ok" | "removed" | "unavailable";

/** An item on a bucket's page. Someone else's item from a Stack they can't open comes with its heading only. */
export type BucketItem = {
  id: string;
  pick_id?: string | null;
  /** pick: saved from a Stack; note: typed in the bucket (bucket tools § 4; no Stack). */
  kind?: "pick" | "note";
  done_at: string | null;
  position: number;
  state: BucketItemState;
  heading: string;
  note?: string | null;
  tags?: string[];
  link?: string | null;
  stack_title?: string | null;
  author?: string | null;
  stack_id?: string | null;
  stack_path?: string | null;
};

export type BucketPage = {
  bucket: { id: string | null; name: string; emoji: string; color: string | null; visibility: BucketVisibility; slug: string; unsorted: boolean; created_at?: string; show_sources?: boolean };
  owner: { id: string; handle: string; name: string; photo?: string | null };
  mine: boolean;
  items: BucketItem[];
};

/** The emoji a bucket can have, in the sheet's order (handoff § 6). */
/** Unsorted's tile: the folder on cream. */
export const UNSORTED_EMOJI = "🗂️";
export const UNSORTED_COLOR = "oklch(93% 0.03 95)";
export const MAX_BUCKET_NAME = 40;

/** Who can see a list (profile tabs pack, Dec 31): Public or Private, both open for anyone with the link. Every list
 * starts private. `info` leads the line under the list's name on its page; `foot` is the note at the bottom. */
export const BUCKET_VISIBILITY: Record<BucketVisibility, { label: string; hint: string; info: string; foot: string; toast: string }> = {
  public: { label: "Public", hint: "On your profile. Anyone with the link can open it.", info: "🌐 On your profile · ", foot: "On your profile. Anyone with the link can open it.", toast: "Now public · on your profile" },
  private: { label: "Private", hint: "Not on your profile. Anyone with the link can open it.", info: "🔗 Anyone with the link · ", foot: "Not on your profile. Anyone with the link can open it.", toast: "Now private · not on your profile" },
};

/** A bucket's address: /{handle}/lists/{slug} (Unsorted: /{handle}/lists/unsorted, the owner's only). Old /buckets/ links redirect (next.config). */
export const bucketPath = (handle: string, slug: string) => `/${handle.toLowerCase()}/lists/${slug}`;
export const tileColor = (b: { color: string | null; unsorted?: boolean }) => b.color ?? UNSORTED_COLOR;

/** A list's counts in the plain look (pack 15): "4 left · 3 done", "2 left" with none done, "All 5 done", "Empty". */
export function tileCounts(left: number, done: number) {
  const total = left + done;
  return total === 0 ? "Empty" : left === 0 ? `All ${total} done` : done === 0 ? `${left} left` : `${left} left · ${done} done`;
}
/** The share done on a list's tile: "43%", or "✓" once everything is done. */
export function tileShare(left: number, done: number) {
  const total = left + done;
  return total > 0 && left === 0 ? "✓" : `${Math.round((total ? done / total : 0) * 100)}%`;
}

/** A new bucket's colour: the next one after the newest bucket's, in turn. */
export function nextBucketColor(tiles: BucketTile[]) {
  const newest = tiles.find((b) => !b.unsorted);
  const i = newest ? THEME_COLORS.indexOf(newest.color ?? "") : -1;
  return THEME_COLORS[(i + 1) % THEME_COLORS.length];
}

/** Someone's tiles: the owner gets all theirs (and Unsorted when it has items); anyone else, the Public ones. */
export async function fetchBucketTiles(sb: SupabaseClient, ownerId: string, strict = false) {
  const { data, error } = await sb.rpc("bucket_tiles", { p_owner: ownerId });
  if (error && strict) throw error;
  return (data ?? []) as BucketTile[];
}

/** A bucket's page, or null when there's no such bucket or the viewer may not see it. */
export async function fetchBucketPage(sb: SupabaseClient, handle: string, slug: string) {
  const { data, error } = await sb.rpc("bucket_page", { p_handle: handle, p_slug: slug });
  if (error) throw error;
  const page = (data ?? null) as BucketPage | null;
  if (!page) return null;
  // bucket_page doesn't carry the owner's photo (9c); a missing one shows initials.
  const { data: who } = await sb.from("profiles").select("photo").eq("id", page.owner.id).maybeSingle();
  return { ...page, owner: { ...page.owner, photo: (who as { photo?: string | null } | null)?.photo ?? null } };
}

/** Items in their order: to do first, then done, each by place. */
export const sortItems = (items: BucketItem[]) => [...items].sort((a, b) => Number(!!a.done_at) - Number(!!b.done_at) || a.position - b.position);
