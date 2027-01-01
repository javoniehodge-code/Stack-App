import type { TextLink } from "./types";

/**
 * Keeping a pick's text links (docs/party-mode-build-plan.md › 10e) right while its heading or subheading is edited.
 * Positions count UTF-16 code units, as the text box's selection does (and as public.utf16_place keeps them).
 */
export type LinkField = TextLink["in"];

/** Linked words' limit, as the database checks it (20261218000000_text_links: "1 to 80 characters"). */
export const MAX_LINK_WORDS = 80;

/** A text's length as the database counts it (char_length: one per character, so an emoji is 1), not UTF-16's. */
export const dbLength = (t: string) => [...t].length;

/**
 * Links whose words have grown past the database's limit while editing (typing inside linked words stretches them).
 * They're kept as they are, text and link, and the pick says so until they're shortened or the link is removed.
 */
export const longLinks = (links: TextLink[]) => links.filter((k) => !!k.words && dbLength(k.words.trim()) > MAX_LINK_WORDS);

/** One edit of a text: [s, ea) of the old text was replaced by [s, eb) of the new one. */
export type Change = { s: number; ea: number; eb: number };

/**
 * The edit that turned `a` into `b`. `caret` (the caret after it) settles which of several equal places changed:
 * typing "a" before an "a" is an insertion at the caret, not after the first "a".
 */
export function changeOf(a: string, b: string, caret?: number): Change {
  const delta = b.length - a.length;
  if (caret !== undefined && caret >= 0 && caret <= b.length) {
    // Typed (or pasted) just before the caret.
    if (delta > 0 && caret - delta >= 0 && b.slice(0, caret - delta) + b.slice(caret) === a) return { s: caret - delta, ea: caret - delta, eb: caret };
    // Deleted from the caret on (Backspace leaves the caret where the deletion was).
    if (delta < 0 && a.slice(0, caret) + a.slice(caret - delta) === b) return { s: caret, ea: caret - delta, eb: caret };
  }
  let s = 0;
  while (s < a.length && s < b.length && a[s] === b[s]) s++;
  let ea = a.length;
  let eb = b.length;
  while (ea > s && eb > s && a[ea - 1] === b[eb - 1]) {
    ea--;
    eb--;
  }
  return { s, ea, eb };
}

/**
 * A field's links after one edit (`a` → `b`, the change `c`). The rules (owner, Dec 13):
 * - a link in the text stays after the words before it: typing at its place goes after it; text deleted around it
 *   leaves it where the deletion was;
 * - linked words: an edit before them moves them; typing right before or right after them isn't part of them; an
 *   edit inside them stretches or shrinks them; replacing across one of their edges keeps the words that are left;
 *   when none are left the link goes.
 */
export function applyChange(links: TextLink[], field: LinkField, a: string, b: string, c: Change): TextLink[] {
  const { s, ea, eb } = c;
  if (s === ea && s === eb) return links;
  const delta = eb - ea;
  const out: TextLink[] = [];
  for (const k of links) {
    if (k.in !== field) {
      out.push(k);
      continue;
    }
    if (!k.words) {
      const p = k.at;
      out.push(p <= s ? k : p >= ea ? { ...k, at: p + delta } : { ...k, at: s });
      continue;
    }
    let A = k.at;
    let B = A + k.words.length;
    if (a.slice(A, B) !== k.words) {
      const f = a.indexOf(k.words);
      if (f < 0) continue;
      A = f;
      B = f + k.words.length;
    }
    if (ea <= A) {
      A += delta;
      B += delta;
    } else if (s >= B) {
      // After the words: not part of them.
    } else if (A < s && B > ea) {
      B += delta;
    } else if (A < s) {
      B = s;
    } else if (B > ea) {
      A = eb;
      B += delta;
    } else continue;
    // Spaces at the edges aren't linked.
    while (A < B && /\s/.test(b[A])) A++;
    while (B > A && /\s/.test(b[B - 1])) B--;
    if (B <= A) continue;
    out.push({ ...k, at: A, words: b.slice(A, B) });
  }
  return out;
}

