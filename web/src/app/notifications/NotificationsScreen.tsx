"use client";

import { useRouter } from "@/lib/router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth, useToast } from "@/components/AppProviders";
import shell from "@/components/AppShell.module.css";
import Avatar from "@/components/Avatar";
import { BarIcon, BAR_INK, BAR_PATHS, BAR_PINK } from "@/components/BarIcons";
import { InOverlayHost } from "@/components/OverlayHost";
import { RemixGlyph, RepostGlyph } from "@/components/Repost";
import sheet from "@/components/Sheet.module.css";
import { fetchCommentLikes, setCommentLike } from "@/lib/commentLikes";
import { MAX_COMMENT, postComment } from "@/lib/comments";
import { stackTheme, suggestColor, timeAgo } from "@/lib/format";
import { profilePath } from "@/lib/links";
import {
  NOTIFICATIONS_PAGE,
  type InboxRow,
  type Notification,
  type NotificationType,
  fetchCommentBodies,
  fetchNotifications,
  fetchUnreadCount,
  hasComment,
  inboxSections,
  markInboxSeen,
  markNotificationsRead,
  notificationHref,
  removeNotifications,
} from "@/lib/notifications";
import { fetchFollowing } from "@/lib/queries";
import { useIsFollowing } from "@/lib/store";
import { createClient } from "@/lib/supabase/client";
import { useStackActions } from "@/lib/useStackActions";
import p from "../profile/Profile.module.css";
import BellCharacter from "./BellCharacter";
import s from "./Notifications.module.css";
import { ThemeEmoji } from "@/components/ThemeEmoji";

/**
 * Inbox (Dec 14 handoff): no filters, date sections (Today, Yesterday, Last 7 days, Last 30 days, Older), items on the
 * page with faint lines between them. Comments keep their quote, Stack tag, Reply and ♡; likes, saves, reposts and
 * remixes of one Stack in one section share a row; follows offer Follow back.
 *
 * Linked (owner, Dec 14): avatars and names open the person's profile, "and N others" lists everyone in a row, a
 * remix's Stack name opens your original, ♡ likes the real comment and marks the item read, Reply writes the reply
 * right here (or opens the Stack in reply mode), a reply shows the comment it answers, comment likes notify the
 * commenter, and a swipe left removes an item.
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
  comment_like: "liked your comment",
  item_save: "saved items from",
};

/** The words before the Stack's name. An item save by one person says how many: "saved 3 items from"; a row of
 *  several people says "saved items from". */
function verbOf(n: Notification, others = 0) {
  if (n.type !== "item_save" || others > 0) return VERB[n.type];
  const c = n.metadata.count ?? 0;
  if (c < 1) return VERB.item_save;
  return c === 1 ? "saved 1 item from" : `saved ${c} items from`;
}

type ListState = { items: Notification[]; done: boolean; loading: boolean; error: boolean };
const EMPTY: ListState = { items: [], done: false, loading: true, error: false };
type Actor = NonNullable<Notification["actor"]>;

/** The badge on an avatar: the feed's bar icons (10i), so the inbox matches the action bar. */
function TypeBadge({ type }: { type: NotificationType }) {
  let icon: React.ReactNode;
  if (type === "like" || type === "comment_like") icon = <BarIcon kind="like" on size={11} />;
  else if (type === "save" || type === "item_save") icon = <BarIcon kind="save" on size={11} />;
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

/**
 * Something inside a row that goes somewhere else (a name, an avatar, "2 others"): a link-like span, so the row
 * itself can stay one big button. Its tap doesn't reach the row.
 */
function Inner({ className, label, onGo, children }: { className?: string; label?: string; onGo: () => void; children: React.ReactNode }) {
  const go = (e: React.SyntheticEvent) => {
    e.stopPropagation();
    e.preventDefault();
    onGo();
  };
  return (
    <span role="link" tabIndex={0} aria-label={label} className={`${s.inner} ${className ?? ""}`} onClick={go} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && go(e)}>
      {children}
    </span>
  );
}

/**
 * Swipe left to show Remove (owner, Dec 14). Only a mostly-sideways drag moves the row, so the page still scrolls;
 * while it's open a tap on the row closes it instead of opening it.
 */
