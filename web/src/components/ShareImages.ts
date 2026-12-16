import { fillThemeEmoji } from "@/lib/canvasEmoji";
import { initials as initialsOf } from "@/lib/format";
/*
 * Share images (plan row 9, Dec 16; pack 06, 07, 37): the Stack's head and picks are laid out once off screen by the
 * browser (ShareCardMeasure in Share.tsx); this file reads their boxes and line boxes, works out which picks go on each
 * image, and paints the images on canvas, for the preview and for the 1080×1920 export alike, so the two never differ.
 *
 * Layout units are a 405×720 page, exported ×(1080/405).
 */

export const PAGE_W = 405;
export const PAGE_H = 720;
export const EXPORT_W = 1080;
export const EXPORT_H = 1920;

/** The tagline under the last image. The name and domain are placeholders until Stack's are final. */
export const TAGLINE = { lead: "Make your own Stack at", name: "stack", dot: ".", tld: "app" };

type Fonts = { sans: string; display: string };
type TextOp = { k: "t"; t: string; x: number; y: number; h: number; font: string; color: string };
type FillOp = { k: "f"; x: number; y: number; w: number; h: number; r: number; color: string };
type StrokeOp = { k: "s"; x: number; y: number; w: number; h: number; r: number; color: string; width: number };
/** A photo (the author's, 9c), filling a rounded box. */
type ImageOp = { k: "i"; x: number; y: number; w: number; h: number; r: number; img: HTMLImageElement };
type Op = TextOp | FillOp | StrokeOp | ImageOp;

