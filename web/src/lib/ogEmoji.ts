import { SPORTS_EMOJI } from "@/lib/format";

/**
 * An emoji as a data: image (Twemoji, as next/og draws them), fetched here so a missing one can't break the picture:
 * null when it can't be had (the tile is then drawn without it).
 */
export async function emojiImage(emoji: string): Promise<string | null> {
  if (emoji === SPORTS_EMOJI) return sportsImage();
  const svg = await twemoji(emoji);
  return svg && `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}

async function twemoji(emoji: string): Promise<string | null> {
  const cps = [...emoji].map((c) => c.codePointAt(0)!.toString(16));
  const code = (emoji.includes("\u200d") ? cps : cps.filter((c) => c !== "fe0f")).join("-");
  try {
    const r = await fetch(`https://cdn.jsdelivr.net/gh/twitter/twemoji@14.0.2/assets/svg/${code}.svg`, { signal: AbortSignal.timeout(2500), cache: "force-cache" });
    return r.ok ? await r.text() : null;
  } catch {
    return null;
  }
}

/** Sports' three balls (Explore pack § 4) as one picture: each a little over half size, top left, top right, bottom centre. */
async function sportsImage(): Promise<string | null> {
  const balls = await Promise.all(["⚾", "🏈", "🏀"].map(twemoji));
  if (balls.some((b) => !b)) return null;
  const at = [
    [0, 0],
    [15, 0],
    [7.5, 15],
  ];
  const inner = balls.map((b, i) => b!.replace(/<\?xml[^>]*>/, "").replace("<svg ", `<svg x="${at[i][0]}" y="${at[i][1]}" width="21" height="21" `)).join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 36">${inner}</svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}
