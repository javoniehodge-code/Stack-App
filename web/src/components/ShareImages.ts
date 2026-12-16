import { BAR_GREY, BAR_PATHS } from "@/lib/barIcons";
import { initials as initialsOf } from "@/lib/format";
/*
 * Share images (Dec 6 handoff, project/party-mode/sharing-dec6): every image is the same card on the Stack's theme,
 * as if screenshotted while it scrolls. The long card is laid out once off screen by the browser (ShareCardMeasure in
 * Share.tsx, at the 329 px content width); this file reads its boxes and line boxes, works out where each image ends,
 * and paints the images on canvas, for the preview and for the 1080×1920 export alike, so the two never differ.
 *
 * Layout units are a 405×720 page, exported ×(1080/405).
 */

export const PAGE_W = 405;
export const PAGE_H = 720;
export const EXPORT_W = 1080;
export const EXPORT_H = 1920;

/** The tagline under the last image. The name and domain are placeholders until Stack's are final. */
export const TAGLINE = { lead: "Make your own Stack at", name: "stack", dot: ".", tld: "app" };

const INK = "oklch(22% 0.04 300)";
const CARD_BG = "oklch(99.5% 0.01 95)";
const MUTED = "oklch(41.5% 0.035 300)";
const HAIRLINE = "oklch(91.2% 0.025 95)";
const PINK = "oklch(55% 0.22 350)";

const CARD_X = 18;
const CARD_Y = 32;
const CARD_W = PAGE_W - CARD_X * 2;
const CARD_H = 612;
const CARD_R = 26;
const BORDER = 2;
const HEAD = 52;
const FOOT = 50;
const SIDE = 18;
/** Stack content an image can hold: image 1 and later ones (the card less its frame, band, footer and padding). */
const FIRST = CARD_H - 130;
const NEXT = CARD_H - 126;
/** Room the last image needs for the tagline. */
const TAGLINE_ROOM = 40;
/** A section title starting an image drops this much of its top padding (no gap under the band). */
const TITLE_SKIP = 18;

type Fonts = { sans: string; display: string };
type TextOp = { k: "t"; t: string; x: number; y: number; h: number; font: string; color: string };
type FillOp = { k: "f"; x: number; y: number; w: number; h: number; r: number; color: string };
type StrokeOp = { k: "s"; x: number; y: number; w: number; h: number; r: number; color: string; width: number };
/** A photo (the author's, 9c), filling a rounded box. */
type ImageOp = { k: "i"; x: number; y: number; w: number; h: number; r: number; img: HTMLImageElement };
type Op = TextOp | FillOp | StrokeOp | ImageOp;

export type SharePage = {
  /** Where this image's content starts and ends in the long card (px from its top). */
  start: number;
  end: number;
  first: boolean;
  last: boolean;
  /** The card's height: 612, or on the last image as tall as its content. */
  cardH: number;
};

export type ShareImageSet = {
  pages: SharePage[];
  ops: Op[];
  theme: { color: string; emoji: string };
  picks: number;
  ago: string;
  counts: { comments: string; likes: string; saves: string; reposts: string };
  fonts: Fonts;
  /** The plain look's images (plan PR 9, pack 06, 07): its colours and the author for each image's top row. Null:
   *  party's images, exactly as before. */
  plain?: PlainColours | null;
  /** The plain look's pages (plan row 9, pack 06, 07, 37), from layoutPlain; `pages` then has one entry per page. */
  plainLayout?: PlainLayout | null;
  /** The Stack's title (the plain images' "continued" row). */
  title?: string;
};

export type PlainColours = {
  page: string;
  card: string;
  border: string;
  divider: string;
  text: string;
  muted: string;
  soft: string;
  pink: string;
  /** Dark ink on the Stack's colour (the avatar's initials). */
  onStack: string;
  stack: string;
  author: { name: string; initials: string; img: HTMLImageElement | null };
};

/** The plain look's colours as the page has them (white or black), read off the measured card. */
/** The creator's photo for the plain images' avatar, loaded on its own (the card they're measured from has no author
 *  row in plain). Waited for before drawing; null (initials) when there's no photo or it fails to load. */
export async function loadAvatar(src: string | null): Promise<HTMLImageElement | null> {
  if (!src) return null;
  const im = new Image();
  im.crossOrigin = "anonymous";
  im.src = src;
  try {
    await im.decode();
    return im.naturalWidth ? im : null;
  } catch {
    return null;
  }
}

