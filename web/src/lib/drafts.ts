import type { SupabaseClient } from "@supabase/supabase-js";
import { cleanWhen } from "./dates";
import { categories20, lineFormat } from "./format";
import { adoptLegacyDrafts } from "./legacyDrafts";
import { readMentions } from "./mentions";
import type { Draft, EditTarget, Section, Visibility, TextLink } from "./types";

// Drafts live in their own owner-only table (migration 20261128000000_drafts). Their content is loose JSON in the
// shape the editor saves: what publish_draft() and publish_stack_edit() take, so a draft can be incomplete or over
// a limit until it's published.

/** The step a draft was saved at. "title" and "description" come from the older four-step editor (before Nov 29). */
export type DraftStep = "title" | "description" | "build" | "review";
export const DRAFT_STEPS: DraftStep[] = ["title", "description", "build", "review"];

/** The editor has two steps, Build and Finalize (create flow v4). Drafts saved at the older Title or Description step
 *  reopen on Build, as they're read; the saved row isn't rewritten until the draft is next saved. */
export type EditorStep = "build" | "review";
export const editorStep = (step: DraftStep | null | undefined): EditorStep => (step === "review" ? "review" : "build");

/**
 * What a drafts row's `content` holds. Every field may be missing in an older or partial draft.
 * `v`: 2 from Nov 27 on, when editing a published Stack got Finalize. An edit draft saved before (v 1 or none) holds
 * placeholder Finalize choices (no theme, no categories), not the person's: see editDraftToDraft.
 */
export type DraftContent = {
  v?: number;
  title?: string;
  description?: string;
  /** @mentions in the description (20261220000000_stack_mentions). */
  descriptionMentions?: unknown;
  sections?: Section[];
  tags?: string[];
  style?: Draft["style"];
  visibility?: Visibility;
  location?: string;
  theme?: { emoji?: unknown; color?: unknown } | null;
  isPlace?: boolean | null;
  categories?: string[];
  /** The editor menu's Bold (missing: on). */
  boldHeads?: boolean;
  /** "Do you earn from any of these links?" (missing: not asked yet) and the links it was answered for. */
  earns?: boolean | null;
  earnsLinks?: string[] | null;
};

export type DraftRecord = {
  id: string;
  content: DraftContent;
  step: DraftStep;
  edit_of: string | null;
  base_version: string | null;
  remixed_from: string | null;
  updated_at: string;
};

/** A draft as the Drafts lists show it. */
export type DraftSummary = {
  id: string;
  title: string;
  lineCount: number;
  editOf: string | null;
  visibility: Visibility;
  updatedAt: string;
  /** The theme picked in Finalize, if any (the profile tile's band; P4a). */
  theme: { emoji: string; color: string } | null;
  /** The first 3 lines with text, for the profile tile's preview (P4a). */
  preview: string[];
};

export const blankDraft = (): Draft => ({
  id: null,
  title: "",
  description: "",
  sections: [{ label: "", lines: [] }],
  tags: [],
  style: "numbered",
  forkedFromId: null,
  visibility: "public",
  location: "",
});

const asArray = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
const asString = (v: unknown) => (typeof v === "string" ? v : "");
const asVisibility = (v: unknown): Visibility => (v === "unlisted" || v === "private" ? v : "public");

/** Sections as stored (a stack's or a draft's) → the editor's. Lines saved before formats take the stack's style. */
export function toDraftSections(sections: unknown, style: Draft["style"]): Draft["sections"] {
  return asArray<Section>(sections).map((sec) => ({
    label: asString(sec?.label),
    lines: asArray<Section["lines"][number]>(sec?.lines).map((l) => ({
      text: asString(l?.text),
      link: asString(l?.link),
      note: asString(l?.note),
      format: lineFormat({ format: l?.format }, style),
      linkName: asString(l?.linkName),
      linkNames: l?.linkNames && typeof l.linkNames === "object" ? l.linkNames : {},
      ...(typeof l?.id === "string" ? { id: l.id } : {}),
      tags: asArray<unknown>(l?.tags).filter((t): t is string => typeof t === "string"),
      // Its date (10g), when it's a real one.
      ...(() => {
        const w = cleanWhen((l as { when?: unknown })?.when);
        return w ? { when: w } : {};
      })(),
      ...(Array.isArray(l?.links)
        ? { links: asArray<{ url?: unknown; name?: unknown }>(l.links).filter((x) => typeof x?.url === "string").map((x) => ({ url: x.url as string, name: asString(x.name) })) }
        : {}),
      ...(() => {
        const wl = asArray<Partial<TextLink>>(l?.textLinks)
          .filter((w) => (w?.in === "text" || w?.in === "note") && typeof w.url === "string" && w.url && (w.words === undefined || (typeof w.words === "string" && w.words)))
          .map((w) => ({
            in: w.in as TextLink["in"],
            at: typeof w.at === "number" ? w.at : 0,
            url: w.url as string,
            ...(typeof w.words === "string" ? { words: w.words } : {}),
            ...(typeof w.name === "string" && w.name.trim() ? { name: w.name } : {}),
          }));
        return wl.length ? { textLinks: wl } : {};
      })(),
      ...(() => {
        const ms = readMentions((l as { mentions?: unknown })?.mentions).filter((m) => m.in !== "description");
        return ms.length ? { mentions: ms } : {};
      })(),
      ...(() => {
        const urls = asArray<unknown>((l as { legacyUrls?: unknown })?.legacyUrls).filter((u): u is string => typeof u === "string");
        return urls.length ? { legacyUrls: urls } : {};
      })(),
    })),
  }));
}

