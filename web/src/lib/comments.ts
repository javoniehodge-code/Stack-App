import type { SupabaseClient } from "@supabase/supabase-js";
import type { Comment } from "./types";

/** An @handle not preceded by a letter/digit (so emails don't match). Mirrors the database trigger. */
export const MENTION_RE = /(^|[^a-zA-Z0-9._])@([a-zA-Z0-9._]{2,30})/g;

/** A row of a thread: a comment (a reply or not), or the "Comment deleted" line over the replies of a deleted one. */
export type ThreadRow = { comment: Comment; isReply: boolean; deleted?: undefined } | { deleted: string; comment?: undefined; isReply?: undefined };

/**
 * Top-level comments in order, each followed by its replies. Replies to a deleted comment (12c-1, owner Dec 8) stay
 * together under a "Comment deleted" line where their first reply comes; older ones whose parent link was cleared are
 * plain comments.
 */
export function thread(comments: Comment[]): ThreadRow[] {
  const ids = new Set(comments.map((c) => c.id));
  const replies = new Map<string, Comment[]>();
  for (const c of comments) if (c.parent_id) replies.set(c.parent_id, [...(replies.get(c.parent_id) ?? []), c]);
  const under = (id: string) => (replies.get(id) ?? []).map((r) => ({ comment: r, isReply: true }));
  const out: ThreadRow[] = [];
  const shown = new Set<string>();
  for (const c of comments) {
    if (!c.parent_id) out.push({ comment: c, isReply: false }, ...under(c.id));
    else if (!ids.has(c.parent_id) && !shown.has(c.parent_id)) {
      shown.add(c.parent_id);
      out.push({ deleted: c.parent_id }, ...under(c.parent_id));
    }
  }
  return out;
}

/** The top-level comment a reply to `c` should attach to (threads are one level deep). */
export const threadRoot = (c: Comment) => c.parent_id ?? c.id;

/** Rows asked for per request; the API may return fewer (its row limit), and the next request continues from there. */
const COMMENT_PAGE = 500;

/**
 * A Stack's comments, oldest first, as the viewer may see them (a card's sheet, on first open), read page by page so
 * a thread longer than the API's row limit comes complete; `total` is the exact count the viewer may see. Null if they
 * couldn't be read.
 */
export async function fetchComments(sb: SupabaseClient, stackId: string) {
  const comments: Comment[] = [];
  let total: number | null = null;
  for (;;) {
    const from = comments.length;
    const { data, error, count } = await sb
      .from("comments")
      .select("*,author:profiles!author_id(handle,name,photo)", from === 0 ? { count: "exact" } : undefined)
      .eq("stack_id", stackId)
      .order("created_at")
      .order("id")
      .range(from, from + COMMENT_PAGE - 1);
    if (error) return null;
    if (typeof count === "number") total = count;
    const rows = (data ?? []) as Comment[];
    comments.push(...rows);
    if (rows.length === 0 || (total !== null ? comments.length >= total : rows.length < COMMENT_PAGE)) break;
  }
  return { comments, total: Math.max(total ?? 0, comments.length) };
}

/**
 * Inserts a comment (optionally a reply) and returns it. Before the
 * comment_replies migration runs there is no parent_id column, so the reply is
 * posted as a plain comment instead.
 */
export async function postComment(sb: SupabaseClient, stackId: string, body: string, parentId: string | null) {
  const insert = (row: Record<string, unknown>) => sb.from("comments").insert(row).select("*").single();
  let res = await insert(parentId ? { stack_id: stackId, body, parent_id: parentId } : { stack_id: stackId, body });
  if (res.error?.code === "PGRST204" && parentId) res = await insert({ stack_id: stackId, body });
  if (res.error || !res.data) return null;
  return res.data as Omit<Comment, "author">;
}

/**
 * Deletes a comment (yours, or any on your Stack); it can be put back for a moment. "gone": someone else deleted it
 * first (the other person in the pair, in another session), so there's nothing of yours to undo. "failed": it wasn't.
 */
export async function deleteComment(sb: SupabaseClient, id: string): Promise<"deleted" | "gone" | "failed"> {
  const { data, error } = await sb.rpc("delete_comment", { p_id: id });
  if (error) return "failed";
  return data === true ? "deleted" : "gone";
}

/** Undo: puts a comment you just deleted back as it was. False if it's too late or couldn't be. */
export async function restoreComment(sb: SupabaseClient, id: string) {
  const { data, error } = await sb.rpc("restore_comment", { p_id: id });
  return !error && data === true;
}

/** After the Undo bar's time: the deleted comment can't be put back any more. */
export async function forgetDeletedComment(sb: SupabaseClient, id: string) {
  await sb.rpc("forget_deleted_comment", { p_id: id });
}

/** Comments and replies are up to 150 characters (owner, Dec 8); "N left" shows from 120. */
export const MAX_COMMENT = 150;
export const COMMENT_COUNT_FROM = 120;