export function plainColours(root: HTMLElement, stack: { author: { name: string; handle: string } }, stackColor: string, avatar: HTMLImageElement | null): PlainColours {
  const cs = getComputedStyle(root);
  const v = (n: string) => cs.getPropertyValue(n).trim();
  const name = stack.author.name || stack.author.handle;
  return {
    page: v("--c-page"),
    card: v("--c-card"),
    border: v("--c-border"),
    divider: v("--c-divider"),
    text: v("--c-text"),
    muted: v("--c-muted"),
    soft: v("--c-soft"),
    pink: v("--c-pink"),
    onStack: v("--c-on-stack"),
    stack: stackColor,
    author: { name, initials: initialsOf(name), img: avatar },
  };
}

/** Where the long card may end an image: under any line of text or row of tags, or at the end of a pick, never right
 *  under a section title (its text is marked data-nocut). Blocks are the intro and each pick (with its section title). */
type Measure = { total: number; cands: number[]; blocks: { top: number; bottom: number; titled: boolean }[]; ops: Op[] };

const radiusOf = (v: string, w: number, h: number) => {
  const n = parseFloat(v) || 0;
  return Math.min(v.endsWith("%") ? (Math.min(w, h) * n) / 100 : n, w / 2, h / 2);
};
const transparent = (c: string) => !c || c === "transparent" || /rgba\(.*,\s*0\)$/.test(c) || / \/ 0\)$/.test(c);

let measureCtx: CanvasRenderingContext2D | null = null;

/** The nearest box (up to the card) that hides overflow, as its visible left and right edges, and whether it shows
 *  an ellipsis. */
function clipOf(el: HTMLElement, root: HTMLElement) {
  for (let e: HTMLElement | null = el; e && e !== root; e = e.parentElement) {
    const cs = getComputedStyle(e);
    if (cs.overflowX === "visible") continue;
    const r = e.getBoundingClientRect();
    return {
      left: r.left + (parseFloat(cs.borderLeftWidth) || 0) + (parseFloat(cs.paddingLeft) || 0),
      right: r.right - (parseFloat(cs.borderRightWidth) || 0) - (parseFloat(cs.paddingRight) || 0),
      ellipsis: cs.textOverflow === "ellipsis",
    };
  }
  return null;
}