/** A published stack's row → the editor's starting point (for editing it). */
export function stackToDraft(
  d: {
    title: string;
    description?: string;
    description_mentions?: unknown;
    sections: Section[];
    style: Draft["style"];
    forked_from_id: string | null;
    visibility?: Visibility;
    location?: string;
    theme_emoji?: string | null;
    theme_color?: string | null;
    is_place?: boolean;
    categories?: string[];
    bold_heads?: boolean;
    earns_commission?: boolean | null;
    commission_links?: string[] | null;
  },
  tags: string[],
): Draft {
  const sections = toDraftSections(d.sections, d.style);
  return {
    id: null,
    title: d.title,
    description: d.description ?? "",
    descriptionMentions: readMentions(d.description_mentions, "description"),
    sections: sections.length ? sections : blankDraft().sections,
    tags,
    style: d.style,
    forkedFromId: d.forked_from_id,
    visibility: d.visibility ?? "public",
    location: d.location ?? "",
    // The Finalize choices, so editing starts from them (a Stack from before themes gets the suggested one).
    theme: d.theme_emoji && d.theme_color ? { emoji: d.theme_emoji, color: d.theme_color } : null,
    isPlace: typeof d.is_place === "boolean" ? d.is_place : null,
    categories: d.categories ?? [],
    boldHeads: d.bold_heads !== false,
    earns: typeof d.earns_commission === "boolean" ? d.earns_commission : null,
    earnsLinks: Array.isArray(d.commission_links) ? d.commission_links : null,
  };
}

/** The content version that carries the editor's own Finalize choices (see DraftContent). */
export const DRAFT_VERSION = 2;

/**
 * An edits draft (unsaved edits to a published Stack) → the editor's starting point. Its title, description and picks
 * are the person's edits. Its Finalize choices are too when it was saved by the Finalize editor (v 2); a draft saved
 * before that has placeholders there, so it takes the published Stack's theme, place answer, city and categories.
 */
export function editDraftToDraft(r: DraftRecord, live: Draft): Draft {
  const read = recordToDraft(r);
  // Saved before the commission answer was kept on drafts: the published Stack's answer.
  const answer = r.content && "earns" in r.content ? {} : { earns: live.earns ?? null, earnsLinks: live.earnsLinks ?? null };
  const d = { ...read, ...answer, tags: live.tags };
  if ((r.content?.v ?? 0) >= DRAFT_VERSION) return d;
  return { ...d, theme: live.theme ?? null, isPlace: live.isPlace ?? null, location: live.location, categories: live.categories ?? [] };
}

/** A drafts row → the editor's starting point. */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Gives every line saved before picks had ids a `pendingId`, on the server, before the editor opens. The editor would
 * otherwise make a new id for such a line both while the server renders the page and again in the browser, and the
 * page would point at the server's (so the line couldn't be found to focus or drag). It isn't the line's `id`, so the
 * editor still sees an older line and converts it as before. Lines that have an id keep it.
 */
export function withPickIds(d: Draft): Draft {
  if (d.sections.every((sec) => sec.lines.every((l) => typeof l.id === "string" && UUID_RE.test(l.id)))) return d;
  return { ...d, sections: d.sections.map((sec) => ({ ...sec, lines: sec.lines.map((l) => (typeof l.id === "string" && UUID_RE.test(l.id) ? l : { ...l, pendingId: crypto.randomUUID() })) })) };
}

export function recordToDraft(r: DraftRecord): Draft {
  const c = r.content ?? {};
  const style = c.style === "bulleted" ? "bulleted" : "numbered";
  const sections = toDraftSections(c.sections, style);
  return {
    id: r.id,
    title: asString(c.title),
    description: asString(c.description),
    descriptionMentions: readMentions(c.descriptionMentions, "description"),
    sections: sections.length ? sections : blankDraft().sections,
    tags: asArray<unknown>(c.tags).filter((t): t is string => typeof t === "string"),
    style,
    forkedFromId: r.remixed_from,
    visibility: asVisibility(c.visibility),
    location: asString(c.location),
    // The editor keeps only the 20 emoji and 8 colours (CreateScreen's draftTheme) and categories20 only the 20.
    theme: typeof c.theme?.emoji === "string" && typeof c.theme?.color === "string" ? { emoji: c.theme.emoji, color: c.theme.color } : null,
    isPlace: typeof c.isPlace === "boolean" ? c.isPlace : null,
    categories: categories20(asArray<unknown>(c.categories).filter((t): t is string => typeof t === "string")),
    boldHeads: c.boldHeads !== false,
    earns: typeof c.earns === "boolean" ? c.earns : null,
    earnsLinks: asArray<unknown>(c.earnsLinks).filter((t): t is string => typeof t === "string"),
  };
}

