/**
 * The Tundra bookmark (brand pack, Dec 21: gold, folded in two flat halves, with a white star), drawn on a 30 × 30 grid.
 * One source for the logo component (components/TundraLogo.tsx), the share images (canvas, so it stays sharp at any
 * export size) and the app icons. The mark never changes colour between white and black.
 */
export const MARK = {
  left: { d: "M8 4h14a1.5 1.5 0 0 1 1.5 1.5V26l-8.5-5.2L6.5 26V5.5A1.5 1.5 0 0 1 8 4z", fill: "#f6bf3f" },
  right: { d: "M15 4h7a1.5 1.5 0 0 1 1.5 1.5V26L15 20.8z", fill: "#eaa922" },
  star: { d: "M15 8.3l1.4 2.9 3.1.4-2.3 2.2.6 3.1L15 15.4l-2.8 1.5.6-3.1-2.3-2.2 3.1-.4z", fill: "#ffffff", stroke: 0.9 },
} as const;

/** Logo proportions: the icon is 1.25 × the word's font size, 0.25 × away from it. */
export const ICON_SCALE = 1.25;
export const GAP_SCALE = 0.25;

/** The bookmark, `px` square, with its top-left corner at (x, y). */
export function drawMark(c: CanvasRenderingContext2D, x: number, y: number, px: number) {
  c.save();
  c.translate(x, y);
  c.scale(px / 30, px / 30);
  c.fillStyle = MARK.left.fill;
  c.fill(new Path2D(MARK.left.d));
  c.fillStyle = MARK.right.fill;
  c.fill(new Path2D(MARK.right.d));
  const star = new Path2D(MARK.star.d);
  c.fillStyle = MARK.star.fill;
  c.fill(star);
  c.strokeStyle = MARK.star.fill;
  c.lineWidth = MARK.star.stroke;
  c.lineJoin = "round";
  c.stroke(star);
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

/** The logo ("Tundra" + the bookmark on its right) with its left edge at x, centred on `mid`. Returns its width. */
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
