import { fillThemeEmoji } from "@/lib/canvasEmoji";
import { drawLogo, logoWidth } from "@/lib/tundraMark";
/*
 * The Stack share image (docs/packs/share-image/share-image-spec.md, Dec 17; replaces the stack-page pack § 9).
 *
 * The page-1 head (kicker, title, description, creator) and every pick are laid out once, off screen, by the browser
 * (ShareImageMeasure in ShareImageMeasure.tsx), at the image's content width. This file reads where each character and box
 * landed, places the picks on pages by the spec's page rules, and paints the pages on canvas, for the preview and the
 * 1080×1920 export alike, so the two never differ.
 *
 * Every size is in points on a 405×720 page, drawn ×(1080/405) for the export.
 */

export const PAGE_W = 405;
export const PAGE_H = 720;
export const EXPORT_W = 1080;
export const EXPORT_H = 1920;

/** The message on the last page. The domain is a placeholder until Stack's is final. */
export const TAGLINE = { lead: "Make your own Stack at", site: "tundra-app.com" };

// ---- The spec's measurements ------------------------------------------------------------------------------------
/** The strip in the Stack's colour, full width at the very top. */
const STRIP = 6;
/** Page padding, below the strip: 16 top, 20 left and right, 16 bottom. */
const PAD_X = 20;
const TOP = STRIP + 16;
const BOTTOM = PAGE_H - 16;
/** The content's width (the head and the picks are laid out at it). */
export const CONTENT_W = PAGE_W - PAD_X * 2;
/** The emoji tile, page 1 and later pages alike. */
const TILE = 30;
const TILE_R = 10;
const TILE_EMOJI = 16;
/** The divider under the head: 12 above it. */
const DIVIDER_GAP = 12;
/** Later pages' head (the tile, the title on one line and "continued" under it) ends here. */
const CONT_HEAD_BOTTOM = TOP + 31;
/** Under the divider: the first section label (the spec's 2 below the divider + 10), or the first pick of a Stack
 *  without sections (matched to the pack's pictures, 04). */
const FIRST_LABEL_GAP = 12;
const FIRST_PICK_GAP = 11;
/** Above each later section label (one line of space between sections). */
const SECTION_GAP = 22;
/** Above each pick, including right after its section label (the spec's 9; the pack's pictures measure 9.5). */
const PICK_GAP = 9.5;
/** The footer row: the message pill (last page) and the page number, at the right end of the same row. */
const FOOT_H = 34;
/** The pill sits this far under the last pick (the space under a pick, plus 26). */
const PILL_GAP = 9 + 26;
/** On a page that isn't the last, picks end at least this far above the page number's row. */
const FOOT_GAP = 12;
const PILL_PAD = 15;
/** On a page that isn't the last, the page number's middle (the pack's pictures, 02: a little above the footer row's). */
const PAGE_NUMBER_MID = BOTTOM - 22.5;
/** Later pages' tile sits 1 lower than page 1's (the pack's pictures, 03). */
const CONT_TILE_Y = TOP + 1;
/** The logo's word size (its icon is 1.25 ×), at the top right; the kicker and later pages' title stop this far short
 *  of it. ShareImageMeasure.module.css keeps the kicker clear of it (.kicker's padding-right). */
const LOGO = 13;
const LOGO_GAP = 12;
/** Dark ink on the Stack's colour (the message), both looks. */
const ON_STACK = "#17131f";

// ---- Types ------------------------------------------------------------------------------------------------------
type TextOp = { k: "t"; t: string; x: number; y: number; h: number; font: string; color: string };
type FillOp = { k: "f"; x: number; y: number; w: number; h: number; r: number; color: string };
type StrokeOp = { k: "s"; x: number; y: number; w: number; h: number; r: number; color: string; width: number };
/** A photo (the creator's), filling a rounded box. */
type ImageOp = { k: "i"; x: number; y: number; w: number; h: number; r: number; img: HTMLImageElement };
type Op = TextOp | FillOp | StrokeOp | ImageOp;

type Fonts = { sans: string };
/** A laid-out piece of the picks' column: its top and height there. */
type Piece = { top: number; h: number };
/** Pick `i`'s pieces: its section label (and the label's "(continued)" twin) when it starts a section, and the pick. */
type PickPieces = { label: Piece | null; cont: Piece | null; pick: Piece; section: number };

