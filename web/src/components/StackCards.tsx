"use client";

import { TagLabel } from "@/components/TagLabel";
import { CommissionTag } from "./Commission";
import { stackCommission, stackLinkKeys, type Commission } from "@/lib/commission";
import { RemixMark } from "./RemixMark";
import Link from "next/link";
import { useRouter } from "@/lib/router";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { COMMENT_COUNT_FROM, fetchComments, MAX_COMMENT, postComment, thread, threadRoot } from "@/lib/comments";
import { DeletedLine, useCommentDelete } from "./CommentDelete";
import { CommentReportButton, HiddenNote, useReport } from "./ReportSheet";
import { commentsHeading, type FlatLine, flatten, fmtCount, initials, plural, shortDate, stackDates, stackDays, stackTheme, suggestColor, tagInfo, timeAgo } from "@/lib/format";
import { useCommentLikes } from "@/lib/commentLikes";
import type { PickMatch } from "@/lib/searchMatch";
import { BAR_PATHS } from "@/lib/barIcons";
import { usePullToClose } from "@/lib/usePullToClose";
import { DateGutter, DateRange, TimeLine } from "./PickDates";
import { BarIcon } from "./BarIcons";
import { useEngagement, useVisibility } from "@/lib/store";
import type { Comment, FeedItem, Mention, Stack } from "@/lib/types";
import { createClient } from "@/lib/supabase/client";
import { useStackActions } from "@/lib/useStackActions";
import { useAuth, useResume, useToast } from "./AppProviders";
import BackOverlay from "./BackOverlay";
import CommentBody from "./CommentBody";
import { BookmarkIcon, ShareIcon } from "./icons";
import { MentionList, useMentions } from "./Mentions";
import { RepostButton, RepostGlyph } from "./Repost";
import { ShareButton } from "./Share";
import { DescriptionText, LineMarker, LinkedText, PickHead } from "./StackView";
import { sortTags, themed } from "./ThemedStack";
import { VIS } from "./Visibility";
import s from "./Cards.module.css";
import { stackPath } from "@/lib/links";
import { useBrowseOpen } from "@/lib/reader";
import Avatar from "@/components/Avatar";
import CommentCharacter from "@/components/CommentCharacter";
import { ThemeEmoji } from "@/components/ThemeEmoji";

const stop = (e: React.SyntheticEvent) => e.stopPropagation();
/** Show all on a card: a plain click opens it like the card (with its list); a new-tab click stays a link. */
const openInList = (e: React.MouseEvent, open: () => void) => {
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
  e.preventDefault();
  open();
};

/** Props for a clickable card that opens the stack. */
function useOpen(stack: Stack) {
  const router = useRouter();
  // In a list (the feed, Explore's results: Stack browsing pack), it opens with the list as its sequence.
  const inList = useBrowseOpen();
  const open = () => (inList ? inList(stack) : router.push(stackPath(stack)));
  return {
    role: "link",
    tabIndex: 0,
    "data-tile-id": stack.id,
    onClick: open,
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.target === e.currentTarget && e.key === "Enter") open();
    },
  } as const;
}

/**
 * The action bar's buttons (handoff, Dec 4): 💬 · ♡ · 🔖 · ↻ · Share, with counts on all but Share (the
 * curved arrow, no word). The feed card lays them out evenly in its bar; the Stack page puts them in its own bar,
 * with Remix (`remix`) before Share. 💬 opens the comments (`comments.onOpen`).
 */
export function StackBarButtons({
  stack,
  comments,
  commentButton,
  onPrivateShare,
  onSave,
  compact,
  likesOnly,
}: {
  stack: Stack;
  comments: { count: number; onOpen: () => void; open?: boolean };
  /** The 💬 button, where focus goes back to when the comments close. */
  commentButton?: React.Ref<HTMLButtonElement>;
  /** Your own Private Stack: Share asks you to change who can see it instead (the Stack page's visibility prompt). */
  onPrivateShare?: () => void;
  /** The Stack page: Save asks first (Save Stack / Choose picks, Phase 4); the feed card saves at once. */
  onSave?: () => void;
  /** The cards' smaller row (owner, Dec 12): a count of 0 shows no number. */
  compact?: boolean;
  /** Explore's Trending cards (Javonie, Dec 16): only comments and likes. */
  likesOnly?: boolean;
}) {
  const e = useEngagement(stack);
  const a = useStackActions();
  const count = (n: number) => (compact && !n ? null : fmtCount(n));
  // Screen readers hear the number shown beside the icon too: "Like, 12".
  const named = (word: string, n: number) => (compact && !n ? word : `${word}, ${fmtCount(n)}`);
  return (
    <>
      <button ref={commentButton} type="button" className={s.barItem} onClick={comments.onOpen} aria-expanded={comments.open} aria-label={comments.count ? plural(comments.count, "comment") : "Add a comment"}>
        <BarIcon kind="comment" size={compact ? 16 : 18} />
        {count(comments.count)}
      </button>
      <button type="button" className={s.barItem} data-on={e.liked || undefined} onClick={() => a.toggleLike(stack.id, e)} aria-pressed={e.liked} aria-label={named("Like", e.likes)}>
        <BarIcon kind="like" on={e.liked} size={compact ? 16 : 18} />
        {count(e.likes)}
      </button>
      {likesOnly ? null : (
        <>
      <button type="button" className={s.barItem} data-on={e.saved || undefined} onClick={onSave ?? (() => a.toggleSave(stack.id, e))} aria-pressed={e.saved} aria-label={named("Save", e.saves)}>
        <BarIcon kind="save" on={e.saved} size={compact ? 16 : 18} />
        {count(e.saves)}
      </button>
      <RepostButton stack={stack} className={s.barItem} count={count} named={named} glyph={(_color, on) => <BarIcon kind="repost" on={on} size={compact ? 16 : 18} />} />
      <ShareButton stack={stack} className={s.barShare} size={compact ? 16 : 18} onPrivate={onPrivateShare} />
        </>
      )}
    </>
  );
}

