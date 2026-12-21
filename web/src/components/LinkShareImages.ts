"use client";
import { fillThemeEmoji } from "@/lib/canvasEmoji";

import { initials } from "@/lib/format";
import { drawCircle } from "@/lib/photo";
import { drawLogo, logoWidth } from "@/lib/tundraMark";
import { ellipsize, roundRect } from "./Share";

/**
 * The share images for profiles and buckets (sharing pack § 2, 3; pictures 01, 05): portrait 9:16, 1080 × 1920 when
 * saved. Drawn in a 390-wide frame and scaled, in the colours of the look the page is in (its --c-* roles), so white,
 * and black each get their own.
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

/** The Tundra logo (brand pack, Dec 21), centred in the space between the top strip and the card. */
function topLogo(c: CanvasRenderingContext2D, p: Palette, f: Fonts) {
  const size = 13;
  drawLogo(c, f.sans, (U - logoWidth(c, f.sans, size)) / 2, 22.5, size, p.text);
}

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
  topLogo(c, p, f);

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
    c.font = `700 21px ${f.sans}`;
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText(initials(who.name), cx, cy + 1);
  }

  let y = cardY + 24 + 64 + 16;
  c.textAlign = "center";
  c.textBaseline = "alphabetic";
  c.fillStyle = p.text;
  c.font = `700 22px ${f.sans}`;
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
    c.fillStyle = p.onStack;
    fillThemeEmoji(c, st.emoji, rx + 33, y + 29, 18, f.sans);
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

export type BucketImageItem = { heading: string; note: string | null; doneAt: string | null };

/**
 * The bucket image (§ 3, picture 05): a strip in the bucket's colour; a card with the emoji tile, "{FIRST NAME}'S BUCKET
 * LIST", the name and a done / total ring; "STILL TO DO · N" with empty checks (and notes); "DONE · N" as solid pills
 * in the bucket's colour with a dark check, dark ink and the date done, never struck through; then "Make your own
 * bucket list at {site}". Too long for one image, it's split into pages (to-do first, then done), each repeating the
 * header and the section it continues, with "1 / 2" at the bottom.
 */
