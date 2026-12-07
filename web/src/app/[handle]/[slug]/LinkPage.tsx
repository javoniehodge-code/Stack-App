"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/AppProviders";
import { CardIntro, CardPicks } from "@/components/ShareCard";
import sc from "@/components/ShareCard.module.css";
import { fetchComments } from "@/lib/comments";
import { flatten, stackTheme, timeAgo } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";
import { profilePath, stackPath } from "@/lib/links";
import type { Comment, Stack } from "@/lib/types";
import s from "./LinkPage.module.css";

/**
 * The link page (Dec 6 sharing handoff § 5, screens 04–06): what someone who isn't signed in sees at a Stack's link.
 * The Stack fully expanded on its theme: one card with the header band, the author, every pick with its tags and link
 * arrow, and its comments collapsed at the end (read only; only their count comes with the page, the thread loads when
 * opened). Under it, "Save these picks to your bucket list" asks the
 * visitor to sign in, then opens the Stack choosing picks (owner, Dec 6); then "made with stack.". Signed in, the same
 * link shows the normal Stack page. `preview`: the share sheet's Link tab (?preview=link), where the button does nothing.
 */
export default function LinkPage({ stack, preview = false }: { stack: Stack; preview?: boolean }) {
  const router = useRouter();
  const { requireAuth } = useAuth();
  const [open, setOpen] = useState(false);
  // The page comes with only how many comments there are; the thread is read the first time it's opened (page by
  // page, as the cards do) and kept for the visit. A failed read offers Try again.
  const [comments, setComments] = useState<Comment[] | null>(stack.comments ?? null);
  const [total, setTotal] = useState(stack.comments?.length ?? stack.comment_count ?? 0);
  const [load, setLoad] = useState<"loading" | "failed" | null>(null);
  const reading = useRef(false);
  const theme = stackTheme(stack);
  const lines = flatten(stack);
  const wall = Array(200).fill(theme.emoji).join("");
  const label = open ? "Hide comments" : total ? `View ${total} ${total === 1 ? "comment" : "comments"}` : "No comments yet";

  async function read() {
    if (reading.current) return;
    reading.current = true;
    setLoad("loading");
    const got = await fetchComments(createClient(), stack.id);
    reading.current = false;
    if (!got) return setLoad("failed");
    setComments(got.comments);
    setTotal(got.total);
    setLoad(null);
  }

  function toggle() {
    if (!total) return;
    if (!open && !comments) void read();
    setOpen((v) => !v);
  }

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

  // In the share sheet's preview (?preview=link) the button is shown but does nothing.
  const saveToBucket = () =>
    !preview &&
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
          {/* The author opens their profile, and "made with stack." the feed (owner, Dec 7); not in the share sheet's
              preview, which stays put. */}
          <CardIntro stack={stack} heading authorHref={preview ? undefined : profilePath(stack.author.handle)} />
          <CardPicks lines={lines} arrows />
        </div>
        <div className={s.comments}>
          <button type="button" className={s.toggle} onClick={toggle} aria-expanded={total ? open : undefined} disabled={!total}>
            <span aria-hidden className={s.bubble}>
              💬
            </span>
            <span className={s.toggleLabel}>{label}</span>
            {total > 0 && (
              <svg className={s.chevron} data-open={open || undefined} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M6 9l6 6 6-6" />
              </svg>
            )}
          </button>
          {open && load === "loading" && (
            <div className={s.listNote} role="status">
              Loading comments…
            </div>
          )}
          {open && load === "failed" && (
            <div className={s.listNote} role="alert">
              Couldn&apos;t load comments.{" "}
              <button type="button" className={s.retry} onClick={() => void read()}>
                Try again
              </button>
            </div>
          )}
          {open && comments && (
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
