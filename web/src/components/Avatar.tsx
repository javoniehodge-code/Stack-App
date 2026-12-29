"use client";

import { useState } from "react";
import { initials } from "@/lib/format";
import { photoUrl, smallPath } from "@/lib/photo";

/**
 * A person's avatar (9c): their photo, or their initials when they have none (or it won't load).
 * `className` is the circle; the photo fills it. `alt` names the person where the photo stands alone;
 * next to their name it stays empty, so screen readers don't hear the name twice. Loaded with CORS so the share
 * images can draw it. Little circles load the photo's small copy; `full` (the profile's big photo, Edit profile) loads
 * the full one, first, since it's the largest thing on the profile.
 */
export default function Avatar({
  name,
  photo,
  className,
  alt = "",
  hidden,
  style,
  text,
  full,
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
  /** Load the full photo instead of the small copy. */
  full?: boolean;
}) {
  const [failed, setFailed] = useState<string | null>(null);
  const show = photo && failed !== photo ? photo : null;
  return (
    <span className={className} style={style} aria-hidden={hidden || undefined} data-photo={show ? "" : undefined}>
      {show ? (
        // eslint-disable-next-line @next/next/no-img-element -- a small public JPEG from storage
        <img
          src={photoUrl(full ? show : smallPath(show))}
          alt={alt}
          crossOrigin="anonymous"
          draggable={false}
          fetchPriority={full ? "high" : undefined}
          onError={() => setFailed(show)}
          style={IMG}
        />
      ) : (
        (text ?? initials(name))
      )}
    </span>
  );
}

const IMG: React.CSSProperties = { display: "block", width: "100%", height: "100%", objectFit: "cover", borderRadius: "inherit" };
