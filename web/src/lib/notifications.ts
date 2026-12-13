import type { SupabaseClient } from "@supabase/supabase-js";
import { profilePath } from "./links";

/** "stack_mention": someone mentioned you in a Stack they published (20261220000000_stack_mentions). */
export type NotificationType = "comment" | "reply" | "mention" | "stack_mention" | "like" | "save" | "fork" | "follow" | "repost";

/** Filter chips; "comment" also covers replies and mentions (in comments and in Stacks). */
export type NotificationFilter = "comment" | "like" | "save" | "repost";

export type Notification = {
  id: string;
  type: NotificationType;
  created_at: string;
  read_at: string | null;
  stack_id: string | null;
  comment_id: string | null;
  fork_id: string | null;
  metadata: { stack_title?: string; note?: string };
  /** Null when the person, stack, comment or fork has since been deleted. */
  actor: { handle: string; name: string; photo?: string | null } | null;
  stack: { id: string; title: string } | null;
  fork: { id: string; title: string } | null;
  comment: { id: string; body: string } | null;
};

export type Cursor = { created_at: string; id: string };

export const NOTIFICATIONS_PAGE = 30;

const SELECT =
  "id,type,created_at,read_at,stack_id,comment_id,fork_id,metadata," +
  "actor:profiles!notifications_actor_id_fkey(handle,name,photo)," +
  "stack:stacks!notifications_stack_id_fkey(id,title)," +
  "fork:stacks!notifications_fork_id_fkey(id,title)," +
  "comment:comments!notifications_comment_id_fkey(id,body)";

/** Before the notifications migration runs the table doesn't exist; treat that as "no notifications". */
const missingTable = (code?: string) => code === "42P01" || code === "PGRST205";

/** One page, newest first. `before` is the last row of the previous page. */
export async function fetchNotifications(sb: SupabaseClient, opts: { type: NotificationFilter | null; before: Cursor | null }) {
  // Forking has been removed from the app, so older fork notifications stay hidden.
  let q = sb.from("notifications").select(SELECT).neq("type", "fork");
  if (opts.type === "comment") q = q.in("type", ["comment", "reply", "mention", "stack_mention"]);
  else if (opts.type) q = q.eq("type", opts.type);
  if (opts.before) {
    const at = `"${opts.before.created_at}"`;
    q = q.or(`created_at.lt.${at},and(created_at.eq.${at},id.lt.${opts.before.id})`);
  }
  const { data, error } = await q.order("created_at", { ascending: false }).order("id", { ascending: false }).limit(NOTIFICATIONS_PAGE);
  if (error) {
    if (missingTable(error.code)) return [];
    throw error;
  }
  return (data ?? []) as unknown as Notification[];
}

export async function fetchUnreadCount(sb: SupabaseClient) {
  const { count, error } = await sb.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null).neq("type", "fork");
  return error ? 0 : (count ?? 0);
}

/**
 * The bottom bar's Inbox badge: unread notifications that arrived since Inbox was last opened (agreed Nov 29).
 * Before the inbox_seen migration, every unread one.
 */
export async function fetchBadgeCount(sb: SupabaseClient) {
  const { data, error } = await sb.rpc("inbox_badge_count");
  if (!error) return (data as number | null) ?? 0;
  return error.code === "PGRST202" || error.code === "42883" ? fetchUnreadCount(sb) : 0;
}

/** Opening Inbox: the badge clears. The notifications themselves stay unread until tapped or Mark all read. */
export async function markInboxSeen(sb: SupabaseClient) {
  await sb.rpc("mark_inbox_seen");
  notifyChanged();
}

/** Marks the given notifications read, or every unread one when `ids` is omitted. */
export async function markNotificationsRead(sb: SupabaseClient, ids?: string[]) {
  let q = sb.from("notifications").update({ read_at: new Date().toISOString() }).is("read_at", null);
  if (ids) q = q.in("id", ids);
  const { error } = await q;
  notifyChanged();
  return !error;
}

// The tab badge listens for this so it refreshes after reads elsewhere in the app.
const EVENT = "stack:notifications-changed";
export const notifyChanged = () => typeof window !== "undefined" && window.dispatchEvent(new Event(EVENT));
export const onNotificationsChanged = (fn: () => void) => {
  window.addEventListener(EVENT, fn);
  return () => window.removeEventListener(EVENT, fn);
};

/** Where tapping a notification goes, or null when that content is gone. */
export function notificationHref(n: Notification) {
  if (n.type === "follow") return n.actor ? profilePath(n.actor.handle) : null;
  if (n.type === "fork") return n.fork ? `/s/${n.fork.id}` : null;
  if (!n.stack) return null;
  if (n.type === "comment" || n.type === "reply" || n.type === "mention") return `/s/${n.stack.id}#comment-${n.comment?.id ?? "deleted"}`;
  return `/s/${n.stack.id}`;
}