export function drawBucketImages(p: Palette, f: Fonts, bucket: { name: string; emoji: string; color: string; ownerFirst: string }, items: BucketImageItem[], site: string): HTMLCanvasElement[] {
  const todo = items.filter((i) => !i.doneAt);
  const done = items.filter((i) => i.doneAt);
  const cardX = 18,
    cardW = U - 36,
    cardY = 40;
  const inX = cardX + 18,
    inW = cardW - 36;
  const HEAD = 104,
    LABEL = 30,
    SECTION_GAP = 14,
    BOTTOM = 14;
  const maxBottom = UH - 108;
  type Entry = { kind: "todo" | "done"; item: BucketImageItem; h: number };
  const entries: Entry[] = [...todo.map((item) => ({ kind: "todo" as const, item, h: item.note ? 52 : 40 })), ...done.map((item) => ({ kind: "done" as const, item, h: 46 }))];

  // Pages: each starts with the header; a section's label comes first on a page wherever that section starts or goes on.
  const pages: Entry[][] = [];
  let page: Entry[] = [];
  let y = cardY + HEAD;
  for (const e of entries) {
    const opensSection = !page.length || page[page.length - 1].kind !== e.kind;
    const need = (opensSection ? LABEL + (page.length ? SECTION_GAP : 0) : 0) + e.h;
    if (page.length && y + need + BOTTOM > maxBottom) {
      pages.push(page);
      page = [];
      y = cardY + HEAD;
      y += LABEL + e.h;
    } else y += need;
    page.push(e);
  }
  pages.push(page);

  const date = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  const total = items.length;
  const label = [`${bucket.ownerFirst}'s list`, bucket.name, `${done.length}/${total} done`];

  return pages.map((list, pi) => {
    const { canvas, c } = newCanvas();
    c.fillStyle = p.page;
    c.fillRect(0, 0, U, UH);
    c.fillStyle = bucket.color;
    c.fillRect(0, 0, U, 5);
    topLogo(c, p, f);

    // Card height from its content.
    let h = HEAD;
    list.forEach((e, i) => {
      const opens = i === 0 || list[i - 1].kind !== e.kind;
      h += (opens ? LABEL + (i ? SECTION_GAP : 0) : 0) + e.h;
    });
    if (!list.length) h += 30;
    h += BOTTOM;
    roundRect(c, cardX, cardY, cardW, h, 26);
    c.fillStyle = p.card;
    c.fill();
    c.strokeStyle = p.border;
    c.lineWidth = 1;
    c.stroke();

    // Header: tile, who and name, the ring.
    roundRect(c, inX, cardY + 30, 46, 46, 12);
    c.fillStyle = bucket.color;
    c.fill();
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillStyle = p.onStack;
    fillThemeEmoji(c, bucket.emoji, inX + 23, cardY + 54, 24, f.sans);
    const ringX = cardX + cardW - 52,
      ringY = cardY + 53,
      ringR = 30;
    c.textAlign = "left";
    c.textBaseline = "alphabetic";
    c.fillStyle = p.muted;
    c.font = `700 10px ${f.sans}`;
    c.letterSpacing = "1.1px";
    c.fillText(ellipsize(c, `${bucket.ownerFirst.toUpperCase()}'S LIST`, ringX - ringR - inX - 64), inX + 60, cardY + 46);
    c.letterSpacing = "0px";
    c.fillStyle = p.text;
    c.font = `700 21px ${f.sans}`;
    c.fillText(ellipsize(c, bucket.name, ringX - ringR - inX - 66), inX + 60, cardY + 70);
    c.lineWidth = 6;
    c.lineCap = "round";
    c.strokeStyle = p.soft;
    c.beginPath();
    c.arc(ringX, ringY, ringR, 0, Math.PI * 2);
    c.stroke();
    if (done.length) {
      c.strokeStyle = bucket.color;
      c.beginPath();
      c.arc(ringX, ringY, ringR, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * done.length) / Math.max(1, total));
      c.stroke();
    }
    c.textAlign = "center";
    c.fillStyle = p.text;
    c.font = `700 17px ${f.sans}`;
    c.fillText(`${done.length}/${total}`, ringX, ringY + 3);
    c.fillStyle = p.muted;
    c.font = `700 8px ${f.sans}`;
    c.fillText("DONE", ringX, ringY + 14);

    let y = cardY + HEAD;
    if (!list.length) {
      c.fillStyle = p.text2;
      c.font = `500 14px ${f.sans}`;
      c.fillText("Nothing in this list yet.", U / 2, y + 18);
    }
    list.forEach((e, i) => {
      const opens = i === 0 || list[i - 1].kind !== e.kind;
      if (opens) {
        if (i) y += SECTION_GAP;
        c.textAlign = "left";
        c.fillStyle = p.muted;
        c.font = `700 10.5px ${f.sans}`;
        c.letterSpacing = "1.1px";
        c.fillText(e.kind === "todo" ? `STILL TO DO · ${todo.length}` : `DONE · ${done.length}`, inX, y + 18);
        c.letterSpacing = "0px";
        y += LABEL;
      } else if (e.kind === "todo") {
        c.fillStyle = p.divider;
        c.fillRect(inX, y, inW, 1);
      }
      c.textAlign = "left";
      if (e.kind === "todo") {
        const mid = y + (e.item.note ? 18 : e.h / 2);
        c.beginPath();
        c.arc(inX + 10, mid, 9.5, 0, Math.PI * 2);
        c.strokeStyle = p.muted;
        c.lineWidth = 1.3;
        c.stroke();
        c.fillStyle = p.text;
        c.font = `700 14.5px ${f.sans}`;
        c.textBaseline = "middle";
        c.fillText(ellipsize(c, e.item.heading, inW - 34), inX + 34, mid);
        if (e.item.note) {
          c.fillStyle = p.text2;
          c.font = `500 12px ${f.sans}`;
          c.fillText(ellipsize(c, e.item.note, inW - 34), inX + 34, mid + 18);
        }
        c.textBaseline = "alphabetic";
      } else {
        const px = cardX + 12,
          pw = cardW - 24,
          ph = 40;
        roundRect(c, px, y, pw, ph, 14);
        c.fillStyle = bucket.color;
        c.fill();
        const mid = y + ph / 2;
        c.beginPath();
        c.arc(px + 22, mid, 10, 0, Math.PI * 2);
        c.fillStyle = p.onStack;
        c.fill();
        c.strokeStyle = bucket.color;
        c.lineWidth = 2;
        c.lineCap = "round";
        c.lineJoin = "round";
        c.beginPath();
        c.moveTo(px + 17.5, mid + 0.5);
        c.lineTo(px + 20.8, mid + 3.8);
        c.lineTo(px + 26.5, mid - 3);
        c.stroke();
        c.textBaseline = "middle";
        c.fillStyle = p.onStack;
        c.font = `700 12px ${f.sans}`;
        const d = date(e.item.doneAt!);
        const dw = c.measureText(d).width;
        c.textAlign = "right";
        c.fillText(d, px + pw - 16, mid);
        c.textAlign = "left";
        c.font = `700 14.5px ${f.sans}`;
        c.fillText(ellipsize(c, e.item.heading, pw - 44 - dw - 28), px + 44, mid);
        c.textBaseline = "alphabetic";
      }
      y += e.h;
    });

    footPill(c, p, f, Math.min(Math.max(cardY + h + 26, UH - 110), UH - 84), "Make your own list at ", site);
    // The page counter.
    const counter = `${pi + 1} / ${pages.length}`;
    c.font = `700 11px ${f.sans}`;
    const cw = c.measureText(counter).width + 16;
    roundRect(c, U - 18 - cw, UH - 36, cw, 20, 10);
    c.fillStyle = p.soft;
    c.fill();
    c.fillStyle = p.text2;
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText(counter, U - 18 - cw / 2, UH - 26);
    canvas.dataset.label = [...label, `page ${counter}`, ...list.map((e) => (e.kind === "done" ? `done: ${e.item.heading} (${date(e.item.doneAt!)})` : `to do: ${e.item.heading}`))].join(", ");
    return canvas;
  });
}
