"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { postComment, thread, threadRoot } from "@/lib/comments";
import { type FlatLine, flatten, fmtCount, initials, plural, shortDate, stackTheme, tagInfo, timeAgo } from "@/lib/format";
import { useEngagement, useIsFollowing, useVisibility } from "@/lib/store";
import type { Comment, FeedItem, Stack } from "@/lib/types";
import { createClient } from "@/lib/supabase/client";
import { useStackActions } from "@/lib/useStackActions";
import { useAuth, useResume, useToast } from "./AppProviders";
import CommentBody from "./CommentBody";
import { BookmarkIcon } from "./icons";
import { MentionList, useMentions } from "./Mentions";
import { RepostButton, RepostGlyph } from "./Repost";
import { ShareButton } from "./Share";
import { LineMarker, LinkPill, RichText } from "./StackView";
import { sortTags, ThemeBand, themed } from "./ThemedStack";
import { VIS } from "./Visibility";
import s from "./Cards.module.css";
import { stackPath } from "@/lib/links";

const stop = (e: React.SyntheticEvent) => e.stopPropagation();

/** Props for a clickable card that opens the stack. */
function useOpen(stack: Stack) {
  const router = useRouter();
  const open = () => router.push(stackPath(stack));
  return {
    role: "link",
    tabIndex: 0,
    onClick: open,
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.target === e.currentTarget && e.key === "Enter") open();
    },
  } as const;
}

/** Like · save · [extra] · share. The feed's bar (`feed`) is like · save · repost · Share. */
export function ActionRow({ stack, extra, feed, shareLabel }: { stack: Stack; extra?: React.ReactNode; feed?: boolean; shareLabel?: boolean }) {
  const e = useEngagement(stack);
  const a = useStackActions();
  const likeColor = e.liked ? "var(--accent)" : "var(--muted-66)";
  const saveColor = e.saved ? "var(--accent)" : "var(--muted-66)";
  return (
    <div className={s.actions} onClick={stop}>
      <button className={s.action} style={{ color: likeColor }} onClick={() => a.toggleLike(stack.id, e)} aria-pressed={e.liked} aria-label={e.liked ? "Unlike" : "Like"}>
        <span className={s.heart}>{e.liked ? "♥" : "♡"}</span>
        {fmtCount(e.likes)}
      </button>
      <button className={s.action} style={{ color: saveColor }} onClick={() => a.toggleSave(stack.id, e)} aria-pressed={e.saved} aria-label={e.saved ? "Unsave" : "Save"}>
        <BookmarkIcon size={feed ? 16 : 13} color={saveColor} filled={e.saved} />
        {fmtCount(e.saves)}
      </button>
      {feed && <RepostButton stack={stack} className={s.action} size={16} count={fmtCount} />}
      {extra}
      <ShareButton stack={stack} className={s.copy} size={16} label={feed || shareLabel ? "Share" : undefined} />
    </div>
  );
}

/** A feed card, with "X reposted" and their note when it's in the Following feed because of a repost. */
export function FeedCard({ stack, following = false }: { stack: FeedItem; following?: boolean }) {
  const { authorHref } = useStackActions();
  const rp = stack.repost;
  if (!rp) return <FeedCardBody stack={stack} following={following} />;
  return (
    <div className={s.feedItem}>
      <Link href={authorHref(rp.by)} className={s.feedRepostLabel}>
        <RepostGlyph size={13} width={2.2} />
        {rp.by.name} reposted
      </Link>
      <FeedCardBody
        stack={stack}
        following={following}
        note={
          rp.note && (
            <div className={s.repostNote}>
              <span className={s.repostNoteAvatar}>{initials(rp.by.name)}</span>
              <span className={s.repostNoteText}>{rp.note}</span>
            </div>
          )
        }
      />
    </div>
  );
}

/** A feed card's picks, in the Stack page's style: section headings, numbers or bullets, heading, subheading, links and
 *  tags ("{says}" before them). Shared by the feed card and Finalize's preview of it. */