/** Reads the off-screen card: its boxes, every visible character where the browser placed it, and the cut points. */
export function measureShareCard(root: HTMLElement): Measure {
  const o = root.getBoundingClientRect();
  const ops: Op[] = [];
  const range = document.createRange();
  const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  for (let n: Node | null = walker.currentNode; n; n = walker.nextNode()) {
    if (n.nodeType === Node.ELEMENT_NODE) {
      const el = n as HTMLElement;
      if (el === root) continue;
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      const x = r.left - o.left, y = r.top - o.top;
      const rad = radiusOf(cs.borderTopLeftRadius, r.width, r.height);
      // The plain look's date line keeps its calendar icon (pack 06): an outline with a solid top band, in the line's
      // colour. Party's images never drew the icon and still don't.
      if (el instanceof SVGSVGElement && root.dataset.shareLook === "plain" && el.closest("[data-date-range]")) {
        const c = getComputedStyle(el.parentElement!).color;
        const s = Math.min(r.width, r.height) - 2, ix = x + (r.width - s) / 2, iy = y + (r.height - s) / 2;
        ops.push({ k: "s", x: ix, y: iy, w: s, h: s, r: 2, color: c, width: 1.5 });
        ops.push({ k: "f", x: ix, y: iy, w: s, h: s * 0.3, r: 2, color: c });
        continue;
      }
      if (el instanceof HTMLImageElement) {
        // Drawn only once loaded (the sheet waits for it); the avatar's border goes back on top of it.
        if (el.complete && el.naturalWidth) ops.push({ k: "i", x, y, w: r.width, h: r.height, r: rad, img: el });
        const box = el.parentElement!;
        const pcs = getComputedStyle(box);
        const bw = parseFloat(pcs.borderTopWidth) || 0;
        if (bw && pcs.borderTopStyle !== "none") {
          const pr = box.getBoundingClientRect();
          const prad = radiusOf(pcs.borderTopLeftRadius, pr.width, pr.height);
          ops.push({ k: "s", x: pr.left - o.left + bw / 2, y: pr.top - o.top + bw / 2, w: pr.width - bw, h: pr.height - bw, r: Math.max(0, prad - bw / 2), color: pcs.borderTopColor, width: bw });
        }
        continue;
      }
      // A date's dotted line (10g): drawn as its dashes, 4px on and 4px off in its colour (a gradient isn't drawn).
      if (el.hasAttribute("data-dots")) {
        for (let dy = 0; dy < r.height; dy += 8) ops.push({ k: "f", x, y: y + dy, w: r.width, h: Math.min(4, r.height - dy), r: 0, color: cs.color });
        continue;
      }
      if (!transparent(cs.backgroundColor)) ops.push({ k: "f", x, y, w: r.width, h: r.height, r: rad, color: cs.backgroundColor });
      const bw = [cs.borderTopWidth, cs.borderRightWidth, cs.borderBottomWidth, cs.borderLeftWidth].map((v) => parseFloat(v) || 0);
      const bc = [cs.borderTopColor, cs.borderRightColor, cs.borderBottomColor, cs.borderLeftColor];
      const styled = [cs.borderTopStyle, cs.borderRightStyle, cs.borderBottomStyle, cs.borderLeftStyle].map((s) => s !== "none" && s !== "hidden");
      if (bw.every((w, i) => w > 0 && styled[i] && w === bw[0] && bc[i] === bc[0])) {
        ops.push({ k: "s", x: x + bw[0] / 2, y: y + bw[0] / 2, w: r.width - bw[0], h: r.height - bw[0], r: Math.max(0, rad - bw[0] / 2), color: bc[0], width: bw[0] });
      } else {
        if (bw[0] && styled[0]) ops.push({ k: "f", x, y, w: r.width, h: bw[0], r: 0, color: bc[0] });
        if (bw[2] && styled[2]) ops.push({ k: "f", x, y: y + r.height - bw[2], w: r.width, h: bw[2], r: 0, color: bc[2] });
        if (bw[3] && styled[3]) ops.push({ k: "f", x, y, w: bw[3], h: r.height, r: 0, color: bc[3] });
        if (bw[1] && styled[1]) ops.push({ k: "f", x: x + r.width - bw[1], y, w: bw[1], h: r.height, r: 0, color: bc[1] });
      }
      continue;
    }
    const text = n.textContent ?? "";
    if (!text.trim()) continue;
    const cs = getComputedStyle(n.parentElement!);
    const font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    // A box that hides its overflow (the author's name): only what shows inside it is drawn, and where the browser
    // ends it with "…", so does the canvas.
    const clip = clipOf(n.parentElement!, root);
    const chars: TextOp[] = [];
    let cut = false;
    for (const g of graphemes.segment(text)) {
      if (!g.segment.trim()) continue;
      range.setStart(n, g.index);
      range.setEnd(n, g.index + g.segment.length);
      const r = range.getClientRects()[0];
      if (!r || !r.width) continue;
      if (clip && (r.right > clip.right + 0.5 || r.left < clip.left - 0.5)) {
        cut = true;
        continue;
      }
      chars.push({ k: "t", t: g.segment, x: r.left - o.left, y: r.top - o.top, h: r.height, font, color: cs.color });
    }
    if (cut && clip?.ellipsis) {
      // Room for the "…": drop characters from the end until it fits inside the box, then put it after the last one.
      const ctx = (measureCtx ??= document.createElement("canvas").getContext("2d")!);
      ctx.font = font;
      const ew = ctx.measureText("…").width;
      const limit = clip.right - o.left - ew;
      let w = 0;
      while (chars.length) {
        const last = chars[chars.length - 1];
        ctx.font = font;
        w = ctx.measureText(last.t).width;
        if (last.x + w <= limit + 0.5 && last.t.trim()) break;
        chars.pop();
      }
      const last = chars[chars.length - 1];
      if (last) chars.push({ ...last, t: "…", x: last.x + w });
    }
    ops.push(...chars);
  }

  const cands = new Set<number>();
  const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = tw.nextNode(); n; n = tw.nextNode()) {
    const pe = n.parentElement;
    if (!n.textContent?.trim() || !pe || pe.closest("[data-nocut]") || pe.closest("[data-pill]")) continue;
    range.selectNodeContents(n);
    for (const r of range.getClientRects()) cands.add(Math.ceil(r.bottom - o.top + 4));
  }
  root.querySelectorAll("[data-pill]").forEach((el) => cands.add(Math.ceil(el.getBoundingClientRect().bottom - o.top + 6)));
  const blocks = Array.from(root.querySelectorAll<HTMLElement>(":scope > [data-sb]")).map((el) => ({
    top: el.offsetTop,
    bottom: el.offsetTop + el.offsetHeight,
    titled: el.hasAttribute("data-titled"),
  }));
  blocks.forEach((b) => cands.add(b.bottom));
  return { total: root.offsetHeight, cands: [...cands].sort((a, b) => a - b), blocks, ops };
}

/** Splits the long card into images (handoff § 3): fill each card, end at the lowest cut that fits, and leave the last
 *  image room for the tagline. */
