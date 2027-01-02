// Smart paste (Javonie, Jan 2 2027, claude-code-smart-paste-pack): a list pasted into the editor becomes items and
// sections, with the names of its links kept. This file only reads what was copied; CreateScreen puts the result in.
//
// What was copied is read from its formatted version (text/html) when there is one, and from plain text otherwise.
// The formatted version is never shown or put in the page: it's parsed into an inert document (DOMParser runs no
// scripts and loads nothing), and only its words and its http(s) link addresses are taken out. Fonts, colours,
// sizes, images, styles and tables' layout are dropped; a table keeps its words, one row per item.

import { countedLength, dbLength, isTypedLink, typedLinks, urlEnd, MAX_LINK_WORDS } from "./linkEdits";
import { MAX_HEADING, MAX_LABEL, MAX_TITLE } from "./format";

/** A link on words in a pasted item: in its heading (`text`) or its subheading (`note`). */
export type PastedLink = { in: "text" | "note"; at: number; words: string; url: string };
export type PastedItem = { kind: "item"; text: string; sub: string; links: PastedLink[] };
export type PastedBlock = { kind: "section"; label: string } | PastedItem;
/** A pasted list: its title (only when its first line is clearly one), then its sections and items in order. */
export type PastedList = { title: string | null; blocks: PastedBlock[] };

/** Words in a line, linked (`href`, http or https only) or not, and whether they're bold. */
type Run = { text: string; href?: string; bold: boolean };
/**
 * One line of what was copied: its words, whether it's a heading (`level` 1–6; a plain-text "# " counts, and
 * `size` is a font size the copy gave it), whether it's a list line, and how far it's indented (0: not).
 */
type SrcLine = { runs: Run[]; level: number; size: number; listed: boolean; indent: number; cells?: Run[][] };

// Bigger than any real list, so a huge copy (a whole web page) can't freeze the editor while it's read.
const MAX_HTML = 1_000_000;
const MAX_LINES = 2000;

const SKIP = new Set(["SCRIPT", "STYLE", "TEMPLATE", "NOSCRIPT", "HEAD", "TITLE", "META", "LINK", "IMG", "PICTURE", "VIDEO", "AUDIO", "SOURCE", "SVG", "CANVAS", "IFRAME", "OBJECT", "EMBED", "INPUT", "SELECT", "TEXTAREA", "BUTTON", "OPTION", "MAP", "AREA", "MATH", "FORM"]);
const BLOCK = new Set(["P", "DIV", "LI", "H1", "H2", "H3", "H4", "H5", "H6", "BLOCKQUOTE", "PRE", "DT", "DD", "SECTION", "ARTICLE", "HEADER", "FOOTER", "ASIDE", "NAV", "MAIN", "FIGURE", "FIGCAPTION", "ADDRESS", "DETAILS", "SUMMARY", "CAPTION", "CENTER", "HR", "UL", "OL", "DL", "TABLE", "TBODY", "THEAD", "TFOOT"]);

/** A list line's bullet, number or checkbox at its start (plain text, or typed into a formatted line). */
const MARKER = /^\s*(?:(?:[-*+•◦▪▫‣⁃∙·–—○●■□➢➤►▶→✓✔✗✘]|\d{1,3}[.)]|[a-zA-Z][.)](?=\s)|\(\d{1,3}\)|\[[ xX✓]?\]|[☐☑☒✅⬜◻◽])\s*)+/u;
const CHECK_ONLY = /^\s*(?:\[[ xX✓]?\]|[☐☑☒✅⬜◻◽])\s*/u;

/** Words with the spaces evened out: one space between words, no invisible characters. */
const tidy = (t: string) => t.replace(/[\u200b-\u200d\u2060\ufeff]/g, "").replace(/[\s\u00a0]+/g, " ");

