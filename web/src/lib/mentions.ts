import type { Mention, MentionField } from "./types";
import { changeOf } from "./linkEdits";

/**
 * @mentions in a Stack (owner, Dec 13; migration 20261220000000_stack_mentions). The text stays plain: a mention is
 * kept apart from it, as { in, at, id, handle }: where its "@" is (UTF-16 code units, as the text box counts), the
 * account (stable through username changes) and the username as written. Only choosing a suggestion makes one; typing
 * "@name" by hand stays plain text.
 *
 * A mention lasts while "@{handle}" is still whole at its place (the database checks the same, public.clean_mentions):
 * - an edit before it moves it; an edit after it leaves it;
 * - an edit that touches its "@handle" (typing inside it, deleting part of it, replacing across it) removes it, and
 *   what's left is plain text;
 * - typing straight after it so it reads as a longer username ("@bob" → "@bobby") removes it too.
 *
 * Shown: as a link to the account's profile, under the account's current username (mention_handles), or as the plain
 * text written when the account is gone or hidden from the viewer.
 */

/** At most this many mentions in one field (as the database keeps). */
export const MAX_MENTIONS = 10;

/** A username: what can follow "@" (lowercase letters, digits, dots and underscores; 3–30). */
const HANDLE = /^[a-z0-9._]{3,30}$/;
/** A character that can't come right before a mention's "@" (so an email isn't one). */
const BEFORE = /[A-Za-z0-9._]/;
/** What can't come right after one: more of a username. */
const AFTER = /^([A-Za-z0-9]|[._][A-Za-z0-9])/;

/** The "@partial" being typed just before the caret, for suggestions: its start (the "@") and the partial. */
export function partialAt(text: string, caret: number): { start: number; q: string } | null {
  const m = /(^|[^a-zA-Z0-9._])@([a-zA-Z0-9._]{0,30})$/.exec(text.slice(0, caret));
  if (!m) return null;
  return { start: caret - m[2].length - 1, q: m[2].toLowerCase() };
}

/** Whether mention `m` is still whole in `text`. */
export function mentionFits(text: string, m: Pick<Mention, "at" | "handle">): boolean {
  if (!HANDLE.test(m.handle) || m.at < 0) return false;
  const end = m.at + 1 + m.handle.length;
  if (text.slice(m.at, end).toLowerCase() !== `@${m.handle}`) return false;
  if (m.at > 0 && BEFORE.test(text[m.at - 1])) return false;
  return !AFTER.test(text.slice(end, end + 2));
}

/** A field's mentions that still fit its text, once per place, in order, up to the limit. Others pass through. */
export function cleanMentions(ms: Mention[], field: MentionField, text: string): Mention[] {
  const mine = ms
    .filter((m) => m.in === field && mentionFits(text, m))
    .sort((a, b) => a.at - b.at)
    .filter((m, i, all) => i === 0 || all[i - 1].at !== m.at)
    .slice(0, MAX_MENTIONS);
  return [...ms.filter((m) => m.in !== field), ...mine];
}

/** A field's mentions after its text went from `a` to `b` (`caret`: where the caret is after the edit). */
export function moveMentions(ms: Mention[], field: MentionField, a: string, b: string, caret?: number): Mention[] {
  if (a === b || !ms.some((m) => m.in === field)) return ms;
  const { s, ea, eb } = changeOf(a, b, caret);
  const delta = eb - ea;
  const out: Mention[] = [];
  for (const m of ms) {
    if (m.in !== field) {
      out.push(m);
      continue;
    }
    const end = m.at + 1 + m.handle.length;
    // (Typed right before its "@" so it's no longer whole, "x@bob": cleanMentions drops it.)
    if (ea <= m.at) out.push({ ...m, at: m.at + delta });
    else if (s >= end) out.push(m);
    // Otherwise the edit touched its "@handle": it goes, its words stay.
  }
  return cleanMentions(out, field, b);
}

/** A mention made by choosing a suggestion for the "@partial" at `start`, up to the caret `end`: the new text (with
 *  "@handle " in its place), the field's mentions moved to match, and where the caret goes. */
export function insertMention(
  text: string,
  ms: Mention[],
  field: MentionField,
  start: number,
  end: number,
  who: { id: string; handle: string },
): { text: string; mentions: Mention[]; caret: number } {
  const handle = who.handle.toLowerCase();
  // One space after it, unless one is already there.
  const space = text[end] === " " ? "" : " ";
  const next = `${text.slice(0, start)}@${handle}${space}${text.slice(end)}`;
  const moved = moveMentions(ms, field, text, `${text.slice(0, start)}${text.slice(end)}`, start);
  const shifted = moved.map((m) => (m.in === field && m.at >= start ? { ...m, at: m.at + 1 + handle.length + space.length } : m));
  const mentions = cleanMentions([...shifted, { in: field, at: start, id: who.id, handle }], field, next);
  return { text: next, mentions, caret: start + 1 + handle.length + 1 };
}

/** A field as it's saved, without spaces at its ends (the database trims them), its mentions moved to match. */
export function trimMentions(text: string, ms: Mention[], field: MentionField): Mention[] {
  const lead = text.length - text.trimStart().length;
  const t = text.trim();
  return cleanMentions(
    ms.map((m) => (m.in === field ? { ...m, at: m.at - lead } : m)),
    field,
    t,
  );
}

/** Mentions read from stored JSON (a draft or a Stack), for one field or all: anything malformed is left out. */
export function readMentions(v: unknown, field?: MentionField): Mention[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter(
      (m): m is Mention =>
        !!m &&
        typeof m === "object" &&
        (m.in === "text" || m.in === "note" || m.in === "description") &&
        (!field || m.in === field) &&
        typeof m.at === "number" &&
        typeof m.id === "string" &&
        typeof m.handle === "string" &&
        HANDLE.test(m.handle),
    )
    .map((m) => ({ in: m.in, at: m.at, id: m.id, handle: m.handle }));
}

/** A piece of text: plain, or a mention (its account, the username written and where it sits). */
export type MentionPart = { text: string; mention?: { id: string; handle: string } };

/** Text split into plain runs and its mentions that still fit. */
export function mentionParts(text: string, ms: Mention[]): MentionPart[] {
  const fit = ms.filter((m) => mentionFits(text, m)).sort((a, b) => a.at - b.at);
  const out: MentionPart[] = [];
  let last = 0;
  for (const m of fit) {
    if (m.at < last) continue;
    if (m.at > last) out.push({ text: text.slice(last, m.at) });
    const end = m.at + 1 + m.handle.length;
    out.push({ text: text.slice(m.at, end), mention: { id: m.id, handle: m.handle } });
    last = end;
  }
  if (last < text.length) out.push({ text: text.slice(last) });
  return out;
}
