"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth, useToast } from "@/components/AppProviders";
import shell from "@/components/AppShell.module.css";
import Avatar from "@/components/Avatar";
import { BarIcon, BAR_INK, BAR_PATHS, BAR_PINK } from "@/components/BarIcons";
import { RemixGlyph, RepostGlyph } from "@/components/Repost";
import { stackTheme, timeAgo } from "@/lib/format";
import {
  NOTIFICATIONS_PAGE,
  type InboxRow,
  type Notification,
  type NotificationType,
  fetchNotifications,
  fetchUnreadCount,
  inboxSections,
  markInboxSeen,
  markNotificationsRead,
  notificationHref,
} from "@/lib/notifications";
import { fetchCommentLikes, setCommentLike } from "@/lib/commentLikes";
import { fetchFollowing } from "@/lib/queries";
import { useIsFollowing } from "@/lib/store";
import { createClient } from "@/lib/supabase/client";
import { useStackActions } from "@/lib/useStackActions";
import p from "../profile/Profile.module.css";
import s from "./Notifications.module.css";

/**
 * Inbox (Dec 14 handoff): no filters, date sections (Today, Yesterday, Last 7 days, Last 30 days, Older), items on the
 * page with faint lines between them. Comments keep their quote, Stack tag, Reply and ♡; likes, saves, reposts and
 * remixes of one Stack in one section share a row; follows offer Follow back.
 */

const VERB: Record<NotificationType, string> = {
  like: "liked",
  comment: "commented",
  reply: "replied",
  mention: "mentioned you",
  stack_mention: "mentioned you in",
  fork: "remixed",
  save: "saved",
  follow: "started following you",
  repost: "reposted",
};
const hasComment = (t: NotificationType) => t === "comment" || t === "reply" || t === "mention";

type ListState = { items: Notification[]; done: boolean; loading: boolean; error: boolean };
const EMPTY: ListState = { items: [], done: false, loading: true, error: false };

/** The badge on an avatar: the feed's bar icons (10i), so the inbox matches the action bar. */
function TypeBadge({ type }: { type: NotificationType }) {
  let icon: React.ReactNode;
  if (type === "like") icon = <BarIcon kind="like" on size={11} />;
  else if (type === "save") icon = <BarIcon kind="save" on size={11} />;
  else if (type === "repost") icon = <RepostGlyph size={10} color={BAR_PINK} width={2.6} />;
  else if (type === "fork") icon = <RemixGlyph size={10} color={BAR_PINK} />;
  else if (type === "follow") return null;
  else if (type === "stack_mention")
    icon = (
      <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke={BAR_INK} strokeWidth="2.6" strokeLinecap="round" aria-hidden>
        <circle cx="12" cy="12" r="3.5" />
        <path d="M15.5 12v1.5a2.5 2.5 0 0 0 5 0V12a8.5 8.5 0 1 0-3.3 6.7" />
      </svg>
    );
  else icon = <BarIcon kind="comment" size={11} />;
  return (
    <span className={s.typeBadge} data-type={type}>
      {icon}
    </span>
  );
}

function Heart({ on }: { on: boolean }) {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d={BAR_PATHS.like} fill={on ? BAR_PINK : "#fff"} stroke={BAR_INK} strokeWidth="2.2" strokeLinejoin="round" />
    </svg>
  );
}

function Dot({ on }: { on: boolean }) {
  return on ? <span className={`${s.dot} ${s.dotOn}`} aria-label="Unread" role="img" /> : null;
}

