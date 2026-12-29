/**
 * The Tundra symbol (logo pack, Dec 29): two notes on a 24 × 24 grid, the pink front note with two white lines and the
 * gold back note tilted 10° behind it. A transparent gap separates them (the back note is cut by `GAP`), so the symbol
 * works on any background. The same colours in white and black. One source for the logo component
 * (components/TundraLogo.tsx), the share images (canvas, so it stays sharp at any export size) and the link previews.
 */
export const NOTES = {
  /** The back note is hidden inside this rounded rectangle, which leaves the gap around the front note. */
  gap: { x: 1.6, y: 5, w: 16.2, h: 17.4, r: 4.2 },
  back: { x: 8.6, y: 1.9, w: 13.4, h: 14.6, r: 3.3, rotate: 10, cx: 15.3, cy: 9.2, fill: "#f6c45d" },
  front: { x: 2.6, y: 6, w: 14.2, h: 15.4, r: 3.3, fill: "#e0257f" },
  lines: { d: "M6.300 11.500h6.800M6.300 15.900h4.200", stroke: "#fff", width: 2.2 },
} as const;

/** Logo proportions: the symbol is 1.15 × the word's font size, 0.25 × away from it. */
export const ICON_SCALE = 1.15;
export const GAP_SCALE = 0.25;

/** The symbol as an SVG file; `id` names its mask, so give each copy on a page its own. */
export function notesSvg(id: string) {
  const { gap, back, front, lines } = NOTES;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24">` +
    `<mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24">` +
    `<rect width="24" height="24" fill="#fff"/>` +
    `<rect x="${gap.x}" y="${gap.y}" width="${gap.w}" height="${gap.h}" rx="${gap.r}" fill="#000"/></mask>` +
    `<g mask="url(#${id})"><rect x="${back.x}" y="${back.y}" width="${back.w}" height="${back.h}" rx="${back.r}" transform="rotate(${back.rotate} ${back.cx} ${back.cy})" fill="${back.fill}"/></g>` +
    `<rect x="${front.x}" y="${front.y}" width="${front.w}" height="${front.h}" rx="${front.r}" fill="${front.fill}"/>` +
    `<path d="${lines.d}" fill="none" stroke="${lines.stroke}" stroke-width="${lines.width}" stroke-linecap="round"/>` +
    `</svg>`
  );
}

/** A rounded rectangle as path data (canvas Path2D), the same shape as an SVG rect with rx. */
function roundRect({ x, y, w, h, r }: { x: number; y: number; w: number; h: number; r: number }) {
  return `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 -${r} ${r}h-${w - 2 * r}a${r} ${r} 0 0 1 -${r} -${r}v-${h - 2 * r}a${r} ${r} 0 0 1 ${r} -${r}z`;
}

/** The symbol, `px` square, with its top-left corner at (x, y). */
export function drawMark(c: CanvasRenderingContext2D, x: number, y: number, px: number) {
  const { gap, back, front, lines } = NOTES;
  c.save();
  c.translate(x, y);
  c.scale(px / 24, px / 24);
  // The back note, outside the gap only: clip to the square minus the gap's rounded rectangle.
  c.save();
  const outside = new Path2D("M0 0h24v24h-24z");
  outside.addPath(new Path2D(roundRect(gap)));
  c.clip(outside, "evenodd");
  c.translate(back.cx, back.cy);
  c.rotate((back.rotate * Math.PI) / 180);
  c.translate(-back.cx, -back.cy);
  c.fillStyle = back.fill;
  c.fill(new Path2D(roundRect(back)));
  c.restore();
  c.fillStyle = front.fill;
  c.fill(new Path2D(roundRect(front)));
  c.strokeStyle = lines.stroke;
  c.lineWidth = lines.width;
  c.lineCap = "round";
  c.stroke(new Path2D(lines.d));
  c.restore();
}

/** The logo's width at font size `size` (the word is measured with the canvas's font set to it). */
export function logoWidth(c: CanvasRenderingContext2D, sans: string, size: number) {
  c.save();
  c.font = `800 ${size}px ${sans}`;
  c.letterSpacing = `${-0.03 * size}px`;
  const w = c.measureText("Tundra").width;
  c.restore();
  return w + size * GAP_SCALE + size * ICON_SCALE;
}

/** The logo ("Tundra" + the notes on its right) with its left edge at x, centred on `mid`. Returns its width. */
export function drawLogo(c: CanvasRenderingContext2D, sans: string, x: number, mid: number, size: number, color: string) {
  c.save();
  c.font = `800 ${size}px ${sans}`;
  c.letterSpacing = `${-0.03 * size}px`;
  c.textAlign = "left";
  c.textBaseline = "middle";
  c.fillStyle = color;
  c.fillText("Tundra", x, mid);
  const w = c.measureText("Tundra").width;
  c.restore();
  const icon = size * ICON_SCALE;
  drawMark(c, x + w + size * GAP_SCALE, mid - icon / 2, icon);
  return w + size * GAP_SCALE + icon;
}
