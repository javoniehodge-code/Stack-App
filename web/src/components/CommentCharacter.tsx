"use client";

import { COMMENT_CHARACTERS, SIGNED_OUT_CHARACTERS } from "./commentCharacters";
import c from "./CommentCharacter.module.css";

/** The same character for a Stack every time (Javonie, Dec 31): a number worked out from its id. */
function pick(stackId: string, n: number) {
  let h = 0;
  for (let k = 0; k < stackId.length; k++) h = (h * 31 + stackId.charCodeAt(k)) >>> 0;
  return h % n;
}

/**
 * The comment section's character (Stack browsing pack). Each Stack keeps its own, so different Stacks show different
 * ones. Signed in, with no comments yet: one of six. Signed out (`signedOut`), where comments can't be seen: one of five
 * asking to sign in, or, with no comments at all, always the excited one with "No comments yet".
 * The drawing is inline (its arms and legs follow the text colour in dark mode) and hidden from screen readers; the
 * words are read. In a short box the drawing shrinks before any words are hidden.
 */
export default function CommentCharacter({ stackId, signedOut }: { stackId: string; signedOut?: { hasComments: boolean } }) {
  const ch = !signedOut
    ? COMMENT_CHARACTERS[pick(stackId, COMMENT_CHARACTERS.length)]
    : signedOut.hasComments
      ? SIGNED_OUT_CHARACTERS[pick(stackId, SIGNED_OUT_CHARACTERS.length)]
      : { ...COMMENT_CHARACTERS[0], heading: "No comments yet", line: "Sign in and be the first." };
  return (
    <div className={c.wrap} data-comment-character={ch.name}>
      <span className={c.art} aria-hidden dangerouslySetInnerHTML={{ __html: ch.svg }} />
      <div className={c.heading}>{ch.heading}</div>
      <div className={c.line}>{ch.line}</div>
    </div>
  );
}
