/**
 * Explore search: the one pick that explains why a Stack is in the results, shown under its title (Javonie, Dec 17).
 *
 * search_stacks (migrations 20270101000000_search_relevance, 20270102000000_search_text) finds and ranks the Stacks
 * but returns only the Stacks. The pick is chosen here, on the final results only (at most 50), from the sections each
 * result already carries: no second database request, and no second pass over every candidate.
 *
 * The matching rules are the database's, ported exactly (private.search_norm, search_words, search_strength):
 *   - lower-case, hyphens as spaces, runs of whitespace as one space, trimmed;
 *   - the query is split into at most 10 distinct words (from its first 100 characters);
 *   - a word is found literally (no pattern), then rated 3 whole word, 2 start of a word, 1 only inside a word;
 *   - a pick is its heading, and its note + tags (one field, as the database stores it).
 *
 * Choosing: the pick that explains the most query words, then the strongest match (per word, heading x3 or note/tags
 * x2, as the ranking weighs them), then the creator's order. Each pick is rated on its own heading, note and tags only,
 * so a word found on one pick never lends to another (coffee on a café and kid-friendly on a playground stay apart).
 *
 * No line when the title already explains the whole query (every word strong in the title), or when no pick has any
 * of the words (the match was the title, description, categories or the creator).
 */
import type { Line, StackRow } from "./types";

/** private.search_norm */
export function searchNorm(t: string | null | undefined) {
  return (t ?? "").toLowerCase().replace(/-/g, " ").replace(/\s+/g, " ").trim();
}

/** private.search_words: every run of characters that aren't letters or digits as one space, padded. */
export function searchWords(t: string) {
  return " " + t.replace(/[^\p{L}\p{N}]+/gu, " ") + " ";
}

/** private.search_strength: 3 whole word, 2 start of a word, 1 only inside a word, 0 not found. */
export function searchStrength(t: string, tw: string, w: string, ww: string) {
  if (!t || !t.includes(w)) return 0;
  if (ww === "") return 1;
  if (tw.includes(" " + ww + " ")) return 3;
  if (tw.includes(" " + ww)) return 2;
  return 1;
}

export type QueryWord = { w: string; ww: string };

/** The query's words, as search_stacks reads them. */
export function queryWords(q: string): QueryWord[] {
  const seen = new Set<string>();
  for (const w of searchNorm(q.slice(0, 100)).split(" ")) if (w) seen.add(w);
  return [...seen].slice(0, 10).map((w) => ({ w, ww: searchWords(w).trim() }));
}

export type PickMatch = {
  /** The pick's heading as the creator wrote it. */
  heading: string;
  /** Its shortest useful context when the heading alone doesn't explain the match: matching tags, else a piece of
   *  the note. Empty when the heading explains it. */
  context: string;
  /** The pick's place in the Stack (0-based, in reading order). */
  index: number;
};

type Field = { t: string; tw: string };
const field = (raw: string | null | undefined): Field => {
  const t = searchNorm(raw);
  return { t, tw: searchWords(t) };
};

/** A pick's note and tags as one field, as the database joins them (concat_ws(' | ', note, tags joined by ' | ')). */
const restText = (l: Line) => {
  const tags = Array.isArray(l.tags) && l.tags.length ? l.tags.join(" | ") : null;
  return [typeof l.note === "string" ? l.note : null, tags].filter((x) => x !== null).join(" | ");
};

/** The picks in reading order, as the database lists them (objects only, every section). */
function picksOf(stack: Pick<StackRow, "sections">): Line[] {
  const out: Line[] = [];
  for (const sec of Array.isArray(stack.sections) ? stack.sections : []) {
    if (!sec || typeof sec !== "object" || !Array.isArray(sec.lines)) continue;
    for (const l of sec.lines) if (l && typeof l === "object") out.push(l);
  }
  return out;
}