/** A feed card, with "Maya reposted" above it in the Following feed (pack Dec 23): the repost icon, the most recent
 *  reposter's photo and who reposted it; the label opens that person's profile. When nobody the viewer follows
 *  reposted it, "You reposted" follows the viewer's live repost state. */
export function FeedCard({ stack, following = false, match = null }: { stack: FeedItem; following?: boolean; match?: PickMatch | null }) {
  const { authorHref } = useStackActions();
  const { viewer } = useAuth();
  const { reposted } = useEngagement(stack);
  const rp = stack.repost;
  const you = !!rp && rp.by.length === 0 && reposted && !!viewer;
  if (!rp || (!rp.by.length && !you)) return <FeedCardBody stack={stack} following={following} match={match} />;
  const first = you ? { id: viewer.id, handle: viewer.handle, name: viewer.name, photo: viewer.photo } : rp.by[0];
  const second = rp.by[1];
  // Only the names shorten with "…"; "and 2 others reposted" always shows whole.
  const name = (n: string) => <span className={s.feedRepostName}>{n}</span>;
  const fixed = (t: string) => <span className={s.feedRepostWord}>{t}</span>;
  return (
    <div className={s.feedItem}>
      <Link href={authorHref(first)} className={s.feedRepostLabel}>
        <RepostGlyph size={15} width={2.4} color="var(--c-pink)" />
        <Avatar className={s.feedRepostPhoto} name={first.name} photo={first.photo} hidden style={{ "--av": suggestColor(first.id) } as React.CSSProperties} />
        {you ? fixed("You") : name(shortName(first.name))}
        {!you && rp.count === 2 && second && (
          <>
            {fixed("\u00a0and\u00a0")}
            {name(shortName(second.name))}
          </>
        )}
        {fixed(`${!you && rp.count > 2 ? `\u00a0and ${rp.count - 1} others` : ""}\u00a0reposted`)}
      </Link>
      <FeedCardBody stack={stack} following={following} match={match} />
    </div>
  );
}

/** A reposter's name in the label: their display name, or its first word when it's long. */
function shortName(name: string) {
  const n = name.trim();
  return n.length > 14 ? n.split(/\s+/)[0] : n;
}

/** A feed card's picks, in the Stack page's style: section headings, numbers or bullets, heading, subheading, links and
 *  the pick's first tag (handoff, Dec 4: no "___ says"). Shared by the feed card and Finalize's preview of it. */
