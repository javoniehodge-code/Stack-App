import { BAR_GREY, BAR_INK, BAR_PATHS, BAR_PINK } from "@/lib/barIcons";
import { RepostGlyph } from "./Repost";

export { BAR_GREY, BAR_INK, BAR_PATHS, BAR_PINK };

/**
 * The action bar's icons (docs/party-mode-build-plan.md › 10i, owner Dec 13): comment, like, save and repost drawn with
 * one stroke (24×24, 2px, round joins) instead of 💬 ♡ 🔖 ↻. Off: white fill, bar-grey outline. On: pink fill and an ink
 * outline (like, save), pink arrows (repost). The comment bubble has no "on".
 */
export type BarIconKind = "comment" | "like" | "save" | "repost";

/** One of the bar's icons; `size` 16 on cards, 18 on the Stack page (repost one smaller, as its arrows are wider). */
export function BarIcon({ kind, on = false, size = 18 }: { kind: BarIconKind; on?: boolean; size?: number }) {
  if (kind === "repost") return <RepostGlyph size={size - 1} color={on ? BAR_PINK : BAR_GREY} width={2} on={on} />;
  const fill = on ? BAR_PINK : "#fff";
  const stroke = on ? BAR_INK : BAR_GREY;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden data-bar-icon={kind} data-on={on || undefined} style={{ flexShrink: 0, display: "block" }}>
      {kind === "comment" ? (
        <>
          <path d={BAR_PATHS.comment} fill="#fff" stroke={BAR_GREY} strokeWidth="2" strokeLinejoin="round" />
          {BAR_PATHS.commentDots.map((x) => (
            <circle key={x} cx={x} cy="10" r="1.2" fill={BAR_GREY} data-comment-dot />
          ))}
        </>
      ) : (
        <path d={kind === "like" ? BAR_PATHS.like : BAR_PATHS.save} fill={fill} stroke={stroke} strokeWidth="2" strokeLinejoin="round" />
      )}
    </svg>
  );
}
