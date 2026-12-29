import { useId } from "react";
import Link from "next/link";
import { GAP_SCALE, ICON_SCALE, NOTES } from "@/lib/tundraMark";

/**
 * The Tundra logo (logo pack, Dec 29): the word "Tundra" with the two notes on the right, always together wherever the
 * logo shows. `size` is the word's font size; the symbol is 1.15× that and sits 0.25× away, centred on the word.
 * `home` makes it a link to the feed. The symbol is the same in white and black, and decorative (the label is "Tundra").
 * In running text, write Tundra as plain text instead.
 */
export function TundraMark({ size }: { size: number }) {
  // Each copy gets its own mask id, so two logos on one page never share one.
  const id = `tundra-notes-gap-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const { gap, back, front, lines } = NOTES;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden focusable="false" style={{ display: "block", flex: "none" }}>
      <mask id={id} maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24">
        <rect width="24" height="24" fill="#fff" />
        <rect x={gap.x} y={gap.y} width={gap.w} height={gap.h} rx={gap.r} fill="#000" />
      </mask>
      <g mask={`url(#${id})`}>
        <rect x={back.x} y={back.y} width={back.w} height={back.h} rx={back.r} transform={`rotate(${back.rotate} ${back.cx} ${back.cy})`} fill={back.fill} />
      </g>
      <rect x={front.x} y={front.y} width={front.w} height={front.h} rx={front.r} fill={front.fill} />
      <path d={lines.d} fill="none" stroke={lines.stroke} strokeWidth={lines.width} strokeLinecap="round" />
    </svg>
  );
}

export default function TundraLogo({ size, as: Tag = "span", className, home }: { size: number; as?: "span" | "h1"; className?: string; home?: boolean }) {
  const look: React.CSSProperties = {
    display: "inline-flex",
    alignItems: "center",
    gap: size * GAP_SCALE,
    margin: 0,
    fontFamily: "var(--sans)",
    fontSize: size,
    fontWeight: 800,
    letterSpacing: "-0.03em",
    lineHeight: 1,
    color: "var(--c-text)",
  };
  const inner = (
    <>
      <span aria-hidden>Tundra</span>
      <TundraMark size={size * ICON_SCALE} />
    </>
  );
  // `home`: the logo takes you to the feed (Javonie, Dec 21), wherever it shows.
  if (home) {
    return (
      <Tag className={className} style={{ margin: 0, display: "inline-flex", lineHeight: 1 }}>
        <Link href="/" aria-label="Tundra, go to the feed" data-logo-home style={{ ...look, textDecoration: "none" }}>
          {inner}
        </Link>
      </Tag>
    );
  }
  return (
    <Tag className={className} aria-label="Tundra" style={look}>
      {inner}
    </Tag>
  );
}