const NOTE_MAX = 60;
/** A piece of the note around the first word found in it, cut at word boundaries, with … where it was cut. */
function noteSnippet(note: string, words: QueryWord[]) {
  const text = note.replace(/\s+/g, " ").trim();
  if (text.length <= NOTE_MAX) return text;
  // Positions are found on the lower-cased, hyphens-as-spaces text, whose length matches the original's.
  const low = text.toLowerCase().replace(/-/g, " ");
  let at = -1;
  for (const { w } of words) {
    const i = low.indexOf(w);
    if (i >= 0 && (at < 0 || i < at)) at = i;
  }
  if (at < 0) return text.slice(0, NOTE_MAX).replace(/\s+\S*$/, "") + "…";
  let start = Math.max(0, at - 20);
  if (start > 0) {
    const sp = text.lastIndexOf(" ", at - 1);
    start = sp >= start - 10 && sp >= 0 ? sp + 1 : start;
  }
  let end = Math.min(text.length, start + NOTE_MAX);
  if (end < text.length) {
    const sp = text.lastIndexOf(" ", end);
    if (sp > at) end = sp;
  }
  return (start > 0 ? "…" : "") + text.slice(start, end).trim() + (end < text.length ? "…" : "");
}

/**
 * The pick to show under a search result's title, or null for none. `words`: queryWords(q), once per search.
 */
export function matchedPick(stack: Pick<StackRow, "title" | "sections">, words: QueryWord[]): PickMatch | null {
  if (!words.length) return null;
  const title = field(stack.title);
  // The title already explains the whole query: every word whole or at a word's start in it.
  if (words.every(({ w, ww }) => searchStrength(title.t, title.tw, w, ww) >= 2)) return null;

  let best: { index: number; explained: number; strength: number; h: number[]; r: number[] } | null = null;
  picksOf(stack).forEach((l, index) => {
    const head = field(l.text);
    const rest = field(restText(l));
    const h = words.map(({ w, ww }) => searchStrength(head.t, head.tw, w, ww));
    const r = words.map(({ w, ww }) => searchStrength(rest.t, rest.tw, w, ww));
    const explained = words.filter((_, i) => Math.max(h[i], r[i]) >= 1).length;
    if (!explained) return;
    const strength = words.reduce((sum, _, i) => sum + Math.max(h[i] * 3, r[i] * 2), 0);
    // Strictly better only, so on a tie the creator's earlier pick stays.
    if (!best || explained > best.explained || (explained === best.explained && strength > best.strength)) {
      best = { index, explained, strength, h, r };
    }
  });
  if (!best) return null;
  const { index, h, r } = best as { index: number; h: number[]; r: number[] };
  const pick = picksOf(stack)[index];
  const heading = (pick.text ?? "").trim();

  // The words this pick explains through its note or tags better than through its heading.
  const fromRest = words.filter((_, i) => r[i] > h[i]);
  if (!fromRest.length) return { heading, context: "", index };

  const parts: string[] = [];
  let left = fromRest;
  // Matching tags first, as written (Solo-friendly): short, and exactly what was searched.
  const tags = Array.isArray(pick.tags) ? pick.tags : [];
  const matchingTags = tags.filter((tag) => {
    const f = field(tag);
    return left.some(({ w, ww }) => searchStrength(f.t, f.tw, w, ww) >= 1);
  });
  if (matchingTags.length) {
    parts.push(...matchingTags);
    left = left.filter(({ w, ww }) => !matchingTags.some((tag) => searchStrength(field(tag).t, field(tag).tw, w, ww) >= 1));
  }
  // Then the note, for what the tags don't cover.
  const note = typeof pick.note === "string" ? pick.note : "";
  if (left.length && note.trim()) {
    const f = field(note);
    const inNote = left.filter(({ w, ww }) => searchStrength(f.t, f.tw, w, ww) >= 1);
    if (inNote.length) parts.push(noteSnippet(note, inNote));
  }
  return { heading, context: parts.join(" · "), index };
}
