"use client";

import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "./supabase/client";

/**
 * Liking a comment (comment_likes, Dec 14): from the inbox's ♡ and on the Stack's comments. Anyone who can see a
 * comment sees its likes. Before the migration nothing is liked and a like doesn't save.
 */

/** Of the given comments, the ones `viewerId` has liked. */
export async function fetchCommentLikes(sb: SupabaseClient, commentIds: string[], viewerId: string) {
  if (!commentIds.length) return new Set<string>();
  const { data, error } = await sb.from("comment_likes").select("comment_id").eq("user_id", viewerId).in("comment_id", commentIds);
  return new Set(error ? [] : (data ?? []).map((r) => r.comment_id as string));
}

/** Likes or unlikes a comment; false when it didn't save. */
export async function setCommentLike(sb: SupabaseClient, commentId: string, viewerId: string, on: boolean) {
  const { error } = on
    ? await sb.from("comment_likes").upsert({ comment_id: commentId }, { onConflict: "user_id,comment_id", ignoreDuplicates: true })
    : await sb.from("comment_likes").delete().eq("comment_id", commentId).eq("user_id", viewerId);
  return !error;
}

export type CommentLikeState = { liked: boolean; count: number };

/**
 * The likes on a Stack's comments, read once `ids` is known: how many each has and whether the viewer liked it.
 * `toggle` flips one optimistically and rolls back (returning false) when it doesn't save.
 */
export function useCommentLikes(ids: string[] | null, viewerId: string | null) {
  const [likes, setLikes] = useState<Map<string, CommentLikeState>>(new Map());
  const key = ids ? ids.join(",") : null;
  useEffect(() => {
    if (!key) return;
    let live = true;
    void createClient()
      .from("comment_likes")
      .select("comment_id,user_id")
      .in("comment_id", key.split(","))
      .then(({ data, error }) => {
        if (!live || error) return;
        const next = new Map<string, CommentLikeState>();
        for (const r of data ?? []) {
          const cur = next.get(r.comment_id) ?? { liked: false, count: 0 };
          next.set(r.comment_id, { liked: cur.liked || r.user_id === viewerId, count: cur.count + 1 });
        }
        setLikes(next);
      });
    return () => {
      live = false;
    };
  }, [key, viewerId]);

  async function toggle(commentId: string) {
    if (!viewerId) return false;
    const before = likes.get(commentId) ?? { liked: false, count: 0 };
    const on = !before.liked;
    const put = (v: CommentLikeState) => setLikes((m) => new Map(m).set(commentId, v));
    put({ liked: on, count: Math.max(0, before.count + (on ? 1 : -1)) });
    if (await setCommentLike(createClient(), commentId, viewerId, on)) return true;
    put(before);
    return false;
  }

  return { get: (id: string) => likes.get(id) ?? { liked: false, count: 0 }, toggle };
}
