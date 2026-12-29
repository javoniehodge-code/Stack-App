"use client";
import { fillThemeEmoji } from "@/lib/canvasEmoji";

import { fmtCount, initials } from "@/lib/format";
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
  /** Pink buttons' fill and ink (the same deep pink in white and black). */
  pinkFill: string;
  onPink: string;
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
    pinkFill: v("--c-pink-fill") || v("--c-pink"),
    onPink: v("--c-on-pink") || "#ffffff",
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

export type ProfileImageStack = { title: string; emoji: string; color: string; picks: number; category: string | null; pinned: boolean };
export type ProfileImageWho = {
  name: string;
  handle: string;
  bio: string;
  photo: HTMLImageElement | null;
  /** Stacks / Followers / Following, or null when the profile hides its counts (no box, like the page). */
  counts: { stacks: number; followers: number; following: number } | null;
};

// The profile image (profile share pack, Dec 22, picture 01): drawn at 405 × 720, saved at 1080 × 1920.
const PW = 405;
const PH = 720;
const PS = IMG_W / PW;
const PPAD = 18;
const STRIP_H = 6;
const RING = 74;
const TILE_H = 92;
const GRID_GAP = 8;
const MAX_TILES = 6;
/** The tagline pill's address: the light pink on the dark pill in white, the deep pink on the light pill in black. */
const pillPink = (p: Palette) => (isLight(p.page) ? "#ff7ab5" : "#e0257f");
const isLight = (color: string) => {
  const m = color.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i);
  return !m || parseInt(m[1], 16) + parseInt(m[2], 16) + parseInt(m[3], 16) > 382;
};

/** Up to `max` lines of `text` at the context's font, the last ending in "…" when the rest doesn't fit. */
function clampLines(c: CanvasRenderingContext2D, text: string, width: number, max: number) {
  const words = text.trim().split(/\s+/);
  const out: string[] = [];
  let line = "";
  let i = 0;
  for (; i < words.length; i++) {
    const next = line ? `${line} ${words[i]}` : words[i];
    if (!line || c.measureText(next).width <= width) {
      line = next;
      continue;
    }
    out.push(line);
    line = words[i];
    if (out.length === max - 1) break;
  }
  if (out.length === max - 1 && i < words.length) {
    // The last line takes everything left, cut with "…".
    out.push(ellipsize(c, words.slice(i).join(" "), width));
  } else if (line) out.push(ellipsize(c, line, width));
  return out.slice(0, max);
}

/**
 * The profile image (profile share pack, picture 01): it looks like the profile page. A pink strip; the photo
 * (initials if none) in a pink ring; the name, "@handle", the bio (2 lines at most); the Stacks / Followers /
 * Following box (only when the profile shows its counts); Follow and Connect (drawn, not tappable); "STACKS" and up to
 * six public Stacks two across, pinned first ("No Stacks yet" if none), "+ N more"; and the "See them all at
 * {site}/{handle}" pill at the bottom. The Tundra logo sits top right, as on the Stack images.
 */