export default function NotificationsScreen() {
  const { viewer, requireAuth } = useAuth();
  const router = useRouter();
  const toast = useToast();
  const [list, setList] = useState<ListState>(EMPTY);
  const [unread, setUnread] = useState(0);
  const [gone, setGone] = useState<Set<string>>(new Set());
  const [marking, setMarking] = useState(false);
  const [reload, setReload] = useState(0);
  // People the viewer already followed when Inbox opened: no Follow back for them.
  const [followed, setFollowed] = useState<Set<string> | null>(null);
  // Comments the viewer has liked (♡), read as pages arrive.
  const [liked, setLiked] = useState<Set<string>>(new Set());
  const request = useRef(0);
  const sentinelRef = useRef<HTMLDivElement>(null);

  // Opening Inbox clears the badge in the bottom bar (agreed Nov 29); what's new stays new here until tapped.
  useEffect(() => {
    if (viewer) markInboxSeen(createClient());
  }, [viewer]);

  useEffect(() => {
    if (!viewer) return;
    fetchFollowing(createClient(), viewer.id).then((ids) => setFollowed(new Set(ids)));
  }, [viewer]);

  const viewerId = viewer?.id ?? null;
  const readLikes = useCallback((page: Notification[]) => {
    const ids = page.filter((n) => hasComment(n.type) && n.comment).map((n) => n.comment!.id);
    if (!ids.length || !viewerId) return;
    fetchCommentLikes(createClient(), ids, viewerId).then((got) => got.size && setLiked((l) => new Set([...l, ...got])));
  }, [viewerId]);

  useEffect(() => {
    if (!viewer) return;
    const id = ++request.current;
    fetchNotifications(createClient(), { before: null })
      .then((page) => {
        if (id !== request.current) return;
        setList({ items: page, done: page.length < NOTIFICATIONS_PAGE, loading: false, error: false });
        readLikes(page);
      })
      .catch(() => id === request.current && setList((l) => ({ ...l, loading: false, error: true })));
    fetchUnreadCount(createClient()).then(setUnread);
  }, [viewer, reload, readLikes]);

  const loadMore = useCallback(
    async (after: Notification) => {
      const id = ++request.current;
      setList((l) => ({ ...l, loading: true, error: false }));
      try {
        const page = await fetchNotifications(createClient(), { before: { created_at: after.created_at, id: after.id } });
        if (id !== request.current) return;
        setList((l) => ({ items: [...l.items, ...page], done: page.length < NOTIFICATIONS_PAGE, loading: false, error: false }));
        readLikes(page);
      } catch {
        if (id === request.current) setList((l) => ({ ...l, loading: false, error: true }));
      }
    },
    [readLikes],
  );

  // Next page when the end of the list scrolls into view; it adds to the last section rather than starting a new one.
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || list.done || list.loading || list.error) return;
    const last = list.items[list.items.length - 1];
    if (!last) return;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && loadMore(last), {
      rootMargin: "0px 0px 300px 0px",
    });
    io.observe(el);
    return () => io.disconnect();
  }, [list, loadMore]);

  const sections = useMemo(() => inboxSections(list.items), [list.items]);

  if (!viewer) {
    return (
      <main className={`${shell.screen} ${p.gate}`}>
        <h1 className={p.gateTitle}>Sign in to see your notifications</h1>
        <div className={p.gateText}>Likes, saves, reposts, and comments on your stacks will show up here.</div>
        <button className={p.gateButton} onClick={() => requireAuth(null, "Sign in to see likes, saves, reposts, and comments on your stacks.")}>
          Sign in / Create account
        </button>
      </main>
    );
  }

  const setRead = (ids: string[] | null) => {
    const now = new Date().toISOString();
    setList((l) => ({ ...l, items: l.items.map((n) => (!n.read_at && (!ids || ids.includes(n.id)) ? { ...n, read_at: now } : n)) }));
  };

  /** Opens a row (all of a grouped row's items are marked read) at the newest item's link. */
  async function open(row: InboxRow, reply = false) {
    const n = row.items[0];
    const href = notificationHref(n, reply);
    const fresh = row.items.filter((x) => !x.read_at).map((x) => x.id);
    if (fresh.length) {
      setRead(fresh);
      setUnread((u) => Math.max(0, u - fresh.length));
      await markNotificationsRead(createClient(), fresh);
    }
    if (!href) {
      setGone((g) => new Set(g).add(n.id));
      return;
    }
    router.push(href);
  }

  async function toggleLike(commentId: string) {
    if (!viewer) return;
    const on = !liked.has(commentId);
    const flip = (v: boolean) =>
      setLiked((l) => {
        const next = new Set(l);
        if (v) next.add(commentId);
        else next.delete(commentId);
        return next;
      });
    flip(on);
    if (!(await setCommentLike(createClient(), commentId, viewer.id, on))) {
      flip(!on);
      toast("Couldn't like that comment. Try again.");
    }
  }

  async function markAll() {
    setMarking(true);
    const ok = await markNotificationsRead(createClient());
    setMarking(false);
    if (!ok) {
      toast("Couldn't mark notifications read. Try again.");
      return;
    }
    setRead(null);
    setUnread(0);
  }

  return (
    <main className={shell.screen}>
      <header className={s.header}>
        <h1 className={s.title}>Inbox</h1>
        {unread > 0 && (
          <button className={s.markAll} onClick={markAll} disabled={marking}>
            Mark all read
          </button>
        )}
      </header>

      <div className={s.scroll}>
        {sections.map((sec) => (
          <section key={sec.label} aria-label={sec.label} className={s.section}>
            <h2 className={s.sectionLabel}>{sec.label}</h2>
            {sec.rows.map((row) => {
              const n = row.items[0];
              if (hasComment(n.type))
                return <CommentItem key={row.key} n={n} liked={!!n.comment && liked.has(n.comment.id)} gone={gone.has(n.id)} onOpen={(reply) => open(row, reply)} onLike={toggleLike} />;
              if (n.type === "follow")
                return <FollowItem key={row.key} n={n} gone={gone.has(n.id)} followed={followed} onOpen={() => open(row)} />;
              return <StackItem key={row.key} row={row} gone={gone.has(n.id)} onOpen={() => open(row)} />;
            })}
          </section>
        ))}

        {list.loading && <div className={s.status}>Loading…</div>}
        {list.error && (
          <div className={s.state}>
            <div className={s.stateTitle}>Couldn&apos;t load notifications</div>
            <button
              className={s.retry}
              onClick={() => {
                const last = list.items[list.items.length - 1];
                if (last) return loadMore(last);
                setList(EMPTY);
                setReload((r) => r + 1);
              }}
            >
              Try again
            </button>
          </div>
        )}
        {!list.loading && !list.error && list.items.length === 0 && (
          <div className={s.state}>
            <div className={s.stateTitle}>No activity yet</div>
            <div className={s.stateText}>Likes, saves, reposts, remixes and comments on your Stacks will appear here.</div>
          </div>
        )}
        {!list.done && !list.error && list.items.length > 0 && <div ref={sentinelRef} className={s.sentinel} />}
      </div>
    </main>
  );
}