function SwipeRow({ onRemove, children }: { onRemove: () => void; children: React.ReactNode }) {
  const OPEN = -92;
  const [x, setX] = useState(0);
  const [dragging, setDragging] = useState(false);
  const start = useRef<{ x: number; y: number; base: number; dir: "h" | "v" | null } | null>(null);
  return (
    <div className={s.swipe}>
      <button className={s.removeButton} onClick={onRemove} tabIndex={x === 0 ? -1 : 0} aria-hidden={x === 0}>
        Remove
      </button>
      <div
        className={s.swipeContent}
        style={{ transform: x ? `translateX(${x}px)` : undefined, transition: dragging ? "none" : undefined }}
        onTouchStart={(e) => {
          const t = e.touches[0];
          start.current = { x: t.clientX, y: t.clientY, base: x, dir: null };
        }}
        onTouchMove={(e) => {
          const st = start.current;
          if (!st) return;
          const t = e.touches[0];
          const dx = t.clientX - st.x;
          const dy = t.clientY - st.y;
          if (!st.dir) {
            if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
            st.dir = Math.abs(dx) > Math.abs(dy) ? "h" : "v";
          }
          if (st.dir !== "h") return;
          setDragging(true);
          setX(Math.max(OPEN - 24, Math.min(0, st.base + dx)));
        }}
        onTouchEnd={() => {
          const st = start.current;
          start.current = null;
          setDragging(false);
          if (st?.dir === "h") setX((v) => (v < OPEN / 2 ? OPEN : 0));
        }}
        onClickCapture={(e) => {
          if (x === 0) return;
          e.stopPropagation();
          e.preventDefault();
          setX(0);
        }}
      >
        {children}
      </div>
      {/* A desktop's way in (desktop pack, Dec 23): the same Remove as a small button on the row's right, shown on hover
          or keyboard focus. Not on a phone (display: none there). */}
      <button type="button" className={s.hoverRemove} onClick={onRemove} aria-label="Remove" title="Remove">
        <span className={s.hoverRemoveDot}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden>
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </span>
      </button>
    </div>
  );
}

/** Inbox's first page as the server read it, with what its rows need (app/notifications/page.tsx). */
export type InboxStart = {
  viewerId: string;
  items: Notification[];
  unread: number;
  following: string[];
  liked: string[];
  answered: [string, string][];
  answeredRead: string[];
};

