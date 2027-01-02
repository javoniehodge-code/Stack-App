"use client";

import { useRouter } from "@/lib/router";
import { useEffect, useRef, useState } from "react";
import { useAuth, useBack, useResume, useToast } from "@/components/AppProviders";
import CommentBody from "@/components/CommentBody";
import CommentCharacter from "@/components/CommentCharacter";
import { dateLabel, metaLabel, type ViewLine } from "@/components/StackView";
import { themed as t, ThemedStack, type ThemedSection } from "@/components/ThemedStack";
import { useVisibilityEditor } from "@/components/Visibility";
import { MentionList, useMentions } from "@/components/Mentions";
import { CardBand, StackBarButtons } from "@/components/StackCards";
import cards from "@/components/Cards.module.css";
import { useStackBuckets } from "@/components/StackBuckets";
import { useSwipe } from "@/components/BucketTools";
import shell from "@/components/AppShell.module.css";
import { COMMENT_COUNT_FROM, fetchComments, MAX_COMMENT, postComment, thread, threadRoot } from "@/lib/comments";
import { DeletedLine, useCommentDelete } from "@/components/CommentDelete";
import { commentsHeading, flatten, initials, suggestColor, suggestEmoji, timeAgo } from "@/lib/format";
import { usePullToClose } from "@/lib/usePullToClose";
import { useMediaQuery } from "@/lib/useMediaQuery";
import { FeedbackButton } from "@/components/Feedback";
import { ShareButton } from "@/components/Share";
import { CommissionTag } from "@/components/Commission";
import { stackCommission } from "@/lib/commission";
import { RemixMark } from "@/components/RemixMark";
import Link from "next/link";
import { stackPath } from "@/lib/links";
import { downloadEvent } from "@/components/PickDates";
import { useIsFollowing } from "@/lib/store";
import { createClient } from "@/lib/supabase/client";
import type { Comment, Stack } from "@/lib/types";
import { useStackActions } from "@/lib/useStackActions";
import { useCommentLikes } from "@/lib/commentLikes";
import { BAR_GREY, BAR_INK, BAR_PATHS, BAR_PINK } from "@/lib/barIcons";
import s from "./Detail.module.css";
import Avatar from "@/components/Avatar";
import { ThemeEmoji } from "@/components/ThemeEmoji";
import BackOverlay from "@/components/BackOverlay";
import MoreSheet, { ReportFlag } from "@/components/MoreSheet";
import { CommentReportButton, HiddenNote, useReport } from "@/components/ReportSheet";

