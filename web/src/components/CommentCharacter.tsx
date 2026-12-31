"use client";

import { useState } from "react";
import { COMMENT_CHARACTERS, SIGNED_OUT_CHARACTERS } from "./commentCharacters";
import c from "./CommentCharacter.module.css";

// The last one shown of each set, so the next Stack opened never gets the same one twice in a row. The same Stack asking
// again (React can render a new screen twice before showing it) gets the same one.
const last = { in: -1, out: -1, inKey: "", outKey: "" };
function pick(set: "in" | "out", n: number, key: string) {
  const k = set === "in" ? "inKey" : "outKey";
  if (key && last[k] === key && last[set] >= 0) return last[set];
  last[k] = key;
  let i: number;
  if (last[set] < 0) i = Math.floor(Math.random() * n);
  else {
    i = Math.floor(Math.random() * (n - 1));
    if (i >= last[set]) i += 1;
  }
  last[set] = i;
  return i;
}

/**
 * The comment section's character (Stack browsing pack), picked when the Stack opens and kept while it's open.
 * Signed in, with no comments yet: one of six. Signed out (`signedOut`), where comments can't be seen: one of five
 * asking to sign in, or, with no comments at all, always the excited one with "No comments yet".
 * The drawing is inline (its arms and legs follow the text colour in dark mode) and hidden from screen readers; the
 * words are read. In a short box the drawing shrinks before any words are hidden.
 */
export default function CommentCharacter({ stackId, signedOut }: { stackId: string; signedOut?: { hasComments: boolean } }) {
  const [i] = useState(() => (signedOut ? (signedOut.hasComments ? pick("out", SIGNED_OUT_CHARACTERS.length, stackId) : -1) : pick("in", COMMENT_CHARACTERS.length, stackId)));
  const ch = !signedOut
    ? COMMENT_CHARACTERS[i]
    : signedOut.hasComments
      ? SIGNED_OUT_CHARACTERS[i]
      : { ...COMMENT_CHARACTERS[0], heading: "No comments yet", line: "Sign in and be the first." };
  return (
    <div className={c.wrap} data-comment-character={ch.name}>
      <span className={c.art} aria-hidden dangerouslySetInnerHTML={{ __html: ch.svg }} />
      <div className={c.heading}>{ch.heading}</div>
      <div className={c.line}>{ch.line}</div>
    </div>
  );
}
