import { GAP_SCALE, ICON_SCALE, MARK } from "@/lib/tundraMark";

/**
 * The Tundra logo (brand pack, Dec 21): the word "Tundra" with the gold bookmark and its white star on the right, always
 * together wherever the logo shows. `size` is the word's font size; the icon is 1.25× that and sits 0.25× away,
 * centred on the word. The icon is the same in white and black. In running text, write Tundra as plain text instead.
 */
export function TundraMark({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 30 30" aria-hidden focusable="false" style={{ display: "block", flex: "none" }}>
      <path d={MARK.left.d} fill={MARK.left.fill} />
      <path d={MARK.right.d} fill={MARK.right.fill} />
      <path d={MARK.star.d} fill={MARK.star.fill} stroke={MARK.star.fill} strokeWidth={MARK.star.stroke} strokeLinejoin="round" />
    </svg>
  );
}

export default function TundraLogo({ size, as: Tag = "span", className }: { size: number; as?: "span" | "h1"; className?: string }) {
  return (
    <Tag
      className={className}
      aria-label="Tundra"
      style={{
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
      }}
    >
      <span aria-hidden>Tundra</span>
      <TundraMark size={size * ICON_SCALE} />
    </Tag>
  );
}