/** A field's links after its text went from `a` to `b` (`caret`: where the caret is after it). */
export function moveLinks(links: TextLink[], field: LinkField, a: string, b: string, caret?: number): TextLink[] {
  if (a === b) return links;
  return applyChange(links, field, a, b, changeOf(a, b, caret));
}

/**
 * A field as it's saved: without spaces at its start and end (the database trims them), its links moved to match. A
 * link in the text past the end stays at the end.
 */
export function trimField(text: string, links: TextLink[], field: LinkField): { text: string; links: TextLink[] } {
  const lead = text.length - text.trimStart().length;
  const t = text.trim();
  return {
    text: t,
    links: links.map((k) => (k.in !== field ? k : { ...k, at: Math.max(0, Math.min(t.length, k.at - lead)) })),
  };
}

/**
 * Whether an address (with https://) is a finished web address: its site's name has an ending like .com or .mx, two
 * letters or more, past any "www." (owner, Dec 13: "www.goog" isn't one yet, so a space after it leaves it as typed).
 */
export function isWebAddress(url: string): boolean {
  if (url.length > 2048 || !/^https?:\/\/\S+$/i.test(url)) return false;
  let host: string;
  try {
    host = new URL(url).hostname;
  } catch {
    return false;
  }
  const name = host.replace(/^www\./i, "");
  const dot = name.lastIndexOf(".");
  return dot > 0 && /^([a-z]{2,}|xn--[a-z0-9-]+)$/i.test(name.slice(dot + 1));
}

// A full web address written into a pick's text: one starting with https://, http:// or www. A plain name like
// "fuunji.jp" isn't one, so a heading such as "Ramen at fuunji.jp" stays as typed.
const FULL_URL = /(?:https?:\/\/|www\.)[^\s]+/gi;

/**
 * What a typed address must look like to be left out of a heading's or subheading's length and counted as a link:
 * https://, http:// or www., a site name of dot-separated labels ending in two letters or more (.com, .mx) or an
 * xn-- ending, then an optional port and path. "www.goog" and "https://localhost" aren't. The database uses the same
 * pattern and the same 2,048-character cap (private.typed_urls, 20270110000000_typed_links_dont_count), and a
 * published pick shows exactly these as links (pickParts in format.ts), so counting, publishing and showing agree.
 */
