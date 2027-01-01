"use client";

import { stackCommission } from "@/lib/commission";
import { useRouter } from "@/lib/router";
import { useEffect, useRef, useState } from "react";
import { useAuth, useBack } from "@/components/AppProviders";
import { JoinBar, LinkTop } from "@/components/LinkChrome";
import lc from "@/components/LinkChrome.module.css";
import { CardIntro, CardPicks } from "@/components/ShareCard";
import { CardBand } from "@/components/StackCards";
import { BarIcon } from "@/components/BarIcons";
import { ShareButton } from "@/components/Share";
import { ShareIcon } from "@/components/icons";
import cards from "@/components/Cards.module.css";
import sc from "@/components/ShareCard.module.css";
import { commentsHeading, flatten, fmtCount, plural, stackDates, stackDays, stackTheme } from "@/lib/format";
import { profilePath, stackPath } from "@/lib/links";
import type { Stack } from "@/lib/types";
import { useMediaQuery } from "@/lib/useMediaQuery";
import BackOverlay from "@/components/BackOverlay";
import CommentCharacter from "@/components/CommentCharacter";
import { BrowseArrows, BrowseTabs } from "./BrowseNav";
import { StackBox } from "./StackBox";
import { useBrowse } from "./useBrowse";
import s from "./LinkPage.module.css";

/**
 * The link page (Dec 6 sharing handoff § 5, screens 04–06): what someone who isn't signed in sees at a Stack's link.
 * The Stack fully expanded on its theme: one card with the header band, the author, every pick with its tags and link
 * chips, and at its end the activity row (💬 ♡ 🔖 ↻ with their counts). Signed out, nothing more is shown (owner, Dec 8):
 * no comments, and tapping the row asks to sign in or create an account, then shows the Stack page (with its comments,
 * from 💬). Like every link page (Javonie, Dec 16), the logo and Sign in on top and the floating "Make your own Stacks
 * on Stack · Join free" bar (it replaced "Save these picks to your bucket list" and Back). Signed in, the same
 * link shows the normal Stack page. `preview`: the share sheet's Link tab (?preview=link), where the button does nothing.
 */
export default function LinkPage({ stack: opened, preview = false }: { stack: Stack; preview?: boolean }) {
  // Moving between Stacks (Stack browsing pack, signed out too); not in the share sheet's preview.
  const b = useBrowse(opened, null, preview);
  return <LinkStack key={b.current.id} stack={b.current} preview={preview} b={b} />;
}

