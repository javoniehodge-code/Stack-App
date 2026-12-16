"use client";

import { initials } from "@/lib/format";
import { drawCircle } from "@/lib/photo";
import { ellipsize, roundRect } from "./Share";

/**
 * The share images for profiles and buckets (sharing pack § 2, 3; pictures 01, 05): portrait 9:16, 1080 × 1920 when
 * saved. Drawn in a 390-wide frame and scaled, in the colours of the look the page is in (its --c-* roles), so white,
 * black and party each get their own.
 */
export const IMG_W = 1080;
export const IMG_H = 1920;
const U = 390;
const S = IMG_W / U;
const UH = IMG_H / S;

export type Palette = {
  page: string;
  card: string;
  border: string;
  divider: string;
  text: string;
  text2: string;
  muted: string;
  soft: string;
  pink: string;
  solid: string;
  onSolid: string;
  pinkTint: string;
  onStack: string;
};
export type Fonts = { sans: string };

/** The look's colours, read from the page's roles. */
export function readPalette(): Palette {
  const cs = getComputedStyle(document.documentElement);
  const v = (n: string) => cs.getPropertyValue(n).trim();
  return {
    page: v("--c-page"),
    card: v("--c-card"),
    border: v("--c-border"),
    divider: v("--c-divider"),
    text: v("--c-text"),
    text2: v("--c-text-2"),
    muted: v("--c-muted"),
    soft: v("--c-soft"),
    pink: v("--c-pink"),
    solid: v("--c-solid"),
    onSolid: v("--c-on-solid"),
    pinkTint: v("--c-pink-tint"),
    onStack: v("--c-on-stack"),
  };
}

export const readFonts = (): Fonts => ({ sans: getComputedStyle(document.body).fontFamily });

const newCanvas = () => {
  const canvas = document.createElement("canvas");
  canvas.width = IMG_W;
  canvas.height = IMG_H;
  const c = canvas.getContext("2d")!;
  c.scale(S, S);
  return { canvas, c };
};

const chevron = (c: CanvasRenderingContext2D, x: number, y: number, color: string) => {
  c.strokeStyle = color;
  c.lineWidth = 1.6;
  c.lineCap = "round";
  c.lineJoin = "round";
  c.beginPath();
  c.moveTo(x - 2.5, y - 5);
  c.lineTo(x + 2.5, y);
  c.lineTo(x - 2.5, y + 5);
  c.stroke();
};

/** A centred pill under the card: `before` in the pill's ink, `accent` in pink. */
function footPill(c: CanvasRenderingContext2D, p: Palette, f: Fonts, y: number, before: string, accent: string) {
  c.font = `700 13px ${f.sans}`;
  const w1 = c.measureText(before).width;
  const w2 = c.measureText(accent).width;
  const w = Math.min(U - 40, w1 + w2 + 40);
  const x = (U - w) / 2;
  roundRect(c, x, y, w, 40, 20);
  c.fillStyle = p.solid;
  c.fill();
  c.textAlign = "left";
  c.textBaseline = "middle";
  c.fillStyle = p.onSolid;
  c.fillText(before, x + 20, y + 20);
  c.fillStyle = p.pink;
  c.fillText(ellipsize(c, accent, w - 40 - w1), x + 20 + w1, y + 20);
}

export type ProfileImageStack = { title: string; emoji: string; color: string; picks: number; category: string | null };

/**
 * The profile image (§ 2, picture 01): a pink strip; a card with the photo (initials if none) in a pink ring, the name,
 * "@handle · N Stacks" (always, even when the profile hides its counts: owner decision, Dec 15), "MY STACKS" and the
 * first four public Stacks in profile order (or "No Stacks yet"), "+ N more"; then "See them all at {address}".
 */
