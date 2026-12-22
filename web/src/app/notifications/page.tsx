import type { Metadata } from "next";
import { fetchCommentBodies, fetchNotifications, fetchUnreadCount, hasComment } from "@/lib/notifications";
import { fetchFollowing } from "@/lib/queries";
import { createClient, getViewerId } from "@/lib/supabase/server";
import NotificationsScreen, { type InboxStart } from "./NotificationsScreen";

export const metadata: Metadata = { title: "Inbox" };

// The first page is read here, with what its rows need, so Inbox shows complete in one step (Dec 22): the tab bar
// loads this page in the background, and before, the list was only asked for once the page had opened. A read that
// fails leaves it to the screen, which asks again and says "Couldn't load" if that fails too.
export default async function NotificationsPage() {
  const sb = await createClient();
  const viewerId = await getViewerId(sb);
  if (!viewerId) return <NotificationsScreen start={null} />;
  const [items, unread, following] = await Promise.all([
    fetchNotifications(sb, { before: null }).catch(() => null),
    fetchUnreadCount(sb),
    fetchFollowing(sb, viewerId),
  ]);
  if (!items) return <NotificationsScreen start={null} />;
  const commentIds = items.filter((n) => hasComment(n.type) && n.comment).map((n) => n.comment!.id);
  const parents = items.filter((n) => n.type === "reply" && n.comment?.parent_id).map((n) => n.comment!.parent_id!);
  const [likes, bodies] = await Promise.all([
    commentIds.length ? sb.from("comment_likes").select("comment_id").eq("user_id", viewerId).in("comment_id", commentIds) : Promise.resolve({ data: [], error: null }),
    fetchCommentBodies(sb, parents),
  ]);
  const start: InboxStart = {
    viewerId,
    items,
    unread,
    following,
    liked: likes.error ? [] : (likes.data ?? []).map((r) => r.comment_id as string),
    answered: [...bodies],
    answeredRead: parents,
  };
  return <NotificationsScreen start={start} />;
}