export function paginate(m: Pick<Measure, "total" | "cands" | "blocks">): SharePage[] {
  const out: { start: number; end: number; first: boolean }[] = [];
  let start = 0;
  let first = true;
  for (let guard = 0; start < m.total - 1 && guard < 60; guard++) {
    const avail = first ? FIRST : NEXT;
    if (m.total - start <= avail - TAGLINE_ROOM) {
      out.push({ start, end: m.total, first });
      break;
    }
    let end = 0;
    for (const c of m.cands) if (c > start + 40 && c - start <= avail && c > end) end = c;
    if (!end) end = start + avail;
    out.push({ start, end, first });
    start = end;
    first = false;
    if (m.blocks.find((b) => Math.abs(b.top - start) < 2)?.titled) start += TITLE_SKIP;
  }
  if (!out.length) out.push({ start: 0, end: m.total, first: true });
  return out.map((p, i) => {
    const last = i === out.length - 1;
    const pad = p.first ? 18 : 14;
    return { ...p, last, cardH: last ? BORDER * 2 + HEAD + pad + (p.end - p.start) + 6 + FOOT : CARD_H };
  });
}

// ---- The plain look's Stack images (plan row 9, Dec 16; pack 06, 07, 37) ------------------------------------------
// They follow the expanded Stack page, not a card: a strip in the Stack's colour, the emoji tile with a soft glow, the
// kicker, title, description and creator (page 1), or a small "continued" row (later pages); then the picks in the
// page's rounded box, with hairlines between them. Each page takes whole picks until the next would overflow, then
// spreads the space between them so the box reaches the bottom (at most 26 px above and below a pick); the last page
// of several keeps the plain 16 px gaps, so its box ends under its last pick (Javonie, Dec 16). A Stack that fits on one page grows up to 25% to fill it. Page number bottom right on every page; the
// tagline on the last only. Sizes in the 405 × 720 frame (pack pictures halved).
const P_STRIP = 8;
const P_TILE_X = 22;
const P_TILE_Y = 32;
const P_TILE = 54;
const P_HEAD_X = 22;
const P_HEAD_W = 361;
const P_HEAD_GAP = 12;
const P_BOX_X = 18;
const P_BOX_W = PAGE_W - P_BOX_X * 2;
const P_BOX_PAD = 18;
export const P_PICKS_W = P_BOX_W - P_BOX_PAD * 2;
const P_BOX_GAP = 15;
const P_BOX_TOP_NEXT = 77;
const P_BOX_BOTTOM = 650;
const P_BOX_R = 18;
const P_GAP = 16;
const P_GAP_MAX = 26;
const P_GAP_MAX_LAST = 34;
const P_GROW = 1.25;

export type PlainPage = { picks: number[]; gap: number; boxTop: number; boxH: number; first: boolean; last: boolean };
export type PlainLayout = {
  /** One-page Stacks grow (1 to 1.25): everything under the strip is drawn this much larger, from the tile's top. */
  scale: number;
  head: { ops: Op[]; h: number };
  picks: { ops: Op[]; blocks: { top: number; bottom: number }[] };
  pages: PlainPage[];
};

/** Each pick's drawn extent (its top and bottom ink, section title included), from the measured long card. */
function pickExtents(m: Measure) {
  return m.blocks.map((b) => {
    let top = Infinity, bottom = -Infinity;
    for (const op of m.ops) {
      const y = op.y, h = op.h;
      if (y >= b.top - 0.5 && y < b.bottom - 0.5) {
        top = Math.min(top, y);
        bottom = Math.max(bottom, y + h);
      }
    }
    return top === Infinity ? { top: b.top, bottom: b.bottom } : { top, bottom };
  });
}

function planPages(headH: number, extents: { top: number; bottom: number }[]): PlainPage[] {
  const pages: PlainPage[] = [];
  let i = 0;
  while (i < extents.length || !pages.length) {
    const first = !pages.length;
    const boxTop = first ? P_TILE_Y + P_TILE + P_HEAD_GAP + headH + P_BOX_GAP : P_BOX_TOP_NEXT;
    const avail = P_BOX_BOTTOM - boxTop;
    const picks: number[] = [];
    let used = 0;
    while (i < extents.length) {
      const h = extents[i].bottom - extents[i].top + P_GAP * 2;
      if (picks.length && used + h > avail) break;
      picks.push(i++);
      used += h;
    }
    pages.push({ picks, gap: P_GAP, boxTop, boxH: used, first, last: false });
    if (!extents.length) break;
  }
  pages[pages.length - 1].last = true;
  for (const pg of pages) {
    const n = Math.max(1, pg.picks.length);
    const content = pg.boxH - n * P_GAP * 2;
    // The last page of several keeps the plain gaps (Javonie, Dec 16: no empty space around short picks there).
    const max = pg.last ? (pg.first ? P_GAP_MAX_LAST : P_GAP) : P_GAP_MAX;
    pg.gap = Math.max(P_GAP, Math.min(max, (P_BOX_BOTTOM - pg.boxTop - content) / (n * 2)));
    pg.boxH = content + n * pg.gap * 2;
  }
  return pages;
}