/** Lines with text or a link, as the Drafts lists count them. */
function lineCount(c: DraftContent) {
  return asArray<Section>(c.sections).reduce(
    (n, sec) => n + asArray<Section["lines"][number]>(sec?.lines).filter((l) => asString(l?.text).trim() || asString(l?.note).trim() || asString(l?.link) || asArray(l?.tags).length).length,
    0,
  );
}

/** The first 3 lines with text (older and partial drafts included; anything malformed is skipped). */
function previewLines(c: DraftContent) {
  const out: string[] = [];
  for (const sec of asArray<Section>(c.sections))
    for (const l of asArray<Section["lines"][number]>(sec?.lines)) {
      const raw = asString(l?.text).trim() || asString(l?.note).trim() || asString(l?.link).trim();
      // As on a Stack: a pick (with an id) shows as typed; an older line's ** bold marks are dropped.
      const t = (typeof l?.id === "string" ? raw : raw.replace(/\*\*/g, "")).replace(/\s+/g, " ");
      if (t && out.length < 3) out.push(t);
    }
  return out;
}

const draftTheme = (c: DraftContent) =>
  c.theme && typeof c.theme.emoji === "string" && typeof c.theme.color === "string" && c.theme.emoji && c.theme.color
    ? { emoji: c.theme.emoji, color: c.theme.color }
    : null;

/** Your drafts, newest edited first. `strict`: a failed read throws instead of coming back empty (see fetchAuthorStacks). */
export async function fetchDrafts(sb: SupabaseClient, viewerId: string, strict = false): Promise<DraftSummary[]> {
  await adoptLegacyDrafts(sb, viewerId);
  const { data, error } = await sb
    .from("drafts")
    .select("id, content, edit_of, updated_at")
    .eq("owner_id", viewerId)
    .order("updated_at", { ascending: false });
  if (error && strict) throw error;
  return (data ?? []).map((r) => {
    const c = (r.content ?? {}) as DraftContent;
    return {
      id: r.id,
      title: asString(c.title),
      lineCount: lineCount(c),
      editOf: r.edit_of,
      visibility: asVisibility(c.visibility),
      updatedAt: r.updated_at,
      theme: draftTheme(c),
      preview: previewLines(c),
    };
  });
}

export async function fetchDraft(sb: SupabaseClient, viewerId: string, id: string): Promise<DraftRecord | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  await adoptLegacyDrafts(sb, viewerId);
  const { data } = await sb
    .from("drafts")
    .select("id, content, step, edit_of, base_version, remixed_from, updated_at")
    .eq("id", id)
    .eq("owner_id", viewerId)
    .maybeSingle();
  return (data as DraftRecord | null) ?? null;
}

/** Your unsaved edits to published stack `stackId`, if any. */
export async function fetchEditDraft(sb: SupabaseClient, viewerId: string, stackId: string): Promise<DraftRecord | null> {
  await adoptLegacyDrafts(sb, viewerId);
  const { data } = await sb
    .from("drafts")
    .select("id, content, step, edit_of, base_version, remixed_from, updated_at")
    .eq("edit_of", stackId)
    .eq("owner_id", viewerId)
    .maybeSingle();
  return (data as DraftRecord | null) ?? null;
}

export const deleteDraft = (sb: SupabaseClient, id: string) => sb.from("drafts").delete().eq("id", id);

/** One of your published stacks, for editing; null if it isn't yours or isn't published. */
export async function fetchEditTarget(sb: SupabaseClient, viewerId: string, id: string): Promise<{ target: EditTarget; live: Draft } | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [{ data }, { data: tags }] = await Promise.all([
    sb.from("stacks").select("*").eq("id", id).eq("author_id", viewerId).eq("status", "published").maybeSingle(),
    sb.from("stack_tags").select("tag").eq("stack_id", id),
  ]);
  if (!data) return null;
  const live = stackToDraft(data, (tags ?? []).map((t) => t.tag as string));
  return {
    target: {
      stackId: data.id,
      visibility: data.visibility ?? "public",
      // The version this edit begins from: edited_at moves on any change to the content, settings or privacy (V8);
      // before that migration, updated_at.
      baseVersion: data.edited_at ?? data.updated_at ?? null,
      live: { title: live.title, description: live.description, descriptionMentions: live.descriptionMentions, sections: live.sections },
      slug: data.slug ?? null,
    },
    live,
  };
}