const TYPED_LINK = /^(?:https?:\/\/(?:www\.)?|www\.)(?!www\.)(?:[a-z0-9-]+\.)+(?:[a-z]{2,}|xn--[a-z0-9-]+)(?::[0-9]{1,5})?(?:[/?#]\S*)?$/i;
export const MAX_TYPED_LINK = 2048;

/** Whether a typed address (already ended with urlEnd) is a link: counted, validated and shown by this one rule. */
export const isTypedLink = (raw: string) => raw.length <= MAX_TYPED_LINK && TYPED_LINK.test(raw);

/** Where the web addresses typed or pasted into a heading or subheading that count as links (TYPED_LINK) are. */
export function typedLinks(text: string): { at: number; raw: string }[] {
  const out: { at: number; raw: string }[] = [];
  for (const m of text.matchAll(FULL_URL)) {
    const raw = urlEnd(m[0]);
    if (isTypedLink(raw)) out.push({ at: m.index, raw });
  }
  return out;
}

/** The web addresses typed or pasted into a heading or subheading that count as links. */
export const typedUrls = (text: string) => typedLinks(text).map((k) => k.raw);

/**
 * A heading's or subheading's length as its limit counts it: web addresses typed or pasted into it don't count
 * (owner, Dec 27), just as a link made with Link doesn't; they count towards the 3 links instead. Sentence
 * punctuation after an address still counts.
 */
export const countedLength = (text: string) => typedUrls(text.trim()).reduce((n, u) => n - u.length, text.trim().length);

/**
 * Where a written web address ends: sentence punctuation after it (".", ",", "!"…) isn't part of it, and neither is
 * a closing bracket that closes one opened before the address ("(see https://x.com/a)"). A closing bracket that
 * matches one inside the address stays ("https://example.com/wiki/It_(novel)").
 */
export function urlEnd(m: string) {
  let end = m.length;
  for (;;) {
    const c = m[end - 1];
    if (".,;:!?'\"".includes(c)) end--;
    else if (c === ")" || c === "]") {
      const open = c === ")" ? "(" : "[";
      const part = m.slice(0, end);
      if (part.split(open).length - 1 < part.split(c).length - 1) end--;
      else break;
    } else break;
    if (end === 0) break;
  }
  return m.slice(0, end);
}

/**
 * Full web addresses written into a field become links in the text where they were (owner, Dec 13). An address is
 * taken once it's finished: something follows it (a space), or `done` (pasted, Return, Done, or leaving the field).
 * One the pick already has just leaves the words. Past `max` links in all it stays as typed (`refused`).
 */
export function takeUrls(text: string, links: TextLink[], field: LinkField, done: boolean, max: number): { text: string; links: TextLink[]; refused: string[] } {
  let t = text;
  let ls = links;
  const refused: string[] = [];
  let from = 0;
  for (;;) {
    FULL_URL.lastIndex = from;
    const m = FULL_URL.exec(t);
    if (!m) break;
    const raw = urlEnd(m[0]);
    const start = m.index;
    const end = start + raw.length;
    from = start + m[0].length;
    if (!done && start + m[0].length >= t.length) break;
    const url = /^https?:/i.test(raw) ? raw : `https://${raw}`;
    if (!isWebAddress(url)) continue;
    const dup = ls.some((k) => k.url === url);
    if (!dup && ls.length >= max) {
      refused.push(url);
      continue;
    }
    // The address leaves the words with one space next to it.
    let s0 = start;
    let e0 = end;
    if (t[e0] === " " && (s0 === 0 || t[s0 - 1] === " ")) e0++;
    else if (s0 > 0 && t[s0 - 1] === " " && (e0 === t.length || /[.,;:!?)\]]/.test(t[e0]))) s0--;
    const next = t.slice(0, s0) + t.slice(e0);
    ls = applyChange(ls, field, t, next, { s: s0, ea: e0, eb: s0 });
    if (!dup) ls = [...ls, { in: field, at: s0, url }];
    t = next;
    from = s0;
  }
  return { text: t, links: ls, refused };
}

/**
 * The linked words at a caret or selection in a field (the caret in them or at their edges; a selection overlapping
 * them), or -1. Links in the text aren't found here: each has its chip to edit it, and Link at their place adds
 * another.
 */
export function linkAt(links: TextLink[], field: LinkField, start: number, end: number): number {
  return links.findIndex((k) => {
    if (k.in !== field || !k.words) return false;
    const B = k.at + k.words.length;
    return start === end ? start >= k.at && start <= B : start < B && end > k.at;
  });
}

/**
 * A link as pasted into or saved from the link sheet (Javonie, Jan 1 2027): without spaces at its ends, or stray
 * characters at its end such as "›" or ">" (copied from a search result's breadcrumb) or a full stop. The app never
 * adds "›" itself. Only the sheet uses this; addresses typed into a pick's words keep `urlEnd` (the database's rule).
 */
export function cleanLink(v: string): string {
  let t = v.replace(/\s+/g, " ").trim();
  for (;;) {
    const u = urlEnd(t).replace(/[\s›»>‹«<…|`]+$/u, "");
    if (u === t) return t;
    t = u;
  }
}

/** A link from the sheet with https:// in front when it has none, or null when it isn't a web address. */
export function sheetUrl(v: string): string | null {
  const t = cleanLink(v);
  if (!t) return null;
  const url = /^https?:\/\//i.test(t) ? t : `https://${t}`;
  return isWebAddress(url) ? url : null;
}

/** The web address typed or pasted into a field at a caret or selection (in it or at its edges), if any. */
export function typedAt(text: string, start: number, end: number): { at: number; raw: string } | undefined {
  return typedLinks(text).find((k) => {
    const B = k.at + k.raw.length;
    return start === end ? start >= k.at && start <= B : start < B && end > k.at;
  });
}