/**
 * Lays the plain images out from the two off-screen roots (Share.tsx): the head and the picks. A Stack that fits on one
 * page is measured again narrower, so at up to 1.25× it fills the page with the same box width.
 */
export function layoutPlain(headRoot: HTMLElement, picksRoot: HTMLElement): PlainLayout {
  const at = (scale: number) => {
    headRoot.style.width = `${P_HEAD_W / scale}px`;
    picksRoot.style.width = `${P_PICKS_W / scale}px`;
    const head = measureShareCard(headRoot);
    const picks = measureShareCard(picksRoot);
    const extents = pickExtents(picks);
    return { head, picks, extents, pages: planPages(head.total, extents) };
  };
  let r = at(1);
  let scale = 1;
  if (r.pages.length === 1) {
    // The page's natural height from the tile's top, at gap 16, and how much it can grow.
    const natural = (pg: PlainPage) => pg.boxTop + pg.boxH - pg.picks.length * (pg.gap - P_GAP) * 2 - P_TILE_Y;
    const room = P_BOX_BOTTOM - P_TILE_Y;
    let s = Math.min(P_GROW, room / natural(r.pages[0]));
    for (let guard = 0; s > 1.001 && guard < 40; guard++, s -= 0.01) {
      const t = at(s);
      if (t.pages.length === 1 && P_TILE_Y + natural(t.pages[0]) * s <= P_BOX_BOTTOM + 0.5) {
        r = t;
        scale = s;
        break;
      }
    }
    if (scale === 1) r = at(1);
    else {
      // Grown: the page is filled by the scale; the gaps stay as measured (not spread further).
      const pg = r.pages[0];
      const content = pg.boxH - pg.picks.length * pg.gap * 2;
      const fill = (P_TILE_Y + (P_BOX_BOTTOM - P_TILE_Y) / scale - pg.boxTop - content) / Math.max(1, pg.picks.length * 2);
      pg.gap = Math.max(P_GAP, Math.min(P_GAP_MAX_LAST, fill));
      pg.boxH = content + pg.picks.length * pg.gap * 2;
    }
  }
  headRoot.style.width = "";
  picksRoot.style.width = "";
  return { scale, head: { ops: r.head.ops, h: r.head.total }, picks: { ops: r.picks.ops, blocks: r.extents }, pages: r.pages };
}