/** A stack as a paper card, with its actions in the card's bottom bar and comments in a sheet. */
export default function DetailScreen({
  stack,
  following,
  openComposer,
  fromCreate = false,
  openChoose = false,
  reader,
}: {
  stack: Stack;
  following: boolean;
  openComposer: boolean;
  /** Opened from "View your Stack" after publishing: show Exit (to your profile) instead of Back. */
  fromCreate?: boolean;
  /** Opened as ?choose=picks (the link page's bucket-list button, after sign-in): start choosing picks. */
  openChoose?: boolean;
  /** One Stack of a list (Stack browsing pack): deleting it takes it out of the list. `nav`: the side tabs and arrows;
   * `aside`: the list's box, above the comments beside the Stack on a wide desktop. */
  reader?: { onDeleted: (id: string) => void; nav?: React.ReactNode; aside?: React.ReactNode };
}) {
  const back = useBack();
  const { viewer, requireAuth } = useAuth();
  const toast = useToast();
  const a = useStackActions();
  const isFollowing = useIsFollowing(stack.author.id, following);
  const lines = flatten(stack);
  // Saving picks to your buckets (stack-page pack): Select in the bar, select mode, the bucket sheet, saved bookmarks.
  const bk = useStackBuckets(stack, lines, openChoose);
  // Swipe on a pick (stack-page pack § 6), outside select mode: right saves to your last bucket, left opens Save to….
  const mainRef = useRef<HTMLElement>(null);
  const { swipe, close: closeSwipe } = useSwipe(!bk.selecting, mainRef, { done: bk.quickSave, remove: bk.openPick }, SWIPE_ROWS);
  // The comments: with the Stack (its own page), or read when the sheet first opens (a next Stack in the reader comes
  // with only their count).
  const [read, setRead] = useState<Comment[] | null>(stack.comments ?? null);
  const comments = read ?? [];
  const setComments = (f: (c: Comment[]) => Comment[]) => setRead((c) => f(c ?? []));
  // Your own comments, and every comment on your own Stack, can be deleted, with Undo (12c-1).
  const del = useCommentDelete(stack.author.id, setComments);
  const [loadState, setLoadState] = useState<"loading" | "failed" | null>(null);
  // A reply to start once they're read (back from Google).
  const pendingReply = useRef<string | null>(null);
  // The comments sheet opens straight away from a "comment" link or a comment notification (#comment-<id>).
  const [sheetOpen, setSheetOpen] = useState(openComposer);
  // Desktop pack 07: from 1252 wide (Javonie, Dec 28; was 1100, so the Stack stays 600 beside them) the comments sit on
  // the right of the Stack, always open (not a sheet); narrower, the sheet.
  const docked = useMediaQuery("(min-width: 1252px)");
  // Pull the comments sheet down to close it (Javonie, Dec 15); a tap outside closes it too.
  const commentSheet = useRef<HTMLDivElement>(null);
  usePullToClose(commentSheet, sheetOpen && !docked, () => setSheetOpen(false));
  // What's typed and not sent is kept for this Stack, so moving to another Stack and back keeps it (browsing pack).
  const [draft, setDraftState] = useState(() => drafts.get(stack.id) ?? "");
  const setDraft = (v: string | ((d: string) => string)) =>
    setDraftState((d) => {
      const next = typeof v === "function" ? v(d) : v;
      if (next) drafts.set(stack.id, next);
      else drafts.delete(stack.id);
      return next;
    });
  const [replyTo, setReplyTo] = useState<{ id: string; handle: string } | null>(null);
  const [posting, setPosting] = useState(false);
  const mentions = useMentions(draft, setDraft);
  const mine = viewer?.id === stack.author.id;
  // Someone else's Stack: ⋯ opens a menu with Report (reports MVP, Dec 17); comments get Report beside Reply.
  const report = useReport();
  const [moreOpen, setMoreOpen] = useState(false);
  const moreButton = useRef<HTMLButtonElement>(null);
  const router = useRouter();
  const vis = useVisibilityEditor((id) => {
    if (reader) return reader.onDeleted(id);
    router.replace("/profile");
    router.refresh();
  });

  // Arriving from a comment notification: open the sheet, then scroll to the comment and highlight it briefly.
  // From the inbox's Reply (#reply-<id>, Dec 14): the same, with a reply to that comment started and the box focused.
  const pendingHash = useRef<string | null>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const focusReply = useRef(false);
  useEffect(() => {
    if (!replyTo || !focusReply.current) return;
    focusReply.current = false;
    const el = composerRef.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, [replyTo]);
  useEffect(() => {
    const id = pendingHash.current;
    if (!sheetOpen || !id) return;
    pendingHash.current = null;
    const el = document.getElementById(`comment-${id}`);
    if (!el) {
      toast("This comment is no longer available.");
      return;
    }
    el.scrollIntoView({ block: "center" });
    el.classList.add(s.commentHighlight);
    const t = setTimeout(() => el.classList.remove(s.commentHighlight), 2000);
    return () => clearTimeout(t);
  }, [sheetOpen, toast]);

  // Replies attach to the top-level comment and start with the person's @handle, so they're notified.
  const beginReply = (c: Comment) => {
    const handle = c.author?.handle;
    setReplyTo({ id: threadRoot(c), handle: handle ?? "deleted" });
    if (handle && handle !== viewer?.handle && !draft.includes(`@${handle}`)) setDraft((d) => `@${handle} ${d}`.slice(0, MAX_COMMENT));
  };
  // Read the comments when the sheet opens, if they didn't come with the Stack.
  const loading = useRef(false);
  const load = () => {
    if (read || loading.current) return;
    loading.current = true;
    setLoadState("loading");
    void fetchComments(createClient(), stack.id).then((got) => {
      loading.current = false;
      if (!got) return setLoadState("failed");
      setRead(got.comments);
      setLoadState(null);
      const replyId = pendingReply.current;
      pendingReply.current = null;
      const c = replyId ? got.comments.find((x) => x.id === replyId) : null;
      if (c) beginReply(c);
    });
  };
  const openSheet = () => {
    setSheetOpen(true);
    load();
  };
  // Docked, the comments are read as soon as they show; the comment button (and ?comment=1) puts the cursor in the box.
  const focusComposer = () => {
    load();
    composerRef.current?.focus();
  };
  useEffect(() => {
    if (!docked) return;
    load();
    if (openComposer) composerRef.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- when the column appears (load is recreated each render)
  }, [docked]);
  // Likes on comments (Dec 14): the same ♡ as the inbox's.
  const likes = useCommentLikes(read ? read.map((c) => c.id) : null, viewer?.id ?? null);
  const likeComment = (id: string) => requireAuth(() => void likes.toggle(id).then((ok) => ok || toast("Couldn't like that comment. Try again.")), "Sign in to like comments.");
  const startReply = (c: Comment) => requireAuth(() => beginReply(c), "Sign in to reply.", `comment:${stack.id}:${c.id}`);

  // Arriving from a notification (#comment-<id> or the inbox's Reply, #reply-<id>): see the refs above.
  useEffect(() => {
    const m = /^#(comment|reply)-(.+)$/.exec(window.location.hash);
    if (!m) return;
    pendingHash.current = m[2];
    if (m[1] === "reply" && viewer) {
      focusReply.current = true;
      pendingReply.current = m[2];
    }
    const r = requestAnimationFrame(() => openSheet());
    return () => cancelAnimationFrame(r);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only on arrival
  }, []);
  // The reply from the hash, once the comments are there (with the Stack, or read when the sheet opened).
  useEffect(() => {
    const id = pendingReply.current;
    if (!sheetOpen || !read || !id || !focusReply.current) return;
    pendingReply.current = null;
    const c = read.find((x) => x.id === id);
    if (c) beginReply(c);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- beginReply is recreated each render
  }, [sheetOpen, read]);

  // Back from a Google sign-in started by commenting or replying: the comments open again with what was typed,
  // and a reply is started on the same comment.
  useResume(
    `comment:${stack.id}`,
    (commentId, state) => {
      openSheet();
      const typed = (state as { draft?: unknown } | null)?.draft;
      if (typeof typed === "string") setDraft(typed);
      const c = commentId && read ? read.find((x) => x.id === commentId) : null;
      if (c) beginReply(c);
      else if (commentId && !read) pendingReply.current = commentId;
    },
    () => ({ draft }),
  );

  async function post(ev: React.FormEvent) {
    ev.preventDefault();
    const body = draft.trim();
    if (!body) return;
    if (!viewer) return requireAuth(null, "Sign in to join the conversation.", `comment:${stack.id}`);
    if (!read) return;
    setPosting(true);
    const data = await postComment(createClient(), stack.id, body, replyTo?.id ?? null);
    setPosting(false);
    if (!data) {
      toast("Couldn't post your comment. Try again.");
      return;
    }
    setComments((c) => [...c, { ...data, author: { handle: viewer.handle, name: viewer.name, photo: viewer.photo } }]);
    setDraft("");
    setReplyTo(null);
    mentions.close();
  }

  const emoji = stack.theme_emoji ?? suggestEmoji(stack.title);
  const color = stack.theme_color ?? suggestColor(stack.title);
  // The cards' band (Dec 12): the creator and the count in one pill, and on someone else's Stack you don't follow yet a
  // small "+" on the right (gone once you follow). The creator row under the band is gone.
  // "Earns commission" (commission pack): at the right end of the creator's row, after the remix button.
  const commission = stackCommission(stack);
  const band = (
    <CardBand
      emoji={emoji}
      color={color}
      count={lines.length}
      author={stack.author}
      href={a.authorHref(stack.author)}
      follow={mine ? null : { following: isFollowing, onToggle: () => a.toggleFollow(stack.author, isFollowing) }}
      remix={stack.forked_from_id}
      commission={commission}
    />
  );

  // Plain look only (pack 04, 23): the emoji tile and "CATEGORY · N PICKS · 📍 CITY" over the title, and the creator
  // row under it, in place of the band.
  const city = stack.is_place ? (stack.location ?? "").trim() : "";
  const kicker = [(stack.categories ?? [])[0], `${lines.length} ${lines.length === 1 ? "pick" : "picks"}`, city && `📍 ${city}`].filter(Boolean).join(" · ");
  // Select mode keeps the emoji tile, so the page doesn't move when selecting starts (select bar, Jan 2).
  const head = (
    <>
      <span className={t.plTile} style={{ background: color }} aria-hidden>
        <ThemeEmoji e={emoji} />
      </span>
      <div className={t.plKicker}>{kicker}</div>
    </>
  );
  const ago = timeAgo(stack.published_at);
  const byline = (
    <>
      <Link href={a.authorHref(stack.author)} className={t.plWho}>
        <Avatar className={t.plAvatar} name={stack.author.name} photo={stack.author.photo} />
        <span className={t.plName}>{stack.author.name}</span>
      </Link>
      {ago && <span className={t.plAgo}>· {ago}</span>}
      {/* A remix keeps its mark (10i), before follow, as on the band. */}
      {stack.forked_from_id && (
        <span className={t.plRemix}>
          <RemixMark originalId={stack.forked_from_id} iconOnPhone={!!commission} />
        </span>
      )}
      {commission && (
        <span className={t.plCommission}>
          <CommissionTag commission={commission} />
        </span>
      )}
      {/* Follow (Javonie, Dec 21): a small pink "+" on the creator's photo while you don't follow them; once you do,
          it's gone and nothing replaces it. Unfollowing happens on their profile. */}
      {!mine && !isFollowing && (
        <button
          type="button"
          className={t.plFollow}
          aria-label={`Follow ${stack.author.name}`}
          onClick={() => a.toggleFollow(stack.author, false)}
        >
          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" aria-hidden>
            <path d="M12 5v14M5 12h14" />
          </svg>
        </button>
      )}
    </>
  );
  const onPrivateShare = mine ? () => vis.open(stack, "This stack is private. Make it public or invite only to share it.") : undefined;

  // Leaving the page while selecting (the top row, the creator row and the description stay on screen): select mode
  // ends first and steps back over its history entry, then the page changes, so Back afterwards isn't a dead step.
  const away = (go: () => void) => (bk.selecting ? bk.endSelectThen(go) : go());
  const onLinkWhileSelecting = (e: React.MouseEvent) => {
    const link = (e.target as HTMLElement).closest?.("a[href]") as HTMLAnchorElement | null;
    // A pick's own links tick its row instead (ThemedStack); a new tab or another site leaves this page's history alone.
    if (!link || e.defaultPrevented || link.closest("[data-pick]") || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    if (link.target === "_blank" || link.hasAttribute("download") || link.origin !== window.location.origin) return;
    e.preventDefault();
    const href = link.pathname + link.search + link.hash;
    away(() => router.push(href));
  };

  // The bar (handoff, Dec 4): the feed card's 💬 · ♡ · 🔖 · ↻ · Share (no Remix since Dec 5: replaced by Duplicate,
  // on your own Stack's ⋯). 💬 opens the comments sheet.
  // The cards' smaller row (Dec 12): grouped on the left, no number at 0, nothing on the right.
  // Select mode (select bar, Jan 2): the bar turns in place into one card: "N selected" over Cancel · Select all ·
  // Save to list (gray until something is selected). Nothing changes at the top of the Stack.
  const nSel = bk.selected.size;
  const footer = bk.selecting ? (
    <SelectBar
      n={nSel}
      all={bk.allSelected}
      canAll={bk.canSelectAll}
      removing={nSel ? 0 : bk.removing}
      onCancel={() => bk.endSelect()}
      onAll={bk.selectAll}
      onSave={bk.saveSelected}
      onRemove={bk.removeCleared}
    />
  ) : (
    <div className={`${cards.barCompact} ${cards.barGroup}`}>
      <StackBarButtons
        compact
        stack={stack}
        comments={{
          count: read ? read.length : (stack.comment_count ?? 0),
          onOpen: () => (docked ? focusComposer() : sheetOpen ? setSheetOpen(false) : openSheet()),
          open: sheetOpen && !docked,
        }}
        // Your own Private Stack: Share offers to make it shareable first (Public and Invite Only share as usual).
        onPrivateShare={onPrivateShare}
      />
      {/* Select (stack-page pack 01) where Save all was: select picks, then save them to one or more buckets. */}
      <button type="button" className={t.plSaveAll} onClick={bk.startSelect}>
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <circle cx="12" cy="12" r="9" />
          <path d="M8.2 12.3l2.6 2.6 5-5.2" />
        </svg>
        Select
      </button>
    </div>
  );

  return (
    <main ref={mainRef} className={`${shell.screen} ${s.page}`} data-wide data-browse={reader?.nav ? "" : undefined} onClickCapture={bk.selecting ? onLinkWhileSelecting : undefined}>
      {mine && stack.hidden_at && <HiddenNote what="Stack" />}
      <ThemedStack
        emoji={emoji}
        color={color}
        top={
          <>
            {fromCreate ? (
              <button onClick={() => away(() => router.replace("/profile"))} className={t.pmEdit}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden>
                  <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />
                </svg>
                Exit
              </button>
            ) : (
              <button onClick={() => away(back)} className={t.pmEdit}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M14.5 5.5L8 12l6.5 6.5" />
                </svg>
                Back
              </button>
            )}
            {/* Plain look only (pack 04): Share up here, beside ⋯. Give feedback (feedback pack, Dec 29) is centred in this
                row, over the Stack (profile tabs pack, Dec 31); Share stays where it was. */}
            <span className={t.plTopRight}>
              <FeedbackButton tone="stack" className={t.plTopFeedback} centred="always" />
              <ShareButton stack={stack} className={t.plTopShare} size={17} onPrivate={onPrivateShare} />
            </span>
            {/* ⋯: on your own Stack, Edit stack, who can see it, and Delete; on anyone else's, Report. */}
            <button ref={moreButton} type="button" className={s.more} aria-label={mine ? "Edit, visibility and delete" : "More options"} aria-haspopup="dialog" onClick={() => (mine ? vis.openWithEdit(stack) : setMoreOpen(true))}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                <circle cx="5" cy="12" r="2" />
                <circle cx="12" cy="12" r="2" />
                <circle cx="19" cy="12" r="2" />
              </svg>
            </button>
          </>
        }
        band={band}
        title={stack.title}
        description={stack.description}
        descriptionMentions={stack.description_mentions}
        sections={sectionsOf(lines)}
        meta={metaLabel(stack.is_place ? (stack.location ?? "").trim() : "", dateLabel(stack.published_at, stack.updated_at), stack.categories ?? [])}
        footer={footer}
        atBottom
        marked={bk.marked}
        select={bk.selecting ? { selected: bk.selected, saved: bk.savedShown, toggle: bk.toggle } : undefined}
        bookmarkColor={bk.bookmarkColor}
        // Add to calendar (10g): the pick's event as an .ics, with the Stack's own address in it.
        calendar={(ln) => ln.when && downloadEvent({ title: ln.head, note: ln.note, when: ln.when, url: `${window.location.origin}${stackPath(stack)}`, uid: `${ln.id ?? ln.num}.${stack.id}@stack` })}
        head={head}
        byline={byline}
        onBookmark={(ln) => ln.id && bk.openPick(ln.id)}
        swipe={swipe}
        bookmarkOnHover
        swipeBack={(ln, dx) =>
          dx < 0 ? (
            <button
              type="button"
              className={t.plSwipeBack}
              data-side="left"
              data-swipe-actions=""
              tabIndex={-1}
              style={{ width: -dx + 20 }}
              onClick={() => {
                closeSwipe();
                if (ln.id) bk.openPick(ln.id);
              }}
            >
              <BookmarkGlyph />
              Save to…
            </button>
          ) : (
            <span className={t.plSwipeBack} data-side="right" aria-hidden style={{ width: dx + 20, ...(bk.lastBucket ? ({ "--bk": bk.lastBucket.color } as React.CSSProperties) : {}) }}>
              <BookmarkGlyph filled />
              {bk.lastBucket ? bk.lastBucket.name : "Save to…"}
            </span>
          )
        }
      />

      {(sheetOpen || docked) && (
        <div className={s.scrim} data-docked={docked || undefined} onClick={docked ? undefined : () => setSheetOpen(false)}>
          {/* Beside the Stack (browsing pack 02): the list's Stacks above the comments. */}
          {docked && reader?.aside}
          <div
            ref={commentSheet}
            className={s.sheet}
            onClick={(ev) => ev.stopPropagation()}
            role={docked ? "region" : "dialog"}
            aria-modal={docked ? undefined : "true"}
            aria-labelledby="comments-title"
          >
            <div className={s.sheetHead}>
              <div className={s.grabber} />
              <div className={s.sheetTitleRow}>
                <span id="comments-title" className={s.sheetTitle}>
                  {commentsHeading(read ? comments.length : (stack.comment_count ?? 0))}
                </span>
              </div>
            </div>
            <div className={s.commentList}>
              {!read && (
                <div className={s.noComments} role={loadState === "failed" ? "alert" : undefined}>
                  {loadState === "failed" ? (
                    <>
                      <div className={s.noCommentsTitle}>Couldn&apos;t load comments.</div>
                      <button className={s.replyButton} onClick={load}>
                        Try again
                      </button>
                    </>
                  ) : (
                    <div className={s.noCommentsText}>Loading comments…</div>
                  )}
                </div>
              )}
              {thread(comments).map((row) => {
                if (row.deleted !== undefined) return <DeletedLine key={`deleted-${row.deleted}`} />;
                const { comment: c, isReply } = row;
                return (
                  <div key={c.id} id={`comment-${c.id}`} className={`${s.comment} ${isReply ? s.reply : ""}`}>
                    <Avatar
                      className={s.commentAvatar}
                      name={c.author?.name ?? ""}
                      photo={c.author?.photo}
                      text={<CommentInitials c={c} />}
                      style={{ "--av": suggestColor(c.author_id ?? c.author?.handle ?? "?") } as React.CSSProperties}
                    />
                    <div className={s.commentMain}>
                      <div className={s.commentTop}>
                        <div className={s.commentAuthor}>
                          <span className={s.plShow}>
                            {c.author?.name || `@${c.author?.handle ?? "deleted"}`}
                            <span className={s.plTime}> · {timeAgo(c.created_at ?? null)}</span>
                          </span>
                        </div>
                        {del.trash(c)}
                      </div>
                      {del.confirm(c) ?? (
                        <>
                          <div className={s.commentText}>
                            <CommentBody text={c.body} linkClass={s.mention} />
                          </div>
                          {c.hidden_at && <HiddenNote what="comment" />}
                          <div className={s.commentActions}>
                            <button className={s.replyButton} onClick={() => startReply(c)}>
                              Reply
                            </button>
                            {viewer && c.author_id !== viewer.id && <CommentReportButton className={s.replyButton} onClick={() => report.open({ type: "comment", id: c.id })} />}
                            <button
                              className={`${s.commentLike} ${likes.get(c.id).liked ? s.commentLikeOn : ""}`}
                              onClick={() => likeComment(c.id)}
                              aria-pressed={likes.get(c.id).liked}
                              aria-label={likes.get(c.id).liked ? "Unlike comment" : "Like comment"}
                            >
                              <svg width="13" height="13" viewBox="0 0 24 24" aria-hidden>
                                <path d={BAR_PATHS.like} fill={likes.get(c.id).liked ? BAR_PINK : "#fff"} stroke={likes.get(c.id).liked ? BAR_INK : BAR_GREY} strokeWidth="2.2" strokeLinejoin="round" />
                              </svg>
                              {likes.get(c.id).count > 0 && <span>{likes.get(c.id).count}</span>}
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
              {del.undoBar}
              {/* No comments yet (Stack browsing pack): one of six characters, only once they're read (never a flash). */}
              {read && comments.length === 0 && <CommentCharacter stackId={stack.id} />}
            </div>
            <form className={s.composer} onSubmit={post}>
              {replyTo && (
                <div className={s.replyingTo}>
                  Replying to <span className={s.replyingHandle}>@{replyTo.handle}</span>
                  <button type="button" className={s.replyingClear} onClick={() => setReplyTo(null)} aria-label="Cancel reply">
                    ×
                  </button>
                </div>
              )}
              <div className={s.composerRow}>
                {viewer && <Avatar className={s.plComposerAvatar} name={viewer.name ?? ""} photo={viewer.photo} hidden style={{ "--av": suggestColor(viewer.id) } as React.CSSProperties} />}
                <div className={s.composerField}>
                  <MentionList {...mentions} />
                  <textarea
                    ref={composerRef}
                    className={s.composerInput}
                    value={draft}
                    rows={1}
                    onFocus={() => !viewer && requireAuth(null, "Sign in to join the conversation.", `comment:${stack.id}`)}
                    onChange={(ev) => {
                      setDraft(ev.target.value.slice(0, MAX_COMMENT));
                      mentions.track(ev.target);
                    }}
                    onKeyDown={(ev) => mentions.onKeyDown(ev)}
                    onBlur={mentions.close}
                    placeholder={replyTo ? "Write a reply…" : "Add a comment…"}
                    aria-label={replyTo ? `Reply to @${replyTo.handle}` : "Comment"}
                  />
                </div>
                <button type="submit" className={s.post} disabled={!draft.trim() || posting} aria-label={posting ? "Posting…" : replyTo ? "Reply" : "Post"}>
                  <span className={s.plShow}>
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                      <path d="M12 19V5M5.5 11.5 12 5l6.5 6.5" />
                    </svg>
                  </span>
                </button>
              </div>
              {draft.length >= COMMENT_COUNT_FROM && <div className={s.composerCount}>{MAX_COMMENT - draft.length} left</div>}
            </form>
          </div>
        </div>
      )}
      {/* The Stack-to-Stack arrows and side tabs step aside while selecting (Javonie, Jan 2): they got in the way. */}
      {!bk.selecting && reader?.nav}
      {vis.sheet}
      {bk.sheets}
      {moreOpen && (
        <BackOverlay name="stackMore" onClosed={() => setMoreOpen(false)} returnTo={moreButton}>
          {(close) => <MoreSheet label="More options" close={close} rows={[{ label: "Report Stack", icon: <ReportFlag />, act: () => report.open({ type: "stack", id: stack.id, name: stack.title }) }]} />}
        </BackOverlay>
      )}
      {report.sheet}
    </main>
  );
}

/** Comments typed and not sent, by Stack, for this visit (browsing pack: kept for when you come back to it). */
const drafts = new Map<string, string>();

/** The bookmark on a swiped pick's action (stack-page pack 05, 06). */
function BookmarkGlyph({ filled = false }: { filled?: boolean }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" aria-hidden>
      <path d="M6 3.5h12v17l-6-4.2-6 4.2z" />
    </svg>
  );
}

/** The Stack page's picks for useSwipe: rows marked data-pick; Save to… stays open 96px wide. */
const SWIPE_ROWS = { selector: "[data-pick]", id: (el: HTMLElement) => el.dataset.pick, open: 96 };

/** Select mode's bar (select bar, Jan 2): the count over Cancel · Select all (Clear once all are) · Save to list.
 *  With nothing selected but saved picks' checks cleared, the last button removes them from their lists instead. Back
 *  (browser or phone) and Esc leave select mode too (useStackBuckets). */
function SelectBar(p: {
  n: number;
  all: boolean;
  canAll: boolean;
  removing: number;
  onCancel: () => void;
  onAll: () => void;
  onSave: () => void;
  onRemove: () => void;
}) {
  return (
    <div className={t.plSelBar}>
      <div className={t.plSelCount} role="status" aria-live="polite">
        {p.n} selected
      </div>
      <div className={t.plSelRow}>
        <button type="button" className={t.plSelGhost} onClick={p.onCancel}>
          Cancel
        </button>
        <button type="button" className={t.plSelGhost} onClick={p.onAll} disabled={!p.canAll}>
          {p.all ? "Clear" : "Select all"}
        </button>
        {p.removing ? (
          <button type="button" className={t.plSelSave} onClick={p.onRemove}>
            Remove {p.removing}
          </button>
        ) : (
          <button type="button" className={t.plSelSave} disabled={!p.n} onClick={p.onSave}>
            Save to list
          </button>
        )}
      </div>
    </div>
  );
}

/** The flat lines back into their sections: a new one starts at each section's first line. */
function sectionsOf(lines: ViewLine[]): ThemedSection[] {
  const out: ThemedSection[] = [];
  lines.forEach((ln) => {
    if (ln.label !== null || !out.length) out.push({ key: String(out.length), label: ln.label, lines: [] });
    out[out.length - 1].lines.push(ln);
  });
  return out;
}

/** A comment's circle without a photo: the name's initials, else the @handle's first letter (pack 18). */
function CommentInitials({ c }: { c: Comment }) {
  const letter = (c.author?.handle ?? "?").charAt(0).toUpperCase();
  return <span className={s.plShow}>{c.author?.name ? initials(c.author.name) : letter}</span>;
}
