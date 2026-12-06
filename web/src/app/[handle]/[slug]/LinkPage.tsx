"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useAuth } from "@/components/AppProviders";
import { CardIntro, CardPicks } from "@/components/ShareCard";
import sc from "@/components/ShareCard.module.css";
import { flatten, stackTheme, timeAgo } from "@/lib/format";
import { stackPath } from "@/lib/links";
import type { Stack } from "@/lib/types";
import s from "./LinkPage.module.css";

/**
 * The link page (Dec 6 sharing handoff § 5, screens 04–06): what someone who isn't signed in sees at a Stack's link.
 * The Stack fully expanded on its theme: one card with the header band, the author, every pick with its tags and link
 * arrow, and its comments collapsed at the end (read only). Under it, "Save these picks to your bucket list" asks the
 * visitor to sign in, then opens the Stack choosing picks (owner, Dec 6); then "made with stack.". Signed in, the same
 * link shows the normal Stack page.
 */
export default function LinkPage({ stack }: { stack: Stack }) {
  const router = useRouter();
  const { requireAuth } = useAuth();
  const [open, setOpen] = useState(false);
  const theme = stackTheme(stack);
  const lines = flatten(stack);
  const comments = stack.comments ?? [];
  const wall = Array(200).fill(theme.emoji).join("");
  const label = open ? "Hide comments" : comments.length ? `View ${comments.length} ${comments.length === 1 ? "comment" : "comments"}` : "No comments yet";

  const saveToBucket = () =>
    requireAuth(() => router.replace(`${stackPath(stack)}?choose=picks`), "Sign in or create a free account to save these picks to your bucket list.", `bucketchoose:${stack.id}`);

  return (
    <main className={s.page} style={{ background: theme.color }}>
      <span className={s.wall} aria-hidden>
        {wall}
      </span>
      <article className={s.card}>
        <div className={s.band} style={{ background: theme.color }}>
          <span className={s.bandWall} aria-hidden>
            {wall}
          </span>
          <span className={s.picks}>
            <span aria-hidden>{theme.emoji}</span>
            {lines.length} {lines.length === 1 ? "pick" : "picks"}
          </span>
          {stack.published_at && <span className={s.ago}>{timeAgo(stack.published_at)}</span>}
        </div>
        <div className={`${s.body} ${sc.text}`}>
          <CardIntro stack={stack} heading />
          <CardPicks lines={lines} arrows />
        </div>
        <div className={s.comments}>
          <button type="button" className={s.toggle} onClick={() => comments.length && setOpen((v) => !v)} aria-expanded={comments.length ? open : undefined} disabled={!comments.length}>
            <span aria-hidden className={s.bubble}>
              💬
            </span>
            <span className={s.toggleLabel}>{label}</span>
            {comments.length > 0 && (
              <svg className={s.chevron} data-open={open || undefined} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M6 9l6 6 6-6" />
              </svg>
            )}
          </button>
          {open && (
            <ul className={s.list}>
              {comments.map((c) => {
                const handle = c.author?.handle ?? "deleted";
                return (
                  <li key={c.id} className={s.comment}>
                    <span aria-hidden className={s.initial}>
                      {handle.charAt(0).toUpperCase()}
                    </span>
                    <span className={s.commentText}>
                      <b>@{handle}</b> {c.body}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </article>
      <button type="button" className={s.cta} onClick={saveToBucket}>
        <span className={s.ctaTitle}>🪣 Save these picks to your bucket list</span>
        <span className={s.ctaSub}>Free on stack · check them off as you go</span>
      </button>
      <div className={s.madeWith}>
        made with stack<span className={s.dot}>.</span>
      </div>
    </main>
  );
}