/** A pick's place on a page: where its label (if it has one there) and the pick itself start. */
export type PagePick = { i: number; label: "label" | "cont" | null; labelY: number; pickY: number; bottom: number };
export type SharePage = { picks: number[]; items: PagePick[]; first: boolean; last: boolean };
export type ShareLayout = {
  head: { ops: Op[]; h: number };
  picks: { ops: Op[]; pieces: PickPieces[] };
  pages: SharePage[];
};
export type ShareColours = { page: string; text: string; muted: string; divider: string };
export type ShareImageSet = {
  theme: { color: string; emoji: string };
  fonts: Fonts;
  colours: ShareColours;
  layout: ShareLayout;
  /** The Stack's title (later pages' head). */
  title: string;
};

// ---- Colours ----------------------------------------------------------------------------------------------------
/** The page's colours (white or black, as the person's look is), read off the measured head. */
export function shareColours(root: HTMLElement): ShareColours {
  const cs = getComputedStyle(root);
  const v = (n: string) => cs.getPropertyValue(n).trim();
  return { page: v("--si-page"), text: v("--si-text"), muted: v("--si-muted"), divider: v("--si-divider") };
}

/** sRGB hex -> OKLCH and back (https://bottosson.github.io/posts/oklab/), for the pick numbers' colour. */
const toLin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toGam = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
function hexRgb(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join("") : m[1];
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as [number, number, number];
}
function oklab([r, g, b]: [number, number, number]) {
  const [R, G, B] = [toLin(r), toLin(g), toLin(b)];
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
function fromOklab(L: number, a: number, b: number): [number, number, number] {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
}
/** The Stack's colour at OKLCH lightness 50% (white look's pick numbers), its chroma lowered until it's a real sRGB colour. */
export function darkenedStackColour(hex: string): string {
  const rgb = hexRgb(hex);
  if (!rgb) return hex;
  const [, a, b] = oklab(rgb);
  for (let k = 1; k >= 0; k -= 0.02) {
    const lin = fromOklab(0.5, a * k, b * k);
    if (lin.every((c) => c >= -0.0005 && c <= 1.0005)) {
      return "#" + lin.map((c) => Math.round(Math.min(1, Math.max(0, toGam(Math.min(1, Math.max(0, c))))) * 255).toString(16).padStart(2, "0")).join("");
    }
  }
  return hex;
}

// ---- Reading the off-screen layout --------------------------------------------------------------------------------
const radiusOf = (v: string, w: number, h: number) => {
  const n = parseFloat(v) || 0;
  return Math.min(v.endsWith("%") ? (Math.min(w, h) * n) / 100 : n, w / 2, h / 2);
};
const transparent = (c: string) => !c || c === "transparent" || /rgba\(.*,\s*0\)$/.test(c) || / \/ 0\)$/.test(c);

let measureCtx: CanvasRenderingContext2D | null = null;
const ctx2d = () => (measureCtx ??= document.createElement("canvas").getContext("2d")!);

/** A font's ascent and descent (as fractions of its size), cached. */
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

/** The nearest box (up to the root) that hides overflow, as its visible left and right edges, and whether it shows "…". */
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

/** Every visible character where the browser placed it, and every filled or bordered box, relative to `root`. Links
 *  (LinkedText's .inline-link and .word-link) get their underline just under the baseline, as canvas has no
 *  text-decoration. */