function FeedPickRows({ lines, allTags = false }: { lines: FlatLine[]; allTags?: boolean }) {
  // Dates (10g): a Stack with none looks exactly as before.
  const dated = !!stackDates(lines);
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
              {dated ? <DateGutter ln={l} numClass={themed.pmNum} bulletClass={themed.pmBullet} /> : <LineMarker ln={l} numClass={themed.pmNum} bulletClass={themed.pmBullet} />}
              <div className={themed.pmLineBody}>
                {l.head && (
                  <div className={l.format === "text" ? themed.pmPara : themed.pmHead} data-regular={l.regular || undefined}>
                    <PickHead ln={l} />
                  </div>
                )}
                <TimeLine ln={l} />
                {/* Links sit in the text (owner, Dec 13): no pills under the pick. */}
                {(l.note || l.noteParts.length > 0) && (
                  <div className={themed.pmSub}>
                    <LinkedText parts={l.noteParts} text={l.note} bold={false} />
                  </div>
                )}
                {!!l.tags?.length && (
                  <div className={themed.pmTags}>
                    {sortTags(l.tags)
                      .slice(0, allTags ? undefined : 1)
                      .map((tag) => (
                        <span key={tag} className={themed.pmTag} data-group={tagInfo(tag).group || "own"}>
                          <TagLabel tag={tag} stars={12} />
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

/** How tall a feed card's content (title, description, picks) may be (owner: 515 px from Dec 4, 280 px from Dec 10;
 *  334 px from Dec 12, when the creator row moved into a smaller band: the 54 px saved (a 52 px band and a 48 px creator
 *  row became a 46 px band) go to the content, so the card is as tall as before). */
export const FEED_CAP = 334;
/** Finalize's preview card keeps the earlier limit (owner, Dec 10: only the feed cards change). */
const PREVIEW_CAP = 515;

/**
 * Where a feed card's content stops (handoff, Dec 4): at the bottom of the last whole line of text that fits in `cap`
 * px, never through a line. Returns null when everything fits; otherwise the height to show and the last line's top
 * and height, for "… See all →" at its end. Measures the text's line boxes, again on resize and once fonts load.
 */
function useLineCap(content: React.RefObject<HTMLElement | null>, cap: number, on = true) {
  const [cut, setCut] = useState<{ height: number; top: number; line: number } | null>(null);
  useLayoutEffect(() => {
    const el = content.current;
    if (!el || !on) return;
    const measure = () => {
      const base = el.getBoundingClientRect().top;
      if (el.getBoundingClientRect().height <= cap) return setCut(null);
      const rects: { top: number; bottom: number }[] = [];
      const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      const range = document.createRange();
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        if (!n.textContent?.trim()) continue;
        // A pill (a tag or link: an inline box with a border) is one line, border included, so it's never cut.
        const host = n.parentElement?.closest<HTMLElement>("[class*=pmTag], a, button");
        // (In a row of tags a pill is a flex item, so its display reads "flex"; a link inside a sentence stays "inline".)
        if (host && el.contains(host) && getComputedStyle(host).display !== "inline") {
          const r = host.getBoundingClientRect();
          rects.push({ top: r.top - base, bottom: r.bottom - base });
          continue;
        }
        range.selectNodeContents(n);
        for (const r of range.getClientRects()) if (r.height > 0 && r.width > 0) rects.push({ top: r.top - base, bottom: r.bottom - base });
      }
      // The lowest line bottom within the cap that no other line runs across.
      const bottoms = [...new Set(rects.map((r) => Math.round(r.bottom * 2) / 2))].filter((b) => b <= cap).sort((x, y) => y - x);
      const end = bottoms.find((b) => !rects.some((r) => r.top < b - 1 && r.bottom > b + 1));
      if (end === undefined) return setCut(null);
      const onLine = rects.filter((r) => Math.abs(r.bottom - end) <= 1);
      const line = Math.max(...onLine.map((r) => r.bottom - r.top));
      setCut((c) => (c && c.height === end + 3 && c.top === end - line ? c : { height: end + 3, top: end - line, line }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    document.fonts?.ready.then(measure);
    return () => ro.disconnect();
  }, [content, cap, on]);
  return on ? cut : null;
}

/** "…" at the end of the last line a card shows when there's more (owner, Dec 12: no fade, no "See all"), on the
 *  card's colour so it reads over the end of that line. Placed by useLineCap. */
function MoreDots({ cut }: { cut: { top: number; line: number } }) {
  return (
    <span className={s.moreDots} style={{ top: cut.top, height: cut.line }} aria-hidden>
      …
    </span>
  );
}

/** "Show all {count} →" on the right of a card's bottom row (owner, Dec 12): the arrow points right, in red; the words
 *  and the arrow are one target. */
function ShowAllLabel({ count }: { count?: number }) {
  return (
    <>
      {/* "All {count}" (pack picture 01), and only the arrow in a tight row. */}
      <span className={s.showAllWords}>
        <span className={s.showAllShort}>All</span>
        {count === undefined ? "" : ` ${count}`}
      </span>
      <svg className={s.showAllArrow} width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M5 12h14M13 6l6 6-6 6" />
      </svg>
    </>
  );
}

/**
 * A card's coloured band (owner, Dec 12; handoff feed-card-prompt.md, then the owner's changes): one white pill on the
 * left with the creator (avatar and name, no @handle) and the picks count as "{emoji} {count}" ("N picks" for screen
 * readers). No follow button on cards (owner, Dec 12); the Stack page passes `follow` for a small round button on the
 * band's far right: "+" to follow, "✓" once you follow, which unfollows. `href` makes the creator open their profile; the rest of the band opens the
 * Stack (`open`).
 */
export function CardBand({
  emoji,
  color,
  count,
  author,
  href,
  follow,
  remix,
  commission,
  commissionPreview = false,
  open,
  rank,
}: {
  emoji: string;
  color: string;
  count: number;
  /** Explore's Trending cards: the card's place in the row ("#1"; Explore pack 01). */
  rank?: number;
  author: { name: string; handle: string; photo?: string | null };
  href?: string;
  follow?: { following: boolean; onToggle: () => void } | null;
  /** A remix's original (10i): the remix button, before the follow button. */
  remix?: string | null;
  /** "Earns commission" (commission pack): the tag at the row's right end, after the remix button. `commissionPreview`:
   *  Finalize's preview, where it only shows. */
  commission?: Commission | null;
  commissionPreview?: boolean;
  open?: Record<string, unknown>;
}) {
  const who = (
    <>
      <Avatar className={s.bandAvatar} name={author.name} photo={author.photo} />
      <span className={s.bandName}>{author.name}</span>
    </>
  );
  return (
    <div {...open} className={s.cardBand} style={{ "--band": color } as React.CSSProperties} data-card-band>
      <span className={themed.pmWallShort} aria-hidden>
        {Array(24).fill(emoji).join("")}
      </span>
      <span className={s.bandWho}>
        {href ? (
          <Link href={href} className={s.bandWhoLink} onClick={stop} onKeyDown={stop}>
            {who}
          </Link>
        ) : (
          <span className={s.bandWhoLink}>{who}</span>
        )}
        <span className={s.bandCount}>
          <span aria-hidden><ThemeEmoji e={emoji} /></span>
          {count}
          <span className="sr-only"> {count === 1 ? "pick" : "picks"}</span>
        </span>
      </span>
      {remix && <RemixMark originalId={remix} iconOnPhone={!!commission} />}
      {commission && (
        <span className={s.bandCommission}>
          <CommissionTag commission={commission} preview={commissionPreview} />
        </span>
      )}
      {follow && (
        <button
          type="button"
          className={s.bandFollow}
          data-on={follow.following || undefined}
          aria-label={`${follow.following ? "Unfollow" : "Follow"} ${author.name}`}
          onClick={(e) => {
            e.stopPropagation();
            follow.onToggle();
          }}
          onKeyDown={stop}
        >
          {follow.following ? (
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M5 12.5l4.5 4.5L19 7.5" />
            </svg>
          ) : (
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" aria-hidden>
              <path d="M12 4.5v15M4.5 12h15" />
            </svg>
          )}
        </button>
      )}
      {rank !== undefined && (
        <span className={s.bandRank} aria-label={`Number ${rank} trending`}>
          #{rank}
        </span>
      )}
    </div>
  );
}

/**
 * A feed card, as in the design (Party Mode; handoff Dec 4): the theme band ("{emoji} N picks" on the right, no date),
 * the author with Follow, the title and picks in the Stack page's style up to the height limit ("… See all →" on the
 * last line shown), then the action bar; 💬 opens the comments in a sheet.
 */
/**
 * A card's comments: the count, the 💬 button's state and the comments sheet (the feed card and Explore's Trending
 * cards). A Stack that came with its comments (the feed) shows them at once; one that came with only their count
 * (Trending) reads them the first time the sheet opens and keeps them while the card is on screen. Signed out, posting
 * asks to sign in and keeps what was typed for afterwards.
 */
function useCardComments(stack: Stack) {
  const { viewer, requireAuth } = useAuth();
  const toast = useToast();
  const [comments, setComments] = useState<Comment[] | null>(stack.comments ?? null);
  // How many the viewer may see: the count the card came with, then the exact count once read, plus their own posts.
  const [total, setTotal] = useState(stack.comments?.length ?? stack.comment_count ?? 0);
  // A reply to start once the comments are read (back from Google), kept until a read succeeds.
  const pendingReply = useRef<string | null>(null);
  const [loadState, setLoadState] = useState<"loading" | "failed" | null>(null);
  const loading = useRef<Promise<Comment[] | null> | null>(null);
  const [sheet, setSheet] = useState(false);
  const commentButton = useRef<HTMLButtonElement>(null);
  const [draft, setDraft] = useState("");
  const [replyTo, setReplyTo] = useState<{ id: string; handle: string } | null>(null);
  const [posting, setPosting] = useState(false);
  // Your own comments, and every comment on your own Stack, can be deleted, with Undo (12c-1); the count follows.
  const report = useReport();
  const del = useCommentDelete(
    stack.author.id,
    (f) => setComments((c) => (c ? f(c) : c)),
    (delta) => setTotal((n) => Math.max(0, n + delta)),
  );

  /** The comments, read once if the card came without them. */
  function ensureLoaded(): Promise<Comment[] | null> {
    if (comments) return Promise.resolve(comments);
    if (!loading.current) {
      setLoadState("loading");
      loading.current = fetchComments(createClient(), stack.id).then((read) => {
        if (!read) {
          loading.current = null;
          setLoadState("failed");
          return null;
        }
        setComments(read.comments);
        setTotal(read.total);
        setLoadState(null);
        const replyId = pendingReply.current;
        pendingReply.current = null;
        const c = replyId ? read.comments.find((x) => x.id === replyId) : null;
        if (c) beginReply(c);
        return read.comments;
      });
    }
    return loading.current;
  }

  // Replies attach to the top-level comment and start with the person's @handle, so they're notified.
  const beginReply = (c: Comment) => {
    const handle = c.author?.handle;
    setReplyTo({ id: threadRoot(c), handle: handle ?? "deleted" });
    if (handle && handle !== viewer?.handle) setDraft((d) => (d.includes(`@${handle}`) ? d : `@${handle} ${d}`.slice(0, MAX_COMMENT)));
  };

  // Back from a Google sign-in started by commenting or replying: the sheet opens again with what was typed, and a
  // reply is started on the same comment once the comments are read (after Try again, if the first read fails).
  useResume(
    `comment:${stack.id}`,
    (commentId, state) => {
      setSheet(true);
      const typed = (state as { draft?: unknown } | null)?.draft;
      if (typeof typed === "string") setDraft(typed);
      const c = commentId && comments ? comments.find((x) => x.id === commentId) : null;
      if (c) beginReply(c);
      else {
        pendingReply.current = commentId || null;
        void ensureLoaded();
      }
    },
    () => ({ draft }),
  );

  /** Posts the draft; true once it's in. Signed out: false, after asking to sign in (the sheet closes first). */
  async function post(): Promise<boolean> {
    const body = draft.trim();
    if (!body || posting || !viewer || !comments) return false;
    setPosting(true);
    const data = await postComment(createClient(), stack.id, body, replyTo?.id ?? null);
    setPosting(false);
    if (!data) {
      toast("Couldn't post your comment. Try again.");
      return false;
    }
    setComments((c) => [...(c ?? []), { ...data, author: { handle: viewer.handle, name: viewer.name, photo: viewer.photo } }]);
    setTotal((n) => n + 1);
    setDraft("");
    setReplyTo(null);
    return true;
  }

  const bar = {
    count: total,
    onOpen: () => {
      setSheet(true);
      void ensureLoaded();
    },
    open: sheet,
  };
  const sheetEl = sheet && (
    <BackOverlay name="feedComments" onClosed={() => setSheet(false)} returnTo={commentButton}>
      {(close) => (
        <FeedCommentsSheet
          title={stack.title}
          stackId={stack.id}
          comments={comments ?? []}
          loadState={comments ? null : (loadState ?? "loading")}
          onRetry={() => void ensureLoaded()}
          draft={draft}
          setDraft={setDraft}
          replyTo={replyTo}
          clearReply={() => setReplyTo(null)}
          posting={posting}
          onReply={(c) => requireAuth(() => beginReply(c), "Sign in to reply.", `comment:${stack.id}:${c.id}`)}
          onPost={async () => {
            // Signed out: the sheet closes and sign-in opens; what was typed stays for afterwards.
            if (!viewer) return close(() => requireAuth(null, "Sign in to comment.", `comment:${stack.id}`));
            return post();
          }}
          onDone={() => close()}
          del={del}
          onReport={(c) => report.open({ type: "comment", id: c.id })}
        />
      )}
    </BackOverlay>
  );
  return {
    bar,
    commentButton,
    sheet: (
      <>
        {sheetEl}
        {report.sheet}
      </>
    ),
  };
}

// (`following` is still passed by the feeds; the card has no follow button since Dec 12.)
function FeedCardBody({ stack, match = null }: { stack: Stack; following?: boolean; match?: PickMatch | null }) {
  const open = useOpen(stack);
  const { authorHref } = useStackActions();
  const theme = stackTheme(stack);
  const lines = flatten(stack);
  const contentRef = useRef<HTMLDivElement>(null);
  const cut = useLineCap(contentRef, FEED_CAP);
  const comments = useCardComments(stack);
  const barRef = useRef<HTMLDivElement>(null);
  useTightRow(barRef);

  return (
    <article className={s.pmFeedCard}>
      <CardBand emoji={theme.emoji} color={theme.color} count={lines.length} author={stack.author} href={authorHref(stack.author)} remix={stack.forked_from_id} commission={stackCommission(stack)} open={open} />
      <div className={s.pmFeedBody}>
        <div {...open} className={s.feedOpen}>
          <div className={s.pmClip} style={{ maxHeight: cut ? cut.height : undefined }}>
            <div ref={contentRef}>
              <div className={s.pmTitle}>{stack.title}</div>
              {/* Explore search only: the pick that matched, right under the title (lib/searchMatch.ts). */}
              {match && (
                <div className={s.searchMatch} data-search-match={match.index}>
                  <span className={s.searchMatchNum} aria-label={`Pick ${match.index + 1}:`}>{String(match.index + 1).padStart(2, "0")}</span>
                  <span className={s.searchMatchHead}>{match.heading}</span>
                  {match.context && <span className={s.searchMatchContext}> · {match.context}</span>}
                </div>
              )}
              {stack.description && (
                <div className={s.pmDesc}>
                  <DescriptionText text={stack.description} mentions={stack.description_mentions} />
                </div>
              )}
              <DateRange text={stackDates(lines)} days={stackDays(lines)} />
              {/* Gap above the first pick: 4px (option C, Javonie Dec 16; feed only, was 16). */}
              <div style={{ height: 4 }} />
              <FeedPickRows lines={lines} />
            </div>
            {cut && <MoreDots cut={cut} />}
          </div>
          <div style={{ height: 14 }} />
        </div>
      </div>
      <div ref={barRef} className={`${s.actions} ${s.barRow} ${s.barCompact}`} onClick={stop}>
        <div className={s.barGroup}>
          <StackBarButtons stack={stack} comments={comments.bar} commentButton={comments.commentButton} compact />
        </div>
        <Link href={stackPath(stack)} className={s.showAll} aria-label={`Show all ${lines.length} picks`} onClick={(e) => openInList(e, open.onClick)}>
          <ShowAllLabel count={lines.length} />
        </Link>
      </div>
      {comments.sheet}
    </article>
  );
}

/**
 * The feed's comments sheet (handoff, Dec 4): over the feed, 58% of the screen; Comments and Done, "on {title}", the
 * comments with replies, and Add a comment with Post (Enter posts). A new comment lands at the bottom, scrolled to.
 */
function FeedCommentsSheet({
  title,
  stackId,
  comments,
  loadState = null,
  onRetry,
  draft,
  setDraft,
  replyTo,
  clearReply,
  posting,
  onReply,
  onPost,
  onDone,
  del,
  onReport,
}: {
  title: string;
  stackId: string;
  /** Still reading the comments, or couldn't (Try again calls onRetry). */
  loadState?: "loading" | "failed" | null;
  onRetry?: () => void;
  comments: Comment[];
  draft: string;
  setDraft: (v: string) => void;
  replyTo: { id: string; handle: string } | null;
  clearReply: () => void;
  posting: boolean;
  onReply: (c: Comment) => void;
  onPost: () => Promise<boolean | void> | void;
  onDone: () => void;
  /** Deleting comments (12c-1): the trash button, the inline confirm and the Undo bar. */
  del?: Pick<ReturnType<typeof useCommentDelete>, "trash" | "confirm" | "undoBar">;
  /** Report a comment (others' comments only; reports MVP, Dec 17). */
  onReport?: (c: Comment) => void;
}) {
  const list = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const mentions = useMentions(draft, setDraft);
  const { viewer, requireAuth } = useAuth();
  const toast = useToast();
  // Pull the sheet down to close it (Javonie, Dec 15); a tap outside closes it too.
  const sheetBox = useRef<HTMLDivElement>(null);
  usePullToClose(sheetBox, true, onDone);
  // Plain (pack 18): the ♡ and its count on each comment, as on the Stack page's sheet.
  const likes = useCommentLikes(loadState ? null : comments.map((c) => c.id), viewer?.id ?? null);
  const like = (id: string) => requireAuth(() => void likes.toggle(id).then((ok) => ok || toast("Couldn't like that comment. Try again.")), "Sign in to like comments.");
  // -1 until the comments are read, so the ones arriving then don't count as new.
  const count = useRef(loadState ? -1 : comments.length);
  // A new comment: scroll the list to it.
  useEffect(() => {
    if (loadState) return;
    if (count.current >= 0 && comments.length > count.current) list.current?.scrollTo({ top: list.current.scrollHeight });
    count.current = comments.length;
  }, [comments.length, loadState]);
  // Replying puts the cursor in the box.
  useEffect(() => {
    if (replyTo) input.current?.focus();
  }, [replyTo]);
  const ready = !!draft.trim() && !posting && !loadState;
  return (
    <div className={s.fcScrim} onClick={onDone}>
      <div ref={sheetBox} className={s.fcSheet} onClick={stop} role="dialog" aria-modal="true" aria-labelledby="feed-comments-title" tabIndex={-1}>
        <div className={s.fcHead}>
          <div className={s.fcGrabber} />
          <div className={s.fcTitleRow}>
            <span id="feed-comments-title" className={s.fcTitle}>
              {commentsHeading(comments.length)}
            </span>
          </div>
        </div>
        <div ref={list} className={s.fcList}>
          {loadState === "loading" ? (
            <div className={s.fcEmpty} role="status">
              <div className={s.fcEmptyText}>Loading comments…</div>
            </div>
          ) : loadState === "failed" ? (
            <div className={s.fcEmpty} role="alert">
              <div className={s.fcEmptyTitle}>Couldn&apos;t load comments</div>
              <button type="button" className={s.replyButton} onClick={onRetry}>
                Try again
              </button>
            </div>
          ) : comments.length === 0 ? (
            <CommentCharacter stackId={stackId} signedOut={viewer ? undefined : { hasComments: false }} />
          ) : (
            thread(comments).map((row) => {
              if (row.deleted !== undefined) return <DeletedLine key={`deleted-${row.deleted}`} />;
              const { comment: c, isReply } = row;
              return (
                <div key={c.id} className={`${s.fcComment} ${isReply ? s.fcReply : ""}`}>
                  <Avatar
                    className={s.fcInitial}
                    name={c.author?.name ?? ""}
                    photo={c.author?.photo}
                    text={<span className={s.plFcShow}>{c.author?.name ? initials(c.author.name) : (c.author?.handle ?? "?").charAt(0).toUpperCase()}</span>}
                    style={{ "--av": suggestColor(c.author_id ?? c.author?.handle ?? "?") } as React.CSSProperties}
                  />
                  <div className={s.fcBody}>
                    <div className={s.fcTop}>
                      <div className={s.fcAuthor}>
                        <span className={s.plFcShow}>
                          {c.author?.name || `@${c.author?.handle ?? "deleted"}`}
                          <span className={s.plFcTime}> · {timeAgo(c.created_at ?? null)}</span>
                        </span>
                      </div>
                      {del?.trash(c)}
                    </div>
                    {del?.confirm(c) ?? (
                      <>
                        <div className={s.fcText}>
                          <CommentBody text={c.body} linkClass={s.mention} />
                        </div>
                        {c.hidden_at && <HiddenNote what="comment" />}
                        <button type="button" className={s.replyButton} onClick={() => onReply(c)}>
                          Reply
                        </button>
                        {onReport && viewer && c.author_id !== viewer.id && <CommentReportButton className={s.replyButton} onClick={() => onReport(c)} />}
                        <span className={s.plFcShow}>
                          <button
                            type="button"
                            className={`${s.plFcLike} ${likes.get(c.id).liked ? s.plFcLikeOn : ""}`}
                            onClick={() => like(c.id)}
                            aria-pressed={likes.get(c.id).liked}
                            aria-label={likes.get(c.id).liked ? "Unlike comment" : "Like comment"}
                          >
                            <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden>
                              <path d={BAR_PATHS.like} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
                            </svg>
                            {likes.get(c.id).count > 0 && <span>{likes.get(c.id).count}</span>}
                          </button>
                        </span>
                      </>
                    )}
                  </div>
                </div>
              );
            })
          )}
          {del?.undoBar}
        </div>
        {replyTo && (
          <div className={s.fcReplying}>
            Replying to <span className={s.mention}>@{replyTo.handle}</span>
            <button type="button" className={s.replyingClear} onClick={clearReply} aria-label="Cancel reply">
              ×
            </button>
          </div>
        )}
        <form
          className={s.fcForm}
          onSubmit={(ev) => {
            ev.preventDefault();
            if (draft.trim()) void onPost();
          }}
        >
          <MentionList {...mentions} />
          {viewer && <Avatar className={s.plFcAvatar} name={viewer.name ?? ""} photo={viewer.photo} hidden style={{ "--av": suggestColor(viewer.id) } as React.CSSProperties} />}
          <input
            ref={input}
            className={s.fcInput}
            value={draft}
            maxLength={MAX_COMMENT}
            onChange={(e) => {
              setDraft(e.target.value);
              mentions.track(e.target);
            }}
            onKeyDown={(e) => mentions.onKeyDown(e)}
            onBlur={mentions.close}
            placeholder={replyTo ? "Write a reply…" : "Add a comment"}
            aria-label={replyTo ? `Reply to @${replyTo.handle}` : `Comment on ${title}`}
          />
          <button type="submit" className={s.fcPost} disabled={!ready} data-ready={ready || undefined} aria-label="Post">
            <span className={s.plFcShow}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M12 19V5M5.5 11.5 12 5l6.5 6.5" />
              </svg>
            </span>
          </button>
        </form>
        {draft.length >= COMMENT_COUNT_FROM && <div className={s.fcCount}>{MAX_COMMENT - draft.length} left</div>}
      </div>
    </div>
  );
}

/**
 * Trending's 268 px row with large counts (Dec 12): when the counts don't fit beside their icons with "Show all →",
 * the row is marked `data-tight` and each count sits under its icon instead, so all five buttons and Show all stay
 * whole and apart. Measured without the mark each time the counts change (a like, a save) or the row resizes; the
 * mark is set on the DOM directly (React doesn't own it), so measuring never re-renders.
 */
function useTightRow(row: React.RefObject<HTMLDivElement | null>) {
  useLayoutEffect(() => {
    const el = row.current;
    const group = el?.querySelector<HTMLElement>("[class*=barGroup]");
    if (!el || !group) return;
    const measure = () => {
      el.removeAttribute("data-tight");
      if (group.scrollWidth > group.clientWidth + 0.5) el.setAttribute("data-tight", "");
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    const mo = new MutationObserver(measure);
    mo.observe(group, { subtree: true, childList: true, characterData: true });
    document.fonts?.ready.then(measure);
    return () => {
      ro.disconnect();
      mo.disconnect();
    };
  }, [row]);
}

/** Explore's Trending cards (Explore pack 01; Javonie, Dec 16): the band (the creator, "{emoji} N" and the rank), the
 *  title close under it, the first 2 picks, then comments, likes and "All →". Comments come as a count and load on
 *  first open. */
export function TrendingCard({ stack, rank }: { stack: Stack; rank?: number }) {
  const open = useOpen(stack);
  const { authorHref } = useStackActions();
  const theme = stackTheme(stack);
  const lines = flatten(stack);
  const comments = useCardComments(stack);
  return (
    <div className={s.pmTrending}>
      <CardBand emoji={theme.emoji} color={theme.color} count={lines.length} author={stack.author} href={authorHref(stack.author)} open={open} rank={rank} />
      <div {...open} className={s.pmTrendBody}>
        <div className={s.pmTrendTitle}>{stack.title}</div>
        {lines.slice(0, 2).map((l, i) => (
          <div key={i} className={s.pmTrendLine}>
            <span className={s.pmTrendNum}>{l.num}</span>
            <span className={s.pmTrendText}>{l.text}</span>
          </div>
        ))}
      </div>
      {/* Comments, likes and the expand button only (Javonie, Dec 16), each count beside its icon. */}
      <div className={`${s.actions} ${s.barRow} ${s.barCompact} ${s.pmTrendBar}`} onClick={stop}>
        <div className={s.barGroup}>
          <StackBarButtons stack={stack} comments={comments.bar} commentButton={comments.commentButton} compact likesOnly />
        </div>
        <Link href={stackPath(stack)} className={s.showAll} aria-label={`Show all ${lines.length} picks`} onClick={(e) => openInList(e, open.onClick)}>
          <ShowAllLabel />
        </Link>
      </div>
      {comments.sheet}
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
  plMeta,
  plAction,
  plDraft = false,
  plBar,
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
  /** Plain look only: the grid tile's one line under the title ("4 picks · Learning"), in place of the lines and stats. */
  plMeta?: string;
  /** Plain look only: a pink line under it ("Continue editing →", pack 16). */
  plAction?: string;
  /** Plain look only: a draft's dashed outline (pack 16). */
  plDraft?: boolean;
  /** Plain look only: a list's progress bar under its counts, 0 to 1 (profile tabs pack, Dec 31). */
  plBar?: number;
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
          <ThemeEmoji e={emoji} />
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
    <div className={s.gridCard} {...shared} data-pl-meta={plMeta ? "" : undefined} data-pl-draft={plDraft || undefined} style={dim ? { opacity: 0.5 } : undefined}>
      {more}
      {check}
      <div className={s.gridStrip} style={{ background: color }}>
        <span aria-hidden><ThemeEmoji e={emoji} /></span>
        {badge && <span className={s.gridBadges}>{badge}</span>}
      </div>
      {/* Plain look (pack 03): a colour strip on top, the emoji in its own square. */}
      <span className={s.plTileEmoji} style={{ background: color }} aria-hidden>
        <ThemeEmoji e={emoji} />
      </span>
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
      {plMeta && <div className={s.plTileMeta}>{plMeta}</div>}
      {plAction && <div className={s.plTileAction}>{plAction}</div>}
      {plBar !== undefined && (
        <div className={s.plTileBar} aria-hidden>
          <span style={{ width: `${Math.round(plBar * 100)}%`, background: color }} />
        </div>
      )}
    </div>
  );
}

/** "📌 Pinned" or a dashed "Draft" on a tile's band. */
export const TileBadge = ({ kind }: { kind: "pinned" | "draft" | "private" | "unlisted" }) => (
  <span className={s.gridBadge} data-kind={kind}>
    {kind === "pinned" ? "📌 Pinned" : kind === "draft" ? "Draft" : kind === "private" ? "🔒 Private" : `🔗 ${VIS.unlisted.label}`}
  </span>
);

/**
 * A Stack's profile tile. Your own: the first-published date, or "🔒 Private" / "🔗 Invite Only" in pink, and
 * "📌 Pinned" on the featured one. `saved`: the maker's @handle and a bookmark button on the band that unsaves
 * without opening the Stack (Saved then drops the tile). `row`: the list layout. `repost`: the maker's @handle. Someone else's profile (P9) shows their Public Stacks as yours do: the date.
 */
export function GridCard({
  stack,
  pinned = false,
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
  const mine = !repost && !saved;
  // Plain look's line under the title (pack 03): "N picks · Category", or the maker's @handle on Saved and Reposts.
  const category = stack.categories?.[0];
  const plMeta = plural(lines.length, "pick") + (repost || saved ? ` · @${stack.author.handle}` : category ? ` · ${category}` : "");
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
      plMeta={plMeta}
      badge={
        // In Select the check circle takes the corner, in place of the bookmark or tag, so a tap picks the tile, never
        // unsaves it (Javonie, Dec 31).
        selected !== undefined ? undefined : saved ? (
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
        ) : mine && visibility !== "public" ? (
          // Your Private list holds Private and Invite Only Stacks: each tile says which (Javonie, Dec 31).
          <TileBadge kind={visibility === "private" ? "private" : "unlisted"} />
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
 * Finalize's preview of the Stack as its feed card (create flow v4, V5; handoff Dec 4): the same band (no date), author,
 * title, picks and first tags as the feed card, from the draft, with its city, up to the same height limit with
 * "… See all →" on the last line shown, which grows this same card (Q10, agreed Nov 30); "Show less" shrinks it.
 * Nothing on it is live: the bar's buttons are drawings, so a draft can't be liked, saved or shared.
 */
export function FeedCardPreview({
  emoji,
  color,
  name,
  handle,
  photo,
  title,
  description,
  descriptionMentions,
  city,
  sections,
  style,
  boldHeads = true,
  earns = false,
  carried = false,
  full = false,
  still = false,
}: {
  emoji: string;
  color: string;
  name: string;
  handle: string;
  photo?: string | null;
  title: string;
  description: string;
  descriptionMentions?: Mention[];
  city: string;
  sections: Stack["sections"];
  style: Stack["style"];
  /** The editor menu's Bold: false shows the item headings regular, as readers will see them. */
  boldHeads?: boolean;
  /** Finalize's "I earn from links in this Stack": the tag shows on the preview (when it has links). */
  earns?: boolean;
  /** A remix of a tagged Stack: tagged too (commission_carried). */
  carried?: boolean;
  /** Finalize on desktop (finalize pack): the whole Stack, as readers will see it, in this same card: every section,
   *  item, link and tag, no height limit, and the Stack page's Select drawn at the bar's end. */
  full?: boolean;
  /** Finalize on desktop: only a preview, so Show all does nothing and the keyboard and screen readers skip it. */
  still?: boolean;
}) {
  const [all, setAll] = useState(false);
  const lines = flatten({ sections, style, bold_heads: boldHeads });
  const contentRef = useRef<HTMLDivElement>(null);
  const cut = useLineCap(contentRef, PREVIEW_CAP, !all && !full);
  const OFF = "oklch(41.5% 0.035 300)";
  return (
    <article className={`${s.pmFeedCard} ${s.previewFeedCard}`} data-preview-card>
      <CardBand
        emoji={emoji}
        color={color}
        count={lines.length}
        author={{ name, handle, photo }}
        commission={(earns || carried) && stackLinkKeys(sections).length ? { name, own: earns, carried } : null}
        commissionPreview
      />
      <div className={s.pmFeedBody}>
        <div className={s.pmClip} style={{ maxHeight: cut ? cut.height : all || full ? "none" : undefined }}>
          <div ref={contentRef}>
            <div className={s.pmTitle}>{title}</div>
            {description && (
              <div className={s.pmDesc}>
                <DescriptionText text={description} mentions={descriptionMentions} />
              </div>
            )}
            <DateRange text={stackDates(lines)} days={stackDays(lines)} />
            <div style={{ height: 16 }} />
            <FeedPickRows lines={lines} allTags={full} />
          </div>
          {cut && <MoreDots cut={cut} />}
        </div>
        {/* The city at the very bottom of the Stack, after its last pick (Dec 10 handoff § 9), as on its page: shown
            whether or not the card is cut short. */}
        {city && (
          <div className={s.previewCity}>
            <span aria-hidden>📍</span>
            <span className={s.previewCityName}>{city}</span>
          </div>
        )}
        <div style={{ height: 14 }} />
      </div>
      {/* The feed's bottom row, drawn only (a draft can't be liked, saved, commented on or shared; its counts are 0, so
          no numbers); "Show all" grows this same card, "Show less" shrinks it. */}
      <div className={`${s.actions} ${s.barRow} ${s.barCompact}`} data-preview-actions>
        <div className={`${s.barGroup} ${s.previewActions}`} aria-hidden>
          <span className={s.barItem}>
            <BarIcon kind="comment" size={16} />
          </span>
          <span className={s.barItem}>
            <BarIcon kind="like" size={16} />
          </span>
          <span className={s.barItem}>
            <BarIcon kind="save" size={16} />
          </span>
          <span className={s.barItem}>
            <BarIcon kind="repost" size={16} />
          </span>
          <span className={s.barShare}>
            <ShareIcon size={16} color={OFF} />
          </span>
        </div>
        {full && (
          // The Stack page's Select, drawn only (finalize pack, picture 03).
          <span className={themed.plSaveAll} aria-hidden>
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <circle cx="12" cy="12" r="9" />
              <path d="M8.2 12.3l2.6 2.6 5-5.2" />
            </svg>
            Select
          </span>
        )}
        {!full && (cut || all) && (
          <button
            type="button"
            className={s.showAll}
            aria-expanded={still ? undefined : all}
            tabIndex={still ? -1 : undefined}
            aria-hidden={still || undefined}
            onClick={() => !still && setAll(!all)}
          >
            {all ? (
              <>
                Show less
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M6 14.5l6-6 6 6" />
                </svg>
              </>
            ) : (
              <ShowAllLabel count={lines.length} />
            )}
          </button>
        )}
      </div>
    </article>
  );
}
