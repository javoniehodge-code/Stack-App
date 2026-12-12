"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useAuth, useBack } from "@/components/AppProviders";
import { CardIntro, CardPicks } from "@/components/ShareCard";
import { CardBand } from "@/components/StackCards";
import { useStackActions } from "@/lib/useStackActions";
import cards from "@/components/Cards.module.css";
import sc from "@/components/ShareCard.module.css";
import { flatten, fmtCount, plural, stackTheme } from "@/lib/format";
import { profilePath, stackPath } from "@/lib/links";
import type { Stack } from "@/lib/types";
import s from "./LinkPage.module.css";

/**
 * The link page (Dec 6 sharing handoff § 5, screens 04–06): what someone who isn't signed in sees at a Stack's link.
 * The Stack fully expanded on its theme: one card with the header band, the author, every pick with its tags and link
 * chips, and at its end the activity row (💬 ♡ 🔖 ↻ with their counts). Signed out, nothing more is shown (owner, Dec 8):
 * no comments, and tapping the row asks to sign in or create an account, then shows the Stack page (with its comments,
 * from 💬). Under it, "Save these picks to your bucket list" asks the
 * visitor to sign in, then opens the Stack choosing picks (owner, Dec 6); then "made with stack.". Signed in, the same
 * link shows the normal Stack page. `preview`: the share sheet's Link tab (?preview=link), where the button does nothing.
 */
export default function LinkPage({ stack, preview = false }: { stack: Stack; preview?: boolean }) {
  const router = useRouter();
  const { requireAuth } = useAuth();
  const a = useStackActions();
  const back = useBack();
  const theme = stackTheme(stack);
  const lines = flatten(stack);
  const wall = Array(200).fill(theme.emoji).join("");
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
  const seeComments = () =>
    !preview && requireAuth(() => router.replace(`${stackPath(stack)}?comment=1`), "Sign in or create a free account to see the comments.", `comment:${stack.id}`);
  const engage = () => !preview && requireAuth(() => router.refresh(), "Sign in or create a free account to like, save and repost Stacks.");

  // In the share sheet's preview (?preview=link) the button is shown but does nothing.
  const saveToBucket = () =>
    !preview &&
    requireAuth(() => router.replace(`${stackPath(stack)}?choose=picks`), "Sign in or create a free account to save these picks to your bucket list.", `bucketchoose:${stack.id}`);

  return (
    <main className={s.page} style={{ background: theme.color }}>
      <span className={s.wall} aria-hidden>
        {wall}
      </span>
      {/* Back (owner, Dec 10): to the screen they came from, or the feed when they opened the link from elsewhere; not in
          the share sheet's preview. */}
      {!preview && (
        <button type="button" className={s.back} onClick={() => back()}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M14.5 5.5L8 12l6.5 6.5" />
          </svg>
          Back
        </button>
      )}
      <article className={s.card}>
        {/* The cards' band (owner, Dec 12): the creator (their profile; not in the share sheet's preview), the count and
            Follow, which asks to sign in (in the preview it does nothing). */}
        <CardBand
          emoji={theme.emoji}
          color={theme.color}
          count={lines.length}
          author={stack.author}
          href={preview ? undefined : profilePath(stack.author.handle)}
          follow={{ following: false, onToggle: () => !preview && a.toggleFollow(stack.author, false) }}
        />
        <div className={`${s.body} ${sc.text}`}>
          {/* The author opens their profile, and "made with stack." the feed (owner, Dec 7); not in the share sheet's
              preview, which stays put. */}
          <CardIntro stack={stack} heading noAuthor />
          <CardPicks lines={lines} links />
        </div>
        <div className={s.activity}>
          <button type="button" className={cards.barItem} onClick={seeComments} aria-label={comments ? plural(comments, "comment") : "Comments"} tabIndex={preview ? -1 : undefined}>
            <span className={cards.barEmoji} aria-hidden>
              💬
            </span>
            {fmtCount(comments)}
          </button>
          <button type="button" className={cards.barItem} onClick={engage} aria-label={`Like (${plural(stack.likes_count ?? 0, "like")})`} tabIndex={preview ? -1 : undefined}>
            <span className={cards.barGlyph} aria-hidden>
              ♡
            </span>
            {fmtCount(stack.likes_count ?? 0)}
          </button>
          <button type="button" className={cards.barItem} onClick={engage} aria-label={`Save (${plural(stack.saves_count ?? 0, "save")})`} tabIndex={preview ? -1 : undefined}>
            <span className={cards.barSave} aria-hidden>
              🔖
            </span>
            {fmtCount(stack.saves_count ?? 0)}
          </button>
          <button type="button" className={cards.barItem} onClick={engage} aria-label={`Repost (${plural(stack.reposts_count ?? 0, "repost")})`} tabIndex={preview ? -1 : undefined}>
            <span className={cards.barRepost} aria-hidden>
              ↻
            </span>
            {fmtCount(stack.reposts_count ?? 0)}
          </button>
        </div>
      </article>
      <button type="button" className={s.cta} onClick={saveToBucket} aria-disabled={preview || undefined} tabIndex={preview ? -1 : undefined}>
        <span className={s.ctaTitle}>🪣 Save these picks to your bucket list</span>
        <span className={s.ctaSub}>Free on stack · check them off as you go</span>
      </button>
      {preview ? (
        <div className={s.madeWith}>
          made with stack<span className={s.dot}>.</span>
        </div>
      ) : (
        <Link href="/" className={s.madeWith}>
          made with stack<span className={s.dot}>.</span>
        </Link>
      )}
    </main>
  );
}