export function captureOps(root: HTMLElement): Op[] {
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
      if (el instanceof HTMLImageElement) {
        if (el.complete && el.naturalWidth) ops.push({ k: "i", x, y, w: r.width, h: r.height, r: radiusOf(getComputedStyle(el.parentElement!).borderTopLeftRadius, r.width, r.height), img: el });
        continue;
      }
      if (el.classList.contains("inline-link") || el.classList.contains("word-link")) {
        // Under the link's text and arrow, just below the baseline, 1 thick: one line under each line the link's
        // text sits on (a link wider than the column wraps), from the line's first character to its last.
        const m = metrics(ctx2d(), `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`);
        const rows = new Map<number, { l: number; r: number; base: number }>();
        const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        for (let t = tw.nextNode(); t; t = tw.nextNode()) {
          if (!t.textContent?.trim()) continue;
          range.selectNodeContents(t);
          for (const lr of range.getClientRects()) {
            if (!lr.width) continue;
            const base = lr.top - o.top + (lr.height * m.a) / (m.a + m.d || 1);
            const key = Math.round(base * 2);
            const row = rows.get(key);
            if (row) {
              row.l = Math.min(row.l, lr.left - o.left);
              row.r = Math.max(row.r, lr.right - o.left);
            } else rows.set(key, { l: lr.left - o.left, r: lr.right - o.left, base });
          }
        }
        for (const row of rows.values()) ops.push({ k: "f", x: row.l, y: row.base + 1.5, w: row.r - row.l, h: 1, r: 0, color: cs.color });
      }
      if (!transparent(cs.backgroundColor)) ops.push({ k: "f", x, y, w: r.width, h: r.height, r: rad, color: cs.backgroundColor });
      const bw = parseFloat(cs.borderTopWidth) || 0;
      if (bw && cs.borderTopStyle !== "none" && cs.borderTopStyle !== "hidden")
        ops.push({ k: "s", x: x + bw / 2, y: y + bw / 2, w: r.width - bw, h: r.height - bw, r: Math.max(0, rad - bw / 2), color: cs.borderTopColor, width: bw });
      continue;
    }
    const text = n.textContent ?? "";
    if (!text.trim()) continue;
    const cs = getComputedStyle(n.parentElement!);
    const font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    // A box that hides its overflow (the creator's name, the kicker): only what shows inside it is drawn, and where the
    // browser ends it with "…", so does the canvas.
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
      const c = ctx2d();
      c.font = font;
      const limit = clip.right - o.left - c.measureText("…").width;
      let w = 0;
      while (chars.length) {
        const last = chars[chars.length - 1];
        w = c.measureText(last.t).width;
        if (last.x + w <= limit + 0.5) break;
        chars.pop();
      }
      const last = chars[chars.length - 1];
      if (last) chars.push({ ...last, t: "…", x: last.x + w });
    }
    ops.push(...chars);
  }
  return ops;
}

/** The picks' pieces, by the data-piece marks ShareImageMeasure puts on them ("label-3", "cont-3", "pick-3"). */
function readPieces(root: HTMLElement, sections: number[]): PickPieces[] {
  const o = root.getBoundingClientRect().top;
  const at = (name: string): Piece | null => {
    const el = root.querySelector<HTMLElement>(`[data-piece="${name}"]`);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { top: r.top - o, h: r.height };
  };
  return sections.map((section, i) => ({ label: at(`label-${i}`), cont: at(`cont-${i}`), pick: at(`pick-${i}`)!, section }));
}

// ---- Page rules ---------------------------------------------------------------------------------------------------
/**
 * Places the picks (spec, Page rules): whole picks in order, each page filled while the next pick still fits above the
 * footer; a section label never alone at a page's bottom (it moves with its first pick); a section split across pages
 * repeats its label with "(continued)"; on the last page the message follows the last pick, and when it doesn't fit the
 * last pick moves to a page of its own. Nothing stretches to fill the space left.
 */
export function planPages(headH: number, pieces: PickPieces[]): SharePage[] {
  const pages: SharePage[] = [];
  const startOf = (first: boolean) => (first ? TOP + headH + DIVIDER_GAP : CONT_HEAD_BOTTOM + DIVIDER_GAP) + 1;
  /** Pick i placed after `prev` (null: first on its page, under the divider at `start`). */
  const place = (i: number, prev: PagePick | null, start: number): PagePick => {
    const p = pieces[i];
    // The section's label: its own where the section starts, its "(continued)" twin when the page starts mid-section.
    const kind: PagePick["label"] = p.label ? "label" : !prev && p.section >= 0 && pieces[p.section].cont ? "cont" : null;
    const lab = kind === "label" ? p.label! : kind === "cont" ? pieces[p.section].cont! : null;
    const base = prev ? prev.bottom : start;
    const labelY = lab ? base + (prev ? SECTION_GAP : FIRST_LABEL_GAP) : base;
    const pickY = lab ? labelY + lab.h + PICK_GAP : base + (prev ? PICK_GAP : FIRST_PICK_GAP);
    return { i, label: kind, labelY, pickY, bottom: pickY + p.pick.h };
  };
  const limit = BOTTOM - FOOT_H - FOOT_GAP;
  let page: SharePage = { picks: [], items: [], first: true, last: false };
  const newPage = () => {
    pages.push(page);
    page = { picks: [], items: [], first: false, last: false };
  };
  for (let i = 0; i < pieces.length; i++) {
    const prev = page.items[page.items.length - 1] ?? null;
    let it = place(i, prev, startOf(page.first));
    if (prev && it.bottom > limit) {
      newPage();
      it = place(i, null, startOf(false));
    }
    page.items.push(it);
    page.picks.push(i);
  }
  // The last page needs room for the message under its last pick; if it hasn't, that pick goes to a page of its own.
  const last = page.items[page.items.length - 1];
  if (last && page.items.length > 1 && last.bottom + PILL_GAP + FOOT_H > BOTTOM) {
    page.items.pop();
    page.picks.pop();
    newPage();
    page.items.push(place(last.i, null, startOf(false)));
    page.picks.push(last.i);
  }
  pages.push(page);
  pages[pages.length - 1].last = true;
  return pages;
}