function FeedPickRows({ lines, says }: { lines: FlatLine[]; says: string }) {
  return (
    <>
      {lines.map((l, i) => {
              // A rule under each pick, except at the end of a section and after the last one shown.
              const last = i === lines.length - 1 || !!lines[i + 1].label;
              return (
                <div key={i}>
                  {l.label && (
                    <div className={themed.pmSecHead} data-first={i === 0 || undefined}>
                      <span className={themed.pmSecBar} />
                      <div className={themed.pmSecLabel}>{l.label}</div>
                    </div>
                  )}
                  <div className={themed.pmLine} data-last={last || undefined}>
                    <LineMarker ln={l} numClass={themed.pmNum} bulletClass={themed.pmBullet} />
                    <div className={themed.pmLineBody}>
                      {l.head && <div className={l.format === "text" ? themed.pmPara : themed.pmHead}>{l.plain ? l.head : <RichText text={l.head} />}</div>}
                      {l.note && <div className={themed.pmSub}>{l.note}</div>}
                      {(l.link || l.links.length > 0) && (
                        <div className={themed.pmLinks}>
                          {l.link && <LinkPill href={l.link} label={l.linkLabel} className={themed.pmLink} />}
                          {l.links.map((u) => (
                            <LinkPill key={u.href} href={u.href} label={u.label} className={themed.pmLink} />
                          ))}
                        </div>
                      )}
                      {!!l.tags?.length && (
                        <div className={themed.pmTags}>
                          <span className={themed.pmYouSay}>{says}</span>
                          {sortTags(l.tags).map((tag) => (
                            <span key={tag} className={themed.pmTag} data-group={tagInfo(tag).group || "own"}>
                              {tagInfo(tag).emoji ? `${tagInfo(tag).emoji} ` : ""}
                              {tagInfo(tag).name}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
    </>
  );
}

/** How many picks a feed card shows before "See all N lines" (agreed Nov 27, as in the design). */
export const FEED_MAX = 5;

/**
 * A feed card, as in the design (Party Mode): the theme band ("{emoji} N picks" and the time), the author with
 * Follow, the title, the first picks in the Stack page's style (faded, with See all, when cut off), the action bar,
 * then comments that open inline.
 */
function FeedCardBody({ stack, note, following = false }: { stack: Stack; note?: React.ReactNode; following?: boolean }) {
  const open = useOpen(stack);
  const { viewer, requireAuth } = useAuth();
  const toast = useToast();
  const a = useStackActions();
  const { authorHref } = a;
  const isFollowing = useIsFollowing(stack.author.id, following);
  const mine = viewer?.id === stack.author.id;
  const theme = stackTheme(stack);
  const lines = flatten(stack);
  const shown = lines.slice(0, FEED_MAX);
  const extra = lines.length > shown.length;
  // The body has a fixed maximum height; the fade and See all show only when it cuts lines off.
  const clipRef = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(lines.length > FEED_MAX);
  useEffect(() => {
    const el = clipRef.current;
    if (!el) return;
    const measure = () => setMore(extra || el.scrollHeight > el.clientHeight + 2);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [extra]);
  const [comments, setComments] = useState<Comment[]>(stack.comments ?? []);
  const [showComments, setShowComments] = useState(false);
  const [draft, setDraft] = useState("");
  const [replyTo, setReplyTo] = useState<{ id: string; handle: string } | null>(null);
  const [posting, setPosting] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const mentions = useMentions(draft, setDraft);
  const n = comments.length;
  const toggleLabel = showComments ? "Hide comments" : n ? `View ${plural(n, "comment")}` : "Add a comment";
  const first = comments[0];

  async function post(ev: React.FormEvent) {
    ev.preventDefault();
    const body = draft.trim();
    if (!body || posting) return;
    // Signed-out viewers get the sign-in sheet; the draft stays so they can post after.
    if (!viewer) return requireAuth(null, "Sign in to join the conversation.", `comment:${stack.id}`);
    setPosting(true);
    const data = await postComment(createClient(), stack.id, body, replyTo?.id ?? null);
    setPosting(false);
    if (!data) {
      toast("Couldn't post your comment. Try again.");
      return;
    }
    setComments((c) => [...c, { ...data, author: { handle: viewer.handle } }]);
    setDraft("");
    setReplyTo(null);
  }

  // Replies attach to the top-level comment and start with the person's @handle, so they're notified.
  const beginReply = (c: Comment) => {
    const handle = c.author?.handle;
    setReplyTo({ id: threadRoot(c), handle: handle ?? "deleted" });
    if (handle && handle !== viewer?.handle && !draft.includes(`@${handle}`)) setDraft((d) => `@${handle} ${d}`.slice(0, 500));
    inputRef.current?.focus();
  };
  const startReply = (c: Comment) => requireAuth(() => beginReply(c), "Sign in to reply.", `comment:${stack.id}:${c.id}`);

  // Back from a Google sign-in started by commenting or replying: the comments open again with what was typed,
  // and a reply is started on the same comment.
  useResume(
    `comment:${stack.id}`,
    (commentId, state) => {
      setShowComments(true);
      const typed = (state as { draft?: unknown } | null)?.draft;
      if (typeof typed === "string") setDraft(typed);
      const c = commentId ? comments.find((x) => x.id === commentId) : null;
      if (c) beginReply(c);
    },
    () => ({ draft }),
  );

  return (
    <article className={s.pmFeedCard}>
      <div {...open} className={s.pmFeedBand}>
        <ThemeBand emoji={theme.emoji} color={theme.color} count={lines.length} end={timeAgo(stack.published_at)} />
      </div>
      <div className={s.pmFeedBody}>
        <div className={s.pmAuthorRow}>
          <Link href={authorHref(stack.author)} className={s.pmAuthorLink}>
            <span className={s.pmAvatar}>{initials(stack.author.name)}</span>
            <span className={s.pmName}>{stack.author.name}</span>
            <span className={s.pmHandle}>@{stack.author.handle}</span>
          </Link>
          {!mine && <FollowButton className={s.pmFollow} outline following={isFollowing} onClick={() => a.toggleFollow(stack.author, isFollowing)} />}
        </div>
        {note}
        <div {...open} className={s.feedOpen}>
          <div ref={clipRef} className={s.pmClip}>
            <div className={s.pmTitle}>{stack.title}</div>
            {stack.description && <div className={s.pmDesc}>{stack.description}</div>}
            <div style={{ height: 16 }} />
            <FeedPickRows lines={shown} says={mine ? "You say" : `${stack.author.name.trim().split(/\s+/)[0] || stack.author.handle} says`} />
            {more && <div className={s.pmFade} aria-hidden />}
          </div>
          {more && (
            <div className={s.pmSeeAll}>
              See all {lines.length} lines<span className={s.viewFullArrow}>→</span>
            </div>
          )}
          <div style={{ height: 14 }} />
        </div>
      </div>
      <ActionRow stack={stack} feed />
      <div className={s.feedCommentsWrap}>
        <button className={s.commentToggle} onClick={() => setShowComments((v) => !v)} aria-expanded={showComments}>
          <span className={s.commentToggleLabel}>{toggleLabel}</span>
          <span className={s.commentPreview}>{!showComments && first ? `@${first.author?.handle ?? "deleted"}: ${first.body}` : ""}</span>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden style={{ transform: showComments ? "rotate(180deg)" : undefined }}>
            <path d="M12 5v14M6 13l6 6 6-6" />
          </svg>
        </button>
        {showComments && (
          <div className={s.feedComments}>
            {thread(comments).map(({ comment: c, isReply }) => (
              <div key={c.id} className={`${s.feedComment} ${isReply ? s.feedReply : ""}`}>
                <div className={s.commentInitial}>{(c.author?.handle ?? "?").charAt(0).toUpperCase()}</div>
                <div className={s.feedCommentBody}>
                  <div className={s.commentAuthor}>@{c.author?.handle ?? "deleted"}</div>
                  <div className={s.commentText}>
                    <CommentBody text={c.body} linkClass={s.mention} />
                  </div>
                  <button className={s.replyButton} onClick={() => startReply(c)}>
                    Reply
                  </button>
                </div>
              </div>
            ))}
            {replyTo && (
              <div className={s.replyingTo}>
                Replying to <span className={s.mention}>@{replyTo.handle}</span>
                <button className={s.replyingClear} onClick={() => setReplyTo(null)} aria-label="Cancel reply">
                  ×
                </button>
              </div>
            )}
            <form className={s.commentForm} onSubmit={post}>
              <MentionList {...mentions} />
              <input
                ref={inputRef}
                className={s.commentInput}
                value={draft}
                maxLength={500}
                onChange={(e) => {
                  setDraft(e.target.value);
                  mentions.track(e.target);
                }}
                onKeyDown={(e) => mentions.onKeyDown(e)}
                onBlur={mentions.close}
                placeholder={replyTo ? "Write a reply…" : "Add a comment… (@ to tag)"}
                aria-label={replyTo ? `Reply to @${replyTo.handle}` : `Comment on ${stack.title}`}
              />
              <button type="submit" className={s.postButton} disabled={posting} style={{ opacity: draft.trim() && !posting ? 1 : 0.4 }}>
                Post
              </button>
            </form>
          </div>
        )}
      </div>
    </article>
  );
}

/** Explore's Trending cards, as in the design: a small theme band with the picks and category, the author, the
 *  title, the first 3 picks and "+ N more lines", then Like, Save and Share. */
export function TrendingCard({ stack, category }: { stack: Stack; category?: string }) {
  const open = useOpen(stack);
  const theme = stackTheme(stack);
  const lines = flatten(stack);
  return (
    <div className={s.pmTrending}>
      <div {...open} className={s.pmFeedBand}>
        <ThemeBand emoji={theme.emoji} color={theme.color} count={lines.length} end={category ?? ""} small />
      </div>
      <div {...open} className={s.pmTrendBody}>
        <div className={s.pmTrendAuthor}>
          <span className={s.pmTrendAvatar}>{initials(stack.author.name)}</span>
          <span className={s.pmTrendName}>{stack.author.name}</span>
        </div>
        <div className={s.pmTrendTitle}>{stack.title}</div>
        {lines.slice(0, 3).map((l, i) => (
          <div key={i} className={s.pmTrendLine}>
            <span className={s.pmTrendNum}>{l.num}</span>
            <span className={s.pmTrendText}>{l.text}</span>
          </div>
        ))}
        {lines.length > 3 && <div className={s.pmTrendMore}>+ {lines.length - 3} more lines</div>}
      </div>
      <div className={s.pmTrendBar}>
        <ActionRow stack={stack} shareLabel />
      </div>
    </div>
  );
}

/**
 * A square profile tile (Profile v2 P4a; 03 "Tile", screenshots 01, 14, 21, 22): a 46 px band in the theme with its
 * emoji and badges, the title (2 lines at most), the first 3 lines (mono, pink numbers), then a count and a meta line.
 * Opens with a tap or Enter. Stacks use GridCard; drafts build one from their summary.
 */
export function Tile({
  emoji,
  color,
  badge,
  title,
  lines,
  count,
  meta,
  metaPink = false,
  onOpen,
  dim = false,
  foot,
  row = false,
  id,
  onMore,
  pressProps,
  move,
  selected,
}: {
  emoji: string;
  color: string;
  badge?: React.ReactNode;
  title: string;
  lines: { num: string; text: string }[];
  count: string;
  meta?: React.ReactNode;
  metaPink?: boolean;
  onOpen: () => void;
  dim?: boolean;
  /** Replaces the meta (a visitor's save button). */
  foot?: React.ReactNode;
  /** Show as list (04): a row with a 42 px theme square, the title, "N lines · meta" and the badge as a tag. */
  row?: boolean;
  /** The Stack's id, for Move mode's hit-testing (data-tile-id). */
  id?: string;
  /** Your own Stacks (P6): the press-and-hold sheet, opened by the Menu key or Shift+F10 on the focused tile, or its ⋯
   *  button (shown only for keyboard focus). */
  onMore?: () => void;
  /** Press-and-hold handlers (useHold). */
  pressProps?: { onPointerDown: (e: React.PointerEvent) => void; onContextMenu: (e: React.MouseEvent) => void; onKeyDown?: (e: React.KeyboardEvent) => void };
  /** Move mode (P6): "pin" a pinned tile that can be dragged, "drag" the one being dragged, "rest" faded. */
  move?: "pin" | "drag" | "rest";
  /** Select mode (P7): whether it's picked (a check circle, a pink outline); tapping it (onOpen) toggles. */
  selected?: boolean;
}) {
  const keys = (e: React.KeyboardEvent) => {
    if (e.target !== e.currentTarget) return;
    if (onMore && (e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey))) {
      e.preventDefault();
      onMore();
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onOpen();
    }
  };
  const more = onMore && (
    <button type="button" className={s.tileMore} aria-label={`More actions for ${title}`} onClick={(e) => (e.stopPropagation(), onMore())} onKeyDown={(e) => e.stopPropagation()}>
      ⋯
    </button>
  );
  const selecting = selected !== undefined;
  const shared = {
    role: selecting ? "checkbox" : "link",
    "aria-checked": selecting ? selected : undefined,
    tabIndex: 0,
    "aria-label": title,
    onClick: onOpen,
    onKeyDown: keys,
    "data-tile-id": id,
    "data-move": move,
    "data-hold": onMore ? "" : undefined,
    "data-selected": selected || undefined,
    ...pressProps,
  };
  const check = selecting && (
    <span className={s.tileCheck} data-on={selected || undefined} aria-hidden>
      {selected && (
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 12.5l4.5 4.5L19 7.5" />
        </svg>
      )}
    </span>
  );
  if (row)
    return (
      <div className={s.tileRow} {...shared}>
        {check}
        <span className={s.tileRowSquare} style={{ background: color }} aria-hidden>
          {emoji}
        </span>
        <span className={s.tileRowText}>
          <span className={s.tileRowTitle}>{title}</span>
          <span className={s.tileRowMeta}>
            {count}
            {meta && (
              <>
                {" · "}
                <span data-pink={metaPink || undefined}>{meta}</span>
              </>
            )}
          </span>
        </span>
        {badge && <span className={s.tileRowTag}>{badge}</span>}
        {more}
      </div>
    );
  return (
    <div className={s.gridCard} {...shared} style={dim ? { opacity: 0.5 } : undefined}>
      {more}
      {check}
      <div className={s.gridStrip} style={{ background: color }}>
        <span aria-hidden>{emoji}</span>
        {badge && <span className={s.gridBadges}>{badge}</span>}
      </div>
      <div className={s.gridTitle}>{title}</div>
      <div className={s.gridLines}>
        {lines.length ? (
          lines.slice(0, 3).map((l, i) => (
            <div key={i} className={s.lineClip}>
              {l.num && <span className={s.gridNum}>{l.num}</span>} {l.text}
            </div>
          ))
        ) : (
          <div className={s.gridEmpty}>No items yet</div>
        )}
      </div>
      <div className={s.gridStats}>
        <span className={s.gridCount}>{count}</span>
        {foot ?? (
          <span className={s.gridMeta} data-pink={metaPink || undefined}>
            {meta}
          </span>
        )}
      </div>
    </div>
  );
}

/** "📌 Pinned" or a dashed "Draft" on a tile's band. */
export const TileBadge = ({ kind }: { kind: "pinned" | "draft" }) => (
  <span className={s.gridBadge} data-kind={kind}>
    {kind === "pinned" ? "📌 Pinned" : "Draft"}
  </span>
);

/**
 * A Stack's profile tile. Your own: the first-published date, or "🔒 Private" / "🔗 Invite Only" in pink, and
 * "📌 Pinned" on the featured one. `saved`: the maker's @handle and a bookmark button on the band that unsaves
 * without opening the Stack (Saved then drops the tile). `row`: the list layout. `repost`: the maker's @handle (no note). `visitor`: the save button.
 */
export function GridCard({
  stack,
  pinned = false,
  visitor = false,
  repost = false,
  saved = false,
  row = false,
  onMore,
  pressProps,
  move,
  onOpen,
  selected,
}: {
  stack: Stack;
  pinned?: boolean;
  visitor?: boolean;
  repost?: boolean;
  saved?: boolean;
  row?: boolean;
  /** Your own Stacks (P6): see Tile. */
  onMore?: () => void;
  pressProps?: { onPointerDown: (e: React.PointerEvent) => void; onContextMenu: (e: React.MouseEvent) => void; onKeyDown?: (e: React.KeyboardEvent) => void };
  move?: "pin" | "drag" | "rest";
  /** Replaces opening the Stack (Move mode: nothing; after a hold: nothing; Select mode: toggles). */
  onOpen?: () => void;
  selected?: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const visibility = useVisibility(stack);
  const a = useStackActions();
  const e = useEngagement(stack);
  const lines = flatten(stack);
  const theme = stackTheme(stack);
  const saveColor = e.saved ? "var(--accent)" : "var(--muted-66)";
  const mine = !visitor && !repost && !saved;
  const meta = repost || saved ? `@${stack.author.handle}` : visibility === "private" ? "🔒 Private" : visibility === "unlisted" ? `🔗 ${VIS.unlisted.label}` : shortDate(stack.published_at ?? stack.created_at);
  return (
    <Tile
      emoji={theme.emoji}
      color={theme.color}
      title={stack.title}
      lines={lines.map((l) => ({ num: l.num, text: l.text }))}
      count={plural(lines.length, "line")}
      meta={meta}
      metaPink={mine && visibility !== "public"}
      onOpen={onOpen ?? (() => router.push(stackPath(stack)))}
      row={row}
      id={stack.id}
      onMore={onMore}
      pressProps={pressProps}
      move={move}
      selected={selected}
      badge={
        saved ? (
          <button
            type="button"
            className={s.gridBookmark}
            aria-pressed={e.saved}
            aria-label={`${e.saved ? "Unsave" : "Save"} ${stack.title}`}
            onClick={(ev) => {
              ev.stopPropagation();
              // Saved drops the tile at once (P12; #21b). A failed unsave puts it back, with the error toast.
              if (e.saved) toast("Removed from Saved");
              a.toggleSave(stack.id, e);
            }}
            onKeyDown={(ev) => ev.stopPropagation()}
          >
            <BookmarkIcon size={15} color="oklch(22% 0.04 300)" filled={e.saved} />
          </button>
        ) : pinned ? (
          <TileBadge kind="pinned" />
        ) : undefined
      }
      foot={
        visitor ? (
          <button
            className={s.gridSave}
            style={{ color: saveColor }}
            onClick={(ev) => {
              ev.stopPropagation();
              a.toggleSave(stack.id, e);
            }}
            aria-pressed={e.saved}
            aria-label={e.saved ? "Unsave" : "Save"}
          >
            <BookmarkIcon size={12} color={saveColor} filled={e.saved} />
            {fmtCount(e.saves)}
          </button>
        ) : undefined
      }
    />
  );
}

export function FollowButton({
  following,
  onClick,
  small,
  className,
  style,
  label = "Follow",
  outline,
}: {
  following: boolean;
  onClick: () => void;
  small?: boolean;
  className?: string;
  style?: React.CSSProperties;
  label?: string;
  /** Follow as an outline (accent text and border on white), so it doesn't dominate the card. Following is unchanged. */
  outline?: boolean;
}) {
  return (
    <button
      className={small ? s.followSmall : className}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      aria-pressed={following}
      style={{
        background: following ? "transparent" : outline ? "oklch(100% 0 0)" : "var(--accent)",
        color: following ? "var(--text-2)" : outline ? "var(--accent)" : "var(--on-accent)",
        border: `1px solid ${following ? "var(--line-4)" : "var(--accent)"}`,
        ...style,
      }}
    >
      {following ? "Following" : label}
    </button>
  );
}

/**
 * Finalize's preview of the Stack as its feed card (create flow v4, V5): the same band, author, title, picks and tags
 * as the feed card, from the draft, with its city. It shows FEED_MAX picks (Q10, agreed Nov 30: the feed's own number),
 * then "See all N picks", which grows this same card; "Show less" shrinks it. Nothing on it is live: the heart,
 * bookmark, comment and Share are drawings, so a draft can't be liked, saved or shared.
 */
export function FeedCardPreview({
  emoji,
  color,
  name,
  handle,
  title,
  description,
  city,
  sections,
  style,
}: {
  emoji: string;
  color: string;
  name: string;
  handle: string;
  title: string;
  description: string;
  city: string;
  sections: Stack["sections"];
  style: Stack["style"];
}) {
  const [all, setAll] = useState(false);
  const lines = flatten({ sections, style });
  const more = lines.length > FEED_MAX;
  const shown = all ? lines : lines.slice(0, FEED_MAX);
  return (
    <article className={`${s.pmFeedCard} ${s.previewFeedCard}`} data-preview-card>
      <div className={s.pmFeedBand}>
        <ThemeBand emoji={emoji} color={color} count={lines.length} end="Just now" />
      </div>
      <div className={s.pmFeedBody}>
        <div className={s.pmAuthorRow}>
          <span className={s.pmAuthorLink}>
            <span className={s.pmAvatar}>{initials(name)}</span>
            <span className={s.pmName}>{name}</span>
            <span className={s.pmHandle}>@{handle}</span>
          </span>
        </div>
        <div className={s.pmTitle}>{title}</div>
        {description && <div className={s.pmDesc}>{description}</div>}
        {city && (
          <span className={s.previewCity}>
            <span aria-hidden>📍</span>
            <span className={s.previewCityName}>{city}</span>
          </span>
        )}
        <div style={{ height: 16 }} />
        <FeedPickRows lines={shown} says="You say" />
        {more && (
          <button type="button" className={s.previewSeeAll} aria-expanded={all} onClick={() => setAll((v) => !v)}>
            {all ? "Show less" : `See all ${lines.length} picks`}
            <span aria-hidden>{all ? "↑" : "↓"}</span>
          </button>
        )}
        <div style={{ height: 14 }} />
      </div>
      {/* The feed's action row, drawn only: a draft can't be liked, saved, commented on or shared. */}
      <div className={`${s.actions} ${s.previewActions}`} aria-hidden data-preview-actions>
        <span className={s.action}>
          <span className={s.heart}>♡</span>
        </span>
        <span className={s.action}>
          <BookmarkIcon size={16} color="var(--muted-66)" filled={false} />
        </span>
        <span className={s.action}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--muted-66)" strokeWidth="2" strokeLinejoin="round">
            <path d="M4 5h16v11H9l-5 4z" />
          </svg>
        </span>
        <span className={s.copy}>
          Share
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
            <path d="M7 17L17 7M9 7h8v8" />
          </svg>
        </span>
      </div>
    </article>
  );
}
