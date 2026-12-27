import { ratingOf, tagInfo } from "@/lib/format";

/** The star rating's gold (owner, Dec 27), the same in light and dark. Blank stars are a grey outline. */
const GOLD = "#f2b01e";
const STAR = "M12 2.6l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.4l-5.8 3.1 1.1-6.5L2.6 9.4l6.5-.9z";

/** One star of a rating: gold when filled, else a grey outline (`blank`: its colour; the theme's by default). */
export function Star({ on, size, blank }: { on: boolean; size: number; blank?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden style={{ display: "block", flexShrink: 0 }}>
      <path d={STAR} fill={on ? GOLD : "none"} stroke={on ? GOLD : (blank ?? "var(--star-blank)")} strokeWidth={on ? 1.6 : 2} strokeLinejoin="round" />
    </svg>
  );
}

/** A star as a picture, for the share images (which draw pictures, not drawings): see ShareImages' captureOps. */
const starImage = (on: boolean, blank: string) =>
  "data:image/svg+xml," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 24 24"><path d="${STAR}" fill="${on ? GOLD : "none"}" stroke="${on ? GOLD : blank}" stroke-width="${on ? 1.6 : 2}" stroke-linejoin="round"/></svg>`,
  );

/** A rating as 5 stars, the first `n` filled. `image`: as pictures, with this colour for the blank ones. */
export function Stars({ n, size, image }: { n: number; size: number; image?: { blank: string } }) {
  return (
    <span role="img" aria-label={`${n} of 5 stars`} style={{ display: "inline-flex", alignItems: "center", gap: Math.round(size / 8) }}>
      {[1, 2, 3, 4, 5].map((i) =>
        image ? (
          // eslint-disable-next-line @next/next/no-img-element -- a tiny inline picture, measured for the share image
          <img key={i} src={starImage(i <= n, image.blank)} width={size} height={size} alt="" style={{ display: "block" }} />
        ) : (
          <Star key={i} on={i <= n} size={size} />
        ),
      )}
    </span>
  );
}

/**
 * What a tag's pill says: its emoji and name, or a rating's 5 stars. `stars`: the stars' size (the pill's text size
 * plus about 1); `image`: the stars as pictures (share images); `emojiHidden`: the emoji kept from screen readers.
 * The emoji and name are text in the pill itself (one flex item in a flex pill, so the space between them stays).
 */
export function TagLabel({ tag, stars, image, emojiHidden }: { tag: string; stars: number; image?: { blank: string }; emojiHidden?: boolean }) {
  const r = ratingOf(tag);
  if (r) return <Stars n={r} size={stars} image={image} />;
  const info = tagInfo(tag);
  if (emojiHidden)
    return (
      <>
        {info.emoji && <span aria-hidden>{info.emoji} </span>}
        {info.name}
      </>
    );
  return (
    <>
      {info.emoji ? `${info.emoji} ` : ""}
      {info.name}
    </>
  );
}