/** Lays the images out from the two off-screen roots (ShareImageMeasure): the head and the picks. `sections`: for each
 *  pick, the index of the pick that starts its section (-1 when it has none). */
export function layoutShare(headRoot: HTMLElement, picksRoot: HTMLElement, sections: number[]): ShareLayout {
  // A link wider than the column (laid out as a box at most the column's width, it took more than one line) flows
  // with the words around it instead of standing on lines of its own (ShareImageMeasure.module.css, data-wrap).
  for (const a of picksRoot.querySelectorAll<HTMLElement>(".inline-link, .word-link")) {
    const line = parseFloat(getComputedStyle(a).lineHeight) || a.getBoundingClientRect().height;
    if (a.getBoundingClientRect().height > line * 1.5) a.dataset.wrap = "";
  }
  const head = { ops: captureOps(headRoot), h: headRoot.offsetHeight };
  const pieces = readPieces(picksRoot, sections);
  return { head, picks: { ops: captureOps(picksRoot), pieces }, pages: planPages(head.h, pieces) };
}

// ---- Painting -----------------------------------------------------------------------------------------------------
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

function paintOps(c: CanvasRenderingContext2D, ops: Op[], top: number, bottom: number) {
  c.textBaseline = "alphabetic";
  c.textAlign = "left";
  for (const op of ops) {
    if (op.y >= bottom || op.y + op.h <= top) continue;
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

/** One piece of the picks' column, painted at `y` on the page (clipped to it, so neighbours never bleed in). */
function paintPiece(c: CanvasRenderingContext2D, ops: Op[], piece: Piece, y: number) {
  c.save();
  c.beginPath();
  c.rect(0, y - 2, PAGE_W, piece.h + 4);
  c.clip();
  c.translate(PAD_X, y - piece.top);
  paintOps(c, ops, piece.top - 2, piece.top + piece.h + 2);
  c.restore();
}

function ellipsize(c: CanvasRenderingContext2D, text: string, max: number) {
  if (c.measureText(text).width <= max) return text;
  let t = text;
  while (t.length > 1 && c.measureText(t + "…").width > max) t = t.slice(0, -1);
  return t.trimEnd() + "…";
}

/** Draws image `index` into a canvas of any size with the 9:16 shape. */
export function drawShareImage(canvas: HTMLCanvasElement, set: ShareImageSet, index: number) {
  const L = set.layout;
  const pg = L.pages[index];
  const p = set.colours;
  const { sans } = set.fonts;
  const c = canvas.getContext("2d")!;
  const k = canvas.width / PAGE_W;
  c.setTransform(k, 0, 0, k, 0, 0);
  c.fillStyle = p.page;
  c.fillRect(0, 0, PAGE_W, PAGE_H + 1);
  c.fillStyle = set.theme.color;
  c.fillRect(0, 0, PAGE_W, STRIP);

  // The emoji tile (both heads).
  const tileY = pg.first ? TOP : CONT_TILE_Y;
  roundRect(c, PAD_X, tileY, TILE, TILE, TILE_R);
  c.fillStyle = set.theme.color;
  c.fill();
  c.textAlign = "center";
  c.textBaseline = "middle";
  fillThemeEmoji(c, set.theme.emoji, PAD_X + TILE / 2, tileY + TILE / 2 + TILE_EMOJI * 0.06, TILE_EMOJI, sans);
  c.textAlign = "left";
  c.textBaseline = "alphabetic";

  // The Tundra logo (brand pack, Dec 21), every page: right-aligned on the tile's row.
  const logoW = logoWidth(c, sans, LOGO);
  drawLogo(c, sans, PAGE_W - PAD_X - logoW, tileY + TILE / 2, LOGO, p.text);

  let divider: number;
  if (pg.first) {
    // The kicker, title, description and creator, as measured (the kicker's row leaves the tile's place empty).
    c.save();
    c.translate(PAD_X, TOP);
    paintOps(c, L.head.ops, -1, L.head.h + 1);
    c.restore();
    divider = TOP + L.head.h + DIVIDER_GAP;
  } else {
    // Later pages: the title on one line (13 / 700, "…" if too long) and "continued" under it (11 / 600, muted).
    const tx = PAD_X + TILE + 8;
    const tw = PAGE_W - PAD_X - logoW - LOGO_GAP - tx;
    c.textBaseline = "middle";
    c.font = `700 13px ${sans}`;
    c.fillStyle = p.text;
    c.fillText(ellipsize(c, set.title ?? "", tw), tx, TOP + 10);
    c.font = `600 11px ${sans}`;
    c.fillStyle = p.muted;
    c.fillText("continued", tx, TOP + 25.5);
    c.textBaseline = "alphabetic";
    divider = CONT_HEAD_BOTTOM + DIVIDER_GAP;
  }
  c.fillStyle = p.divider;
  c.fillRect(PAD_X, divider, CONTENT_W, 1);

  // The picks, each with its section label where it has one on this page. Kept above the footer row: the content
  // limits (an 80-character name, a 150-character note, 3 tags) keep any pick far shorter than a page, so this only
  // guards against a pick that somehow isn't.
  c.save();
  c.beginPath();
  c.rect(0, divider + 1, PAGE_W, BOTTOM - FOOT_H - FOOT_GAP / 2 - divider - 1);
  c.clip();
  for (const it of pg.items) {
    const pc = L.picks.pieces[it.i];
    const lab = it.label === "label" ? pc.label : it.label === "cont" ? L.picks.pieces[pc.section].cont : null;
    if (lab) paintPiece(c, L.picks.ops, lab, it.labelY);
    paintPiece(c, L.picks.ops, pc.pick, it.pickY);
  }
  c.restore();

  // Footer: the page number, at the right end of the footer row; on the last page that row is the message's, right
  // under the last pick (not pinned to the bottom).
  const lastBottom = pg.items.length ? pg.items[pg.items.length - 1].bottom : divider + 1;
  const rowTop = pg.last ? Math.min(BOTTOM - FOOT_H, lastBottom + PILL_GAP) : BOTTOM - FOOT_H;
  const mid = pg.last ? rowTop + FOOT_H / 2 : PAGE_NUMBER_MID;
  c.textBaseline = "middle";
  c.font = `700 10.5px ${sans}`;
  c.fillStyle = p.muted;
  c.textAlign = "right";
  c.fillText(`${index + 1} / ${L.pages.length}`, PAGE_W - PAD_X, mid);
  c.textAlign = "left";
  if (pg.last) {
    const lead = `${TAGLINE.lead} `;
    c.font = `700 12px ${sans}`;
    const lw = c.measureText(lead).width,
      sw = c.measureText(TAGLINE.site).width;
    const w = PILL_PAD + lw + sw + PILL_PAD;
    const x = (PAGE_W - w) / 2;
    roundRect(c, x, rowTop, w, FOOT_H, FOOT_H / 2);
    c.fillStyle = set.theme.color;
    c.fill();
    c.fillStyle = ON_STACK;
    c.textBaseline = "alphabetic";
    const m = metrics(c, c.font);
    // The text's line box centred in the pill; the baseline at its ascent.
    const base = mid - (m.a + m.d) / 2 + m.a;
    c.fillText(lead, x + PILL_PAD, base);
    c.fillText(TAGLINE.site, x + PILL_PAD + lw, base);
    c.fillRect(x + PILL_PAD + lw, base + 1.5, sw, 1);
  }
  c.textBaseline = "alphabetic";
}

/** The page's text font as canvas can name it (next/font gives it a generated family name). */
export function resolveFonts(): Fonts {
  return { sans: getComputedStyle(document.body).fontFamily };
}

/** One image as a 1080×1920 PNG. */
export function shareImagePng(set: ShareImageSet, index: number): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = EXPORT_W;
  canvas.height = EXPORT_H;
  drawShareImage(canvas, set, index);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("toBlob failed"))), "image/png"));
}