function LinkStack({ stack, preview, b }: { stack: Stack; preview: boolean; b: ReturnType<typeof useBrowse> }) {
  const router = useRouter();
  const { requireAuth } = useAuth();
  const back = useBack();
  const theme = stackTheme(stack);
  const lines = flatten(stack);
  // Only their count comes with the page; the comments themselves are for people signed in.
  const comments = stack.comment_count ?? stack.comments?.length ?? 0;

  // In the share sheet's preview, Escape still closes the sheet after a tap inside the preview (focus is then in here):
  // it's handed to the frame's element in the sheet.
  useEffect(() => {
    if (!preview) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const host = window.frameElement;
      host?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [preview]);

  // The activity row: signed out, each part asks to sign in; signed in that way, the Stack page shows (💬: with its
  // comments open; ♡ 🔖 ↻: as it is, nothing done for you). Back from Google, the page is the Stack page and
  // `comment:{id}` opens its comments. In the share sheet's preview it does nothing.
  const signIn = () => !preview && requireAuth(() => router.replace(`${stackPath(stack)}?comment=1`), "Sign in or create a free account to see the comments.", `comment:${stack.id}`);
  // Browsing pack, signed out: the comment section (a sheet on a phone and narrower windows, the box beside the Stack on
  // a wide desktop) shows a character and Sign in in place of the comments, which are never sent here. 💬 opens the
  // sheet, or beside the Stack, moves to its Sign in.
  const docked = useMediaQuery("(min-width: 1252px)");
  const [sheet, setSheet] = useState(false);
  const commentButton = useRef<HTMLButtonElement>(null);
  const signInButton = useRef<HTMLButtonElement>(null);
  const seeComments = () => !preview && (docked ? signInButton.current?.focus() : setSheet(true));
  const commentsBox = (close?: (then?: () => void) => void) => (
    <div className={s.comments} role={close ? "dialog" : "region"} aria-modal={close ? "true" : undefined} aria-labelledby="link-comments-title" onClick={(e) => e.stopPropagation()}>
      {close && <div className={s.grabber} />}
      <h2 id="link-comments-title" className={s.commentsTitle}>
        {commentsHeading(comments)}
      </h2>
      <div className={s.commentsBody}>
        <CommentCharacter stackId={stack.id} signedOut={{ hasComments: comments > 0 }} />
      </div>
      <button ref={close ? undefined : signInButton} type="button" className={s.commentsSignIn} onClick={() => (close ? close(signIn) : signIn())}>
        Sign in
      </button>
    </div>
  );
  const engage = () => !preview && requireAuth(() => router.refresh(), "Sign in or create a free account to like, save and repost Stacks.");

  return (
    <main data-link-page={preview ? "preview" : "out"} data-wide={preview ? undefined : ""} data-browse={b.nav ? "" : undefined} className={s.page} style={{ background: theme.color, "--stack": theme.color } as React.CSSProperties}>
      {/* The top bar of every link page (Javonie, Dec 16: all link pages follow the profile's): logo and Sign in, with
          Share to its left (Javonie, Dec 17: the feed has it signed out, so the expanded Stack does too) and Back before
          the logo (Javonie, Dec 17), as on the Stack page: where the viewer came from, or the feed. */}
      <div className={s.topBar}>
        <LinkTop
          preview={preview}
          start={
            <button type="button" className={lc.round} onClick={() => !preview && back()} aria-label="Back" tabIndex={preview ? -1 : undefined} aria-disabled={preview || undefined}>
              <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M14.5 5.5L8 12l6.5 6.5" />
              </svg>
            </button>
          }
          before={
            // In the share sheet's Link preview, Share is drawn only: it can't open a sheet inside the sheet.
            preview ? (
              <span className={`${lc.round} ${s.share}`} aria-hidden data-preview-share>
                <ShareIcon size={17} />
              </span>
            ) : (
              <ShareButton stack={stack} className={`${lc.round} ${s.share}`} size={17} />
            )
          }
        />
      </div>
      <article className={s.card} data-link-card>
        {/* The cards' band (owner, Dec 12): the creator (their profile; not in the share sheet's preview) and the count,
            and on a remix its yellow "Remix" pill (Javonie, Dec 21: signed out too, as on the feed card). */}
        <CardBand emoji={theme.emoji} color={theme.color} count={lines.length} author={stack.author} href={preview ? undefined : profilePath(stack.author.handle)} remix={stack.forked_from_id} commission={stackCommission(stack)} />
        <div className={`${s.body} ${sc.text}`}>
          {/* The author opens their profile, and "made with stack." the feed (owner, Dec 7); not in the share sheet's
              preview, which stays put. */}
          <CardIntro stack={stack} heading noAuthor dates={stackDates(lines)} days={stackDays(lines)} />
          <CardPicks lines={lines} />
        </div>
        <div className={s.activity}>
          <button ref={commentButton} type="button" className={cards.barItem} onClick={seeComments} aria-label={comments ? plural(comments, "comment") : "Comments"} tabIndex={preview ? -1 : undefined}>
            <BarIcon kind="comment" size={18} />
            {fmtCount(comments)}
          </button>
          <button type="button" className={cards.barItem} onClick={engage} aria-label={`Like (${plural(stack.likes_count ?? 0, "like")})`} tabIndex={preview ? -1 : undefined}>
            <BarIcon kind="like" size={18} />
            {fmtCount(stack.likes_count ?? 0)}
          </button>
          <button type="button" className={cards.barItem} onClick={engage} aria-label={`Save (${plural(stack.saves_count ?? 0, "save")})`} tabIndex={preview ? -1 : undefined}>
            <BarIcon kind="save" size={18} />
            {fmtCount(stack.saves_count ?? 0)}
          </button>
          <button type="button" className={cards.barItem} onClick={engage} aria-label={`Repost (${plural(stack.reposts_count ?? 0, "repost")})`} tabIndex={preview ? -1 : undefined}>
            <BarIcon kind="repost" size={18} />
            {fmtCount(stack.reposts_count ?? 0)}
          </button>
        </div>
      </article>
      {/* The profile page's floating bar (Javonie, Dec 16), in place of "Save these picks to your bucket list". */}
      {!preview && docked && (
        <aside className={s.side}>
          {b.nav && b.seq && <StackBox b={b} />}
          {commentsBox()}
        </aside>
      )}
      {sheet && !docked && (
        <BackOverlay name="linkComments" onClosed={() => setSheet(false)} returnTo={commentButton}>
          {(close) => (
            <div className={s.scrim} onClick={() => close()}>
              {commentsBox(close)}
            </div>
          )}
        </BackOverlay>
      )}
      {b.nav && (
        <>
          <BrowseTabs prev={b.prevRow} next={b.nextRow} onPrev={() => b.show(b.prevRow, -1)} onNext={() => b.show(b.nextRow, 1)} />
          <BrowseArrows prev={b.prevRow} next={b.nextRow} onPrev={() => b.show(b.prevRow, -1)} onNext={() => b.show(b.nextRow, 1)} />
        </>
      )}
      <div className={lc.room} />
      <JoinBar what="Stacks" preview={preview} />
    </main>
  );
}
