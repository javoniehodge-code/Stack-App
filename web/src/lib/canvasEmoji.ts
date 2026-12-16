import { SPORTS_EMOJI } from "./format";

/**
 * A theme emoji drawn on a share image's canvas, centred on (x, y) at `size` px (textAlign centre, baseline middle,
 * as the callers set them). Sports' "⚾🏈🏀" is drawn as the cluster (Explore pack § 4): each ball at about half size,
 *, top left, top right and bottom centre.
 */
export function fillThemeEmoji(c: CanvasRenderingContext2D, emoji: string, x: number, y: number, size: number, family: string) {
  if (emoji !== SPORTS_EMOJI) {
    c.font = `${size}px ${family}`;
    c.fillText(emoji, x, y);
    return;
  }
  const b = size * 0.56,
    d = size * 0.32;
  c.font = `${b}px ${family}`;
  c.fillText("⚾", x - d, y - d);
  c.fillText("🏈", x + d, y - d);
  c.fillText("🏀", x, y + d);
}