/** The plain image `index` (see layoutPlain). */
function drawPlainPage(canvas: HTMLCanvasElement, set: ShareImageSet, p: PlainColours, L: PlainLayout, index: number) {
  const pg = L.pages[index];
  const { sans } = set.fonts;
  const c = canvas.getContext("2d")!;
  const k = canvas.width / PAGE_W;
  c.setTransform(k, 0, 0, k, 0, 0);
  c.fillStyle = p.page;
  c.fillRect(0, 0, PAGE_W, PAGE_H + 1);
  c.fillStyle = set.theme.color;
  c.fillRect(0, 0, PAGE_W, P_STRIP);

  // Everything under the strip, grown from the tile's top on a one-page Stack (x stays: the box keeps its width).
  const s = L.scale;
  c.save();
  const Y = (y: number) => P_TILE_Y + (y - P_TILE_Y) * s;

  const tile = (x: number, y: number, size: number, r: number, emoji: number, glow: boolean) => {
    c.save();
    if (glow) {
      c.shadowColor = set.theme.color;
      c.shadowBlur = 22 * s;
      c.shadowOffsetY = 8 * s;
    }
    roundRect(c, x, y, size, size, r);
    c.fillStyle = set.theme.color;
    c.fill();
    c.restore();
    c.font = `${emoji}px ${sans}`;
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText(set.theme.emoji, x + size / 2, y + size / 2 + emoji * 0.06);
    c.textAlign = "left";
    c.textBaseline = "alphabetic";
  };

  if (pg.first) {
    tile(P_TILE_X, P_TILE_Y, P_TILE * s, 16 * s, 28 * s, true);
    c.save();
    c.translate(P_HEAD_X, Y(P_TILE_Y + P_TILE + P_HEAD_GAP));
    c.scale(s, s);
    paintOps(c, L.head.ops, -1, L.head.h + 1);
    c.restore();
  } else {
    // "continued": the small tile, the title on one line, and the word under it.
    tile(P_TILE_X, P_TILE_Y, 30, 9, 16, false);
    const tx = P_TILE_X + 30 + 10, tw = PAGE_W - tx - P_TILE_X;
    c.font = `700 13px ${sans}`;
    c.fillStyle = p.text;
    c.textBaseline = "middle";
    let title = set.title ?? "";
    if (c.measureText(title).width > tw) {
      while (title.length > 1 && c.measureText(title + "…").width > tw) title = title.slice(0, -1);
      title = title.trimEnd() + "…";
    }
    c.fillText(title, tx, P_TILE_Y + 9);
    c.font = `600 10.5px ${sans}`;
    c.fillStyle = p.muted;
    c.fillText("continued", tx, P_TILE_Y + 23);
    c.textBaseline = "alphabetic";
  }

  // The box: card fill and thin outline; picks with a hairline between them.
  const bx = P_BOX_X, by = Y(pg.boxTop), bh = pg.boxH * s;
  roundRect(c, bx, by, P_BOX_W, bh, P_BOX_R);
  c.fillStyle = p.card;
  c.fill();
  let y = pg.boxTop;
  pg.picks.forEach((i, n) => {
    const e = L.picks.blocks[i];
    const top = y + pg.gap;
    c.save();
    c.beginPath();
    c.rect(bx, Y(y), P_BOX_W, (e.bottom - e.top + pg.gap * 2) * s);
    c.clip();
    c.translate(bx + P_BOX_PAD, Y(top));
    c.scale(s, s);
    c.translate(0, -e.top);
    paintOps(c, L.picks.ops, e.top - 1, e.bottom + 1);
    c.restore();
    y = top + (e.bottom - e.top) + pg.gap;
    if (n < pg.picks.length - 1) {
      c.fillStyle = p.divider;
      c.fillRect(bx + P_BOX_PAD, Y(y) - 0.5, P_BOX_W - P_BOX_PAD * 2, 1);
    }
  });
  roundRect(c, bx + 0.5, by + 0.5, P_BOX_W - 1, bh - 1, P_BOX_R - 0.5);
  c.strokeStyle = p.border;
  c.lineWidth = 1;
  c.stroke();
  c.restore();

  // Footer: the page number, bottom right; the tagline, centred, on the last page only.
  const fy = 683;
  c.textBaseline = "middle";
  c.font = `700 11px ${sans}`;
  c.fillStyle = p.muted;
  c.textAlign = "right";
  c.fillText(`${index + 1} / ${L.pages.length}`, PAGE_W - P_TILE_X, fy);
  c.textAlign = "left";
  if (pg.last) {
    const lead = `${TAGLINE.lead} `;
    const site = `${TAGLINE.name}${TAGLINE.dot}${TAGLINE.tld}`;
    c.font = `800 13px ${sans}`;
    const lw = c.measureText(lead).width, sw = c.measureText(site).width;
    const w = 16 + lw + sw + 16;
    const tx = (PAGE_W - w) / 2;
    roundRect(c, tx, fy - 19, w, 38, 19);
    c.fillStyle = p.text;
    c.fill();
    c.fillStyle = p.page;
    c.fillText(lead, tx + 16, fy + 0.5);
    c.fillStyle = p.pink;
    c.fillText(site, tx + 16 + lw, fy + 0.5);
  }
  c.textBaseline = "alphabetic";
}

/** The page fonts as canvas can name them (next/font gives them generated family names). */
export function resolveFonts(): Fonts {
  const probe = document.createElement("span");
  document.body.appendChild(probe);
  probe.style.fontFamily = "var(--display)";
  const display = getComputedStyle(probe).fontFamily;
  probe.remove();
  return { sans: getComputedStyle(document.body).fontFamily, display };
}

