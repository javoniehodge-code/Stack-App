import { ratingOf, tagInfo } from "@/lib/format";

/**
 * A tag's text inside its pill, the same on every surface (editor, Stack page, feed card, share image): its emoji then
 * its name; My rating (owner, Dec 12) reads a small "my" then five stars, the filled ones yellow and the rest outlined
 * grey, with no number, so it reads as the author's own view and not a public score. Screen readers hear
 * "My rating: N out of 5".
 */
export function TagLabel({ tag }: { tag: string }) {
  const stars = ratingOf(tag);
  if (stars) {
    return (
      <>
        <span aria-hidden style={{ fontSize: "0.86em", fontWeight: 700, opacity: 0.75, marginRight: "0.32em", letterSpacing: 0 }}>
          my
        </span>
        <span aria-hidden data-stars={stars} style={{ letterSpacing: "0.04em", whiteSpace: "nowrap" }}>
          {[1, 2, 3, 4, 5].map((i) => (
            <span key={i} data-star={i <= stars ? "on" : "off"} style={i <= stars ? { color: "oklch(80% 0.16 85)" } : { color: "oklch(70% 0.01 95)" }}>
              {i <= stars ? "★" : "☆"}
            </span>
          ))}
        </span>
        <span className="sr-only">My rating: {stars} out of 5</span>
      </>
    );
  }
  const info = tagInfo(tag);
  // One text run: a pill is a flex box, which would drop a space at the end of a separate emoji span.
  return <>{info.emoji ? `${info.emoji} ${info.name}` : info.name}</>;
}
