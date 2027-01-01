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

/** What a Stack's tag says: whether its creator earns (`own`) and whether it's a remix of a tagged Stack (`carried`,
 *  down any chain of remixes). Null: no tag. */
export type Commission = { name: string; own: boolean; carried: boolean };

/** The tag for a published Stack, or null. A Stack with no links shows none. */
export function stackCommission(stack: Pick<Stack, "sections" | "author" | "earns_commission" | "commission_carried">): Commission | null {
  if (stackLinkKeys(stack.sections).length === 0) return null;
  const own = stack.earns_commission === true;
  const carried = stack.commission_carried === true;
  if (!own && !carried) return null;
  return { name: stack.author.name || stack.author.handle, own, carried };
}

/** The explainer's words. */
export function commissionWords(c: Commission): { title: string; body: string } {
  if (c.own && c.carried) {
    return {
      title: `${c.name} or the original creator may earn from some of these links`,
      body: `If you buy something through a link in this Stack, ${c.name} or the original creator may get a commission.`,
    };
  }
  if (c.own) {
    return {
      title: `${c.name} earns from some of these links`,
      body: `If you buy something through a link in this Stack, ${c.name} may get a commission.`,
    };
  }
  return {
    title: "The original creator may earn from some of these links",
    body: "This is a remix. If you buy something through a link that came from the original, its creator may get a commission.",
  };
}
