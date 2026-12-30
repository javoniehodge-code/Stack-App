"use client";

import { useState } from "react";
import { initials } from "@/lib/format";
import { photoUrl } from "@/lib/photo";

/**
 * A person's avatar (9c): their photo, or their initials when they have none (or it won't load).
 * `className` is the circle; the photo fills it. `alt` names the person where the photo stands alone;
 * next to their name it stays empty, so screen readers don't hear the name twice. Loaded with CORS so the share
 * images can draw it.
 */
export default function Avatar({
  name,
  photo,
  className,
  alt = "",
  hidden,
  style,
  text,
}: {
  name: string;
  photo?: string | null;
  className?: string;
  alt?: string;
  /** Hide the whole avatar from screen readers. */
  hidden?: boolean;
  style?: React.CSSProperties;
  /** What shows without a photo; initials of `name` by default. */
  text?: React.ReactNode;
}) {
  const [failed, setFailed] = useState<string | null>(null);
  const show = photo && failed !== photo ? photo : null;
  return (
    <span className={className} style={style} aria-hidden={hidden || undefined} data-photo={show ? "" : undefined}>
      {show ? (
        // eslint-disable-next-line @next/next/no-img-element -- a small public JPEG from storage
        <img src={photoUrl(show)} alt={alt} crossOrigin="anonymous" draggable={false} onError={() => setFailed(show)} style={IMG} />
      ) : (
        (text ?? initials(name))
      )}
    </span>
  );
}

const IMG: React.CSSProperties = { display: "block", width: "100%", height: "100%", objectFit: "cover", borderRadius: "inherit" };