export function drawProfileImage(p: Palette, f: Fonts, who: { name: string; handle: string; photo: HTMLImageElement | null }, stacks: ProfileImageStack[], shortUrl: string): HTMLCanvasElement {
  const { canvas, c } = newCanvas();
  c.fillStyle = p.page;
  c.fillRect(0, 0, U, UH);
  c.fillStyle = p.pink;
  c.fillRect(0, 0, U, 5);

  const shown = stacks.slice(0, 4);
  const more = stacks.length - shown.length;
  const cardX = 18,
    cardW = U - 36,
    cardY = 40;
  const rowH = 56,
    rowGap = 9;
  const listH = shown.length ? shown.length * rowH + (shown.length - 1) * rowGap : 40;
  const cardH = 24 + 64 + 16 + 24 + 22 + 30 + 18 + listH + (more > 0 ? 34 : 0) + 22;

  roundRect(c, cardX, cardY, cardW, cardH, 26);
  c.fillStyle = p.card;
  c.fill();
  c.strokeStyle = p.border;
  c.lineWidth = 1;
  c.stroke();

  // Photo in a pink ring.
  const cx = U / 2,
    cy = cardY + 24 + 32;
  c.beginPath();
  c.arc(cx, cy, 32, 0, Math.PI * 2);
  c.fillStyle = p.pink;
  c.fill();
  c.beginPath();
  c.arc(cx, cy, 29, 0, Math.PI * 2);
  c.fillStyle = p.card;
  c.fill();
  if (who.photo) drawCircle(c, who.photo, cx, cy, 27);
  else {
    c.beginPath();
    c.arc(cx, cy, 27, 0, Math.PI * 2);
    c.fillStyle = p.pinkTint;
    c.fill();
    c.fillStyle = p.text;
    c.font = `800 21px ${f.sans}`;
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText(initials(who.name), cx, cy + 1);
  }

  let y = cardY + 24 + 64 + 16;
  c.textAlign = "center";
  c.textBaseline = "alphabetic";
  c.fillStyle = p.text;
  c.font = `800 22px ${f.sans}`;
  c.fillText(ellipsize(c, who.name, cardW - 40), cx, y + 18);
  y += 24;
  c.fillStyle = p.text2;
  c.font = `500 13.5px ${f.sans}`;
  c.fillText(ellipsize(c, `@${who.handle} · ${stacks.length} ${stacks.length === 1 ? "Stack" : "Stacks"}`, cardW - 40), cx, y + 14);
  y += 22 + 30;

  c.textAlign = "left";
  c.fillStyle = p.muted;
  c.font = `700 10.5px ${f.sans}`;
  c.letterSpacing = "1.2px";
  c.fillText("MY STACKS", cardX + 18, y - 6);
  c.letterSpacing = "0px";
  y += 12;

  if (!shown.length) {
    c.textAlign = "center";
    c.fillStyle = p.text2;
    c.font = `500 14px ${f.sans}`;
    c.fillText("No Stacks yet", cx, y + 24);
  }
  const rx = cardX + 16,
    rw = cardW - 32;
  for (const st of shown) {
    c.save();
    roundRect(c, rx, y, rw, rowH, 14);
    c.fillStyle = p.card;
    c.fill();
    c.clip();
    c.fillStyle = st.color;
    c.fillRect(rx, y, 5, rowH);
    c.restore();
    roundRect(c, rx, y, rw, rowH, 14);
    c.strokeStyle = p.border;
    c.stroke();
    // Emoji tile.
    roundRect(c, rx + 16, y + 11, 34, 34, 9);
    c.fillStyle = st.color;
    c.fill();
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.font = `18px ${f.sans}`;
    c.fillStyle = p.onStack;
    c.fillText(st.emoji, rx + 33, y + 29);
    c.textAlign = "left";
    c.textBaseline = "alphabetic";
    c.fillStyle = p.text;
    c.font = `700 14.5px ${f.sans}`;
    c.fillText(ellipsize(c, st.title, rw - 62 - 30), rx + 62, y + 25);
    c.fillStyle = p.text2;
    c.font = `500 12px ${f.sans}`;
    c.fillText(ellipsize(c, `${st.picks} ${st.picks === 1 ? "pick" : "picks"}${st.category ? ` · ${st.category}` : ""}`, rw - 62 - 30), rx + 62, y + 42);
    chevron(c, rx + rw - 18, y + rowH / 2, p.muted);
    y += rowH + rowGap;
  }
  if (more > 0) {
    c.textAlign = "center";
    c.fillStyle = p.text2;
    c.font = `600 13px ${f.sans}`;
    c.fillText(`+ ${more} more`, cx, y + 16);
  }

  footPill(c, p, f, Math.min(Math.max(cardY + cardH + 40, UH - 110), UH - 56), "See them all at ", shortUrl);
  // What it shows, for screen readers (the share screen's image label).
  canvas.dataset.label = [
    who.name,
    `@${who.handle} · ${stacks.length} ${stacks.length === 1 ? "Stack" : "Stacks"}`,
    ...(shown.length ? shown.map((st) => st.title) : ["No Stacks yet"]),
    ...(more > 0 ? [`+ ${more} more`] : []),
  ].join(", ");
  return canvas;
}

export const canvasPng = (canvas: HTMLCanvasElement) => new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("toBlob failed"))), "image/png"));
