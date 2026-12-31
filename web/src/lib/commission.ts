import { textLinks } from "./format";
import type { Section, Stack } from "./types";

/**
 * "Earns commission" (commission pack, Javonie Dec 30; migration 20270125000000_earns_commission). A creator turns on
 * "I earn from links in this Stack" on Finalize (the only place; no pop-up), and readers see a small tag on the Stack. A remix whose links
 * came from a tagged Stack shows it too, naming the original creator. Saved picks get no note (Javonie Dec 30).
 */

/** One web address as a comparable key, as the database's link_key: lower case, no scheme, no "www.", no closing
 *  punctuation or slash. */
export function linkKey(url: string): string {
  return url
    .trim()
    .toLowerCase()
    .replace(/^(https?:\/\/)?(www\.)?/, "")
    .replace(/[.,;:!?)\]/]+$/, "");
}

type LinkLine = {
  text?: string | null;
  note?: string | null;
  link?: string | null;
  links?: { url: string }[] | null;
  textLinks?: { url: string }[] | null;
};

/** Every link in a Stack's sections, as keys (the database's stack_link_keys): each pick's links, its links on words
 *  or in the text, and web addresses typed in its heading or subheading. Sorted, no repeats. */
export function stackLinkKeys(sections: { lines: LinkLine[] }[] | Section[]): string[] {
  const keys = new Set<string>();
  const add = (u: string | null | undefined) => {
    const k = u ? linkKey(u) : "";
    if (k) keys.add(k);
  };
  for (const sec of sections as { lines: LinkLine[] }[]) {
    for (const l of sec.lines ?? []) {
      add(l.link);
      for (const x of l.links ?? []) add(x?.url);
      for (const x of l.textLinks ?? []) add(x?.url);
      for (const u of textLinks(`${l.text ?? ""} ${l.note ?? ""}`).links) add(u);
    }
  }
  return [...keys].sort();
}

/** What a Stack's tag says: whether its creator earns (`own`) and whether links an earlier creator earns from (through
 *  a remix, or a remix of a remix) are still in it (`origin`; `earners`: those creators' profile ids, nearest first).
 *  Null: no tag. */
export type Commission = { name: string; own: boolean; origin: boolean; earners: string[] };

/** The tag for a published Stack, or null. A Stack with no links shows none, whatever its answer. */
export function stackCommission(stack: Pick<Stack, "sections" | "author" | "earns_commission" | "origin_earners">): Commission | null {
  const keys = stackLinkKeys(stack.sections);
  const own = stack.earns_commission === true && keys.length > 0;
  // Earlier creators, nearest first, for the links of theirs still in this Stack.
  const earners: string[] = [];
  for (const k of keys) for (const id of stack.origin_earners?.[k] ?? []) if (!earners.includes(id)) earners.push(id);
  const origin = earners.length > 0;
  if (!own && !origin) return null;
  return { name: stack.author.name || stack.author.handle, own, origin, earners };
}

/** "A", "A and B", "A, B and C" (or "or"). */
function joinNames(names: string[], word: "and" | "or"): string {
  return names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} ${word} ${names[names.length - 1]}`;
}

/** The explainer's words, with the earlier creators' names once read (any that can't be read: "the original creator"). */
export function commissionWords(c: Commission, earlierNames: (string | null)[]): { title: string; body: string } {
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  let earlier = earlierNames.filter((n): n is string => !!n && n !== c.name);
  if (c.origin && earlier.length === 0 && !(c.own && earlierNames.some((n) => n === c.name))) earlier = ["the original creator"];
  const who = [...(c.own ? [c.name] : []), ...(c.origin ? earlier : [])];
  if (who.length === 0) who.push(c.name);
  const verb = who.length > 1 ? "earn" : "earns";
  return {
    title: `${cap(joinNames(who, "and"))} ${verb} from some of these links`,
    body: `If you buy something through a link in this Stack, ${joinNames(who, "or")} may get a commission.`,
  };
}