export type ShareImageSet = {
  theme: { color: string; emoji: string };
  fonts: Fonts;
  /** The page's colours (white or black) and the creator for the head. */
  colours: PlainColours;
  /** Which picks go on each image (layoutPlain). */
  layout: PlainLayout;
  /** The Stack's title (the "continued" row). */
  title: string;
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
      const x = r.left - o.left,
        y = r.top - o.top;
      const rad = radiusOf(cs.borderTopLeftRadius, r.width, r.height);
      // The date line keeps its calendar icon (pack 06): an outline with a solid top band, in the line's colour.
      if (el instanceof SVGSVGElement && root.dataset.shareLook === "plain" && el.closest("[data-date-range]")) {
        const c = getComputedStyle(el.parentElement!).color;
        const s = Math.min(r.width, r.height) - 2,
          ix = x + (r.width - s) / 2,
          iy = y + (r.height - s) / 2;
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

// ---- The plain look's Stack images (plan row 9, Dec 16; pack 06, 07, 37) ------------------------------------------
// They follow the Stack page (stack-page pack § 9, 07-09): a strip in the Stack's colour, the emoji tile with a soft
// glow, the kicker, title, description and creator (page 1), or a small "continued" row (later pages); a rule under
// that, then the picks as plain rows (no box) with hairlines between them. Each page takes whole picks until the next
// would overflow; then, when the last page has two or more fewer picks than the one before, picks move onto it until
// they're even (6 -> 3 + 3). The space between picks then spreads to fill the page (at most 26 px above and below a
// pick); the last page of several keeps the plain 16 px gaps (Javonie, Dec 16). A Stack that fits on one page grows up
// to 25% to fill it. Page number bottom right on every page; the "Make your own Stack" pill, in the Stack's colour, on
// the last only, right under its last pick. Sizes in the 405 × 720 frame (pack pictures halved).
const P_STRIP = 8;
const P_TILE_X = 22;
const P_TILE_Y = 32;
const P_TILE = 54;
const P_HEAD_X = 22;
const P_HEAD_W = 361;
const P_HEAD_GAP = 12;
const P_BOX_X = 18;
const P_BOX_W = PAGE_W - P_BOX_X * 2;
/** The picks' rows: from the head's left edge, as wide as the head. */
const P_PICKS_X = P_HEAD_X;
export const P_PICKS_W = P_HEAD_W;
/** Dark ink on the Stack's colour (the pill), as on the pack's pictures. */
const ON_STACK = "#17131f";
const P_BOX_GAP = 15;
const P_BOX_TOP_NEXT = 77;
const P_BOX_BOTTOM = 650;
const P_GAP = 16;
/** A page holds as many picks as fit with this much above and below each (pack 07: five picks on one page). */
const P_GAP_MIN = 12;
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
    let top = Infinity,
      bottom = -Infinity;
    for (const op of m.ops) {
      const y = op.y,
        h = op.h;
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
  const height = (i: number) => extents[i].bottom - extents[i].top + P_GAP_MIN * 2;
  const used = (picks: number[]) => picks.reduce((n, i) => n + height(i), 0);
  let i = 0;
  while (i < extents.length || !pages.length) {
    const first = !pages.length;
    const boxTop = first ? P_TILE_Y + P_TILE + P_HEAD_GAP + headH + P_BOX_GAP : P_BOX_TOP_NEXT;
    const avail = P_BOX_BOTTOM - boxTop;
    const picks: number[] = [];
    while (i < extents.length) {
      if (picks.length && used(picks) + height(i) > avail) break;
      picks.push(i++);
    }
    pages.push({ picks, gap: P_GAP, boxTop, boxH: 0, first, last: false });
    if (!extents.length) break;
  }
  // Balance (§ 9): a last page two or more picks short of the one before takes picks from it until they're even, as
  // long as they fit there.
  if (pages.length > 1) {
    const prev = pages[pages.length - 2],
      last = pages[pages.length - 1];
    while (prev.picks.length - last.picks.length >= 2) {
      const moved = [prev.picks[prev.picks.length - 1], ...last.picks];
      if (used(moved) > P_BOX_BOTTOM - last.boxTop) break;
      prev.picks.pop();
      last.picks = moved;
    }
  }
  for (const pg of pages) pg.boxH = used(pg.picks);
  pages[pages.length - 1].last = true;
  for (const pg of pages) {
    const n = Math.max(1, pg.picks.length);
    const content = pg.boxH - n * P_GAP_MIN * 2;
    // The last page of several keeps the plain gaps (Javonie, Dec 16: no empty space around short picks there); a
    // full page goes down to 12 so its picks fit.
    const max = pg.last ? (pg.first ? P_GAP_MAX_LAST : P_GAP) : P_GAP_MAX;
    pg.gap = Math.max(P_GAP_MIN, Math.min(max, (P_BOX_BOTTOM - pg.boxTop - content) / (n * 2)));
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
    c.textAlign = "center";
    c.textBaseline = "middle";
    fillThemeEmoji(c, set.theme.emoji, x + size / 2, y + size / 2 + emoji * 0.06, emoji, sans);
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
    const tx = P_TILE_X + 30 + 10,
      tw = PAGE_W - tx - P_TILE_X;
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

  // A rule under the head (the page's width less 18 a side), then the picks as plain rows with a hairline between them.
  const bx = P_BOX_X;
  c.fillStyle = p.divider;
  c.fillRect(bx, Y(pg.boxTop) - 0.5, P_BOX_W, 1);
  let y = pg.boxTop;
  pg.picks.forEach((i, n) => {
    const e = L.picks.blocks[i];
    const top = y + pg.gap;
    c.save();
    c.beginPath();
    c.rect(bx, Y(y), P_BOX_W, (e.bottom - e.top + pg.gap * 2) * s);
    c.clip();
    c.translate(P_PICKS_X, Y(top));
    c.scale(s, s);
    c.translate(0, -e.top);
    paintOps(c, L.picks.ops, e.top - 1, e.bottom + 1);
    c.restore();
    y = top + (e.bottom - e.top) + pg.gap;
    if (n < pg.picks.length - 1) {
      c.fillStyle = p.divider;
      c.fillRect(P_PICKS_X, Y(y) - 0.5, P_PICKS_W, 1);
    }
  });
  c.restore();

  // Footer: the page number, bottom right; the tagline, centred, on the last page only (under its last pick).
  const fy = 683;
  c.textBaseline = "middle";
  c.font = `700 11px ${sans}`;
  c.fillStyle = p.muted;
  c.textAlign = "right";
  c.fillText(`${index + 1} / ${L.pages.length}`, PAGE_W - P_TILE_X, fy);
  c.textAlign = "left";
  if (pg.last) {
    // Filled in the Stack's colour, dark text, "stack.app" underlined (§ 9).
    const lead = `${TAGLINE.lead} `;
    const site = `${TAGLINE.name}${TAGLINE.dot}${TAGLINE.tld}`;
    c.font = `700 13px ${sans}`;
    const lw = c.measureText(lead).width,
      sw = c.measureText(site).width;
    const w = 17 + lw + 3 + sw + 17;
    const tx = (PAGE_W - w) / 2;
    // Right under the last pick (Javonie, Dec 16), 8 px below its gap; never lower than the footer line.
    const py = Math.min(fy, Y(pg.boxTop + pg.boxH) + 8 + 19);
    roundRect(c, tx, py - 19, w, 38, 19);
    c.fillStyle = set.theme.color;
    c.fill();
    c.fillStyle = ON_STACK;
    c.fillText(lead, tx + 17, py + 0.5);
    const sx = tx + 17 + lw + 3;
    c.fillText(site, sx, py + 0.5);
    c.fillRect(sx, py + 8, sw, 1.25);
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

/** Draws image `index` into a canvas of any size with the 9:16 shape. */
export function drawShareImage(canvas: HTMLCanvasElement, set: ShareImageSet, index: number) {
  drawPlainPage(canvas, set, set.colours, set.layout, index);
}

/** One image as a 1080×1920 PNG. */
export function shareImagePng(set: ShareImageSet, index: number): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = EXPORT_W;
  canvas.height = EXPORT_H;
  drawShareImage(canvas, set, index);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("toBlob failed"))), "image/png"));
}