export function drawProfileImage(p: Palette, f: Fonts, who: ProfileImageWho, stacks: ProfileImageStack[], site: string): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = IMG_W;
  canvas.height = IMG_H;
  const c = canvas.getContext("2d")!;
  c.scale(PS, PS);
  const cx = PW / 2;
  const inner = PW - PPAD * 2;

  c.fillStyle = p.page;
  c.fillRect(0, 0, PW, PH);
  c.fillStyle = p.pink;
  c.fillRect(0, 0, PW, STRIP_H);
  const LOGO = 13;
  drawLogo(c, f.sans, PW - PPAD - logoWidth(c, f.sans, LOGO), STRIP_H + PPAD + 10, LOGO, p.text);

  // Photo: 74 round, a 3px pink ring, the photo (62) inside it. (The pack's picture sits it 4 lower than the spec's 18.)
  let y = STRIP_H + PPAD + 4;
  const cy = y + RING / 2;
  c.beginPath();
  c.arc(cx, cy, RING / 2, 0, Math.PI * 2);
  c.fillStyle = p.pink;
  c.fill();
  c.beginPath();
  c.arc(cx, cy, RING / 2 - 3, 0, Math.PI * 2);
  c.fillStyle = p.page;
  c.fill();
  if (who.photo) drawCircle(c, who.photo, cx, cy, 31);
  else {
    c.beginPath();
    c.arc(cx, cy, 31, 0, Math.PI * 2);
    c.fillStyle = p.solid;
    c.fill();
    c.fillStyle = p.onSolid;
    c.font = `800 24px ${f.sans}`;
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText(initials(who.name), cx, cy + 1);
  }
  y += RING + 8;

  // Name, handle, bio: centred.
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.fillStyle = p.text;
  c.font = `800 23px ${f.sans}`;
  c.letterSpacing = "-0.46px";
  c.fillText(ellipsize(c, who.name, inner), cx, y + 15);
  c.letterSpacing = "0px";
  // The handle's middle 25 under the name's, the bio's first line 24 under that (picture 01).
  y += 15 + 25 - 9;
  c.fillStyle = p.muted;
  c.font = `400 12.5px ${f.sans}`;
  c.fillText(ellipsize(c, `@${who.handle}`, inner), cx, y + 9);
  y += 18;
  const bio = who.bio.trim();
  if (bio) {
    y += 6 - (12.5 * 1.45 - 18) / 2;
    c.fillStyle = p.text2;
    const lh = 12.5 * 1.45;
    for (const l of clampLines(c, bio, inner, 2)) {
      c.fillText(l, cx, y + lh / 2);
      y += lh;
    }
  }

  // Counts (like the page since Dec 29): one 44 tall pill with fully rounded ends, three equal parts split by thin
  // dividers, each count on one line ("2 Followers"), the number bold in ink and the word grey. The old box was 51
  // tall: the 7 left over stays under the pill, so nothing below it moves.
  if (who.counts) {
    y += 12;
    const H = 44;
    roundRect(c, PPAD + 0.5, y + 0.5, inner - 1, H - 1, (H - 1) / 2);
    c.strokeStyle = p.border;
    c.lineWidth = 1;
    c.stroke();
    const third = inner / 3;
    c.beginPath();
    for (const k of [1, 2]) {
      c.moveTo(PPAD + third * k + 0.5, y);
      c.lineTo(PPAD + third * k + 0.5, y + H);
    }
    c.stroke();
    const parts: [number, string][] = [
      [who.counts.stacks, who.counts.stacks === 1 ? "Stack" : "Stacks"],
      [who.counts.followers, who.counts.followers === 1 ? "Follower" : "Followers"],
      [who.counts.following, "Following"],
    ];
    c.textAlign = "left";
    parts.forEach(([n, label], k) => {
      const num = fmtCount(n);
      c.font = `700 14px ${f.sans}`;
      const wn = c.measureText(`${num} `).width;
      c.font = `400 14px ${f.sans}`;
      const room = third - 8;
      const word = ellipsize(c, label, Math.max(0, room - wn));
      const w = wn + c.measureText(word).width;
      const x0 = PPAD + third * k + (third - w) / 2;
      c.fillStyle = p.text;
      c.font = `700 14px ${f.sans}`;
      c.fillText(num, x0, y + H / 2 + 0.5);
      c.fillStyle = p.muted;
      c.font = `400 14px ${f.sans}`;
      c.fillText(word, x0 + wn, y + H / 2 + 0.5);
    });
    c.textAlign = "center";
    y += 51;
  }

  // Follow and Connect: drawn, side by side.
  y += 10;
  const bw = (inner - 8) / 2;
  roundRect(c, PPAD, y, bw, 36, 18);
  c.fillStyle = p.pinkFill;
  c.fill();
  roundRect(c, PPAD + bw + 8, y, bw, 36, 18);
  c.fillStyle = p.soft;
  c.fill();
  c.font = `700 13px ${f.sans}`;
  c.fillStyle = p.onPink;
  c.fillText("Follow", PPAD + bw / 2, y + 18.5);
  c.fillStyle = p.text;
  c.fillText("Connect", PPAD + bw + 8 + bw / 2, y + 18.5);
  y += 36;

  // "STACKS", then the grid.
  y += 14;
  c.textAlign = "left";
  c.fillStyle = p.muted;
  c.font = `700 10px ${f.sans}`;
  c.letterSpacing = "0.8px";
  c.fillText("STACKS", PPAD, y + 6);
  c.letterSpacing = "0px";
  y += 13 + 8;

  // Up to 3 rows of 2; fewer when a long bio leaves no room above the tagline pill (with "+ N more" under them).
  const pillTop = PH - 22 - 34;
  const rowsFit = (withMore: boolean) => Math.floor((pillTop - 12 - (withMore ? 28 : 0) - y + GRID_GAP) / (TILE_H + GRID_GAP));
  const rows = Math.min(3, rowsFit(stacks.length > 6) >= 3 ? 3 : rowsFit(true));
  const shown = stacks.slice(0, Math.min(MAX_TILES, Math.max(1, rows) * 2));
  const more = stacks.length - shown.length;
  if (!shown.length) {
    c.textAlign = "center";
    c.fillStyle = p.text2;
    c.font = `500 14px ${f.sans}`;
    c.fillText("No Stacks yet", cx, y + 24);
  }
  const tw = (inner - GRID_GAP) / 2;
  shown.forEach((st, k) => {
    const tx = PPAD + (k % 2) * (tw + GRID_GAP);
    const ty = y + Math.floor(k / 2) * (TILE_H + GRID_GAP);
    c.save();
    roundRect(c, tx, ty, tw, TILE_H, 16);
    c.fillStyle = p.card;
    c.fill();
    c.clip();
    c.fillStyle = st.color;
    c.fillRect(tx, ty, tw, 4);
    c.restore();
    roundRect(c, tx + 0.5, ty + 0.5, tw - 1, TILE_H - 1, 16);
    c.strokeStyle = p.border;
    c.lineWidth = 1;
    c.stroke();
    // Emoji tile.
    roundRect(c, tx + 10, ty + 12, 28, 28, 8);
    c.fillStyle = st.color;
    c.fill();
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillStyle = p.onStack;
    fillThemeEmoji(c, st.emoji, tx + 24, ty + 26.5, 16, f.sans);
    if (st.pinned) {
      c.font = `700 9px ${f.sans}`;
      const label = "📌 Pinned";
      const w = c.measureText(label).width + 14;
      roundRect(c, tx + tw - 8 - w, ty + 12, w, 16, 8);
      c.fillStyle = p.soft;
      c.fill();
      c.fillStyle = p.text;
      c.fillText(label, tx + tw - 8 - w / 2, ty + 20.5);
    }
    c.textAlign = "left";
    c.fillStyle = p.text;
    c.font = `700 13px ${f.sans}`;
    c.fillText(ellipsize(c, st.title, tw - 20), tx + 10, ty + 54);
    c.fillStyle = p.muted;
    c.font = `400 10.5px ${f.sans}`;
    c.fillText(ellipsize(c, `${st.picks} ${st.picks === 1 ? "pick" : "picks"}${st.category ? ` · ${st.category}` : ""}`, tw - 20), tx + 10, ty + 72);
  });
  if (shown.length) y += Math.ceil(shown.length / 2) * (TILE_H + GRID_GAP) - GRID_GAP;
  if (more > 0) {
    c.textAlign = "center";
    c.fillStyle = p.text2;
    c.font = `700 12px ${f.sans}`;
    c.fillText(`+ ${more} more`, cx, y + 10 + 8);
  }

  // The tagline pill, 22 from the bottom.
  const lead = "See them all at ";
  const addr = `${site}/${who.handle}`;
  c.font = `700 12.5px ${f.sans}`;
  const w1 = c.measureText(lead).width;
  const w2 = c.measureText(addr).width;
  const pw = Math.min(inner, w1 + w2 + 40);
  const px = (PW - pw) / 2;
  const py = pillTop;
  roundRect(c, px, py, pw, 34, 17);
  c.fillStyle = p.solid;
  c.fill();
  c.textAlign = "left";
  c.fillStyle = p.onSolid;
  c.fillText(lead, px + 20, py + 17.5);
  c.fillStyle = pillPink(p);
  c.fillText(ellipsize(c, addr, pw - 40 - w1), px + 20 + w1, py + 17.5);

  // What it shows, for screen readers (the share screen's image label) and the tests.
  canvas.dataset.label = [
    who.name,
    `@${who.handle}`,
    ...(who.counts ? [`${who.counts.stacks} Stacks, ${who.counts.followers} Followers, ${who.counts.following} Following`] : []),
    ...(shown.length ? shown.map((st) => (st.pinned ? `${st.title} (pinned)` : st.title)) : ["No Stacks yet"]),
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
