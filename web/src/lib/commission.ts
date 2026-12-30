import { textLinks } from "./format";
import type { Section, Stack } from "./types";

/**
 * "Earns commission" (commission pack, Javonie Dec 30; migration 20270125000000_earns_commission). A creator answers
 * "Do you earn from any of these links?" on Finalize, and readers see a small tag on the Stack. A remix whose links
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

/**
 * Whether Finalize asks "Do you earn from any of these links?": only for a Stack with links; once per Stack, and again
 * only after a link was added or changed since a No. Never after a Yes.
 */
export function shouldAskCommission(earns: boolean | null | undefined, answered: string[] | null | undefined, keys: string[]): boolean {
  if (!keys.length || earns === true) return false;
  if (earns == null) return true;
  const was = new Set(answered ?? []);
  return keys.some((k) => !was.has(k));
}

/** What a Stack's tag says: whether its creator earns (`own`) and whether links copied from a tagged original are still
 *  in it (`originId`: the original, or null once it's gone; `origin` true either way). Null: no tag. */
export type Commission = { name: string; own: boolean; origin: boolean; originId: string | null };

/** The tag for a published Stack, or null. A Stack with no links shows none, whatever its answer. */
export function stackCommission(stack: Pick<Stack, "sections" | "author" | "forked_from_id" | "earns_commission" | "origin_links" | "origin_earns">): Commission | null {
  const own = stack.earns_commission === true && stackLinkKeys(stack.sections).length > 0;
  const origin = stack.origin_earns === true && (stack.origin_links?.length ?? 0) > 0;
  if (!own && !origin) return null;
  return { name: stack.author.name || stack.author.handle, own, origin, originId: origin ? stack.forked_from_id : null };
}

/** The explainer's words, with the original creator's name once it's read (null: "The original creator"). */
export function commissionWords(c: Commission, originName: string | null): { title: string; body: string } {
  const other = originName ?? "the original creator";
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  if (c.own && c.origin) {
    return {
      title: `${c.name} and ${other} earn from some of these links`,
      body: `If you buy something through a link in this Stack, ${c.name} or ${other} may get a commission.`,
    };
  }
  const who = c.own ? c.name : other;
  return {
    title: `${cap(who)} earns from some of these links`,
    body: `If you buy something through a link in this Stack, ${who} may get a commission.`,
  };
}