function ItemAvatar({ n }: { n: Notification }) {
  return (
    <span className={s.avatarWrap}>
      <Avatar className={s.avatar} name={n.actor?.name ?? ""} photo={n.actor?.photo} text={n.actor ? undefined : "?"} />
      <TypeBadge type={n.type} />
    </span>
  );
}

const GoneNote = () => <span className={s.goneNote}>This content is no longer available.</span>;

/** Comment, reply or mention: name · time, the comment, then the Stack tag, Reply and ♡. */
function CommentItem({
  n,
  liked,
  gone,
  onOpen,
  onLike,
}: {
  n: Notification;
  liked: boolean;
  gone: boolean;
  onOpen: (reply: boolean) => void;
  onLike: (commentId: string) => void;
}) {
  const stack = n.stack;
  const theme = stack ? stackTheme(stack) : null;
  const title = stack?.title ?? n.metadata.stack_title ?? "your Stack";
  return (
    <div className={`${s.item} ${s.commentItem}`} data-type={n.type}>
      <button className={s.commentOpen} onClick={() => onOpen(false)}>
        <span className={s.commentTop}>
          <ItemAvatar n={n} />
          <span className={s.line}>
            <span className={s.actor}>{n.actor?.name ?? "Someone"}</span> {VERB[n.type]}
            <span className={s.inlineTime}> · {timeAgo(n.created_at)}</span>
          </span>
          <Dot on={!n.read_at} />
        </span>
        {n.comment ? <span className={s.quote}>“{n.comment.body}”</span> : <span className={s.quoteGone}>This comment was deleted.</span>}
      </button>
      {gone && <GoneNote />}
      <div className={s.commentActions}>
        <button className={s.stackTag} onClick={() => onOpen(false)} aria-label={`Open ${title}`}>
          {theme && (
            <span className={s.stackTile} style={{ background: theme.color }} aria-hidden>
              {theme.emoji}
            </span>
          )}
          <span className={s.stackTagTitle}>{title}</span>
        </button>
        {n.comment && stack && (
          <>
            <button className={s.replyPill} onClick={() => onOpen(true)}>
              Reply
            </button>
            <button className={`${s.heartButton} ${liked ? s.heartOn : ""}`} onClick={() => onLike(n.comment!.id)} aria-pressed={liked} aria-label={liked ? "Unlike comment" : "Like comment"}>
              <Heart on={liked} />
            </button>
          </>
        )}
      </div>
    </div>
  );
}