/** An http(s) address from a link, or undefined (mailto:, javascript:, relative addresses…). */
function safeHref(raw: string | null): string | undefined {
  if (!raw) return undefined;
  const v = raw.trim();
  if (!/^https?:\/\//i.test(v) || v.length > 2048) return undefined;
  try {
    const u = new URL(v);
    if (u.protocol !== "http:" && u.protocol !== "https:") return undefined;
    // Google's redirect wrapper (copied from search results or some Docs links): the real address.
    if (/(^|\.)google\.[a-z.]+$/i.test(u.hostname) && u.pathname === "/url") {
      const q = u.searchParams.get("q") || u.searchParams.get("url");
      if (q && /^https?:\/\//i.test(q)) return safeHref(q);
    }
    return u.href === v || u.href === v + "/" ? v : u.href;
  } catch {
    return undefined;
  }
}

/** Whether linked words are just the address itself (an address pasted as a link): shown the usual short way. */
function wordsAreAddress(words: string, href: string) {
  const w = words.trim().replace(/\/$/, "").toLowerCase();
  const h = href.replace(/\/$/, "").toLowerCase();
  return w === h || `https://${w}` === h || `http://${w}` === h || w.replace(/^www\./, "") === h.replace(/^https?:\/\/(www\.)?/, "");
}

const px = (v: string) => {
  const m = /^([\d.]+)(px|pt|em|rem)?$/.exec(v.trim());
  if (!m) return 0;
  const n = parseFloat(m[1]);
  return m[2] === "pt" ? n * (4 / 3) : m[2] === "em" || m[2] === "rem" ? n * 16 : n;
};

// ── Reading the formatted version ──

function fromHtml(html: string): SrcLine[] {
  const doc = new DOMParser().parseFromString(html.slice(0, MAX_HTML), "text/html");
  const lines: SrcLine[] = [];
  let cur: SrcLine | null = null;
  /** The list we're inside (for indentation) and the heading level / size of the block we're in. */
  type Ctx = { bold: boolean; href?: string; level: number; size: number; depth: number; listed: boolean; indent: number };

  const start = (c: Ctx) => {
    cur = { runs: [], level: c.level, size: c.size, listed: c.listed, indent: c.indent };
  };
  const end = () => {
    if (cur && cur.runs.some((r) => r.text.trim())) lines.push(cur);
    cur = null;
  };
  const addText = (text: string, c: Ctx) => {
    if (!text) return;
    if (!cur) start(c);
    const line = cur!;
    const last = line.runs.at(-1);
    if (last && last.href === c.href && last.bold === c.bold) last.text += text;
    else line.runs.push({ text, href: c.href, bold: c.bold });
  };

  const walk = (node: Node, c: Ctx) => {
    if (lines.length > MAX_LINES) return;
    if (node.nodeType === Node.TEXT_NODE) return addText(node.textContent ?? "", c);
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as HTMLElement;
    const tag = el.tagName.toUpperCase();
    if (SKIP.has(tag)) return;
    const style = (el.getAttribute("style") ?? "").toLowerCase();
    // Hidden words (and Word's own bullet characters) aren't part of what people see.
    if (/display\s*:\s*none|visibility\s*:\s*hidden|mso-list\s*:\s*ignore/.test(style) || el.hasAttribute("hidden") || el.getAttribute("aria-hidden") === "true") return;
    if (tag === "BR") {
      end();
      return;
    }
    const n: Ctx = { ...c };
    // Bold: <b>/<strong>, or a font weight of 600 or more. Google Docs wraps everything in
    // <b style="font-weight:normal">, so a weight in the style wins over the tag.
    const w = /font-weight\s*:\s*([a-z0-9]+)/.exec(style)?.[1];
    if (w) n.bold = w === "bold" || w === "bolder" || (/^\d+$/.test(w) && +w >= 600);
    else if (tag === "B" || tag === "STRONG") n.bold = true;
    const fs = /font-size\s*:\s*([\d.]+(?:px|pt|em|rem)?)/.exec(style)?.[1];
    if (fs) n.size = px(fs);
    if (tag === "A") n.href = safeHref(el.getAttribute("href")) ?? undefined;
    const h = /^H([1-6])$/.exec(tag);
    if (h) n.level = +h[1];
    // Google Docs marks a heading paragraph with role="heading" aria-level.
    if (el.getAttribute("role") === "heading") n.level = +(el.getAttribute("aria-level") ?? 2) || 2;
    if (tag === "UL" || tag === "OL") n.depth = c.depth + 1;
    if (tag === "LI") {
      n.listed = true;
      // Nested lists, Google Docs' aria-level, or Word's "level2" make an indented line.
      const lvl = Number(el.getAttribute("aria-level")) || 0;
      n.indent = Math.max(c.depth - 1, lvl ? lvl - 1 : 0);
    }
    const mso = /mso-list\s*:[^;]*level(\d)/.exec(style);
    if (mso) {
      n.listed = true;
      n.indent = +mso[1] - 1;
    }
    if (tag === "TR") {
      // A table row is one line: its first cell the item, the rest its note.
      end();
      const cells: Run[][] = [];
      for (const cell of Array.from(el.children)) {
        if (!/^T[DH]$/.test(cell.tagName.toUpperCase())) continue;
        start(n);
        walk(cell, { ...n, listed: false });
        const runs: Run[] = (cur as SrcLine | null)?.runs ?? [];
        cur = null;
        // A cell's own lines (from <br> or paragraphs) were ended into `lines`; take them back into the cell.
        cells.push(runs);
      }
      const row = cells.filter((r) => r.some((x) => x.text.trim()));
      if (row.length) lines.push({ runs: row[0], level: 0, size: n.size, listed: true, indent: 0, cells: row });
      return;
    }
    if (tag === "TD" || tag === "TH") {
      // Inside a cell, line breaks become spaces (one row, one item).
      for (const child of Array.from(el.childNodes)) {
        if (child.nodeType === Node.ELEMENT_NODE && ((child as HTMLElement).tagName === "BR" || BLOCK.has((child as HTMLElement).tagName))) {
          addText(" ", n);
          walkInline(child, n);
          addText(" ", n);
        } else walkInline(child, n);
      }
      return;
    }
    const block = BLOCK.has(tag);
    if (block) end();
    if (tag === "PRE") {
      for (const part of (el.textContent ?? "").split(/\r?\n/)) {
        addText(part, n);
        end();
      }
      return;
    }
    if (tag === "LI") {
      // The item's own words, then any list inside it (indented lines).
      for (const child of Array.from(el.childNodes)) {
        const ct = child.nodeType === Node.ELEMENT_NODE ? (child as HTMLElement).tagName.toUpperCase() : "";
        if (ct === "UL" || ct === "OL") {
          end();
          walk(child, { ...n, listed: false, indent: 0 });
        } else walk(child, n);
      }
      end();
      return;
    }
    for (const child of Array.from(el.childNodes)) walk(child, n);
    if (block) end();
  };
  /** A table cell's contents as words on one line. */
  const walkInline = (node: Node, c: Ctx) => {
    if (node.nodeType === Node.TEXT_NODE) return addText(node.textContent ?? "", c);
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as HTMLElement;
    const tag = el.tagName.toUpperCase();
    if (SKIP.has(tag)) return;
    const style = (el.getAttribute("style") ?? "").toLowerCase();
    if (/display\s*:\s*none|visibility\s*:\s*hidden|mso-list\s*:\s*ignore/.test(style) || el.hasAttribute("hidden")) return;
    const n: Ctx = { ...c };
    const w = /font-weight\s*:\s*([a-z0-9]+)/.exec(style)?.[1];
    if (w) n.bold = w === "bold" || (/^\d+$/.test(w) && +w >= 600);
    else if (tag === "B" || tag === "STRONG") n.bold = true;
    if (tag === "A") n.href = safeHref(el.getAttribute("href")) ?? undefined;
    if (tag === "BR") return addText(" ", n);
    for (const child of Array.from(el.childNodes)) walkInline(child, n);
  };

  walk(doc.body, { bold: false, level: 0, size: 0, depth: 0, listed: false, indent: 0 });
  end();
  // Words only (no text at all): nothing to read here.
  return lines
    .map((l) => ({ ...l, runs: l.runs.map((r) => ({ ...r, text: tidy(r.text) })) }))
    .filter((l) => l.runs.some((r) => r.text.trim()));
}

// ── Reading plain text ──

function fromText(text: string): SrcLine[] {
  const out: SrcLine[] = [];
  for (const raw of text.replace(/\r\n?/g, "\n").split("\n").slice(0, MAX_LINES)) {
    if (!raw.trim()) continue;
    const lead = /^[ \t\u00a0]*/.exec(raw)![0].replace(/\t/g, "    ").length;
    let t = raw;
    let level = 0;
    const md = /^\s*(#{1,6})\s+(.*)$/.exec(t);
    if (md) {
      level = md[1].length;
      t = md[2];
    }
    const listed = MARKER.test(t);
    out.push({ runs: [{ text: tidy(t), bold: false }], level, size: 0, listed, indent: lead >= 2 ? Math.floor(lead / 2) : 0 });
  }
  return out;
}

// ── From lines to sections and items ──

/** A line's words without its bullet, number or checkbox; its runs shortened to match. */
function stripMarker(runs: Run[]): Run[] {
  const first = runs.findIndex((r) => r.text.trim());
  if (first < 0) return runs;
  const r = runs[first];
  // Only words that aren't a link can be a bullet.
  if (r.href) return runs.slice(first);
  const m = MARKER.exec(r.text);
  const cut = m ? m[0].length : /^\s*/.exec(r.text)![0].length;
  const rest = r.text.slice(cut);
  // A number that's the whole line ("2024") isn't a bullet. Nor is "A." on its own.
  if (m && !rest.trim() && runs.slice(first + 1).every((x) => !x.text.trim()) && !CHECK_ONLY.test(r.text)) return runs.slice(first);
  return [...(rest ? [{ ...r, text: rest }] : []), ...runs.slice(first + 1)];
}

const lineText = (runs: Run[]) => runs.map((r) => r.text).join("");

/** Words and links from runs: text (trimmed, spaces evened) and each link's words and where they are. */
function wordsAndLinks(runs: Run[]): { text: string; links: { at: number; words: string; url: string }[] } {
  let text = "";
  const links: { at: number; words: string; url: string }[] = [];
  for (const r of runs) {
    let t = r.text;
    if (!text) t = t.trimStart();
    if (text.endsWith(" ")) t = t.replace(/^ +/, "");
    if (r.href && t.trim()) {
      // Only when the words alone already count as a link (https://…, www.…): "example.com/path" shown on a link
      // would lose its address as plain words, so it stays a named link (Javonie's review).
      if (wordsAreAddress(t, r.href) && isTypedLink(urlEnd(t.trim()))) {
        // An address pasted as a link stays as written, shown the usual short way.
        text += t;
        continue;
      }
      const lead = t.length - t.trimStart().length;
      const words = t.trim();
      text += t.slice(0, lead);
      const prev = links.at(-1);
      // Two runs of the same link next to each other (a bold word inside it) are one link.
      if (prev && prev.url === r.href && prev.at + prev.words.length === text.length) prev.words += words;
      else links.push({ at: text.length, words, url: r.href });
      text += words + t.slice(lead + words.length);
    } else text += t;
  }
  const trimmed = text.trimEnd();
  return { text: trimmed, links: links.filter((k) => k.at + k.words.length <= trimmed.length) };
}

/** Whether a line is a heading: a heading tag, or (when `boldHeads`) a short line that's all bold; never one with a link. */
function isHeading(l: SrcLine, boldHeads: boolean) {
  const runs = l.runs.filter((r) => r.text.trim());
  if (!runs.length || runs.some((r) => r.href)) return false;
  const t = lineText(runs).trim();
  if (dbLength(t) > MAX_LABEL) return false;
  if (l.level) return true;
  if (boldHeads && !l.listed && runs.every((r) => r.bold)) return true;
  return false;
}
/** Plain text's section: a short line ending in ":" (not a list line). */
const colonHead = (l: SrcLine) => {
  const t = lineText(l.runs).trim();
  return !l.listed && !l.level && /[^:]:$/.test(t) && dbLength(t) - 1 <= MAX_LABEL && !/https?:\/\//i.test(t);
};

/**
 * What was copied, read as a list: null when it isn't one (one line, or mostly long sentences: paste as today).
 * `html` is the formatted version when there is one; `text` its plain text. `takeTitle`: the Stack has no title yet, so
 * a first line that's clearly a title becomes it.
 */
export function readList(html: string | null, text: string, takeTitle = true): PastedList | null {
  let src = html && /<[a-z]/i.test(html) ? fromHtml(html) : [];
  const formatted = src.length > 0;
  if (!formatted) src = fromText(text);
  if (src.length < 2) return null;

  // Bold makes a heading only when it stands out: most lines bold means bold is just the text's style.
  const boldLines = src.filter((l) => l.runs.filter((r) => r.text.trim()).every((r) => r.bold)).length;
  const boldHeads = formatted && boldLines * 2 < src.length;
  const head = (l: SrcLine) => isHeading(l, boldHeads) || colonHead(l);

  // Paragraphs aren't split: when most lines are long sentences (too long for a heading), paste as today.
  const body = src.filter((l) => !head(l));
  const long = body.filter((l) => !l.listed && countedLength(lineText(stripMarker(l.runs)).trim()) > MAX_HEADING).length;
  if (!body.length || long * 2 > body.length) return null;

  // The title: the first line, when it's the one biggest heading (an h1 above the rest, or the largest font).
  let title: string | null = null;
  const first = src[0];
  const firstText = lineText(first.runs).trim();
  const isBiggest = (() => {
    if (!firstText || dbLength(firstText) > MAX_TITLE || first.listed || first.runs.some((r) => r.href)) return false;
    const rest = src.slice(1);
    if (first.level === 1 && !rest.some((l) => l.level === 1)) return true;
    // The largest font by a clear step (Google Docs' Title, a big line in Notes); a line with no size is ordinary text.
    const size = (l: SrcLine) => l.size || 16;
    if (first.size >= 20 && rest.every((l) => size(l) < first.size - 2)) return true;
    return false;
  })();
  if (takeTitle && isBiggest && src.length > 2) {
    title = firstText;
    src = src.slice(1);
  }

  const blocks: PastedBlock[] = [];
  for (let i = 0; i < src.length; i++) {
    const l = src[i];
    if (head(l)) {
      // A section only with items under it (before the next heading); otherwise it's an item.
      const next = src[i + 1];
      if (next && !head(next)) {
        blocks.push({ kind: "section", label: lineText(l.runs).trim().replace(colonHead(l) ? /:$/ : /$^/, "").trim() });
        continue;
      }
    }
    // An indented line under an item: that item's note.
    const prev = blocks.at(-1);
    if (l.indent > 0 && prev?.kind === "item" && !l.cells) {
      const sub = wordsAndLinks(stripMarker(l.runs));
      addNote(prev, sub.text, sub.links);
      continue;
    }
    blocks.push(itemOf(l));
  }
  if (!blocks.some((b) => b.kind === "item")) return null;
  return { title, blocks };
}

/** Puts words (with links) at the end of an item's note. */
function addNote(item: PastedItem, text: string, links: { at: number; words: string; url: string }[]) {
  if (!text) return;
  const off = item.sub ? item.sub.length + 1 : 0;
  item.sub = item.sub ? `${item.sub} ${text}` : text;
  for (const k of links) item.links.push({ in: "note", at: k.at + off, words: k.words, url: k.url });
}

/** One line as an item: without its bullet; a linked name then " - " or ": " splits into name and note. */
function itemOf(l: SrcLine): PastedItem {
  if (l.cells) {
    const [name, ...rest] = l.cells.map((c) => wordsAndLinks(c));
    const item: PastedItem = { kind: "item", text: name.text, sub: "", links: name.links.map((k) => ({ in: "text", ...k })) };
    for (const c of rest) {
      if (!c.text) continue;
      // Cells after the first are joined with " · " in the note.
      if (item.sub) {
        const off = item.sub.length + 3;
        item.sub += ` · ${c.text}`;
        for (const k of c.links) item.links.push({ in: "note", at: k.at + off, words: k.words, url: k.url });
      } else addNote(item, c.text, c.links);
    }
    return item;
  }
  const { text, links } = wordsAndLinks(stripMarker(l.runs));
  const lead = links[0];
  if (lead && lead.at === 0) {
    const after = text.slice(lead.words.length);
    const m = /^\s*(?:[-–—]|:)\s+/.exec(after) ?? /^:\s*/.exec(after);
    if (m && after.slice(m[0].length).trim()) {
      const restAt = lead.words.length + m[0].length;
      const item: PastedItem = { kind: "item", text: lead.words, sub: "", links: [{ in: "text", at: 0, words: lead.words, url: lead.url }] };
      addNote(
        item,
        text.slice(restAt),
        links.slice(1).map((k) => ({ ...k, at: k.at - restAt })),
      );
      return item;
    }
  }
  return { kind: "item", text, sub: "", links: links.map((k) => ({ in: "text", ...k })) };
}

/**
 * Pasted words with their links, as one line (for a paste into the middle of an item, or of a single line): null when
 * the formatted version has no link (the paste then works exactly as today).
 */
export function readInline(html: string | null): { text: string; links: { at: number; words: string; url: string }[] } | null {
  if (!html || !/<a\s/i.test(html)) return null;
  const lines = fromHtml(html);
  if (!lines.length) return null;
  const runs: Run[] = [];
  lines.forEach((l, i) => {
    if (i) runs.push({ text: " ", bold: false });
    runs.push(...(lines.length > 1 ? stripMarker(l.runs) : l.runs));
  });
  const r = wordsAndLinks(runs);
  return r.links.length ? r : null;
}

// ── Fitting the app's limits (heading 80, links 3 per item) ──

export type FitNotes = { droppedLinks: boolean };

/**
 * An item made to fit: a heading past its limit keeps the words up to it (cut between words) and the rest starts the
 * subheading; past 3 links, later named links stay as words and later bare addresses are left out (noted).
 */
export function fitItem(item: PastedItem, maxLinks: number, notes: FitNotes): PastedItem {
  let { text, sub } = item;
  // Linked words longer than the database allows stay as words.
  let links = item.links.filter((k) => dbLength(k.words) <= MAX_LINK_WORDS).map((k) => ({ ...k }));
  if (countedLength(text) > MAX_HEADING) {
    // Where to cut: the last space with the heading's counted length up to it within the limit, outside linked words.
    let cut = -1;
    for (let i = 1; i < text.length; i++) {
      if (text[i] !== " ") continue;
      if (countedLength(text.slice(0, i)) > MAX_HEADING) break;
      if (links.some((k) => k.in === "text" && i > k.at && i < k.at + k.words.length)) continue;
      if (typedLinks(text).some((t) => i > t.at && i < t.at + t.raw.length)) continue;
      cut = i;
    }
    // No space to cut at (one long unbroken word, Javonie's review): cut between letters at the limit, still outside
    // linked words and addresses.
    let skip = 1;
    if (cut <= 0) {
      skip = 0;
      let i = 0;
      for (const ch of text) {
        const j = i + ch.length;
        if (countedLength(text.slice(0, j)) > MAX_HEADING) break;
        i = j;
        if (links.some((k) => k.in === "text" && i > k.at && i < k.at + k.words.length)) continue;
        if (typedLinks(text).some((t) => i > t.at && i < t.at + t.raw.length)) continue;
        cut = i;
      }
    }
    if (cut > 0) {
      const head = text.slice(0, cut).trimEnd();
      const rest = text.slice(cut + skip);
      // The subheading's own links move along by the words put before them; the heading's links past the cut go with
      // their words into the subheading.
      links = links.map((k) =>
        k.in === "note" ? { ...k, at: k.at + rest.length + 1 } : k.at >= cut + skip && k.at > 0 ? { ...k, in: "note" as const, at: k.at - cut - skip } : k,
      );
      text = head;
      sub = sub ? `${rest} ${sub}` : rest;
    }
  }
  // Links in order: heading first, then subheading, named links and bare addresses together by place.
  type Any = { field: "text" | "note"; at: number; named?: PastedLink; raw?: string };
  const all: Any[] = [
    ...links.map((k): Any => ({ field: k.in, at: k.at, named: k })),
    ...typedLinks(text).map((t): Any => ({ field: "text", at: t.at, raw: t.raw })),
    ...typedLinks(sub).map((t): Any => ({ field: "note", at: t.at, raw: t.raw })),
  ].sort((a, b) => (a.field === b.field ? a.at - b.at : a.field === "text" ? -1 : 1));
  const extra = all.slice(maxLinks);
  if (extra.length) {
    // Named links past the limit keep their words (without the link); the message says links were left out.
    if (extra.some((x) => x.named)) notes.droppedLinks = true;
    links = links.filter((k) => !extra.some((x) => x.named === k));
    // Bare addresses past the limit leave the words (with one space next to them), last first so places stay right.
    for (const x of extra.filter((e) => e.raw).reverse()) {
      notes.droppedLinks = true;
      const field = x.field === "text" ? text : sub;
      let s = x.at;
      let e = x.at + x.raw!.length;
      if (field[e] === " ") e++;
      else if (s > 0 && field[s - 1] === " ") s--;
      const next = field.slice(0, s) + field.slice(e);
      const d = e - s;
      links = links.map((k) => (k.in === x.field && k.at >= e ? { ...k, at: k.at - d } : k));
      if (x.field === "text") text = next;
      else sub = next;
    }
  }
  return { kind: "item", text: text.trim(), sub: sub.trim(), links: settle(links, text, sub) };
}

/** Links whose words are still where they say (after trimming), dropped otherwise. */
function settle(links: PastedLink[], text: string, sub: string): PastedLink[] {
  const lt = text.length - text.trimStart().length;
  const ls = sub.length - sub.trimStart().length;
  const t = text.trim();
  const s = sub.trim();
  return links
    .map((k) => ({ ...k, at: k.at - (k.in === "text" ? lt : ls) }))
    .filter((k) => (k.in === "text" ? t : s).slice(k.at, k.at + k.words.length) === k.words);
}