export default function NotificationsScreen({ start: given }: { start: InboxStart | null }) {
  const { viewer, requireAuth } = useAuth();
  // Only for the viewer it was read for (signing in or out on this page reads again).
  const start = given && viewer?.id === given.viewerId ? given : null;
  const router = useRouter();
  const toast = useToast();
  const [list, setList] = useState<ListState>(() =>
    start ? { items: start.items, done: start.items.length < NOTIFICATIONS_PAGE, loading: false, error: false } : EMPTY,
  );
  const [unread, setUnread] = useState(start?.unread ?? 0);
  const [gone, setGone] = useState<Set<string>>(new Set());
  const [marking, setMarking] = useState(false);
  const [reload, setReload] = useState(0);
  // People the viewer already followed when Inbox opened: no Follow back for them.
  const [followed, setFollowed] = useState<Set<string> | null>(() => (start ? new Set(start.following) : null));
  // Comments the viewer has liked (♡), read as pages arrive.
  const [liked, setLiked] = useState<Set<string>>(() => new Set(start?.liked));
  // The comments replies answer (your comments), read as pages arrive.
  const [answered, setAnswered] = useState<Map<string, string>>(() => new Map(start?.answered));
  const [answeredRead, setAnsweredRead] = useState<Set<string>>(() => new Set(start?.answeredRead));
  // The first page came from the server: the first read below is skipped (Try again and later visits still read).
  const started = useRef(!!start);
  // "and N others": the row whose people are listed.
  const [people, setPeople] = useState<InboxRow | null>(null);
  const request = useRef(0);
  const sentinelRef = useRef<HTMLDivElement>(null);

  // Opening Inbox clears the badge in the bottom bar (agreed Nov 29); what's new stays new here until tapped.
  useEffect(() => {
    if (viewer) markInboxSeen(createClient());
  }, [viewer]);

  useEffect(() => {
    if (!viewer || started.current) return;
    fetchFollowing(createClient(), viewer.id).then((ids) => setFollowed(new Set(ids)));
  }, [viewer]);

  const viewerId = viewer?.id ?? null;
  // What a page's rows need besides the notifications: the ♡ state of comments and the comments replies answer.
  const readExtras = useCallback(
    (page: Notification[]) => {
      const ids = page.filter((n) => hasComment(n.type) && n.comment).map((n) => n.comment!.id);
      if (ids.length && viewerId) fetchCommentLikes(createClient(), ids, viewerId).then((got) => got.size && setLiked((l) => new Set([...l, ...got])));
      const parents = page.filter((n) => n.type === "reply" && n.comment?.parent_id).map((n) => n.comment!.parent_id!);
      if (parents.length)
        fetchCommentBodies(createClient(), parents).then((got) => {
          setAnswered((m) => new Map([...m, ...got]));
          setAnsweredRead((r) => new Set([...r, ...parents]));
        });
    },
    [viewerId],
  );

  useEffect(() => {
    if (!viewer) return;
    if (started.current) {
      started.current = false;
      return;
    }
    const id = ++request.current;
    fetchNotifications(createClient(), { before: null })
      .then((page) => {
        if (id !== request.current) return;
        setList({ items: page, done: page.length < NOTIFICATIONS_PAGE, loading: false, error: false });
        readExtras(page);
      })
      .catch(() => id === request.current && setList((l) => ({ ...l, loading: false, error: true })));
    fetchUnreadCount(createClient()).then(setUnread);
  }, [viewer, reload, readExtras]);

  const loadMore = useCallback(
    async (after: Notification) => {
      const id = ++request.current;
      setList((l) => ({ ...l, loading: true, error: false }));
      try {
        const page = await fetchNotifications(createClient(), { before: { created_at: after.created_at, id: after.id } });
        if (id !== request.current) return;
        setList((l) => ({ items: [...l.items, ...page], done: page.length < NOTIFICATIONS_PAGE, loading: false, error: false }));
        readExtras(page);
      } catch {
        if (id === request.current) setList((l) => ({ ...l, loading: false, error: true }));
      }
    },
    [readExtras],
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
      <main className={`${shell.screen} ${p.gate}`} data-wide data-gate>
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

  /** Marks a row's unread items read (all of a grouped row's). */
  async function markRowRead(row: InboxRow) {
    const fresh = row.items.filter((x) => !x.read_at).map((x) => x.id);
    if (!fresh.length) return;
    setRead(fresh);
    setUnread((u) => Math.max(0, u - fresh.length));
    await markNotificationsRead(createClient(), fresh);
  }

  /** Opens a row at the newest item's link, or `href` when given (a remix's original). */
  async function open(row: InboxRow, opts: { reply?: boolean; href?: string } = {}) {
    const n = row.items[0];
    const href = opts.href ?? notificationHref(n, opts.reply);
    await markRowRead(row);
    if (!href) {
      setGone((g) => new Set(g).add(n.id));
      return;
    }
    router.push(href);
  }

  const openProfile = (actor: Actor | null) => {
    if (actor) router.push(viewer && actor.id === viewer.id ? "/profile" : profilePath(actor.handle));
  };

  async function toggleLike(row: InboxRow, commentId: string) {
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
    void markRowRead(row);
    if (!(await setCommentLike(createClient(), commentId, viewer.id, on))) {
      flip(!on);
      toast("Couldn't like that comment. Try again.");
    }
  }

  async function remove(row: InboxRow) {
    const ids = row.items.map((x) => x.id);
    const before = list.items;
    const fresh = row.items.filter((x) => !x.read_at).length;
    setList((l) => ({ ...l, items: l.items.filter((x) => !ids.includes(x.id)) }));
    setUnread((u) => Math.max(0, u - fresh));
    if (!(await removeNotifications(createClient(), ids))) {
      setList((l) => ({ ...l, items: before }));
      setUnread((u) => u + fresh);
      toast("Couldn't remove that. Try again.");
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

  // Nothing at all, read or unread, once loading has finished without an error (empty Inbox pack, Dec 31): the bell
  // character takes the page. It goes as soon as the list has anything.
  const empty = !list.loading && !list.error && list.items.length === 0;

  return (
    <main className={`${shell.screen} ${s.page}`} data-wide data-empty={empty || undefined}>
      {/* No visible title (Javonie, Dec 28, as on Explore): the first date heading is the top of the page; the heading
          stays for screen readers. */}
      <h1 className="sr-only">Inbox</h1>

      <div className={s.scroll}>
        {sections.map((sec, i) => (
          <section key={sec.label} aria-label={sec.label} className={s.section}>
            {/* Each date heading sits in a grey band (Javonie, Dec 28); Mark all read is on the first one's right. */}
            <div className={s.sectionHead}>
              <h2 className={s.sectionLabel}>{sec.label}</h2>
              {i === 0 && unread > 0 && (
                <button className={s.markAll} onClick={markAll} disabled={marking}>
                  Mark all read
                </button>
              )}
            </div>
            {sec.rows.map((row) => {
              const n = row.items[0];
              const parent = n.comment?.parent_id;
              let item: React.ReactNode;
              if (hasComment(n.type))
                item = (
                  <CommentItem
                    n={n}
                    liked={!!n.comment && liked.has(n.comment.id)}
                    answered={parent && answeredRead.has(parent) ? (answered.get(parent) ?? null) : undefined}
                    gone={gone.has(n.id)}
                    onOpen={(reply) => open(row, { reply })}
                    onProfile={() => openProfile(n.actor)}
                    onLike={(id) => toggleLike(row, id)}
                    onReplied={() => markRowRead(row)}
                  />
                );
              else if (n.type === "follow") item = <FollowItem n={n} gone={gone.has(n.id)} followed={followed} onOpen={() => open(row)} onProfile={() => openProfile(n.actor)} />;
              else
                item = (
                  <StackItem
                    row={row}
                    gone={gone.has(n.id)}
                    onOpen={(href) => open(row, { href })}
                    onProfile={() => openProfile(n.actor)}
                    onPeople={() => {
                      void markRowRead(row);
                      setPeople(row);
                    }}
                  />
                );
              return (
                <SwipeRow key={row.key} onRemove={() => remove(row)}>
                  {item}
                </SwipeRow>
              );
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
        {empty && (
          <div className={s.empty}>
            <BellCharacter className={s.emptyArt} />
            <h2 className={s.emptyTitle}>Nothing yet, but I&rsquo;m watching</h2>
            <p className={s.emptyText}>Likes, comments and new followers will show up here.</p>
          </div>
        )}
        {!list.done && !list.error && list.items.length > 0 && <div ref={sentinelRef} className={s.sentinel} />}
      </div>
      {people && (
        <PeopleSheet
          row={people}
          onClose={() => setPeople(null)}
          onProfile={(a) => {
            setPeople(null);
            openProfile(a);
          }}
        />
      )}
    </main>
  );
}

function ItemAvatar({ n, second, onProfile }: { n: Notification; second?: Actor | null; onProfile?: () => void }) {
  const face = (
    <span className={s.avatarWrap} data-pair={second ? "" : undefined}>
      {/* --av: this person's pastel (pack 11). */}
      <Avatar className={s.avatar} name={n.actor?.name ?? ""} photo={n.actor?.photo} text={n.actor ? undefined : "?"} style={{ "--av": suggestColor(n.actor?.id ?? "?") } as React.CSSProperties} />
      {/* Plain look (pack 11; Javonie, Dec 15): a grouped row shows the next person's avatar overlapping. */}
      {second && <Avatar className={`${s.avatar} ${s.plSecond}`} name={second.name} photo={second.photo} hidden style={{ "--av": suggestColor(second.id) } as React.CSSProperties} />}
      <TypeBadge type={n.type} />
    </span>
  );
  return n.actor && onProfile ? (
    <Inner label={`${n.actor.name}'s profile`} onGo={onProfile}>
      {face}
    </Inner>
  ) : (
    face
  );
}

function ActorName({ actor, short, onProfile }: { actor: Actor | null; short?: boolean; onProfile: () => void }) {
  if (!actor) return <span className={s.actor}>Someone</span>;
  return (
    <Inner className={s.actor} onGo={onProfile}>
      {short ? actor.name.split(" ")[0] : actor.name}
    </Inner>
  );
}

const GoneNote = () => <span className={s.goneNote}>This content is no longer available.</span>;

/** Comment, reply or mention: name · time, the comment, then the Stack tag, Reply and ♡. */
function CommentItem({
  n,
  liked,
  answered,
  gone,
  onOpen,
  onProfile,
  onLike,
  onReplied,
}: {
  n: Notification;
  liked: boolean;
  /** A reply's answered comment: its text, null when deleted, undefined when not a reply (or not read yet). */
  answered: string | null | undefined;
  gone: boolean;
  onOpen: (reply: boolean) => void;
  onProfile: () => void;
  onLike: (commentId: string) => void;
  onReplied: () => void;
}) {
  const stack = n.stack;
  const theme = stack ? stackTheme(stack) : null;
  const title = stack?.title ?? n.metadata.stack_title ?? "your Stack";
  const [replying, setReplying] = useState(false);
  return (
    <div className={`${s.item} ${s.commentItem}`} data-type={n.type}>
      <button className={s.commentOpen} onClick={() => onOpen(false)}>
        <span className={s.commentTop}>
          <ItemAvatar n={n} onProfile={onProfile} />
          <span className={s.line}>
            <ActorName actor={n.actor} onProfile={onProfile} /> {VERB[n.type]}
            <span className={s.inlineTime}> · {timeAgo(n.created_at)}</span>
          </span>
          <Dot on={!n.read_at} />
        </span>
        {n.type === "reply" && answered !== undefined && (
          <span className={s.answered}>
            <span className={s.answeredLabel}>Your comment</span> {answered === null ? "was deleted." : `“${answered}”`}
          </span>
        )}
        {n.comment ? <span className={s.quote}>“{n.comment.body}”</span> : <span className={s.quoteGone}>This comment was deleted.</span>}
      </button>
      {gone && <GoneNote />}
      <div className={s.commentActions}>
        <button className={s.stackTag} onClick={() => onOpen(false)} aria-label={`Open ${title}`}>
          {theme && (
            <span className={s.stackTile} style={{ background: theme.color }} aria-hidden>
              <ThemeEmoji e={theme.emoji} />
            </span>
          )}
          <span className={s.stackTagTitle}>{title}</span>
        </button>
        {n.comment && stack && (
          <>
            <button className={`${s.replyPill} ${replying ? s.replyPillOn : ""}`} onClick={() => setReplying((r) => !r)} aria-expanded={replying}>
              Reply
            </button>
            <button className={s.heartButton} onClick={() => onLike(n.comment!.id)} aria-pressed={liked} aria-label={liked ? "Unlike comment" : "Like comment"}>
              <Heart on={liked} />
            </button>
          </>
        )}
      </div>
      {replying && n.comment && stack && (
        <InlineReply
          stackId={stack.id}
          parentId={n.comment.parent_id ?? n.comment.id}
          handle={n.actor?.handle ?? null}
          onCancel={() => setReplying(false)}
          onOpenStack={() => onOpen(true)}
          onSent={() => {
            setReplying(false);
            onReplied();
          }}
        />
      )}
    </div>
  );
}

/** Replying from the inbox: the reply goes to the comment's thread and starts with their @handle, as on the Stack. */
function InlineReply({ stackId, parentId, handle, onCancel, onOpenStack, onSent }: { stackId: string; parentId: string; handle: string | null; onCancel: () => void; onOpenStack: () => void; onSent: () => void }) {
  const toast = useToast();
  const [draft, setDraft] = useState(handle ? `@${handle} ` : "");
  const [posting, setPosting] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, []);
  const body = draft.trim();
  const empty = !body || (handle !== null && body === `@${handle}`);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (empty || posting) return;
    setPosting(true);
    const ok = await postComment(createClient(), stackId, body, parentId);
    setPosting(false);
    if (!ok) {
      toast("Couldn't post your reply. Try again.");
      return;
    }
    toast("Reply posted");
    onSent();
  }

  return (
    <form className={s.inlineReply} onSubmit={send}>
      <textarea
        ref={ref}
        className={s.inlineInput}
        value={draft}
        rows={2}
        maxLength={MAX_COMMENT}
        onChange={(e) => setDraft(e.target.value.slice(0, MAX_COMMENT))}
        placeholder="Write a reply…"
        aria-label={handle ? `Reply to @${handle}` : "Reply"}
      />
      <div className={s.inlineRow}>
        <button type="button" className={s.inlineLink} onClick={onOpenStack}>
          Open in Stack
        </button>
        {draft.length >= MAX_COMMENT - 30 && <span className={s.inlineCount}>{MAX_COMMENT - draft.length} left</span>}
        <button type="button" className={s.inlineCancel} onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className={s.inlineSend} disabled={empty || posting}>
          {posting ? "Sending…" : "Send"}
        </button>
      </div>
    </form>
  );
}

/** Likes, saves, reposts, remixes, comment likes and Stack mentions: one line, grouped within a section. */
function StackItem({ row, gone, onOpen, onProfile, onPeople }: { row: InboxRow; gone: boolean; onOpen: (href?: string) => void; onProfile: () => void; onPeople: () => void }) {
  const n = row.items[0];
  const others = new Set(row.items.map((x) => x.actor?.id ?? x.id)).size - 1;
  const second = row.items.find((x) => x.actor && x.actor.id !== n.actor?.id)?.actor ?? null;
  const title = n.stack?.title ?? n.metadata.stack_title ?? "your Stack";
  const isUnread = row.items.some((x) => !x.read_at);
  // A remix opens their remix; its Stack name opens your original.
  const titleEl =
    n.type === "fork" && n.stack ? (
      <Inner className={s.stackTitle} label={`Your Stack ${title}`} onGo={() => onOpen(`/s/${n.stack!.id}`)}>
        {title}
      </Inner>
    ) : (
      <span className={s.stackTitle}>{title}</span>
    );
  return (
    <button className={`${s.item} ${s.oneLine}`} onClick={() => onOpen()} data-type={n.type}>
      <ItemAvatar n={n} second={second} onProfile={onProfile} />
      <span className={s.oneLineText}>
        <span className={s.line}>
          <ActorName actor={n.actor} short={others > 0} onProfile={onProfile} />
          {others > 0 && (
            <>
              {" "}
              and{" "}
              <Inner className={s.actor} label={`See all ${others + 1}`} onGo={onPeople}>
                {others === 1 ? "1 other" : `${others} others`}
              </Inner>
            </>
          )}{" "}
          {verbOf(n, others)}
          {n.type !== "comment_like" && <> {titleEl}</>}
          {/* Plain look (pack 11): the time follows the words. */}
          <span className={`${s.inlineTime} ${s.plTime}`}> · {timeAgo(n.created_at)}</span>
        </span>
        {n.type === "comment_like" && <span className={s.likedQuote}>{n.comment ? `“${n.comment.body}”` : "This comment was deleted."}</span>}
        {n.type === "stack_mention" && <span className={s.hint}>Being mentioned doesn’t mean you endorse this Stack.</span>}
        {gone && <GoneNote />}
      </span>
      <Dot on={isUnread} />
    </button>
  );
}

/** A follow: name, time under it, and Follow back when the viewer doesn't follow them yet. */
function FollowItem({ n, gone, followed, onOpen, onProfile }: { n: Notification; gone: boolean; followed: Set<string> | null; onOpen: () => void; onProfile: () => void }) {
  const actor = n.actor;
  const offer = !!actor && !!followed && !followed.has(actor.id);
  return (
    <div className={`${s.item} ${s.followItem}`} data-type="follow">
      <button className={s.followOpen} onClick={onOpen}>
        <ItemAvatar n={n} onProfile={onProfile} />
        <span className={s.oneLineText}>
          <span className={s.line}>
            <ActorName actor={actor} onProfile={onProfile} /> {VERB.follow}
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

function FollowBack({ actor }: { actor: Actor }) {
  const a = useStackActions();
  const following = useIsFollowing(actor.id, false);
  return (
    <button className={`${s.followBack} ${following ? s.followingPill : ""}`} onClick={() => a.toggleFollow(actor, following)} aria-pressed={following}>
      {following ? "Following" : "Follow back"}
    </button>
  );
}

/** "and N others": everyone in a grouped row, newest first; each opens their profile. */
function PeopleSheet({ row, onClose, onProfile }: { row: InboxRow; onClose: () => void; onProfile: (a: Actor) => void }) {
  const n = row.items[0];
  const seen = new Set<string>();
  const people = row.items.filter((x) => {
    if (!x.actor || seen.has(x.actor.id)) return false;
    seen.add(x.actor.id);
    return true;
  });
  const verb = verbOf(n, people.length - 1);
  const what = n.type === "comment_like" ? "Liked your comment" : `${verb[0].toUpperCase()}${verb.slice(1)} ${n.stack?.title ?? n.metadata.stack_title ?? "your Stack"}`;
  return (
    <InOverlayHost>
      <div className={sheet.scrim} onClick={onClose}>
        <div className={`${sheet.sheet} ${s.peopleSheet}`} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={what}>
          <div className={sheet.grabber} />
          <div className={s.peopleTitle}>{what}</div>
          <ul className={s.peopleList}>
            {people.map((x) => (
              <li key={x.id}>
                <button className={s.person} onClick={() => onProfile(x.actor!)}>
                  <Avatar className={s.personAvatar} name={x.actor!.name} photo={x.actor!.photo} />
                  <span className={s.personText}>
                    <span className={s.actor}>{x.actor!.name}</span>
                    <span className={s.personHandle}>@{x.actor!.handle}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </InOverlayHost>
  );
}