/** Likes, saves, reposts and remixes: one line, grouped by Stack within a section. */
function StackItem({ row, gone, onOpen }: { row: InboxRow; gone: boolean; onOpen: () => void }) {
  const n = row.items[0];
  const others = new Set(row.items.map((x) => x.actor?.id ?? x.id)).size - 1;
  const name = n.actor?.name ?? "Someone";
  const title = n.stack?.title ?? n.metadata.stack_title ?? "your Stack";
  const isUnread = row.items.some((x) => !x.read_at);
  return (
    <button className={`${s.item} ${s.oneLine}`} onClick={onOpen} data-type={n.type}>
      <ItemAvatar n={n} />
      <span className={s.oneLineText}>
        <span className={s.line}>
          {others > 0 ? (
            <>
              <span className={s.actor}>{name.split(" ")[0]}</span> and <span className={s.actor}>{others === 1 ? "1 other" : `${others} others`}</span>
            </>
          ) : (
            <span className={s.actor}>{name}</span>
          )}{" "}
          {VERB[n.type]} <span className={s.stackTitle}>{title}</span>
        </span>
        {n.type === "stack_mention" && <span className={s.hint}>Being mentioned doesn’t mean you endorse this Stack.</span>}
        {gone && <GoneNote />}
      </span>
      <span className={s.sideTime}>{timeAgo(n.created_at)}</span>
      <Dot on={isUnread} />
    </button>
  );
}

/** A follow: name, time under it, and Follow back when the viewer doesn't follow them yet. */
function FollowItem({ n, gone, followed, onOpen }: { n: Notification; gone: boolean; followed: Set<string> | null; onOpen: () => void }) {
  const actor = n.actor;
  const offer = !!actor && !!followed && !followed.has(actor.id);
  return (
    <div className={`${s.item} ${s.followItem}`} data-type="follow">
      <button className={s.followOpen} onClick={onOpen}>
        <ItemAvatar n={n} />
        <span className={s.oneLineText}>
          <span className={s.line}>
            <span className={s.actor}>{actor?.name ?? "Someone"}</span> {VERB.follow}
          </span>
          <span className={s.underTime}>{timeAgo(n.created_at)}</span>
          {gone && <GoneNote />}
        </span>
      </button>
      {offer && <FollowBack actor={actor} />}
      <Dot on={!n.read_at} />
    </div>
  );
}

function FollowBack({ actor }: { actor: NonNullable<Notification["actor"]> }) {
  const a = useStackActions();
  const following = useIsFollowing(actor.id, false);
  return (
    <button className={`${s.followBack} ${following ? s.followingPill : ""}`} onClick={() => a.toggleFollow(actor, following)} aria-pressed={following}>
      {following ? "Following" : "Follow back"}
    </button>
  );
}
