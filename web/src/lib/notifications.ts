import type { SupabaseClient } from "@supabase/supabase-js";
import { profilePath } from "./links";

/** "stack_mention": someone mentioned you in a Stack they published (20261220000000_stack_mentions, PR #164). */
export type NotificationType =
  | "comment"
  | "reply"
  | "mention"
  | "stack_mention"
  | "like"
  | "save"
  | "fork"
  | "follow"
  | "repost"
  /** Someone liked your comment (20261221000000_inbox_remix_comment_likes). */
  | "comment_like"
  /** Someone saved items from your Stack to their lists: one per person and Stack, metadata.count items
   *  (20270116000000_item_save_notifications). The list is private, so it's never named. */
  | "item_save";

/** A type filter (no chips since the Dec 14 inbox; kept for later). "comment" also covers replies and mentions. */
export type NotificationFilter = "comment" | "like" | "save" | "repost";

export type Notification = {
  id: string;
  type: NotificationType;
  created_at: string;
  read_at: string | null;
  stack_id: string | null;
  comment_id: string | null;
  fork_id: string | null;
  metadata: { stack_title?: string; count?: number };
  /** Null when the person, stack, comment or fork has since been deleted. */
  actor: { id: string; handle: string; name: string; photo?: string | null } | null;
  stack: { id: string; title: string; theme_color?: string | null; theme_emoji?: string | null } | null;
  fork: { id: string; title: string } | null;
  /** parent_id: set on a reply (the comment it answers). Missing before the comment_replies migration. */
  comment: { id: string; body: string; parent_id?: string | null } | null;
};

export type Cursor = { created_at: string; id: string };

export const NOTIFICATIONS_PAGE = 30;

/** Notices that carry a comment (its ♡ and, for a reply, the comment it answers). */
export const hasComment = (t: NotificationType) => t === "comment" || t === "reply" || t === "mention";

const SELECT =
  "id,type,created_at,read_at,stack_id,comment_id,fork_id,metadata," +
  "actor:profiles!notifications_actor_id_fkey(id,handle,name,photo)," +
  "stack:stacks!notifications_stack_id_fkey(id,title,theme_color,theme_emoji)," +
  "fork:stacks!notifications_fork_id_fkey(id,title)," +
  "comment:comments!notifications_comment_id_fkey(id,body,parent_id)";

/** Before the notifications migration runs the table doesn't exist; treat that as "no notifications". */
const missingTable = (code?: string) => code === "42P01" || code === "PGRST205";

/** One page, newest first. `before` is the last row of the previous page. */
export async function fetchNotifications(sb: SupabaseClient, opts: { type?: NotificationFilter | null; before: Cursor | null }) {
  // "fork" is a remix of your Stack (shown again since remixing went live, Dec 14).
  let q = sb.from("notifications").select(SELECT);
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
  const { count, error } = await sb.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null);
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

/** Where tapping a notification goes, or null when that content is gone. `reply`: a comment's Reply button, which opens
 *  the Stack at that comment with the reply box ready (#reply-<id>). */
export function notificationHref(n: Notification, reply = false) {
  if (n.type === "follow") return n.actor ? profilePath(n.actor.handle) : null;
  if (n.type === "fork") return n.fork ? `/s/${n.fork.id}` : null;
  if (!n.stack) return null;
  if (n.type === "comment" || n.type === "reply" || n.type === "mention" || n.type === "comment_like") return `/s/${n.stack.id}#${reply && n.comment ? "reply" : "comment"}-${n.comment?.id ?? "deleted"}`;
  return `/s/${n.stack.id}`;
}

// ---- The Dec 14 inbox: date sections and grouped rows ----

export const SECTIONS = ["Today", "Yesterday", "Last 7 days", "Last 30 days", "Older"] as const;
export type Section = (typeof SECTIONS)[number];

/** Which date heading a notification falls under, by calendar days in the viewer's local time. */
export function sectionOf(iso: string, now = new Date()): Section {
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((day(now) - day(new Date(iso))) / 86_400_000);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days <= 7) return "Last 7 days";
  if (days <= 30) return "Last 30 days";
  return "Older";
}

/** One row: a single notification, or likes, saves, item saves, reposts or remixes of one Stack in one section (newest first). */
export type InboxRow = { key: string; items: Notification[] };
export const GROUPED: NotificationType[] = ["like", "save", "repost", "fork", "comment_like", "item_save"];

/**
 * The list as date sections. The list is newest first, so a later page only adds to the last section (or starts the
 * next one). Likes, saves, reposts and remixes of the same Stack (likes of the same comment) in the same section become
 * one row; comments, replies, mentions and follows never group.
 */
export function inboxSections(items: Notification[], now = new Date()) {
  const out: { label: Section; rows: InboxRow[] }[] = [];
  let groups = new Map<string, InboxRow>();
  for (const n of items) {
    const label = sectionOf(n.created_at, now);
    if (out[out.length - 1]?.label !== label) {
      out.push({ label, rows: [] });
      groups = new Map();
    }
    const rows = out[out.length - 1].rows;
    // Comment likes group by comment, the rest by Stack.
    const target = n.type === "comment_like" ? n.comment_id : (n.stack?.id ?? n.stack_id);
    const key = GROUPED.includes(n.type) && target ? `${n.type}:${target}` : null;
    const existing = key ? groups.get(key) : undefined;
    if (existing) {
      existing.items.push(n);
      continue;
    }
    const row = { key: key ? `${key}:${n.id}` : n.id, items: [n] };
    if (key) groups.set(key, row);
    rows.push(row);
  }
  return out;
}

/** Removes notifications (swipe to remove). Before the migration that allows it, nothing is removed: false. */
export async function removeNotifications(sb: SupabaseClient, ids: string[]) {
  const { data, error } = await sb.from("notifications").delete().in("id", ids).select("id");
  notifyChanged();
  return !error && (data?.length ?? 0) > 0;
}

/** The comments that replies answer, by id (a deleted one is missing). */
export async function fetchCommentBodies(sb: SupabaseClient, ids: string[]) {
  const out = new Map<string, string>();
  if (!ids.length) return out;
  const { data } = await sb.from("comments").select("id,body").in("id", ids);
  for (const r of data ?? []) out.set(r.id as string, r.body as string);
  return out;
}
