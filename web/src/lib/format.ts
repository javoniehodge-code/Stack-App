import { cleanWhen, dateMarks, dateRange, daySpan, type DateMark, type When } from "./dates";
import { typedLinks } from "./linkEdits";
import { mentionFits, readMentions } from "./mentions";
import type { Line, LineFormat, Mention, Stack, TextLink } from "./types";

export function fmtCount(n: number) {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1).replace(".0", "") + "M";
  if (n >= 1000) return (n / 1000).toFixed(1).replace(".0", "") + "K";
  return String(n);
}

export function timeAgo(iso: string | null) {
  if (!iso) return "";
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return Math.floor(s / 60) + "m";
  if (s < 86400) return Math.floor(s / 3600) + "h";
  if (s < 604800) return Math.floor(s / 86400) + "d";
  if (s < 31536000) return Math.floor(s / 604800) + "w";
  return Math.floor(s / 31536000) + "y";
}

/** "Nov 24": a date as the profile tiles show it (UTC, so the server and the browser agree). */
export const shortDate = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }) : "";

export function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  return ((parts[0][0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

export type FlatLine = {
  /** A pick's stable id (older lines have none). */
  id?: string;
  num: string;
  label: string | null;
  /** The subsection this line is in (on every line, unlike `label`). */
  section: string | null;
  /** The line's text without ** bold marks. */
  text: string;
  link: string | null;
  /** What the link's pill says: its name, or the domain. */
  linkLabel: string;
  /** The text to show, with web addresses taken out and ** around bold words (see `richParts`). */
  head: string;
  /** An older line's separate detail, shown under the text. */
  note: string;
  /** The heading and the subheading as runs: plain, bold, or a link on words (`href`). Links sit in the text (owner,
   *  Dec 13): a pick's word links, its older second link at the end of the subheading, an older line's typed
   *  addresses in place. No link pills. */
  headParts: TextPart[];
  noteParts: TextPart[];
  format: LineFormat;
  /** The pick's tags. */
  tags: string[];
  /** A pick's heading is plain text, shown as typed (older lines can have ** bold marks). */
  plain?: boolean;
  /** The Stack's Bold is off (stacks.bold_heads, Javonie Dec 27): its item headings show in the regular weight. */
  regular?: boolean;
  /** Its date, as checked (`cleanWhen`), and how it shows (`dateMarks`: the stamp or the dotted line, and the time). */
  when?: When | null;
  dateMark?: DateMark | null;
};

/** A run of a heading or subheading: plain, bold, or linked (`href`). */
/** A piece of a heading or subheading: words, words with a link on them, or (`inline`) a link in the text on its name or domain. */
/**
 * Where a shown link comes from (linkedParts): `link`, its place in the `links` given; or `typed`, an address typed
 * or pasted at `at` in the words. The editor's link menu acts on exactly that one (Javonie, Dec 29).
 */
export type LinkSrc = { link: number } | { typed: { at: number; raw: string } };
export type TextPart = { text: string; bold?: boolean; href?: string; inline?: boolean; typed?: boolean; mention?: { id: string; handle: string }; src?: LinkSrc };

/**
 * A heading's or subheading's text with its links (docs/party-mode-build-plan.md › 10d). A link on words sits on them
 * at `at` if they're still there, or else the first place they appear, and isn't shown when they're gone; links never
 * overlap. A link in the text goes in at `at` (never inside linked words), on its name or domain, a space apart from
 * the words around it.
 */
/**
 * A text link's position, as the database keeps it (public.utf16_place): UTF-16 code units, like JavaScript strings and
 * the editor's selection, on a character boundary (inside an emoji: just after it), within the text.
 */
export function placeAt(text: string, at: number): number {
  if (!(at > 0)) return 0;
  if (at >= text.length) return text.length;
  const before = text.charCodeAt(at - 1);
  return before >= 0xd800 && before <= 0xdbff ? at + 1 : at;
}

export function linkedParts(text: string, links: Pick<TextLink, "at" | "words" | "url" | "name">[], mentions: Mention[] = [], typed = false): TextPart[] {
  const ok = links.map((l, i) => ({ ...l, i })).filter((l) => /^https?:\/\//i.test(l.url));
  const placed: { from: number; to: number; href: string; typed?: boolean; mention?: { id: string; handle: string }; src?: LinkSrc }[] = [];
  for (const l of ok) {
    if (!l.words) continue;
    const words = l.words;
    let from = text.slice(l.at, l.at + words.length) === words ? l.at : text.indexOf(words);
    // Another place for the same words when this one is taken (two links on the same words).
    while (from >= 0 && placed.some((p) => from < p.to && from + words.length > p.from)) from = text.indexOf(words, from + 1);
    if (from >= 0) placed.push({ from, to: from + words.length, href: l.url, src: { link: l.i } });
  }
  // @mentions (20261220000000_stack_mentions) that are still whole, outside linked words.
  for (const m of mentions) {
    const to = m.at + 1 + m.handle.length;
    if (!mentionFits(text, m) || placed.some((p) => m.at < p.to && to > p.from)) continue;
    placed.push({ from: m.at, to, href: "", mention: { id: m.id, handle: m.handle } });
  }
  // `typed`: web addresses typed into the words, found in the whole field by the same rule that counts them towards
  // the 3 links and that the database checks (typedLinks; owner, Dec 27), so a piece of one is never a link by
  // itself. One that runs into linked words or a mention stays plain words (it still counted, so nothing shows
  // that wasn't counted). A link in the text placed inside one goes after it.
  if (typed)
    for (const { at, raw } of typedLinks(text)) {
      const to = at + raw.length;
      if (placed.some((p) => at < p.to && to > p.from)) continue;
      placed.push({ from: at, to, href: /^https?:/i.test(raw) ? raw : `https://${raw}`, typed: true, src: { typed: { at, raw } } });
    }
  const inText = ok
    .filter((l) => !l.words)
    .map((l) => {
      let at = placeAt(text, l.at);
      const inside = placed.find((p) => at > p.from && at < p.to);
      if (inside) at = inside.to;
      return { at, href: l.url, label: l.name?.trim() || linkShort(l.url), src: { link: l.i } as LinkSrc };
    });
  const cuts = [...new Set([0, text.length, ...placed.flatMap((p) => [p.from, p.to]), ...inText.map((l) => l.at)])].sort((a, b) => a - b);
  const out: TextPart[] = [];
  const push = (part: TextPart) => {
    const prev = out[out.length - 1];
    // A space between a link in the text and the words next to it, but not inside brackets or before punctuation:
    // "(see example.com↗)", "Read example.com↗. Great book".
    // (A typed address sits in its words as typed, so it gets no extra spaces.)
    if (part.inline && !part.typed && prev && !/[\s([]$/.test(prev.text)) out.push({ text: " " });
    else if (prev?.inline && !prev.typed && /^[\p{L}\p{N}\p{Extended_Pictographic}]/u.test(part.text)) out.push({ text: " " });
    out.push(part);
  };
  for (let c = 0; c < cuts.length; c++) {
    const at = cuts[c];
    for (const l of inText.filter((x) => x.at === at)) push({ text: l.label, href: l.href, inline: true, src: l.src });
    const next = cuts[c + 1];
    if (next === undefined || next === at) continue;
    const link = placed.find((p) => p.from === at);
    push(
      link?.mention
        ? { text: text.slice(at, link.to), mention: link.mention }
        : link?.typed
          ? { text: linkShort(link.href), href: link.href, inline: true, typed: true, src: link.src }
          : link
            ? { text: text.slice(at, link.to), href: link.href, src: link.src }
            : { text: text.slice(at, next) },
    );
  }
  return out;
}

/**
 * A pick's heading or subheading with its links, and any finished web address typed into its words shown as a link
 * in the text where it is, on its domain (owner, Dec 13: the address stays in the words, so it never disappears while
 * typing). "www.goog" isn't finished; "www.google.com" is.
 */
export function pickParts(text: string, links: Pick<TextLink, "at" | "words" | "url" | "name">[], mentions: Mention[] = []): TextPart[] {
  return linkedParts(text, links, mentions, true);
}

/** An older line's text with its typed web addresses as links in place, on their names or domains (no pills). */
function urlParts(text: string, names?: Record<string, string> | null): TextPart[] {
  const out: TextPart[] = [];
  const plain = (t: string) => richParts(t).forEach((p) => out.push(p.bold ? { text: p.text, bold: true } : { text: p.text }));
  let last = 0;
  for (const m of text.matchAll(URL_RE)) {
    const trail = m[0].match(/[.,;:!?)\]]+$/)?.[0] ?? "";
    const u = m[0].slice(0, m[0].length - trail.length);
    if (!u) continue;
    plain(text.slice(last, m.index));
    const href = /^https?:/i.test(u) ? u : `https://${u}`;
    out.push({ text: names?.[href]?.trim() || linkShort(href), href, inline: true });
    last = m.index + u.length;
  }
  plain(text.slice(last));
  return out.filter((p) => p.text);
}

/** Text without its ** bold marks. */
export const plainText = (t: string) => t.replace(/\*\*/g, "");

/** Text split into runs, bold where it's between ** marks. */
export function richParts(t: string): { text: string; bold: boolean }[] {
  const out: { text: string; bold: boolean }[] = [];
  let last = 0;
  for (const m of t.matchAll(/\*\*([\s\S]+?)\*\*/g)) {
    if (m.index > last) out.push({ text: t.slice(last, m.index), bold: false });
    out.push({ text: m[1], bold: true });
    last = m.index + m[0].length;
  }
  if (last < t.length) out.push({ text: t.slice(last), bold: false });
  return out;
}

/** The domain of a web address, for its pill ("fuunji.jp"). */
export const linkDomain = (url: string) => url.replace(/^https?:\/\//i, "").replace(/^www\./i, "").split(/[/?#]/)[0];

/** Share and tracking bits of a web address that say nothing about where it goes (left out of its label). */
const TRACKING = /^(utm_.*|igsh|igshid|si|fbclid|gclid|mc_cid|mc_eid|ref|ref_src|feature|share_id|_r)$/i;
/** How long a link's label gets before it's cut with "…". */
export const LINK_LABEL_MAX = 32;

/**
 * What an unnamed link shows (Javonie, Dec 29: two Instagram links must look different): its site and the start of
 * where on it, "instagram.com/runthisdown" or "youtube.com/watch?v=dQw4w9WgXcQ", cut with "…" past 32 characters.
 * Share and tracking bits ("?igsh=…", "utm_…") are left out. A link's name, when it has one, still shows instead.
 */
export function linkShort(url: string): string {
  const host = linkDomain(url);
  let u: URL;
  try {
    u = new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`);
  } catch {
    return host;
  }
  let path = u.pathname.replace(/\/+$/, "");
  try {
    path = decodeURI(path);
  } catch {}
  const query = [...u.searchParams].filter(([k]) => !TRACKING.test(k)).map(([k, v]) => (v ? `${k}=${v}` : k)).join("&");
  const full = `${host}${path}${query ? `?${query}` : ""}`;
  const chars = [...full];
  return chars.length > LINK_LABEL_MAX ? `${chars.slice(0, LINK_LABEL_MAX - 1).join("")}…` : full;
}

// A web address typed into a line: "https://…", "www.…" or a bare domain like "fuunji.jp/menu".
const URL_RE = /((?:https?:\/\/|www\.)[^\s*]+|\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|org|net|io|co|jp|world|app|dev|me|ly|tv|uk)\b(?:\/[^\s*]*)?)/gi;

/** The web addresses typed into some text, and the text without them (links show as pills instead). */
export function textLinks(text: string): { text: string; links: string[] } {
  const links: string[] = [];
  let rest = "";
  let last = 0;
  for (const m of text.matchAll(URL_RE)) {
    const trail = m[0].match(/[.,;:!?)\]]+$/)?.[0] ?? "";
    const u = m[0].slice(0, m[0].length - trail.length);
    if (!u) continue;
    rest += text.slice(last, m.index);
    links.push(/^https?:/i.test(u) ? u : `https://${u}`);
    last = m.index + u.length;
  }
  rest += text.slice(last);
  return {
    text: rest
      .replace(/\*\*\s*\*\*/g, "")
      .replace(/[ \t]{2,}/g, " ")
      .replace(/ +\n/g, "\n")
      .trim(),
    links,
  };
}

/**
 * The first web address typed into some text, and the text without just that one (any others stay in place).
 * Null when there's none.
 */
export function firstTextLink(text: string): { href: string; rest: string } | null {
  for (const m of text.matchAll(URL_RE)) {
    const trail = m[0].match(/[.,;:!?)\]]+$/)?.[0] ?? "";
    const u = m[0].slice(0, m[0].length - trail.length);
    if (!u) continue;
    const rest = (text.slice(0, m.index) + text.slice(m.index + u.length))
      .replace(/[ \t]{2,}/g, " ")
      .replace(/\s+([,;.!?])/g, "$1")
      .trim();
    return { href: /^https?:/i.test(u) ? u : `https://${u}`, rest };
  }
  return null;
}


/** A line's format; older lines without one follow the stack's style. */
export const lineFormat = (ln: Pick<Line, "format">, style: Stack["style"]): LineFormat =>
  ln.format ?? (style === "bulleted" ? "bullet" : "num");

/** Numbered and bulleted lines get a number or a bullet; paragraphs and bold lines have no marker. */
export const isListFormat = (f: LineFormat) => f === "num" || f === "bullet";

/** A line's saved note, or for older lines written as "Name — details", the part after the dash. */
function splitLine(text: string, note: string | null | undefined) {
  if (note?.trim()) return { head: text, note: note.trim() };
  const parts = text.split(/\s+[—–]\s+/);
  if (parts.length < 2) return { head: text, note: "" };
  const rest = parts.slice(1).join(" — ");
  return { head: parts[0], note: rest.charAt(0).toUpperCase() + rest.slice(1) };
}

/**
 * Every line of a stack in order. Numbered lines count "01", "02"… across the stack, bulleted lines get "•", and
 * paragraphs and bold lines have no marker.
 */
const textLinksIn = (all: unknown, field: "text" | "note"): TextLink[] =>
  Array.isArray(all) ? all.filter((w): w is TextLink => !!w && typeof w === "object" && w.in === field && (w.words === undefined || typeof w.words === "string") && typeof w.url === "string" && typeof w.at === "number") : [];

/** A subheading's parts with links added at its end, each on its name or domain, a space apart. */
function withLinks(parts: TextPart[], links: { url: string; name?: string }[]): TextPart[] {
  const out = [...parts];
  for (const k of links) {
    if (out.length) out.push({ text: " " });
    out.push({ text: k.name?.trim() || linkShort(k.url), href: k.url, inline: true });
  }
  return out;
}

export function flatten(stack: Pick<Stack, "sections" | "style" | "bold_heads">): FlatLine[] {
  const out: FlatLine[] = [];
  let n = 1;
  for (const sec of stack.sections) {
    sec.lines.forEach((ln, i) => {
      const format = lineFormat(ln, stack.style);
      const list = isListFormat(format);
      // A pick (it has an id) shows as saved: its heading as typed, its subheading, and its links in order.
      if (typeof ln.id === "string") {
        const links = (Array.isArray(ln.links) ? ln.links : ln.link ? [{ url: ln.link, name: ln.linkName ?? "" }] : []).filter((x) => typeof x?.url === "string" && x.url);
        out.push({
          id: ln.id,
          num: format === "num" ? String(n++).padStart(2, "0") : "•",
          label: i === 0 ? sec.label : null,
          section: sec.label,
          text: ln.text,
          link: links[0]?.url ?? null,
          linkLabel: links[0] ? links[0].name?.trim() || linkShort(links[0].url) : "",
          head: ln.text,
          note: ln.note?.trim() ?? "",
          headParts: pickParts(ln.text, textLinksIn(ln.textLinks, "text"), readMentions(ln.mentions, "text")),
          // The pick's links sit in line with the text, at the end of the subheading, each on its name or domain
          // (owner, Dec 13: only words someone links become a link on words; a name is never the link).
          noteParts: withLinks(pickParts(ln.note?.trim() ?? "", textLinksIn(ln.textLinks, "note"), readMentions(ln.mentions, "note")), links),
          plain: true,
          format,
          tags: Array.isArray(ln.tags) ? ln.tags.filter((t): t is string => typeof t === "string" && !!t.trim()) : [],
          when: cleanWhen(ln.when),
        });
        return;
      }
      out.push({
        num: format === "num" ? String(n++).padStart(2, "0") : format === "bullet" ? "•" : "",
        label: i === 0 ? sec.label : null,
        section: sec.label,
        text: plainText(ln.text),
        link: ln.link,
        linkLabel: ln.link ? ln.linkName?.trim() || linkShort(ln.link) : "",
        // Older lines without a format may be written as "Name — details"; others keep any detail as the note. Typed
        // web addresses stay in place, as links on their names or domains (owner, Dec 13; were pills).
        ...(() => {
          const parts = !list ? { head: ln.text, note: "" } : ln.format ? { head: ln.text, note: ln.note?.trim() ?? "" } : splitLine(ln.text, ln.note);
          const headParts = urlParts(parts.head, ln.linkNames);
          const noteParts = urlParts(parts.note, ln.linkNames);
          // An older line's own link (not one typed in its text) sits at the end of its subheading too.
          const typed = [...headParts, ...noteParts].some((x) => x.href === ln.link);
          const own = ln.link && !typed ? [{ url: ln.link, name: ln.linkName ?? "" }] : [];
          return { head: parts.head, note: parts.note, headParts, noteParts: withLinks(noteParts, own) };
        })(),
        format,
        tags: Array.isArray(ln.tags) ? ln.tags.filter((t): t is string => typeof t === "string" && !!t.trim()) : [],
      });
    });
  }
  // How each dated pick shows its date (10g): the stamp on the first of a run on the same date, the dotted line after.
  const marks = dateMarks(out.map((l) => l.when));
  out.forEach((l, i) => {
    if (marks[i]) l.dateMark = marks[i];
    // Bold off: every item's heading regular (paragraphs and older bold lines aren't items).
    if (stack.bold_heads === false && isListFormat(l.format)) l.regular = true;
  });
  return out;
}

/** A Stack's date range for under its description ("Dec 19 – 21"), from all its picks; empty without dates. */
export const stackDates = (lines: Pick<FlatLine, "when">[]) => dateRange(lines.flatMap((l) => (l.when ? [l.when.date] : [])));
/** The days a Stack's dates span (3 for "Dec 19 – 21"); 0 for one day or none. Shown in the plain look only. */
export const stackDays = (lines: Pick<FlatLine, "when">[]) => daySpan(lines.flatMap((l) => (l.when ? [l.when.date] : [])));

export const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;
/** The comment section's heading (Javonie, Dec 31): "Comments" with none, then "1 Comment", "10 Comments". */
export const commentsHeading = (n: number) => (n > 0 ? plural(n, "Comment") : "Comments");

export const TAG_SUGGESTIONS = ["Food & Drink", "Books", "Travel", "Home", "Shopping", "Tech"];

// Content limits (spec, Content rules). The database checks the same numbers when a stack is published
// (migration 20261129000000_pick_model). Drafts can go over them; the editor shows what to fix.
export const MAX_TITLE = 60;
export const MAX_DESCRIPTION = 160;
export const MAX_LABEL = 40; // a section's title
export const MAX_SECTIONS = 5;
export const MAX_ITEMS = 20;
export const MAX_HEADING = 80; // a pick's heading
export const MAX_SUBHEADING = 350; // a pick's subheading (typed web addresses don't count: countedLength)
export const MAX_TAGS = 3; // tags per pick
export const MAX_TAG = 20; // a tag's text
export const MAX_LINK_NAME = 40; // a link's name, shown on its pill
export const MAX_LINKS = 2; // links per pick

/** A tag in the picker: its name and emoji (prices have none). */
export type PickerTag = [name: string, emoji: string];
/**
 * The tag picker (owner, Dec 11; docs/party-mode-build-plan.md › The tag picker): four screens of 7 rows × 3 pills
 * (emoji then words, as on the published pick), the same for every Stack. `group` is the screen's colour; `title` is
 * for screen readers only. The prices ($ · $$ · $$$, one at a time) share a cell, with Free and Cash only. The star
 * rating (owner, Dec 27; in place of Worth a detour) is one cell of 5 stars.
 */
export const TAG_SCREENS: { key: string; title: string; group: string; rows: (PickerTag | "price" | "rating")[][] }[] = [
  {
    key: "s1",
    title: "What to know before you go",
    group: "highlight",
    rows: [
      [["Must do", "❗"], ["Hidden gem", "💎"], "rating"],
      ["price", ["Free", "🆓"], ["Cash only", "💵"]],
      [["Solo-friendly", "🧍"], ["Kid-friendly", "👶"], ["Date night", "💑"]],
      [["For groups", "👥"], ["Go early", "⏰"], ["Expect a line", "⌛"]],
      [["Book ahead", "🎟️"], ["Lots of walking", "👟"], ["Outdoors", "🌤️"]],
      [["Late night", "🌙"], ["Sunset", "🌅"], ["Great vibes", "✨"]],
      [["Vegan-friendly", "🥗"], ["Brunch", "☀️"], ["Accessible", "♿"]],
    ],
  },
  {
    key: "s2",
    title: "What you'll get out of it",
    group: "good",
    rows: [
      [["Start here", "🧭"], ["Beginner", "🌱"], ["Advanced", "🧗"]],
      [["Dense", "🧠"], ["Quick intro", "🚀"], ["Deep dive", "🔎"]],
      [["Under 10 min", "⏳"], ["One sitting", "☕"], ["Step-by-step", "🪜"]],
      [["Hands-on", "🖐️"], ["Template", "📋"], ["Practice", "🧩"]],
      [["Primary source", "📄"], ["Data-heavy", "📊"], ["Case study", "🔬"]],
      [["Keep handy", "🔖"], ["Quick read", "📗"], ["Great on audio", "🎧"]],
      [["Best on video", "🎬"], ["Career boost", "💼"], ["Eye-opening", "💡"]],
    ],
  },
  {
    key: "s3",
    title: "How it feels",
    group: "when",
    rows: [
      [["Cozy", "🛋️"], ["Calming", "🌿"], ["Reflective", "🕯️"]],
      [["High energy", "⚡"], ["Funny", "😂"], ["Moving", "🥲"]],
      [["Intense", "😬"], ["Mind-bending", "🌀"], ["Slow burn", "🐢"]],
      [["Fast-paced", "🏎️"], ["Hooks you", "🪝"], ["Wild ride", "🎢"]],
      [["Crowd-pleaser", "🍿"], ["Sparks debate", "🗣️"], ["Go in blind", "🤫"]],
      [["On repeat", "🔁"], ["Beautiful", "🎨"], ["Nostalgic", "🧸"]],
      [["Spooky", "👻"], ["Wholesome", "🥰"], ["Great music", "🎵"]],
    ],
  },
  {
    key: "s4",
    title: "What it takes to try it",
    group: "try",
    rows: [
      [["Low effort", "🪶"], ["DIY-friendly", "🛠️"], ["Weekend-long", "🗓️"]],
      [["High upkeep", "🔧"], ["At home", "🏠"], ["Small spaces", "📐"]],
      [["No gear", "🎒"], ["Partner up", "🤝"], ["Good value", "💰"]],
      [["Reusable", "♻️"], ["Packs well", "🧳"], ["Easy cleanup", "🧼"]],
      [["Low impact", "🦶"], ["Everyday use", "👕"], ["Pet-friendly", "🐾"]],
      [["Gets messy", "🧤"], ["Real workout", "🏋️"], ["Restorative", "🧘"]],
      [["Gift-worthy", "🎁"], ["Easy to find", "🛒"], ["Under an hour", "⏱️"]],
    ],
  },
];
/** The prices: they share a cell on the first screen, in the old green. */
export const PRICE_TAGS = ["$", "$$", "$$$"];
/** A pick has one of Free and the prices (owner, Dec 27): choosing one swaps out another. The database checks the same. */
export const COST_TAGS = ["Free", ...PRICE_TAGS];
/**
 * The star rating (owner, Dec 27): 1 to 5 whole stars, saved as a tag ("4 stars"), one per pick and one of its 3 tags.
 * The database checks the same (20270115000000_star_rating).
 */
export const RATING_TAGS = ["1 star", "2 stars", "3 stars", "4 stars", "5 stars"];
/** A tag's star rating, 1 to 5; 0 when it isn't one. Letter case doesn't matter, as in the database. */
export const ratingOf = (tag: string) => RATING_TAGS.indexOf(tag.trim().toLowerCase()) + 1;
/** Whether a tag is one of Free and the prices, in any letter case (as the database counts them). */
export const isCost = (tag: string) => COST_TAGS.some((c) => c.toLowerCase() === tag.trim().toLowerCase());
/** Every tag in picker order (screen by screen, row by row): the order a pick's tags are shown in. */
export const TAG_ORDER: string[] = TAG_SCREENS.flatMap((sc) =>
  sc.rows.flatMap((row) => row.flatMap((c) => (c === "price" ? PRICE_TAGS : c === "rating" ? RATING_TAGS : [c[0]]))),
);
/**
 * Old tags with a new name (shown under it, and saved under it next time the pick is saved). Maps, not objects: a
 * pick's tags are any saved text, and "constructor" or "__proto__" must not find something on Object.prototype.
 */
const TAG_RENAMES = new Map<string, string>([["must-do", "Must do"], ["groups", "For groups"], ["group-friendly", "For groups"], ["late-night", "Late night"]]);
/**
 * Old tags no longer offered: they keep showing, with their emoji, on picks that have them. Veg options stays itself
 * (vegetarian options isn't the same as Vegan-friendly).
 */
const OLD_TAGS = new Map<string, PickerTag>([["new", ["New", "🆕"]], ["walk-in", ["Walk-in", "🚶"]], ["veg options", ["Veg options", "🥗"]]]);

// The Finalize step (spec, Flow 1 step 4; Explore pack § 3). The database checks the same lists
// (public.theme_emojis(), public.theme_colors(), public.stack_categories_list(); 20261229000000_categories_20).
/** Sports' emoji: three balls, drawn as one cluster wherever a theme emoji shows (ThemeEmoji; Explore pack § 4). */
export const SPORTS_EMOJI = "⚾🏈🏀";
/** The 8 theme colours, in the Theme tab's order, with the names it shows. Lists use the same 8. */
export const THEME_COLOR_NAMES: Record<string, string> = {
  "#f6c45d": "Sunflower",
  "#ffb199": "Peach",
  "#ff9ecb": "Pink",
  "#c9b8ff": "Lilac",
  "#a9c7ff": "Sky",
  "#8fe0b8": "Mint",
  "#dde07c": "Lime",
  "#ff9d94": "Coral",
};
export const THEME_COLORS = Object.keys(THEME_COLOR_NAMES);
/** The 20 platform categories in their order, with their emoji and colours (Explore pack § 1). A Stack has up to 2. */
export const CATEGORIES: { name: string; emoji: string; color: string }[] = [
  { name: "Art & Design", emoji: "🎨", color: "#f6c45d" },
  { name: "Books & Writing", emoji: "📚", color: "#ffb199" },
  { name: "Business & Careers", emoji: "💼", color: "#ff9ecb" },
  { name: "Education", emoji: "🎓", color: "#c9b8ff" },
  { name: "Events", emoji: "🎟️", color: "#a9c7ff" },
  { name: "Fashion & Beauty", emoji: "👗", color: "#8fe0b8" },
  { name: "Film, TV & Audio", emoji: "🎬", color: "#dde07c" },
  { name: "Finance", emoji: "💰", color: "#ff9d94" },
  { name: "Food & Drink", emoji: "🍜", color: "#f6c45d" },
  { name: "Games", emoji: "🎮", color: "#ffb199" },
  { name: "Health & Fitness", emoji: "💪", color: "#ff9ecb" },
  { name: "Home", emoji: "🏡", color: "#c9b8ff" },
  { name: "Music", emoji: "🎧", color: "#a9c7ff" },
  { name: "News", emoji: "📰", color: "#8fe0b8" },
  { name: "Nature", emoji: "🌿", color: "#dde07c" },
  { name: "Family", emoji: "👨‍👩‍👧", color: "#ff9d94" },
  { name: "Beliefs", emoji: "🕊️", color: "#f6c45d" },
  { name: "Science & Tech", emoji: "🔬", color: "#ffb199" },
  { name: "Sports", emoji: SPORTS_EMOJI, color: "#ff9ecb" },
  { name: "Travel", emoji: "✈️", color: "#c9b8ff" },
];
/** The 20 theme emoji: the categories' emoji, in their order. Lists use the same 20. */
export const THEME_EMOJIS = CATEGORIES.map((c) => c.emoji);
export const PLACE_EMOJIS = ["✈️", "🍜"];
export const MAX_CATEGORIES = 2;
/** Explore's order for the categories: the list's own order. */
export const EXPLORE_CATS = CATEGORIES.map((c) => c.name);
/** A draft's saved categories: only the 20 (in any letter case), no repeats. */
export function categories20(cats: string[]) {
  const out: string[] = [];
  for (const c of cats) {
    const n = findCategory(c);
    if (n && !out.includes(n)) out.push(n);
  }
  return out;
}
/** A category's emoji and colour, as in the design. */
export const categoryStyle = (name: string) => {
  const c = CATEGORIES.find((x) => x.name === name);
  return { emoji: c?.emoji ?? THEME_EMOJIS[0], color: c?.color ?? THEME_COLORS[0] };
};
/** One of the 20 categories, matched in any letter case (for addresses like /explore?cat=food%20%26%20drink). */
export const findCategory = (name: string) => {
  const n = name.trim().toLowerCase();
  return CATEGORIES.find((c) => c.name.toLowerCase() === n)?.name ?? null;
};
export const MAX_CITY = 80;

/** The theme emoji a title suggests, from the 20 (🎨 when nothing matches). */
export function suggestEmoji(title: string) {
  const t = title.toLowerCase();
  // Only the 20 theme emoji (Explore pack § 3).
  const rules: [RegExp, string][] = [
    [/sport|nba|nfl|mlb|nhl|soccer|football|basketball|baseball|hockey|tennis|golf/, SPORTS_EMOJI],
    [/ramen|noodle|food|eat|restaurant|brunch|taco|coffee|caf[eé]|bar|drink|cocktail|wine|mezcal/, "🍜"],
    [/book|read|writ/, "📚"],
    [/travel|trip|city|spots|guide|beach|island|tropical/, "✈️"],
    [/fashion|outfit|beauty|style|etsy|shop|gift|finds/, "👗"],
    [/desk|tech|setup|science/, "🔬"],
    [/podcast|music|playlist|album/, "🎧"],
    [/film|movie|tv|show/, "🎬"],
    [/game/, "🎮"],
    [/art|design|gallery/, "🎨"],
  ];
  return rules.find(([re]) => re.test(t))?.[1] ?? "🎨";
}

/** The theme colour a title suggests: always the same one for the same title. */
export function suggestColor(title: string) {
  let h = 0;
  for (const c of title.trim()) h = (h * 31 + c.codePointAt(0)!) >>> 0;
  return THEME_COLORS[h % THEME_COLORS.length];
}
/** A Stack's theme as shown everywhere: its Finalize choice, or for one published before themes, the one its title suggests. */
export const stackTheme = (st: { title: string; theme_emoji?: string | null; theme_color?: string | null }) => ({
  emoji: st.theme_emoji ?? suggestEmoji(st.title),
  color: st.theme_color ?? suggestColor(st.title),
});

const TAG_INFO = new Map<string, { group: string; emoji: string; name: string }>([
  ...TAG_SCREENS.flatMap((sc) => sc.rows.flat().flatMap((c) => (typeof c === "string" ? [] : [[c[0].toLowerCase(), { group: sc.group, emoji: c[1], name: c[0] }] as const]))),
  ...PRICE_TAGS.map((p) => [p.toLowerCase(), { group: "price", emoji: "", name: p }] as const),
  ...RATING_TAGS.map((r) => [r, { group: "rating", emoji: "", name: r }] as const),
]);
/**
 * A tag's group (its screen's colour; "" for an old or typed one), emoji and name as shown: a picker tag keeps its
 * own spelling, an old one its new name (Must-do → Must do), an old one no longer offered its old emoji.
 */
export const tagInfo = (t: string) => {
  const k = t.trim().toLowerCase();
  const name = TAG_RENAMES.get(k)?.toLowerCase() ?? k;
  const old = OLD_TAGS.get(k);
  return TAG_INFO.get(name) ?? (old ? { group: "", emoji: old[1], name: old[0] } : { group: "", emoji: "", name: t.trim() });
};
/** Text with typed or pasted line breaks turned into spaces, as every field keeps it. */
export const oneLine = (t: string) => t.replace(/\s*[\r\n]+\s*/g, " ");
export const MAX_REPOST_NOTE = 500;

/**
 * A theme colour as #rrggbb, for the browser's theme-color (read most reliably as hex). Takes the app's oklch() theme
 * colours (and passes hex through); anything else comes back as it is.
 */
export function themeHex(color: string) {
  if (/^#[0-9a-f]{6}$/i.test(color)) return color.toLowerCase();
  const m = color.match(/^oklch\(\s*([\d.]+)(%?)\s+([\d.]+)\s+([\d.]+)\s*\)$/i);
  if (!m) return color;
  const L = parseFloat(m[1]) / (m[2] ? 100 : 1), C = parseFloat(m[3]), h = (parseFloat(m[4]) * Math.PI) / 180;
  const a = C * Math.cos(h), b = C * Math.sin(h);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const mm = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const lin = [
    4.0767416621 * l - 3.3077115913 * mm + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * mm - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * mm + 1.707614701 * s,
  ];
  const gamma = (x: number) => (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055);
  return "#" + lin.map((x) => Math.round(Math.min(1, Math.max(0, gamma(x))) * 255).toString(16).padStart(2, "0")).join("");
}