function roundRect(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  c.beginPath();
  if (r <= 0) {
    c.rect(x, y, w, h);
    return;
  }
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

/** The emoji wallpaper: the emoji repeated in rows, as the CSS wallpaper lays it out (inset −10, wrapping). */
function wallpaper(c: CanvasRenderingContext2D, emoji: string, x: number, y: number, w: number, h: number, size: number, lineH: number, spacing: number, opacity: number) {
  c.save();
  c.beginPath();
  c.rect(x, y, w, h);
  c.clip();
  c.globalAlpha = opacity;
  c.font = `${size}px sans-serif`;
  c.textBaseline = "middle";
  const ew = c.measureText(emoji).width + spacing;
  const cols = Math.max(1, Math.floor((w + 20) / ew));
  for (let row = 0; -10 + row * lineH < h; row++) for (let col = 0; col < cols; col++) c.fillText(emoji, x - 10 + col * ew, y - 10 + row * lineH + lineH / 2);
  c.restore();
}

const ascents = new Map<string, { a: number; d: number }>();
function metrics(c: CanvasRenderingContext2D, font: string) {
  let m = ascents.get(font);
  if (!m) {
    c.font = font;
    const t = c.measureText("Hg");
    m = { a: t.fontBoundingBoxAscent || t.actualBoundingBoxAscent, d: t.fontBoundingBoxDescent || t.actualBoundingBoxDescent };
    ascents.set(font, m);
  }
  return m;
}

function paintOps(c: CanvasRenderingContext2D, ops: Op[], top: number, bottom: number) {
  c.textBaseline = "alphabetic";
  c.textAlign = "left";
  for (const op of ops) {
    if (op.y > bottom || op.y + op.h < top) continue;
    if (op.k === "f") {
      roundRect(c, op.x, op.y, op.w, op.h, op.r);
      c.fillStyle = op.color;
      c.fill();
    } else if (op.k === "i") {
      c.save();
      roundRect(c, op.x, op.y, op.w, op.h, op.r);
      c.clip();
      const im = op.img;
      const sc = Math.max(op.w / im.naturalWidth, op.h / im.naturalHeight);
      c.drawImage(im, op.x + (op.w - im.naturalWidth * sc) / 2, op.y + (op.h - im.naturalHeight * sc) / 2, im.naturalWidth * sc, im.naturalHeight * sc);
      c.restore();
    } else if (op.k === "s") {
      roundRect(c, op.x, op.y, op.w, op.h, op.r);
      c.strokeStyle = op.color;
      c.lineWidth = op.width;
      c.stroke();
    } else {
      const m = metrics(c, op.font);
      c.font = op.font;
      c.fillStyle = op.color;
      // The character's box is the font's content area (ascent + descent); the baseline sits at its ascent.
      c.fillText(op.t, op.x, op.y + (m.a * op.h) / (m.a + m.d || 1));
    }
  }
}

function pill(c: CanvasRenderingContext2D, text: string, font: string, x: number, midY: number, h: number, padX: number, bg: string, border = 0, color = INK, alignRight = false) {
  c.font = font;
  const w = c.measureText(text).width + padX * 2 + border * 2;
  const left = alignRight ? x - w : x;
  roundRect(c, left + border / 2, midY - h / 2 + border / 2, w - border, h - border, h / 2);
  c.fillStyle = bg;
  c.fill();
  if (border) {
    c.strokeStyle = INK;
    c.lineWidth = border;
    c.stroke();
  }
  c.fillStyle = color;
  c.textBaseline = "middle";
  c.fillText(text, left + border + padX, midY + 0.5);
  c.textBaseline = "alphabetic";
  return w;
}

/** Draws image `index` into a canvas of any size with the 9:16 shape. */
export function drawShareImage(canvas: HTMLCanvasElement, set: ShareImageSet, index: number) {
  if (set.plain && set.plainLayout) return drawPlainPage(canvas, set, set.plain, set.plainLayout, index);
  const page = set.pages[index];
  const { sans, display } = set.fonts;
  const c = canvas.getContext("2d")!;
  const k = canvas.width / PAGE_W;
  c.setTransform(k, 0, 0, k, 0, 0);
  c.fillStyle = set.theme.color;
  c.fillRect(0, 0, PAGE_W, PAGE_H + 1);
  wallpaper(c, set.theme.emoji, 0, 0, PAGE_W, PAGE_H, 26, 44, 20, 0.2);

  // The card: offset shadow, fill, then everything inside clipped to it.
  const x0 = CARD_X, y0 = CARD_Y, h0 = page.cardH;
  roundRect(c, x0 + 5, y0 + 5, CARD_W, h0, CARD_R);
  c.fillStyle = INK;
  c.fill();
  roundRect(c, x0, y0, CARD_W, h0, CARD_R);
  c.fillStyle = CARD_BG;
  c.fill();
  c.save();
  roundRect(c, x0 + BORDER, y0 + BORDER, CARD_W - BORDER * 2, h0 - BORDER * 2, CARD_R - BORDER);
  c.clip();
  const ix = x0 + BORDER, iw = CARD_W - BORDER * 2;

  // Header band: theme colour, faint wallpaper, the picks pill and the time since publishing; a 2 px ink rule.
  const bandY = y0 + BORDER;
  c.fillStyle = set.theme.color;
  c.fillRect(ix, bandY, iw, HEAD - 2);
  wallpaper(c, set.theme.emoji, ix, bandY, iw, HEAD - 2, 22, 38, 18, 0.18);
  c.fillStyle = INK;
  c.fillRect(ix, bandY + HEAD - 2, iw, 2);
  const bandMid = bandY + (HEAD - 2) / 2;
  pill(c, `${set.theme.emoji} ${set.picks} ${set.picks === 1 ? "pick" : "picks"}`, `800 12px ${sans}`, ix + SIDE, bandMid, 28, 11, "oklch(100% 0 0 / 0.88)", 2);
  if (set.ago) pill(c, set.ago, `700 12px ${sans}`, ix + iw - SIDE, bandMid, 21, 8, "oklch(100% 0 0 / 0.7)", 0, "oklch(30% 0.04 300)", true);

  // Content: the long card from this image's start, clipped to its slice.
  const pad = page.first ? 18 : 14;
  const top = bandY + HEAD + pad;
  const slice = page.end - page.start;
  c.save();
  c.beginPath();
  c.rect(ix, top, iw, slice);
  c.clip();
  c.translate(ix + SIDE, top - page.start);
  paintOps(c, set.ops, page.start, page.end);
  c.restore();

  // Footer: a hairline, then the counts on the last image (blank on the rest).
  const footY = y0 + h0 - BORDER - FOOT;
  c.fillStyle = HAIRLINE;
  c.fillRect(ix, footY, iw, 1);
  if (page.last) {
    // The bar's drawn icons (10i), laid out like the card's bottom row: grouped on the left (12px in, 4px either side of
    // each, 6px between), 16px icons (repost 15), each count 4px after its icon in 13px semibold grey, none at 0.
    const items: { kind: "comment" | "like" | "save" | "repost"; n: string }[] = [
      { kind: "comment", n: set.counts.comments },
      { kind: "like", n: set.counts.likes },
      { kind: "save", n: set.counts.saves },
      { kind: "repost", n: set.counts.reposts },
    ];
    const mid = footY + 1 + (FOOT - 1) / 2;
    c.textBaseline = "middle";
    c.font = `600 13px ${sans}`;
    let x = ix + 12;
    items.forEach((it) => {
      const icon = it.kind === "repost" ? 15 : 16;
      x += 4;
      c.save();
      c.translate(x, mid - icon / 2);
      c.scale(icon / 24, icon / 24);
      c.lineWidth = 2;
      c.lineJoin = "round";
      c.lineCap = "round";
      c.strokeStyle = BAR_GREY;
      if (it.kind === "repost") {
        BAR_PATHS.repost.forEach((d) => c.stroke(new Path2D(d)));
      } else {
        const path = new Path2D(it.kind === "comment" ? BAR_PATHS.comment : it.kind === "like" ? BAR_PATHS.like : BAR_PATHS.save);
        c.fillStyle = "#fff";
        c.fill(path);
        c.stroke(path);
        if (it.kind === "comment") {
          c.fillStyle = BAR_GREY;
          BAR_PATHS.commentDots.forEach((cx) => {
            c.beginPath();
            c.arc(cx, 10, 1.2, 0, Math.PI * 2);
            c.fill();
          });
        }
      }
      c.restore();
      x += icon;
      if (it.n !== "0") {
        c.fillStyle = MUTED;
        c.fillText(it.n, x + 4, mid + 0.5);
        x += 4 + c.measureText(it.n).width;
      }
      x += 4 + 6;
    });
    c.textBaseline = "alphabetic";
  }
  c.restore();

  // The card's border, on top of its content.
  roundRect(c, x0 + BORDER / 2, y0 + BORDER / 2, CARD_W - BORDER, h0 - BORDER, CARD_R - BORDER / 2);
  c.strokeStyle = INK;
  c.lineWidth = BORDER;
  c.stroke();

  // The tagline, 22 px under the last card.
  if (page.last) {
    const ty = y0 + h0 + 22;
    const lead = `${TAGLINE.lead} `;
    c.font = `700 15px ${sans}`;
    const lw = c.measureText(lead).width;
    c.font = `900 17px ${display}`;
    const nw = c.measureText(TAGLINE.name).width, dw = c.measureText(TAGLINE.dot).width, tw2 = c.measureText(TAGLINE.tld).width;
    const w = 2 + 18 + lw + nw + dw + tw2 + 18 + 2;
    const tx = (PAGE_W - w) / 2;
    roundRect(c, tx + 3, ty + 3, w, 42, 21);
    c.fillStyle = INK;
    c.fill();
    roundRect(c, tx + 1, ty + 1, w - 2, 40, 20);
    c.fillStyle = CARD_BG;
    c.fill();
    c.strokeStyle = INK;
    c.lineWidth = 2;
    c.stroke();
    c.textBaseline = "middle";
    let x = tx + 2 + 18;
    c.font = `700 15px ${sans}`;
    c.fillStyle = INK;
    c.fillText(lead, x, ty + 21.5);
    x += lw;
    c.font = `900 17px ${display}`;
    c.fillText(TAGLINE.name, x, ty + 21);
    x += nw;
    c.fillStyle = PINK;
    c.fillText(TAGLINE.dot, x, ty + 21);
    x += dw;
    c.fillStyle = INK;
    c.fillText(TAGLINE.tld, x, ty + 21);
    c.textBaseline = "alphabetic";
  }
}

/** One image as a 1080×1920 PNG. */
export function shareImagePng(set: ShareImageSet, index: number): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = EXPORT_W;
  canvas.height = EXPORT_H;
  drawShareImage(canvas, set, index);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("toBlob failed"))), "image/png"));
}
