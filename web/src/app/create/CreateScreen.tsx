"use client";

import { Star, TagLabel } from "@/components/TagLabel";
import Link from "next/link";
import { useRouter } from "@/lib/router";
import { holdBackRefresh } from "@/lib/freshness";
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useAuth, useBack, useLeave, useToast } from "@/components/AppProviders";
import shell from "@/components/AppShell.module.css";
import { ShareSheet, systemShare } from "@/components/Share";
import { FeedCardPreview } from "@/components/StackCards";
import { sortTags } from "@/components/ThemedStack";
import { DRAFT_VERSION, type DraftStep, type EditorStep, editorStep } from "@/lib/drafts";
import { LinkedText, TagChips } from "@/components/StackView";
import {
  firstTextLink,
  linkDomain,
  linkShort,
  pickParts,
  type LinkSrc,
  oneLine,
  plainText,
  tagInfo,
  textLinks,
  CATEGORIES,
  categoryStyle,
  suggestEmoji,
  EXPLORE_CATS,
  MAX_CATEGORIES,
  MAX_CITY,
  PLACE_EMOJIS,
  THEME_COLORS,
  THEME_COLOR_NAMES,
  THEME_EMOJIS,
  MAX_DESCRIPTION,
  MAX_HEADING,
  MAX_ITEMS,
  MAX_LABEL,
  MAX_LINK_NAME,
  MAX_SECTIONS,
  MAX_SUBHEADING,
  MAX_TAG,
  MAX_TAGS,
  MAX_TITLE,
  isCost,
  PRICE_TAGS,
  RATING_TAGS,
  ratingOf,
  TAG_SCREENS,
} from "@/lib/format";
import { PROFILE_STALE } from "@/lib/navFlags";
import { createClient } from "@/lib/supabase/client";
import { fetchStack } from "@/lib/queries";
import { useVisibility } from "@/lib/store";
import { useVisibilityEditor } from "@/components/Visibility";
import { cleanWhen, isoDay, whenLabel, type When } from "@/lib/dates";
import { clearGuestDraft, readGuestDraft, writeGuestDraft } from "@/lib/guestDraft";
import { CalendarIcon, DatePanel } from "./DatePanel";
import dp from "./DatePanel.module.css";
import { applyChange, cleanLink, countedLength, dbLength, isTypedLink, linkAt, longLinks, moveLinks, sheetUrl, trimField, typedAt, typedUrls, MAX_LINK_WORDS } from "@/lib/linkEdits";
import { insertMention, moveMentions, partialAt, readMentions, trimMentions } from "@/lib/mentions";
import { MentionList, useMentionSearch, type Person } from "@/components/Mentions";
import type { Draft, DraftLine, EditTarget, Mention, PickLink, Stack, Visibility, TextLink } from "@/lib/types";
import p from "../profile/Profile.module.css";
import s from "./Create.module.css";
import b from "@/components/Buckets.module.css";
import bt from "@/components/BucketTools.module.css";
import { Grip } from "@/components/BucketTools";
import { stackPath } from "@/lib/links";
import { ThemeEmoji } from "@/components/ThemeEmoji";
import { useEditorTips } from "@/lib/editorTips";
import { CoinIcon } from "@/components/Commission";
import { stackLinkKeys } from "@/lib/commission";
import EditorTips from "./EditorTips";
import { usePullToClose } from "@/lib/usePullToClose";
import { useSheetFocus } from "@/lib/useSheetFocus";
import { FOCUSABLE } from "@/components/AuthSheet";
import { useMediaQuery } from "@/lib/useMediaQuery";
import { fitItem, readInline, readList, type FitNotes, type PastedList } from "@/lib/smartPaste";

type Step = EditorStep;
/** A pick is numbered or bulleted; there are no paragraphs or bold lines (spec, Content rules). */
type ListFormat = "num" | "bullet";
/**
 * A pick being edited: its stable id, heading (`text`), optional subheading (`sub`), up to 2 links (each with an
 * optional name for its button) and up to 3 tags.
 */
type EditLink = { url: string; name: string };
type Line = {
  id: string;
  text: string;
  sub: string;
  format: ListFormat;
  tags: string[];
  legacyUrls?: string[];
  /** Its links, kept apart from the text (docs/party-mode-build-plan.md › 10d–10e): on words, or in the text at a
   *  place. An older pick's separate links come in as links in the text at the end of its subheading. */
  textLinks: TextLink[];
  /** When it happens (10g); set in the Date panel (10h). */
  when?: When;
  /** @mentions in its heading (`in: "text"`) and subheading (`in: "note"`), chosen from suggestions (lib/mentions.ts). */
  mentions: Mention[];
};
type Sec = { id: string; headed: boolean; label: string; lines: Line[] };
// `tags` here are the stack's own (older) tags, which aren't edited here; a pick's tags are on the pick.
type Work = {
  title: string;
  description: string;
  /** @mentions in the description. */
  descMentions: Mention[];
  tags: string[];
  visibility: Visibility;
  location: string;
  sections: Sec[];
  /** Finalize: the theme the author picked (null: suggested from the title). */
  theme: { emoji: string; color: string } | null;
  /** Finalize: whether it's about a place (null: not answered yet, guessed from the theme and city). */
  isPlace: boolean | null;
  /** Finalize: up to 2 of the 12 categories. */
  categories: string[];
  /** The menu's Bold (Javonie, Dec 27): item headings bold (the default) or not. Only item headings: the title,
   *  description and section headings stay as they are. */
  boldHeads: boolean;
  /** Finalize's "I earn from links in this Stack" (commission pack): off unless turned on. */
  earns: boolean;
};
type Sel = { kind: "line" | "sec"; id: string } | null;
/** Where a removed pick was, so Undo can put it back there. */
/** One step for Undo or Redo: the Build content as it was, and what was open and where the caret was. */
type Snap = {
  content: { title: string; description: string; descMentions: Mention[]; sections: Sec[] };
  sel: Sel;
  focus: { fid: string; at: number | null } | null;
  /** A typing step: its field's key, and whether the typing left the field empty. */
  typing?: string;
  emptied?: boolean;
};
/** The editing session's history: steps to undo and to redo; the typing burst in progress (its field, the time of its
 *  last keystroke, whether that left the field empty); and the state last recorded from (to record a change once). */
type History = {
  past: Snap[];
  future: Snap[];
  burst: { key: string; at: number; empty: boolean } | null;
  from: Work | null;
  /** Each field's latest words, not counting the steps of deleting them (each shorter and the start of the one before):
   *  what a cleared and deleted pick or heading comes back with. */
  kept: Map<string, string>;
};
const MAX_UNDO = 30;
const contentKey = (c: { title: string; description: string; descMentions: Mention[]; sections: Sec[] }) => JSON.stringify([c.title, c.description, c.descMentions, c.sections]);
/** Which accounts a field mentions, for Undo's "is this typing?": choosing a mention is its own step. */
const mentionsKey = (ms: Mention[]) => JSON.stringify(ms.map((m) => [m.in, m.id]));

/**
 * What kind of step a change to the Stack is, for Undo: none (only Finalize's choices changed), typing in one field
 * (`key` names it: "title", "desc", "{section id}:label", "{pick id}:text" or "{pick id}:sub"; `empty` when it's left
 * empty), or anything else, one action (with the picks and sections it removed).
 */
function stepKind(a: Work, b: Work): { typing: true; key: string; empty: boolean; from: string; to: string } | { typing: false; removed: string[] } | null {
  if (a.title === b.title && a.description === b.description && a.descMentions === b.descMentions && a.sections === b.sections) return null;
  const textOnly =
    mentionsKey(a.descMentions) === mentionsKey(b.descMentions) &&
    a.sections.length === b.sections.length &&
    a.sections.every((x, i) => {
      const y = b.sections[i];
      return (
        x.id === y.id &&
        x.headed === y.headed &&
        x.lines.length === y.lines.length &&
        x.lines.every((l, j) => {
          const m = y.lines[j];
          return (
            l.id === m.id &&
            l.format === m.format &&
            JSON.stringify(l.tags) === JSON.stringify(m.tags) &&
            linksKey(l) === linksKey(m) &&
            mentionsKey(l.mentions) === mentionsKey(m.mentions) &&
            JSON.stringify(l.when ?? null) === JSON.stringify(m.when ?? null)
          );
        })
      );
    });
  if (textOnly) {
    const changed: { key: string; from: string; to: string }[] = [];
    if (a.title !== b.title) changed.push({ key: "title", from: a.title, to: b.title });
    if (a.description !== b.description) changed.push({ key: "desc", from: a.description, to: b.description });
    a.sections.forEach((x, i) => {
      const y = b.sections[i];
      if (x.label !== y.label) changed.push({ key: `${x.id}:label`, from: x.label, to: y.label });
      x.lines.forEach((l, j) => {
        const m = y.lines[j];
        if (l.text !== m.text) changed.push({ key: `${l.id}:text`, from: l.text, to: m.text });
        if (l.sub !== m.sub) changed.push({ key: `${l.id}:sub`, from: l.sub, to: m.sub });
      });
    });
    if (!changed.length) return null;
    if (changed.length === 1) return { typing: true, ...changed[0], empty: !changed[0].to.trim() };
  }
  const after = new Set(b.sections.flatMap((x) => [x.headed ? x.id : "", ...x.lines.map((l) => l.id)]));
  const removed = a.sections.flatMap((x) => [x.headed ? x.id : "", ...x.lines.map((l) => l.id)]).filter((id) => id && !after.has(id));
  return { typing: false, removed };
}

/** The last thing removed on Build, for the toolbar's Undo (Q3, agreed Nov 29): a pick, or a section heading. */
/** Return, from a key press or from a phone keyboard's input event, but not while composing (IME). */
/** What Return does (moving the caret to another field) runs just after the key's event, not inside it: an iPhone can
 *  still be finishing that key (applying an autocorrection to the field being left), and moving the focus in the middle
 *  of it froze Safari (the keyboard, then the whole page) after Return in a pick's heading (Jan 1 2027). */
const afterKey = (fn: () => void) => void setTimeout(fn, 0);
const isReturnKey = (e: React.KeyboardEvent) => e.key === "Enter" && !e.nativeEvent.isComposing && e.keyCode !== 229;
/** A return that arrived as an input event (phone keyboards): "return" to act on it, "composing" (IME) to ignore it
 *  entirely, so nothing moves, is added, is removed or is written. Null for any other input. */
const returnInput = (e: React.ChangeEvent): "return" | "composing" | null => {
  const ne = e.nativeEvent as InputEvent;
  if (ne.inputType !== "insertParagraph" && ne.inputType !== "insertLineBreak") return null;
  return ne.isComposing ? "composing" : "return";
};
/** Backspace with the caret at the very start of an empty field. */
const isBackspaceOnEmpty = (e: React.KeyboardEvent<HTMLTextAreaElement>) => e.key === "Backspace" && !e.nativeEvent.isComposing && e.currentTarget.value === "" && e.currentTarget.selectionStart === 0;
type Pick = ListFormat | "section";
type SaveState = "idle" | "saving" | "saved" | "error" | "over";
/** The Add link / Edit link sheet for a pick: `index` is the link being edited, or null to add one. */
/** The link sheet: adding a link (`index` null) on `words`, or in the text at `at`; or editing a pick's link `index`. */
type LinkSheet = {
  lineId: string;
  index: number | null;
  field: "text" | "sub";
  at: number;
  words?: string;
  url: string;
  name: string;
  reselect: boolean;
  /** Editing a web address typed or pasted into the words (Javonie, Dec 29): saving rewrites it there. */
  typed?: { at: number; raw: string };
};
/**
 * The link menu (Javonie, Dec 29, like Apple Notes): a closed item's link pencil (on a phone, tapping the link) shows
 * its full address, then Open, Edit, Copy and Remove. `index`: one of the item's links; `typed`: an address typed or
 * pasted in the words. `top`/`left`: where it sits in the item's row.
 */
type LinkMenu = { lineId: string; field: "text" | "sub"; href: string; index: number | null; typed?: { at: number; raw: string }; top: number; left: number };
/** The link menu's width (narrower on a narrow card). */
const LINK_MENU_W = 260;
/** Where the caret (or selection) was last in an open pick's heading or subheading. */
type Caret = { id: string; field: "text" | "sub"; start: number; end: number };
const fieldKey = (f: "text" | "sub") => (f === "text" ? "text" : "note");

/** Under the @mention suggestions (owner, Dec 13: a mention doesn't imply endorsement). */
const MENTION_NOTE = "They'll be notified when you publish. A mention doesn't mean they endorse this Stack.";

/** Two steps (create flow v4, agreed Nov 29): Build, with the title and description at its top, then Finalize. */
/** The tag on `tags` that `t` would swap out: another of Free and the prices, or another rating (owner, Dec 27). */
const oneOf = (tags: string[], t: string) =>
  [isCost, (x: string) => ratingOf(x) > 0].map((inSet) => (inSet(t) ? tags.find((x) => x.toLowerCase() !== t.toLowerCase() && inSet(x)) : undefined)).find(Boolean);

/** The formats in the toolbar, then Section. */
const FORMATS: [Pick, string, React.ReactNode][] = [
  [
    "section",
    "Section",
    <svg key="i" width="22" height="16" viewBox="0 0 22 16" fill="none" aria-hidden>
      <rect x="1" y="2" width="3" height="12" rx="1.5" fill="var(--accent)" />
      <path d="M8 5h13M8 11h9" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
    </svg>,
  ],
  [
    "num",
    "Numbered",
    <svg key="i" width="22" height="16" viewBox="0 0 22 16" fill="none" aria-hidden>
      <text x="1" y="7" fontSize="7" fontWeight="700" fill="currentColor" fontFamily="IBM Plex Mono, monospace">
        1
      </text>
      <text x="1" y="15" fontSize="7" fontWeight="700" fill="currentColor" fontFamily="IBM Plex Mono, monospace">
        2
      </text>
      <path d="M8 4.5h13M8 12.5h13" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>,
  ],
  [
    "bullet",
    "Bulleted",
    <svg key="i" width="22" height="16" viewBox="0 0 22 16" fill="none" aria-hidden>
      <circle cx="3" cy="4.5" r="2" fill="var(--accent)" />
      <circle cx="3" cy="12.5" r="2" fill="var(--accent)" />
      <path d="M8 4.5h13M8 12.5h13" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>,
  ],
];
const UNTITLED = "Untitled draft";
/** Marks the editor's guard entry in the browser's history (Back, Q8). */
const GUARD = "stackEditorGuard";
/** Finalize › Privacy, worded as in the design. */
const FINAL_PRIVACY: [Visibility, string, string][] = [
  ["public", "Public", "Anyone can find it on your profile and in search"],
  ["unlisted", "Invite Only", "Hidden from your profile and discovery. Anyone with the link can view."],
  ["private", "Private", "Only you can view it"],
];
/** Finalize's settings bar (create flow v4, V6): the tabs, the colour names its Theme tab shows (as in the design) and
 *  how its Privacy tab reads. */
type FinTab = "theme" | "privacy" | "category" | "location";
const COLOUR_NAMES = THEME_COLOR_NAMES;
const PRIVACY_TAB: Record<Visibility, string> = { public: "🌐 Public", unlisted: "🔗 Invite Only", private: "🔒 Private" };
const PANEL_TITLES: Record<FinTab, string> = { theme: "Theme", privacy: "Who can see this", category: "Category", location: "Location" };
const FULL_CATEGORIES = "Pick up to 2 categories. Remove one first.";
const FULL_ITEMS = `${MAX_ITEMS} of ${MAX_ITEMS} items · remove one to add another`;
const FULL_SECTIONS = `A Stack can have up to ${MAX_SECTIONS} sections.`;
/** Links per pick in all (the database's limit, 20261218000000_text_links). */
const MAX_TEXT_LINKS = 3;
const FULL_LINKS = `A pick can have up to ${MAX_TEXT_LINKS} links. Remove one to add another.`;
/** A pick's links in all: those made with Link and web addresses typed or pasted into its words (owner, Dec 27). */
const linkCount = (l: Line) => l.textLinks.length + typedUrls(l.text).length + typedUrls(l.sub).length;

let nextId = 1;
const uid = () => `k${nextId++}`;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** A heading's or subheading's text split into runs, `link` on the words that are a link's (Javonie, Jan 2 2027: blue
 *  while written). Only links on words the field still holds where they were put; a pasted address stays plain text. */
function wordRuns(text: string, links: TextLink[], key: TextLink["in"]): { text: string; link?: true }[] {
  const spans = links
    .filter((k) => k.in === key && k.words && text.slice(k.at, k.at + k.words.length) === k.words)
    .map((k) => [k.at, k.at + k.words!.length] as const)
    .sort((a, b) => a[0] - b[0]);
  const out: { text: string; link?: true }[] = [];
  let last = 0;
  for (const [a, b] of spans) {
    if (a < last) continue;
    if (a > last) out.push({ text: text.slice(last, a) });
    out.push({ text: text.slice(a, b), link: true });
    last = b;
  }
  if (last < text.length) out.push({ text: text.slice(last) });
  return out;
}
const newLine = (format: ListFormat = "num"): Line => ({ id: crypto.randomUUID(), text: "", sub: "", format, tags: [], textLinks: [], mentions: [] });
const isEmpty = (l: Line) => !l.text.trim() && !l.sub.trim() && !l.textLinks.length && !l.tags.length;
const linkLabel = (k: { url: string; name?: string }) => k.name?.trim() || linkShort(k.url);
/** A pick's links for Undo's "is this typing?": which links, not where (typing that moves a link is part of it). */
const linksKey = (l: Line) => JSON.stringify(l.textLinks.map((k) => [k.in, k.url, k.name ?? "", !!k.words]));
/** An older pick's separate links → links in the text at the end of its subheading (owner, Dec 13), up to 3 in all. */
const asTextLinks = (sub: string, links: EditLink[], kept: TextLink[]): TextLink[] =>
  [...kept, ...links.filter((k) => !kept.some((x) => x.url === k.url)).map((k): TextLink => ({ in: "note", at: sub.length, url: k.url, ...(k.name.trim() ? { name: k.name.trim() } : {}) }))].slice(0, MAX_TEXT_LINKS);
/** A saved line's links: its `links`, or an older line's single `link`. */
const savedLinks = (l: DraftLine): EditLink[] =>
  (Array.isArray(l.links) ? l.links : l.link ? [{ url: l.link, name: l.linkName ?? "" }] : []).filter((k: PickLink) => typeof k?.url === "string" && k.url).map((k: PickLink) => ({ url: k.url, name: k.name ?? "" }));
/** Smart paste's clipboard (its box and its tip). */
const clipboardIcon = (size: number) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <rect x="6" y="4.5" width="12" height="16" rx="2.5" />
    <path d="M9.5 4.5V3.8A.8.8 0 0 1 10.3 3h3.4a.8.8 0 0 1 .8.8v.7M9.5 11h5M9.5 14.5h5" />
  </svg>
);
const linkIcon = (size: number) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1.2 1.2" />
    <path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1.2-1.2" />
  </svg>
);

/**
 * A saved line → a pick. A pick saved by this editor (it has an id and is numbered or bulleted) comes back exactly
 * as it was: a heading that names a website ("Ramen at fuunji.jp") stays as typed.
 *
 * Only lines from before picks (spec, Existing content) are converted: paragraphs and bold lines become bulleted
 * picks, ** marks and line breaks go, and an older line's separate detail becomes its subheading. Web addresses
 * typed into its text become its links, up to 3 with the line's own link (and keep their names), in the text at the
 * end of its subheading (10e). Any more stay in
 * the heading, and are listed for the owner to resolve (`legacyUrls`). Nothing is cut: anything over a limit is
 * listed too.
 */
function toPick(l: DraftLine): Line {
  // Old tags under their new names (Must-do → Must do; owner, Dec 11), once each, in picker order.
  const tags = sortTags([...new Set((l.tags ?? []).filter((t) => t.trim()).map((t) => tagInfo(t).name))]);
  if (l.id && UUID.test(l.id) && (l.format === "num" || l.format === "bullet")) {
    const sub = l.note ?? "";
    return {
      id: l.id,
      text: l.text ?? "",
      sub,
      format: l.format,
      tags,
      ...(l.legacyUrls?.length ? { legacyUrls: l.legacyUrls } : {}),
      textLinks: asTextLinks(sub, savedLinks(l), Array.isArray(l.textLinks) ? l.textLinks.map((w) => ({ ...w })) : []),
      mentions: readMentions(l.mentions).filter((m) => m.in !== "description"),
      ...(cleanWhen(l.when) ? { when: cleanWhen(l.when)! } : {}),
    };
  }
  let text = oneLine(plainText(l.text ?? "")).trim();
  const links = savedLinks(l);
  while (links.length < MAX_TEXT_LINKS) {
    const next = firstTextLink(text);
    if (!next) break;
    text = next.rest;
    if (!links.some((k) => k.url === next.href)) links.push({ url: next.href, name: l.linkNames?.[next.href] ?? "" });
  }
  const legacyUrls = textLinks(text).links;
  const sub = oneLine(l.note ?? "").trim();
  return {
    // An older line's new id comes from the server page (withPickIds), so the server and the browser agree on it.
    id: l.id && UUID.test(l.id) ? l.id : l.pendingId && UUID.test(l.pendingId) ? l.pendingId : crypto.randomUUID(),
    text,
    sub,
    format: l.format === "num" ? "num" : "bullet",
    tags,
    ...(legacyUrls.length ? { legacyUrls } : {}),
    textLinks: asTextLinks(sub, links, []),
    // An older line's text was rewritten above, so it has no mentions (none were saved before them either).
    mentions: [],
    ...(cleanWhen(l.when) ? { when: cleanWhen(l.when)! } : {}),
  };
}

/**
 * What a pick needs before it can be published, shown in red under it on Build (the full list comes on Finalize):
 * a heading, text within the limits, and web addresses from an older version moved out of the heading. `editing`
 * leaves out what the live counters already say.
 */
function pickNotes(l: Line, editing: boolean): string[] {
  if (isEmpty(l)) return [];
  const out: string[] = [];
  const h = countedLength(l.text);
  const sb = countedLength(l.sub);
  if (!l.text.trim()) out.push("Needs a heading.");
  if (!editing && h > MAX_HEADING) out.push(`heading ${h}/${MAX_HEADING} · ${h - MAX_HEADING} over`);
  if (!editing && sb > MAX_SUBHEADING) out.push(`subheading ${sb}/${MAX_SUBHEADING} · ${sb - MAX_SUBHEADING} over`);
  if (l.tags.length > MAX_TAGS) out.push(`${l.tags.length} tags · remove ${l.tags.length - MAX_TAGS}`);
  const lc = linkCount(l);
  if (lc > MAX_TEXT_LINKS) out.push(`${lc} links · remove ${lc - MAX_TEXT_LINKS}`);
  // Linked words stretched past 80 characters while typing (counted as the database counts them): kept, and said
  // here until shortened or unlinked (shown while editing too: no live counter covers them).
  for (const k of longLinks(l.textLinks)) out.push(linkWordsNote(k.words!));
  const left = leftoverUrls(l);
  if (left.length)
    out.push(
      `Still has ${left.length === 1 ? "a web address" : `${left.length} web addresses`} from an older version (${left.map(linkDomain).join(", ")}). Make ${left.length === 1 ? "it a link or remove it" : "them links or remove them"} (up to ${MAX_TEXT_LINKS} links per item).`,
    );
  return out;
}

/** What a pick says about linked words over the limit. */
function linkWordsNote(words: string) {
  const n = dbLength(words.trim());
  const start = [...words.trim()].slice(0, 24).join("");
  return `Linked words “${start}${n > 24 ? "…" : ""}” are ${n}/${MAX_LINK_WORDS} characters · ${n - MAX_LINK_WORDS} over. Shorten them or remove the link.`;
}

/** Web addresses from an older line that are still in a pick's heading. */
const leftoverUrls = (l: Line) => (l.legacyUrls?.length ? textLinks(l.text).links.filter((u) => l.legacyUrls!.includes(u)) : []);

/**
 * Undo for a deleted pick: puts back just that pick, after the pick that was above it (or before the one that was
 * below it, or in its section), into the stack as it is now, so edits made since are kept.
 */

/**
 * Undo for a removed section title: puts back just the title. The picks that joined the section above get it
 * back, from the first of them still there to the end of that section (picks added among them since go with them);
 * other edits are kept.
 */

/** A drag in progress (V4): the row being dragged (a pick or a section heading), its place and the place it would
 *  land among the rows (picks and headings, top to bottom), how far it has moved, and every row's place and height
 *  (in the scroll area's content) when the drag started. */
type Drag = {
  id: string;
  from: number;
  to: number;
  dy: number;
  h: number;
  /** How far the rows it passes slide: its height and the space below it. */
  step: number;
  rows: { id: string; top: number; height: number }[];
  startY: number;
  bodyTop: number;
};

/**
 * Moves one row, a pick or a section heading, to a new place among all the rows (V4, agreed Nov 30). A heading moves by
 * itself: the picks below each heading are its picks, so moving it changes which picks it holds. Picks above the first
 * heading are ungrouped. Ids, text, links and tags are untouched.
 */
function reorderRows(w: Work, id: string, to: number): Work {
  type Row = { kind: "sec"; sec: Sec } | { kind: "line"; line: Line };
  const rows: Row[] = [];
  for (const sec of w.sections) {
    if (sec.headed) rows.push({ kind: "sec", sec });
    for (const line of sec.lines) rows.push({ kind: "line", line });
  }
  const from = rows.findIndex((r) => (r.kind === "sec" ? r.sec.id : r.line.id) === id);
  if (from < 0 || from === to) return w;
  const [moved] = rows.splice(from, 1);
  rows.splice(Math.max(0, Math.min(to, rows.length)), 0, moved);
  const first = w.sections[0];
  const secs: Sec[] = [];
  let cur: Sec = { id: first.headed ? uid() : first.id, headed: false, label: "", lines: [] };
  for (const r of rows) {
    if (r.kind === "sec") {
      secs.push(cur);
      cur = { ...r.sec, lines: [] };
    } else cur.lines.push(r.line);
  }
  secs.push(cur);
  // The ungrouped part at the top goes when it has no picks (there's always at least one section).
  const out = secs.filter((x, i) => x.headed || x.lines.length || (i === 0 && secs.length === 1));
  return { ...w, sections: out.length ? out : [{ id: first.id, headed: false, label: "", lines: [] }] };
}

/** Removes a section's heading: its picks join the section above, or stay at the top without a heading. */
function mergeHeading(w: Work, id: string): Work {
  const i = w.sections.findIndex((x) => x.id === id);
  if (i < 0) return w;
  if (i === 0) return { ...w, sections: w.sections.map((x, k) => (k === 0 ? { ...x, headed: false, label: "" } : x)) };
  const secs = w.sections.map((x) => ({ ...x, lines: [...x.lines] }));
  secs[i - 1].lines.push(...secs[i].lines);
  secs.splice(i, 1);
  return { ...w, sections: secs };
}

/** Where a textarea's caret is on screen (its line's top and bottom). With the caret at the end of the text, as while
 *  typing on, it's on the field's last line, read from the field's own box (the fields grow to fit their text). Only a
 *  caret inside the text is measured with a hidden copy of the field's text up to the caret, styled like the field:
 *  adding that copy to the page makes the whole page lay out again, which on every key froze typing on iPhone, where
 *  the open item sits just above the keyboard (Javonie, Dec 24). */
function caretRect(el: HTMLTextAreaElement): { top: number; bottom: number } {
  const cs = getComputedStyle(el);
  const end = el.selectionEnd ?? el.value.length;
  if (end >= el.value.length && el.scrollHeight <= el.clientHeight + 1) {
    const r = el.getBoundingClientRect();
    const bottom = r.bottom - parseFloat(cs.borderBottomWidth) - parseFloat(cs.paddingBottom);
    const h = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.2 || 20;
    return { top: bottom - h, bottom };
  }
  const copy = document.createElement("div");
  for (const p of [
    "boxSizing",
    "width",
    "paddingTop",
    "paddingRight",
    "paddingBottom",
    "paddingLeft",
    "borderTopWidth",
    "borderLeftWidth",
    "borderRightWidth",
    "fontFamily",
    "fontSize",
    "fontWeight",
    "letterSpacing",
    "lineHeight",
    "textTransform",
    "wordSpacing",
    "textIndent",
  ] as const)
    copy.style[p] = cs[p];
  copy.style.position = "absolute";
  copy.style.visibility = "hidden";
  copy.style.whiteSpace = "pre-wrap";
  copy.style.overflowWrap = "break-word";
  copy.style.top = "0";
  copy.style.left = "-9999px";
  copy.textContent = el.value.slice(0, el.selectionEnd ?? el.value.length);
  const mark = document.createElement("span");
  mark.textContent = "\u200b";
  copy.appendChild(mark);
  document.body.appendChild(copy);
  const top = mark.offsetTop,
    h = mark.offsetHeight || parseFloat(cs.lineHeight) || 20;
  copy.remove();
  const r = el.getBoundingClientRect();
  return { top: r.top + top - el.scrollTop, bottom: r.top + top - el.scrollTop + h };
}

/** A section heading turned into the pick `l` in its place: its own picks join the section above, after `l`. */
function headingToPick(w: Work, id: string, l: Line): Work {
  const i = w.sections.findIndex((x) => x.id === id);
  if (i < 0) return w;
  const at = i === 0 ? 0 : w.sections[i - 1].lines.length;
  const merged = mergeHeading(w, id);
  const k = i === 0 ? 0 : i - 1;
  return { ...merged, sections: merged.sections.map((x, j) => (j === k ? { ...x, lines: [...x.lines.slice(0, at), l, ...x.lines.slice(at)] } : x)) };
}

/**
 * A draft's theme as the editor can use it: one of the 8 colours with one of the 20 emoji. Anything else (a draft kept
 * in a browser from before) gets the first of each in its place.
 */
function draftTheme(t: Draft["theme"]) {
  if (!t) return null;
  return { emoji: THEME_EMOJIS.includes(t.emoji) ? t.emoji : THEME_EMOJIS[0], color: THEME_COLORS.includes(t.color) ? t.color : THEME_COLORS[0] };
}

function fromDraft(d: Draft): Work {
  // Ids by position, so the server's HTML and the browser agree on them (a counter runs separately in each, and a
  // section the page knew by another id couldn't be dragged). Sections added later get uid()'s k-ids.
  const sections: Sec[] = d.sections.map((sec, i) => ({ id: `sec-${i}`, headed: i > 0 || !!sec.label.trim(), label: oneLine(sec.label), lines: sec.lines.map(toPick) }));
  if (!sections.length) sections.push({ id: "sec-0", headed: false, label: "", lines: [] });
  return {
    title: d.title === UNTITLED ? "" : oneLine(d.title),
    description: oneLine(d.description),
    descMentions: (d.descriptionMentions ?? []).filter((m) => m.in === "description"),
    tags: d.tags,
    visibility: d.visibility,
    location: d.location,
    sections,
    theme: draftTheme(d.theme),
    isPlace: typeof d.isPlace === "boolean" ? d.isPlace : null,
    categories: (d.categories ?? []).filter((c) => CATEGORIES.some((x) => x.name === c)).slice(0, MAX_CATEGORIES),
    boldHeads: d.boldHeads !== false,
    earns: d.earns === true,
  };
}

/**
 * The Finalize choices as they'll be published: the picked theme or the fixed default (the first category's emoji and
 * colour, Sunflower + 🎨: no guessing from the title or the category, Javonie Dec 16), whether it's about
 * a place (unanswered: yes when there's a city or the theme's emoji suggests a place), and the city if it is.
 */
function finalChoices(w: Work) {
  const emoji = w.theme?.emoji ?? THEME_EMOJIS[0];
  const color = w.theme?.color ?? THEME_COLORS[0];
  const isPlace = w.isPlace ?? (!!w.location.trim() || PLACE_EMOJIS.includes(emoji));
  return { emoji, color, isPlace, city: isPlace ? oneLine(w.location).trim() : "" };
}

const counts = (w: Work) => {
  let n = 0;
  let k = 0;
  w.sections.forEach((sec) => sec.lines.forEach((l) => (!isEmpty(l) && n++, (k += l.textLinks.length))));
  return { n, k };
};
const headedCount = (w: Work) => w.sections.filter((sec) => sec.headed).length;
const over = (len: number, max: number) => len - max;

/**
 * A field's counter: nothing until 80% of its limit, then "name 70/80", and past it "name 84/80 · 4 over".
 * `full` is whether it's over.
 */
function counter(name: string, len: number, max: number) {
  if (len < max * 0.8) return { text: "", full: false };
  const o = over(len, max);
  return { text: `${name ? `${name} ` : ""}${len}/${max}${o > 0 ? ` · ${o} over` : ""}`, full: o > 0 };
}

/**
 * Everything to fix before this stack can be published, in words (empty when it fits). Mirrors the database's
 * checks (migration 20261129000000_pick_model); a draft saves either way.
 */
function limitProblems(w: Work): string[] {
  const out: string[] = [];
  const t = w.title.trim().length;
  const d = w.description.trim().length;
  if (t > MAX_TITLE) out.push(`Title is ${over(t, MAX_TITLE)} over ${MAX_TITLE} characters.`);
  if (d > MAX_DESCRIPTION) out.push(`Description is ${over(d, MAX_DESCRIPTION)} over ${MAX_DESCRIPTION} characters.`);
  const headed = headedCount(w);
  if (headed > MAX_SECTIONS) out.push(`A Stack can have up to ${MAX_SECTIONS} sections (this has ${headed}).`);
  let si = 0;
  for (const sec of w.sections) {
    if (!sec.headed) continue;
    si++;
    const len = sec.label.trim().length;
    if (!len && sec.lines.some((l) => !isEmpty(l))) out.push(`Section ${si} needs a title.`);
    if (len > MAX_LABEL) out.push(`“${sec.label.trim().slice(0, 24)}${len > 24 ? "…" : ""}” title is ${over(len, MAX_LABEL)} over ${MAX_LABEL} characters.`);
  }
  const items = w.sections.flatMap((sec) => sec.lines.filter((l) => !isEmpty(l)));
  if (items.length > MAX_ITEMS) out.push(`A Stack can have up to ${MAX_ITEMS} items (this has ${items.length}).`);
  items.forEach((l, i) => {
    const n = i + 1;
    const h = countedLength(l.text);
    const sb = countedLength(l.sub);
    if (!l.text.trim()) out.push(`Item ${n} needs a heading.`);
    if (h > MAX_HEADING) out.push(`Item ${n} heading is ${over(h, MAX_HEADING)} over ${MAX_HEADING} characters.`);
    if (sb > MAX_SUBHEADING) out.push(`Item ${n} subheading is ${over(sb, MAX_SUBHEADING)} over ${MAX_SUBHEADING} characters.`);
    if (l.tags.length > MAX_TAGS) out.push(`Item ${n} has ${l.tags.length} tags. Remove ${l.tags.length - MAX_TAGS} to keep ${MAX_TAGS}.`);
    const lc = linkCount(l);
    if (lc > MAX_TEXT_LINKS) out.push(`Item ${n} has ${lc} links. Remove ${lc - MAX_TEXT_LINKS} to keep ${MAX_TEXT_LINKS}.`);
    l.tags.filter((x) => x.trim().length > MAX_TAG).forEach((x) => out.push(`Item ${n} tag “${x.trim().slice(0, 12)}…” is ${over(x.trim().length, MAX_TAG)} over ${MAX_TAG} characters.`));
    if (l.tags.filter(isCost).length > 1) out.push(`Item ${n} has more than one of Free and the prices. Keep one.`);
    if (l.tags.filter((x) => ratingOf(x)).length > 1) out.push(`Item ${n} has more than one rating. Keep one.`);
    for (const k of longLinks(l.textLinks)) out.push(`Item ${n} linked words are ${dbLength(k.words!.trim()) - MAX_LINK_WORDS} over ${MAX_LINK_WORDS} characters. Shorten them or remove the link.`);
    const left = leftoverUrls(l);
    if (left.length)
      out.push(
        `Item ${n} heading still has ${left.length === 1 ? "a web address" : `${left.length} web addresses`} from an older version (${left.map(linkDomain).join(", ")}). Make ${left.length === 1 ? "it a link or remove it" : "them links or remove them"} (up to ${MAX_TEXT_LINKS} links per item).`,
      );
  });
  return out;
}

/** Why an unchanged duplicate can't be published yet (Dec 5). */
const EXACT_COPY = "Change something first: this is still an exact copy.";

/**
 * Everything to fix before publishing, for Finalize's red box, in the design's order: the content rules, then the
 * city's limit. A title (asked for at Publish when missing) and one item are all a Stack needs; the categories and
 * the city are optional (agreed Nov 27). Mirrors publish_draft's checks (check_publishable, migration
 * 20261202000000_easier_publish_edit_finalize).
 */
function publishProblems(w: Work): string[] {
  const out = limitProblems(w);
  let si = 0;
  for (const sec of w.sections) {
    if (!sec.headed) continue;
    si++;
    if (sec.lines.some((l) => !isEmpty(l))) continue;
    const name = sec.label.trim();
    out.push(`${name ? `“${name.slice(0, 24)}${name.length > 24 ? "…" : ""}”` : `Section ${si}`} has no items. Add one or remove the section.`);
  }
  if (!w.sections.some((sec) => sec.lines.some((l) => !isEmpty(l)))) out.unshift("Add at least one item.");
  const city = w.location.trim().length;
  if (finalChoices(w).isPlace && city > MAX_CITY) out.push(`City is ${over(city, MAX_CITY)} over ${MAX_CITY} characters.`);
  return out;
}

/** The description's mentions as publish_draft and publish_stack_edit take them (20261220000000_stack_mentions),
 *  always sent, [] for none: left out, an edit would keep the published ones. */
const descMentionsArg = (w: Work) => ({ p_description_mentions: trimMentions(w.description, w.descMentions, "description") });

/**
 * publish_draft or publish_stack_edit, with the description's mentions and Bold. Before the bold_heads migration the
 * database doesn't know p_bold_heads (PGRST202: no such function, nothing ran), so it's sent once more without it: the
 * Stack publishes with bold item headings.
 */
async function publishRpc(sb: ReturnType<typeof createClient>, fn: "publish_draft" | "publish_stack_edit", w: Work, args: Record<string, unknown>) {
  const first = await sb.rpc(fn, { ...args, ...descMentionsArg(w) });
  if (first.error?.code !== "PGRST202") return first;
  const rest = { ...args };
  delete rest.p_bold_heads;
  delete rest.p_earns_commission;
  return sb.rpc(fn, { ...rest, ...descMentionsArg(w) });
}

/** What a drafts row's `content` holds for this work (a guest draft keeps the same, on the device). */
function draftContent(w: Work, style: Draft["style"]) {
  return {
    // 2: the Finalize choices below are the person's (lib/drafts.ts, DraftContent).
    v: DRAFT_VERSION,
    title: w.title,
    description: w.description,
    descriptionMentions: w.descMentions,
    sections: sectionsArg(w),
    tags: w.tags,
    style,
    visibility: w.visibility,
    location: w.location,
    theme: w.theme,
    isPlace: w.isPlace,
    categories: w.categories,
    boldHeads: w.boldHeads,
    earns: w.earns,
  };
}

/** The sections as publish_draft and publish_stack_edit take them (and as drafts keep them). */
const sectionsArg = (w: Work) =>
  w.sections.map((sec) => ({
    label: sec.headed ? sec.label : "",
    lines: sec.lines.map((l) => {
      // Saved without spaces at the start and end (as the database keeps them), the links moved to match.
      const h = trimField(l.text, l.textLinks, "text");
      const n = trimField(l.sub, h.links, "note");
      const ms = trimMentions(l.sub, trimMentions(l.text, l.mentions, "text"), "note");
      return {
        id: l.id,
        text: h.text,
        ...(n.text ? { note: n.text } : {}),
        // Its links are all text links now (10e); `link` stays for older readers, empty.
        link: null,
        format: l.format,
        ...(l.tags.length ? { tags: l.tags } : {}),
        ...(n.links.length ? { textLinks: n.links } : {}),
        ...(ms.length ? { mentions: ms } : {}),
        ...(l.when ? { when: l.when } : {}),
        // Kept on the draft until resolved; publishing drops it.
        ...(leftoverUrls(l).length ? { legacyUrls: leftoverUrls(l) } : {}),
      };
    }),
  }));

/** Whether there's anything worth keeping as a draft: a title, a description, a pick, or a city set with Location (V3).
 *  Autosave, leaving the page, Exit and Save draft all go by this, so an untouched editor never makes a draft. */
/** A duplicate still exactly as it opened (`pristine`: its work then), with no draft saved: nothing of it is the
 *  person's yet (Dec 5). */
const isUntouchedCopy = (copy: boolean, saved: boolean, pristine: string | null, w: Work) => copy && !saved && pristine !== null && JSON.stringify(w) === pristine;
const hasContent = (w: Work) => !!(w.title.trim() || w.description.trim() || w.location.trim() || w.sections.some((sec) => sec.lines.some((l) => !isEmpty(l))));

function caretEnd(el: HTMLElement) {
  const r = document.createRange();
  r.selectNodeContents(el);
  r.collapse(false);
  const sel = window.getSelection();
  sel?.removeAllRanges();
  sel?.addRange(r);
}

/**
 * The two-step create flow (create flow v4, agreed Nov 29): Build, with the title and description at its top, then
 * Finalize. Drafts save automatically. With `edit`, it edits a published stack instead.
 * `start` is the step the draft was saved at; older drafts at Title or Description open on Build.
 */
/** A phone's option sheet (Finalize): modal, with the app's sheet focus (useSheetFocus): Tab and Shift+Tab stay inside
 *  it, Escape closes it, and focus goes back to where it was when it closes. */
function FinSheet({ box, close, style, children }: { box: React.RefObject<HTMLDivElement | null>; close: () => void; style?: React.CSSProperties; children: React.ReactNode }) {
  const sheetKeys = useSheetFocus(box, close);
  // Tab wraps over every control in the sheet, including a category that's shown as full (aria-disabled, still
  // focusable so it can say why); the shared hook skips those, which would let Tab leave from the last row.
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== "Tab") return sheetKeys(e);
    const items = Array.from(box.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []);
    if (!items.length) return;
    const first = items[0], last = items[items.length - 1], now = document.activeElement;
    if (now === box.current || (e.shiftKey && now === first) || (!e.shiftKey && now === last)) {
      e.preventDefault();
      (now === box.current ? (e.shiftKey ? last : first) : e.shiftKey ? last : first).focus();
    }
  };
  return (
    <div ref={box} id="fz-panel" className={s.fzSheet} role="dialog" aria-modal="true" aria-labelledby="fz-sheet-title" tabIndex={-1} style={style} onKeyDown={onKeyDown}>
      {children}
    </div>
  );
}

/** Select's Move sheet on a phone (Javonie's review): modal like the other sheets (useSheetFocus): focus moves into it,
 *  Tab and Shift+Tab stay inside, Escape goes back a step (from naming a new section) or closes it, and focus goes
 *  back to where it was. Tab also reaches the dimmed "They're here now" row (aria-disabled, still focusable). */
function MoveSheet({ box, close, children }: { box: React.RefObject<HTMLDivElement | null>; close: () => void; children: React.ReactNode }) {
  const sheetKeys = useSheetFocus(box, close);
  const onKeyDown = (e: React.KeyboardEvent) => {
    // Handled here, so the editor's own Escape (which stops selecting) doesn't also run.
    if (e.key === "Escape") e.stopPropagation();
    if (e.key !== "Tab") return sheetKeys(e);
    const items = Array.from(box.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []);
    if (!items.length) return;
    const first = items[0], last = items[items.length - 1], now = document.activeElement;
    if (now === box.current || (e.shiftKey && now === first) || (!e.shiftKey && now === last)) {
      e.preventDefault();
      (now === box.current ? (e.shiftKey ? last : first) : e.shiftKey ? last : first).focus();
    }
  };
  return (
    <div ref={box} className={`${s.sheet} ${s.moveSheet}`} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="move-title" tabIndex={-1} onKeyDown={onKeyDown}>
      {children}
    </div>
  );
}

export default function CreateScreen({
  initial,
  start,
  edit: target = null,
  startPick,
  fromDrafts = false,
  copy = false,
  guestable = false,
  guestId,
  guestAsked = false,
}: {
  initial: Draft;
  start: DraftStep;
  edit?: EditTarget | null;
  /** The id for Build's empty starting pick, made by the server page so the server's HTML and the browser agree on
   *  it (a new id in each would leave the page pointing at the server's, and Enter couldn't find the pick). */
  startPick?: string;
  /** An edit opened from Profile › Drafts (P8): leaving returns there, with "Draft saved" when changed. */
  fromDrafts?: boolean;
  /** A duplicate of one of your Stacks (Dec 5): its content isn't yours to keep until you change it, so leaving it
   *  untouched (Exit, Back, closing the page) makes no draft. */
  copy?: boolean;
  /** A plain new Stack (guest create, Dec 16): signed out, it's a guest draft kept on this device (lib/guestDraft);
   *  signed in with one here (guestId), it's moved into the account's Drafts. */
  guestable?: boolean;
  /** The guest draft this browser has, reopened. */
  guestId?: string;
  /** That guest draft's Publish asked them to sign in. */
  guestAsked?: boolean;
}) {
  const router = useRouter();
  const back = useBack();
  const leave = useLeave();
  const { viewer, requireAuth } = useAuth();
  // Tips (Javonie, Dec 28): the box beside the editor on a wide window, open until closed (kept), or the Tips button's
  // menu on a phone or a narrower window.
  const [tipsBoxOpen, setTipsBoxOpen] = useEditorTips(viewer?.id ?? null);
  const [tipsMenu, setTipsMenu] = useState(false);
  const toast = useToast();
  // A guest draft (guest create): kept on this device until it's moved into an account (adopt). Signed in from the
  // start with none here, it's an ordinary new Stack.
  const [guest, setGuest] = useState(() => guestable && (!viewer || !!guestId));
  // Whether this device kept the latest (null: nothing to keep yet).
  const [deviceSaved, setDeviceSaved] = useState<boolean | null>(guestId ? true : null);
  // Moving it into the account failed: the copy here stays, and Retry tries again.
  const [adoptFailed, setAdoptFailed] = useState(false);
  // Discard's confirmation, while it shows.
  const [discarding, setDiscarding] = useState(false);
  // Build opens with one empty numbered pick (not open since Dec 10), below the title and description when there are no picks yet
  // (AC-1.1). It lives only on screen: an empty pick isn't content, so no draft is saved until something is typed.
  const [opening] = useState(() => {
    const w = fromDraft(initial);
    if (editorStep(start) !== "build" || w.sections.some((sec) => sec.lines.some((l) => !isEmpty(l)))) return { w, line: null, fresh: false };
    const l = { ...newLine("num"), ...(startPick && UUID.test(startPick) ? { id: startPick } : {}) };
    return { w: { ...w, sections: w.sections.map((x, i) => (i === 0 ? { ...x, lines: [l] } : x)) }, line: l.id, fresh: !hasContent(w) };
  });
  const [work, setWork] = useState<Work>(opening.w);
  // A duplicate as it opened (Dec 5), to tell an exact copy from one that's been changed.
  const [copyAtOpen] = useState(() => (copy ? JSON.stringify(opening.w) : null));
  // Still an exact copy: Publish waits for a change (publishing it would only make the same Stack again).
  const exactCopy = copyAtOpen !== null && JSON.stringify(work) === copyAtOpen;
  const [step, setStep] = useState<Step>(() => editorStep(start));
  // Finalize's open menu (none when closed): a sheet on a phone; Category or Location over the panel on a desktop.
  const [finTab, setFinTab] = useState<FinTab | null>(null);
  const finTabRefs = useRef<Partial<Record<FinTab, HTMLButtonElement | null>>>({});
  const finPanelRef = useRef<HTMLDivElement>(null);
  // Finalize on a desktop (finalize pack): the preview opens on the full Stack, with a switch to its feed card.
  const [fzView, setFzView] = useState<"full" | "feed">("full");
  // The Theme's + : all 20 emoji in place of 13.
  const [allEmoji, setAllEmoji] = useState(false);
  // The Category menu's search; empty again each time it opens.
  const [catQuery, setCatQuery] = useState("");
  // Finalize on a phone: the panel fixed to the bottom; the Stack scrolls behind it with room to see all of it.
  const [trayEl, trayRef] = useState<HTMLDivElement | null>(null);
  const [trayH, setTrayH] = useState(0);
  // A sheet is as wide as the panel it opens from (Javonie, Jan 1): the whole screen on a phone, the grey column in a
  // wider window under 900.
  const [trayBox, setTrayBox] = useState<{ left: number; width: number } | null>(null);
  useEffect(() => {
    if (!trayEl) return;
    const measure = () => {
      setTrayH(trayEl.offsetHeight);
      const r = trayEl.getBoundingClientRect();
      setTrayBox({ left: r.left, width: r.width });
    };
    const ro = new ResizeObserver(measure);
    ro.observe(trayEl);
    window.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [trayEl]);
  // Closing a panel puts the focus back on its tab, so a keyboard user carries on from where they were.
  const closeFin = useCallback(() => {
    setCatQuery("");
    setFinTab((k) => {
      if (k) requestAnimationFrame(() => finTabRefs.current[k]?.focus());
      return null;
    });
  }, []);
  // Opening a panel moves the focus into it: to its current choice, or its first button.
  useEffect(() => {
    if (!finTab) return;
    const panel = finPanelRef.current;
    const el = panel?.querySelector<HTMLElement>("input:not([type=search]), [aria-checked=true], [aria-pressed=true]") ?? panel?.querySelector<HTMLElement>("button:not([data-done])");
    // After the desktop menu is placed (it's hidden until then, and a hidden field can't take the focus).
    const f = requestAnimationFrame(() => el?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(f);
  }, [finTab]);
  // Escape closes the open panel.
  useEffect(() => {
    if (!finTab) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      closeFin();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [finTab, closeFin]);

  // Browser and phone Back (Q8, decided Nov 30): on Build it's × Exit, on Finalize ‹ Edit, and an open panel or sheet
  // closes first. Build and Finalize are one page, so while the editor is open one guard entry sits on top of the
  // editor's own in the browser's history: Back lands on the editor's entry, and onBack decides, then puts the guard
  // back unless it left. Leaving by itself (Exit, Published) the editor first steps back over the guard (unguard), so
  // history is as it was before and the app's own Back logic (useBack, useLeave) is unchanged.
  // There is only ever one pair. A refresh keeps the guard it lands on (Next.js keeps custom history fields on a first
  // load) instead of adding another, and the editor's own entry holds no Next.js state, so Next.js ignores a Back onto
  // it: what that entry once held (say /new before the first save) can't reopen an older editor. Leaving to the
  // Published screen gives the entry Next.js's state back, with the Stack's address.
  // The editor's address, kept over the one Next.js may put back. Empty before it opens and once it's published.
  const address = useRef("");
  const nextState = useRef<Record<string, unknown>>({});
  const ignorePop = useRef(false);
  const onBack = useRef<() => void>(() => {});
  const guarded = () => window.history.state?.[GUARD] === true;
  const guard = useCallback(() => {
    if (!window.history.state?.[GUARD]) window.history.pushState({ ...nextState.current, [GUARD]: true }, "", address.current);
  }, []);
  // Back and forward inside the editor (its guard, the Published screen's address) aren't moves to another page: no
  // refresh on them, or the address and the guard's mark are reset (lib/freshness.ts).
  useEffect(() => holdBackRefresh(), []);
  /** Puts the editor's address and the guard's mark back on the guard entry, after a refresh by Next.js rewrote it. */
  const reguard = useCallback(() => window.history.replaceState({ ...window.history.state, [GUARD]: true }, "", address.current), []);
  const unguard = useCallback((then: () => void) => {
    if (!window.history.state?.[GUARD]) return then();
    ignorePop.current = true;
    window.addEventListener("popstate", () => setTimeout(then, 0), { once: true });
    window.history.back();
  }, []);
  useEffect(() => {
    if (!viewer && !guest) return;
    // A draft tapped in Profile › Drafts opens Build (?from=drafts, P8). The address drops that, so a refresh reopens
    // the draft at its saved step. (An edit keeps it: it opens Build anyway, and leaving still returns to Drafts.)
    // Only the first time: signing in from Publish runs this again, by when Next.js may have put back the address it knew
    // (/new) over the draft's own.
    const reopened = address.current !== "";
    if (!reopened) {
      const params = new URLSearchParams(window.location.search);
      if (window.location.pathname.startsWith("/drafts/")) params.delete("from");
      const query = params.toString();
      address.current = window.location.pathname + (query ? `?${query}` : "");
    }
    const { __NA, __PRIVATE_NEXTJS_INTERNALS_TREE } = window.history.state ?? {};
    nextState.current = { __NA, __PRIVATE_NEXTJS_INTERNALS_TREE };
    // A refresh lands on the guard: keep it (the editor's entry is still under it). Otherwise this entry becomes the
    // editor's: no Next.js state (History.prototype's own replaceState, which Next.js doesn't patch), then the guard.
    if (!window.history.state?.[GUARD]) {
      // Run again, this entry is the guard without its mark: put it back instead of adding a second pair.
      if (reopened) reguard();
      else {
        History.prototype.replaceState.call(window.history, null, "", address.current);
        guard();
      }
    }
    const onPop = (e: PopStateEvent) => {
      if (ignorePop.current) {
        ignorePop.current = false;
        return;
      }
      // Forward onto the guard again: nothing to do.
      if (e.state?.[GUARD]) return;
      // After Next.js has handled the same event (it restores this entry), so a navigation from here isn't undone.
      setTimeout(() => onBack.current(), 0);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [viewer, guest, guard, reguard]);
  // Nothing is open at first (Dec 10 handoff, E-1): the empty pick shows as a row to tap, and the top row is Exit /
  // Save draft, not the toolbar.
  const [sel, setSel] = useState<Sel>(null);
  // A drag in progress (V4): see startPress / beginDrag.
  const [drag, setDrag] = useState<Drag | null>(null);
  // The toolbar opened from the top row with nothing open (owner, Dec 10). While a pick or heading is open it shows
  // anyway; closing (Done, tapping away, the title or description) closes both.
  const [toolsOpen, setToolsOpen] = useState(false);
  // Desktop pack 06 (from 900 wide): the top bar (Exit, the save status and progress, Save draft) always shows, with the
  // toolbar under it, also with nothing open; Finalize stays in the footer, as on the phone. A phone keeps one or the
  // other, as before.
  const desk = useMediaQuery("(min-width: 900px)");
  // A phone's sheet closes with a pull down too.
  usePullToClose(finPanelRef, !!finTab && !desk, closeFin);
  // A desktop's Category or Location menu, over the panel (finalize pack): under its field, or above it when the window
  // is too short below; fixed to the window so the panel's scrolling doesn't clip it.
  const [popAt, setPopAt] = useState<React.CSSProperties | null>(null);
  useLayoutEffect(() => {
    const k = finTab;
    if (!desk || (k !== "category" && k !== "location")) return;
    const place = () => {
      const f = finTabRefs.current[k];
      if (!f) return;
      const r = f.getBoundingClientRect();
      const vh = window.innerHeight;
      const below = vh - r.bottom - 18;
      const above = r.top - 18;
      const up = below < 240 && above > below;
      setPopAt({ left: r.left, width: r.width, maxHeight: Math.min(360, up ? above : below), ...(up ? { bottom: vh - r.top + 6 } : { top: r.bottom + 6 }) });
    };
    place();
    window.addEventListener("resize", place);
    document.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      document.removeEventListener("scroll", place, true);
    };
  }, [finTab, desk]);
  // Room for the Tips box beside the 600 column (300 wide, 40 from it, 20 from the window's edge); narrower, the Tips
  // button opens the menu instead (Javonie, Dec 28).
  const wideTips = useMediaQuery("(min-width: 1320px)");
  // The list type menu under the toolbar's Numbered ⌄ (Dec 10 handoff § 3), and Reorder mode (§ 4): every pick and
  // heading a row with ↑ ↓, nothing to type, a bar with Undo, Redo and Done at the bottom.
  const [listMenu, setListMenu] = useState(false);
  // The tag picker's screen (owner, Dec 11: four screens swiped sideways); it opens on the first.
  const [tagPage, setTagPage] = useState(0);
  const tagPagesRef = useRef<HTMLDivElement>(null);
  const [reorder, setReorder] = useState(false);
  // The menu closes on a tap anywhere else, or Escape.
  useEffect(() => {
    if (!listMenu) return;
    const away = (e: PointerEvent) => {
      if (!(e.target as HTMLElement).closest?.("[role=menu][aria-label='Style'], [aria-haspopup=menu]")) setListMenu(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setListMenu(false);
    document.addEventListener("pointerdown", away, true);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away, true);
      document.removeEventListener("keydown", esc);
    };
  }, [listMenu]);
  // The tags tray, for the pick with this id; and the "Your own" tag being typed in it.
  const [tagFor, setTagFor] = useState<string | null>(null);
  // The Date panel (10h): which pick's is open. Opening it closes Tags and the list menu, and the other way round.
  const [dateFor, setDateFor] = useState<string | null>(null);
  // Undo's ⌄ menu (Redo; owner, Dec 13). It closes on a tap anywhere else, or Escape.
  const [histMenu, setHistMenu] = useState(false);
  useEffect(() => {
    if (!histMenu) return;
    const away = (e: PointerEvent) => {
      if (!(e.target as HTMLElement).closest?.("[role=menu][aria-label='History'], [aria-label='More: Redo']")) setHistMenu(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setHistMenu(false);
    document.addEventListener("pointerdown", away, true);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away, true);
      document.removeEventListener("keydown", esc);
    };
  }, [histMenu]);
  // The description shows a light box while it's being edited on the Build step.
  const [descFocus, setDescFocus] = useState(false);
  const [linkSheet, setLinkSheet] = useState<LinkSheet | null>(null);
  const [linkMenu, setLinkMenu] = useState<LinkMenu | null>(null);
  // It closes on a tap anywhere else, or Escape.
  useEffect(() => {
    if (!linkMenu) return;
    const away = (e: PointerEvent) => {
      if (!(e.target as HTMLElement).closest?.("[data-link-menu]")) setLinkMenu(null);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setLinkMenu(null);
    document.addEventListener("pointerdown", away, true);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away, true);
      document.removeEventListener("keydown", esc);
    };
  }, [linkMenu]);
  // Another item opened (or none): its menu goes.
  useEffect(() => setLinkMenu(null), [sel]);
  // The caret in the open pick's text (10e): Link adds or edits at it, and is lit on a link.
  const [caret, setCaretState] = useState<Caret | null>(null);
  // The same place again (each key also fires select): no second render of the whole editor (Dec 24).
  const setCaret = (c: Caret) => setCaretState((p) => (p && p.id === c.id && p.field === c.field && p.start === c.start && p.end === c.end ? p : c));
  const [sheet, setSheet] = useState(false);
  // A publish that failed, while its sheet is open: its title, and whether the draft couldn't be saved ("save", so
  // nothing was published) or the publish's outcome is unknown ("unknown": no answer, and the check failed too;
  // `again` once Check again has failed as well).
  const [publishFailed, setPublishFailed] = useState<{ title: string; kind: "save" | "draft" | "edit" | "unknown"; again?: boolean } | null>(null);
  const [titleDraft, setTitleDraft] = useState("");
  const [save, setSave] = useState<SaveState>(initial.id ? "saved" : "idle");
  // Save draft reads "Saved just now" for 5 s after a save lands (owner, Dec 10).
  const [savedFlash, setSavedFlash] = useState(false);
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flashSaved = useCallback(() => {
    setSavedFlash(true);
    if (flashTimer.current) clearTimeout(flashTimer.current);
    flashTimer.current = setTimeout(() => setSavedFlash(false), 5000);
  }, []);
  const [published, setPublished] = useState<string | null>(null);
  // The just-published stack, loaded for the share sheet's story images; and whether that sheet is open.
  const [publishedStack, setPublishedStack] = useState<Stack | null>(null);
  const [shareSheet, setShareSheet] = useState(false);
  const publishedVis = useVisibility({ id: published ?? "", visibility: work.visibility });
  // A private stack can't be shared: Share offers the visibility sheet instead, as on the stack page.
  const vis = useVisibilityEditor(() => router.replace("/profile"));
  const [busy, setBusy] = useState(false);
  // Edit mode: whether anything differs from the published stack (reopened edits already do).
  const [edited, setEdited] = useState(!!(target && initial.id));
  // Edit mode (V8): the live Stack changed since this edit began (another device), for the title being published.
  const [conflict, setConflict] = useState<string | null>(null);
  // The selection now, for Undo's steps (they're recorded from inside a state update).
  const selRef = useRef<Sel>(null);
  useEffect(() => {
    selRef.current = sel;
  }, [sel]);
  const selLine = sel?.kind === "line" ? (work.sections.flatMap((sec) => sec.lines).find((l) => l.id === sel.id) ?? null) : null;

  // The draft's id. The app makes it before the first save, and every save is an upsert on it, so a save that's
  // retried (say its reply was lost) updates the same draft instead of making a second one. Publishing gives the
  // stack the same id, so a retried publish can't make a second stack either. `saved` is whether the draft row
  // exists yet; a queue keeps saves from overlapping.
  const [newId] = useState(() => crypto.randomUUID());
  const idRef = useRef<string>(initial.id ?? guestId ?? newId);
  const saved = useRef(!!initial.id);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const dirty = useRef(false);
  const workRef = useRef(work);
  const stepRef = useRef(step);
  useEffect(() => {
    workRef.current = work;
    stepRef.current = step;
  }, [work, step]);
  // Every change (to the content or the step) bumps `version`; a save that lands records, in `confirmed`, the
  // version it carried. Until `confirmed` catches up, the latest work isn't safely saved: leaving the page asks
  // first, and the status doesn't say Saved.
  const version = useRef(0);
  const confirmed = useRef(0);
  // A duplicate as it opened: the work exactly as it was when the editor opened, with no draft saved yet.
  // (`copy` never changes for an editor: a different Stack is a different editor.)
  const isCopy = useRef(copy);
  const pristine = useRef<string | null>(null);
  useEffect(() => {
    if (isCopy.current && pristine.current === null) pristine.current = JSON.stringify(workRef.current);
  }, []);
  const untouchedCopy = () => isUntouchedCopy(isCopy.current, saved.current, pristine.current, workRef.current);
  const unsaved = () => confirmed.current < version.current && (saved.current || hasContent(workRef.current)) && !isUntouchedCopy(isCopy.current, saved.current, pristine.current, workRef.current);
  // The code of the last save's or publish's error, if any: "22023" means a rule refused it (not the connection).
  const failCode = useRef<string | null>(null);
  // Which step of a publish failed: saving the draft (nothing was sent to publish), or the publish itself (it may
  // have gone through, with the reply lost).
  const failStage = useRef<"save" | "publish" | null>(null);
  // The id of the last publish sent (see publishStatus).
  const attempt = useRef<string | null>(null);
  const persist = useCallback(
    (status: "draft" | "published", title?: string, attempt?: string) => {
      // Drafts keep everything as typed, even over a limit; limits are checked when it's published.
      const row = (w: Work) => ({
        id: idRef.current,
        content: draftContent(w, initial.style),
        step: stepRef.current,
        edit_of: target?.stackId ?? null,
        base_version: target?.baseVersion ?? null,
        remixed_from: initial.forkedFromId,
      });
      const run = async (): Promise<string | null> => {
        // A title typed in the "Name your Stack" sheet is saved into the draft too, so a failed publish or a refresh
        // keeps it (the screen's state may not have caught up yet).
        const w = title === undefined ? workRef.current : { ...workRef.current, title };
        const v = version.current;
        const sb = createClient();
        let { error } = await sb.from("drafts").upsert(row(w), { onConflict: "id" });
        // Edits to a published stack: another tab may have started its edits draft first. Carry on in that one.
        if (error?.code === "23505" && target) {
          const { data } = await sb.from("drafts").select("id").eq("edit_of", target.stackId).maybeSingle();
          if (data) {
            idRef.current = data.id;
            ({ error } = await sb.from("drafts").upsert(row(w), { onConflict: "id" }));
          }
        }
        // Any error counts, even one without a message.
        failCode.current = error?.code ?? null;
        failStage.current = error ? "save" : null;
        if (error) return error.message || "Couldn't save";
        confirmed.current = Math.max(confirmed.current, v);
        if (!saved.current) {
          saved.current = true;
          // A new stack's address becomes its draft's, so a refresh reopens it where it was.
          if (!target) {
            address.current = `/drafts/${idRef.current}`;
            window.history.replaceState(window.history.state, "", address.current);
          }
        }
        if (status === "draft") return null;
        const { error: pub } = await publishRpc(sb, "publish_draft", w, {
          p_id: idRef.current,
          p_title: (title ?? w.title).trim(),
          p_sections: sectionsArg(w),
          p_tags: w.tags,
          p_style: initial.style,
          p_description: w.description.trim(),
          p_visibility: w.visibility,
          p_location: finalChoices(w).city,
          p_theme_emoji: finalChoices(w).emoji,
          p_theme_color: finalChoices(w).color,
          p_is_place: finalChoices(w).isPlace,
          p_categories: w.categories,
          p_bold_heads: w.boldHeads,
          p_earns_commission: w.earns,
          p_attempt: attempt ?? null,
        });
        failCode.current = pub?.code ?? null;
        failStage.current = pub ? "publish" : null;
        return pub ? pub.message || "Couldn't publish" : null;
      };
      const next = queue.current.then(run, run);
      queue.current = next;
      return next;
    },
    [initial.forkedFromId, initial.style, target],
  );

  // After a save: if a newer change came in while it was on its way (say the step changed before the first save
  // landed) and no autosave is waiting to pick it up, save again so the latest content and step get saved too.
  const settle = useCallback(
    function settle(err: string | null) {
      if (!err && confirmed.current < version.current && !dirty.current && (saved.current || hasContent(workRef.current))) {
        setSave("saving");
        persist("draft").then(settle);
        return;
      }
      const done = !err && confirmed.current >= version.current;
      setSave(err ? "error" : done ? "saved" : "saving");
      if (done) flashSaved();
    },
    [persist, flashSaved],
  );

  // ── Guest create (Dec 16): a signed-out visitor's Stack is kept on this device (lib/guestDraft), never on the
  // server, until they sign in; then adopt() saves it to their account as a draft under the same id, once. ──
  const askedRef = useRef(guestAsked);
  const aliveRef = useRef(true);
  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);
  /** Keeps the latest work on this device. False when it can't (storage off or full): then it's only on screen, and
   *  leaving the page asks first. */
  const saveOnDevice = useCallback(
    (asked?: boolean) => {
      if (asked) askedRef.current = true;
      const w = workRef.current;
      // Nothing typed yet and nothing kept: nothing to keep. A blank editor that hasn't been touched never writes either:
      // it may be the one shown for a moment before this browser's guest draft is read (NewStack), and must not replace it.
      if (!hasContent(w) && !readGuestDraft()) return true;
      if (!guestId && version.current === 0) return true;
      const v = version.current;
      const ok = writeGuestDraft({ id: idRef.current, content: draftContent(w, initial.style), step: stepRef.current, publishAsked: askedRef.current });
      if (ok) confirmed.current = Math.max(confirmed.current, v);
      setDeviceSaved(ok);
      return ok;
    },
    [initial.style, guestId],
  );
  useEffect(() => {
    if (!guest || published) return;
    saveOnDevice();
  }, [guest, work, step, published, saveOnDevice]);
  // Signed in now (from Publish, or anywhere): the guest draft moves into the account, once. It reopens on the step it
  // was on; one that Publish asked to sign in for waits on Finalize for another tap (nothing is published by itself).
  const adopting = useRef(false);
  const adopt = useCallback(async () => {
    if (adopting.current) return;
    adopting.current = true;
    setAdoptFailed(false);
    // The freshest copy stays here until the account has it.
    saveOnDevice();
    dirty.current = false;
    setSave("saving");
    const err = await persist("draft");
    adopting.current = false;
    if (err) {
      setAdoptFailed(true);
      setSave("error");
      return;
    }
    clearGuestDraft(idRef.current);
    setGuest(false);
    settle(null);
    // Signed in from this page (the email code), the app refreshes the page's server parts as the sheet closes, and
    // Next.js then puts back the address it knew (/new) on the guard entry, without the guard's mark. For a few seconds
    // after the move, put the draft's address and the mark back, so a refresh reopens the draft and Back works as before.
    const from = "/new";
    let n = 0;
    const fix = window.setInterval(() => {
      if (++n > 20 || !aliveRef.current) return window.clearInterval(fix);
      if (window.location.pathname === from && address.current !== from) reguard();
    }, 150);
    if (askedRef.current) {
      setStep("review");
      toast("Saved to your account. Tap Publish when you're ready.");
    } else toast("Your draft from before you signed in is now in your Drafts.");
  }, [persist, saveOnDevice, settle, toast, reguard]);
  useEffect(() => {
    if (!guest || !viewer || adoptFailed || published) return;
    void adopt();
  }, [guest, viewer, adoptFailed, published, adopt]);

  // Moving to another step is saved too (once the draft exists), so it reopens at that step. Opening a draft
  // isn't a change: nothing is written until something actually changes.
  const lastStep = useRef(step);
  useEffect(() => {
    if (step === lastStep.current) return;
    lastStep.current = step;
    version.current++;
    if (saved.current && viewer && !guest && !published) persist("draft").then(settle);
  }, [step, viewer, guest, published, persist, settle]);

  // Until the latest change is confirmed saved, leaving the page asks first (a refresh would lose it).
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (unsaved()) e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  // ── Undo and Redo (owner, Dec 10) ──
  // Up to 30 steps of the Build content (title, description, picks and sections; not Finalize's choices), for this
  // editing session only. Every change to the content goes through edit(), which works out what kind it was: typing in
  // one field (grouped into a burst until a 1 s pause, another field or any other change) or one completed action
  // (add, delete or move a pick or section, list type, a link, a tag). Each step keeps the content before it and where
  // the caret was, so Undo puts both back. A new change after Undo clears Redo. Undo and Redo save like any edit;
  // saving itself never touches the history.
  const hist = useRef<History>({ past: [], future: [], burst: null, from: null, kept: new Map() });
  const [histSize, setHistSize] = useState({ undo: 0, redo: 0 });
  // (Steps are recorded inside a state update, so the buttons are updated just after it.)
  const histChanged = () => queueMicrotask(() => setHistSize({ undo: hist.current.past.length, redo: hist.current.future.length }));
  /** Where the caret is now, for a step. */
  const caretNow = (): Snap["focus"] => {
    const el = document.activeElement;
    const fid = el?.getAttribute?.("data-fid");
    if (!fid) return null;
    return { fid, at: el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement ? (el.selectionStart ?? null) : null };
  };
  const snapOf = (w: Work): Snap => ({ content: { title: w.title, description: w.description, descMentions: w.descMentions, sections: w.sections }, sel: selRef.current, focus: caretNow() });
  /** Records the change from `before` to `after` (called from edit's state update; safe to call twice for the same one). */
  function note(before: Work, after: Work) {
    const h = hist.current;
    if (h.from === before) return;
    h.from = before;
    const step = stepKind(before, after);
    if (!step) return;
    const now = Date.now();
    if (step.typing) {
      const trimming = step.to.length < step.from.length && step.from.startsWith(step.to);
      if (!h.kept.has(step.key) && step.from.trim()) h.kept.set(step.key, step.from);
      if (step.to.trim() && !trimming) h.kept.set(step.key, step.to);
      // The same field within a second of the last keystroke: still the same step.
      if (h.burst && h.burst.key === step.key && now - h.burst.at < 1000) {
        h.burst = { ...h.burst, at: now, empty: step.empty };
        const top = h.past.at(-1);
        if (top?.typing === step.key) top.emptied = step.empty;
        return;
      }
      push({ ...snapOf(before), typing: step.key, emptied: step.empty });
      h.burst = { key: step.key, at: now, empty: step.empty };
      return;
    }
    // Clearing a pick or heading (its fields, one after another) and then deleting it with Backspace is one step: Undo
    // brings it back with its words. The clearing steps of what was removed fold into the delete.
    h.burst = null;
    let earliest: Snap | undefined;
    while (h.past.length) {
      const top = h.past.at(-1)!;
      if (!top.typing || !top.emptied || !step.removed.includes(top.typing.split(":")[0])) break;
      earliest = h.past.pop();
    }
    push(earliest ? { ...withKept(earliest, step.removed), typing: undefined, emptied: undefined } : snapOf(before));
  }
  /** A step with the removed picks' and headings' fields set to their latest words (see `kept`). */
  function withKept(snap: Snap, removed: string[]): Snap {
    const kept = hist.current.kept;
    const word = (id: string, f: string, v: string) => (removed.includes(id) ? (kept.get(`${id}:${f}`) ?? v) : v);
    const sections = snap.content.sections.map((x) => ({
      ...x,
      label: word(x.id, "label", x.label),
      lines: x.lines.map((l) => ({ ...l, text: word(l.id, "text", l.text), sub: word(l.id, "sub", l.sub) })),
    }));
    return { ...snap, content: { ...snap.content, sections } };
  }
  function push(snap: Snap) {
    const h = hist.current;
    h.past.push(snap);
    if (h.past.length > MAX_UNDO) h.past.shift();
    h.future = [];
    histChanged();
  }
  /** Puts a step's content back (saved like any edit, not recorded) and opens what it had open, caret where it was. */
  function restore(snap: Snap) {
    edit((w) => ({ ...w, ...snap.content }), false);
    // In Reorder mode only the content changes (owner, Dec 10): picks stay closed, no field gets the caret and the
    // keyboard stays down, whatever was open when the step was taken.
    if (reorder) {
      focusId.current = null;
      focusAt.current = null;
      const a = document.activeElement as HTMLElement | null;
      if (a && /^(TEXTAREA|INPUT)$/.test(a.tagName)) a.blur();
      return;
    }
    setSel(snap.sel);
    if (!snap.sel) setToolsOpen(true);
    setTagFor(null);
    setDateFor(null);
    const fid = snap.focus?.fid ?? (snap.sel ? snap.sel.id : null);
    focusId.current = fid;
    focusAt.current = snap.focus?.at ?? null;
  }
  // For the toast's Undo and the keyboard, which hold on to them: the latest undo and redo.
  const undoRef = useRef(() => {});
  const redoRef = useRef(() => {});
  useEffect(() => {
    undoRef.current = undo;
    redoRef.current = redo;
  });
  /** The next step from `list` that changes something (one can match the screen: an empty pick tidied away since). */
  function nextStep(list: Snap[]) {
    const now = contentKey(work);
    let snap = list.pop();
    while (snap && contentKey(snap.content) === now) snap = list.pop();
    return snap;
  }
  function undo() {
    if (picking) stopPicking();
    const h = hist.current;
    const snap = nextStep(h.past);
    if (!snap) return histChanged();
    h.future.push(snapOf(work));
    h.burst = null;
    histChanged();
    restore(snap);
  }
  function redo() {
    if (picking) stopPicking();
    const h = hist.current;
    const snap = nextStep(h.future);
    if (!snap) return histChanged();
    h.past.push(snapOf(work));
    h.burst = null;
    histChanged();
    restore(snap);
  }

  // Leaving a field ends its typing burst, even when nothing is typed where the caret goes next (owner, Dec 10): typing
  // in it again, however soon, is a new step. And a field left with words in it: those are the words a later
  // clear-and-delete brings back (a finished rename counts, even one made by deleting words).
  useEffect(() => {
    const onOut = (e: FocusEvent) => {
      const el = e.target as HTMLTextAreaElement;
      const fid = el?.getAttribute?.("data-fid");
      if (!fid) return;
      hist.current.burst = null;
      if (!el.value?.trim()) return;
      const label = el.getAttribute("aria-label");
      const key = label === "Section title" ? `${fid}:label` : label === "Item heading" ? `${fid}:text` : label === "Item subheading" ? `${fid.replace(/-sub$/, "")}:sub` : null;
      if (key) hist.current.kept.set(key, oneLine(el.value));
    };
    document.addEventListener("focusout", onOut, true);
    return () => document.removeEventListener("focusout", onOut, true);
  }, []);

  // Ctrl/⌘+Z undoes, Ctrl/⌘+Shift+Z and Ctrl+Y redo, on Build, text fields included: one history, not the browser's own
  // (whose undo, and the phone's shake-to-undo, are turned into ours too). Not in a sheet, whose fields keep their own.
  useEffect(() => {
    if (step !== "build") return;
    const inSheet = (t: EventTarget | null) => !!(t as HTMLElement | null)?.closest?.("[role=dialog]");
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || inSheet(e.target)) return;
      const k = e.key.toLowerCase();
      if (k === "z") {
        e.preventDefault();
        (e.shiftKey ? redoRef : undoRef).current();
      } else if (k === "y" && e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        redoRef.current();
      }
    };
    const onBefore = (e: InputEvent) => {
      if ((e.inputType !== "historyUndo" && e.inputType !== "historyRedo") || inSheet(e.target)) return;
      e.preventDefault();
      (e.inputType === "historyUndo" ? undoRef : redoRef).current();
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("beforeinput", onBefore, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("beforeinput", onBefore, true);
    };
  }, [step]);

  /** A change to the Stack: saved, and (unless `record` is false: Undo and Redo themselves) a step for Undo. */
  const edit = (fn: (w: Work) => Work, record = true) => {
    setWork((w) => {
      const n = fn(w);
      if (record) note(w, n);
      return n;
    });
    version.current++;
    dirty.current = true;
    if (target) setEdited(true);
    if (viewer && !guest) setSave("saving");
  };

  // Autosave a moment after the last change, once there's something to keep.
  useEffect(() => {
    if (!viewer || guest || !dirty.current || published) return;
    const t = setTimeout(async () => {
      // Saving (or publishing) since cleared it; nothing left to autosave.
      if (!dirty.current) return;
      // Nothing typed yet, or a duplicate changed back to how it opened: no draft. (A draft that exists keeps saving,
      // even emptied, so it matches the screen.)
      if ((!hasContent(workRef.current) && !saved.current) || untouchedCopy()) {
        dirty.current = false;
        return setSave("idle");
      }
      dirty.current = false;
      settle(await persist("draft"));
    }, 1200);
    return () => clearTimeout(t);
  }, [work, viewer, guest, persist, published, settle]);

  // Focus the field that was just added or selected, with the cursor at the end.
  // A new Stack (or a draft with nothing in it yet) opens with the caret in the title.
  const focusId = useRef<string | null>(opening.fresh ? "title" : null);
  /** Where in that field the caret goes (Undo and Redo put it back where it was); null: at the end. */
  const focusAt = useRef<number | null>(null);
  /** When a pick last acted on a key-229 Return, so the same press's own Enter, if one follows, is ignored. */
  const lastReturn = useRef(0);
  useEffect(() => {
    const id = focusId.current;
    if (!id) return;
    const el = document.querySelector<HTMLElement>(`[data-fid="${id}"]`);
    if (!el) return;
    focusId.current = null;
    const at = focusAt.current;
    focusAt.current = null;
    focusField(el);
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
      const p = at === null ? el.value.length : Math.min(at, el.value.length);
      el.setSelectionRange(p, p);
    } else caretEnd(el);
  });

  const mapLineIn = (w: Work, id: string, fn: (l: Line) => Line): Work => ({ ...w, sections: w.sections.map((sec) => ({ ...sec, lines: sec.lines.map((l) => (l.id === id ? fn(l) : l)) })) });
  const mapLine = (id: string, fn: (l: Line, w: Work) => Line) => edit((w) => mapLineIn(w, id, (l) => fn(l, w)));
  /**
   * Drops empty lines, and section headings never typed in with no picks under them (Dec 10 handoff § 5: they go like
   * blank picks), as happens when you move on; never `keep` (the pick or heading being opened), nor the last section.
   */
  const prune = (w: Work, keep: string | null): Work => {
    const secs = w.sections.map((sec) => ({ ...sec, lines: sec.lines.filter((l) => l.id === keep || !isEmpty(l)) }));
    const kept = secs.filter((sec) => sec.id === keep || !sec.headed || sec.label.trim() || sec.lines.length);
    return { ...w, sections: kept.length ? kept : [{ ...secs[0], headed: false, label: "" }] };
  };
  const lineCount = (w: Work) => w.sections.reduce((n, sec) => n + sec.lines.length, 0);

  /** Selects a line or section heading (or nothing), dropping empty lines. */
  function select(next: Sel) {
    setWork((w) => prune(w, next?.id ?? null));
    if (next) focusId.current = next.id;
    else {
      setToolsOpen(false);
      setTagFor(null);
      setDateFor(null);
      setListMenu(false);
    }
    setSel(next);
  }

  function addLine(secId: string, afterId: string | null, format: ListFormat, atStart = false) {
    if (lineCount(prune(work, null)) >= MAX_ITEMS) return toast(FULL_ITEMS);
    const l = newLine(format);
    focusId.current = l.id;
    edit((w0) => {
      // (The section it goes in stays, even a heading not typed in yet.)
      const w = prune(w0, secId);
      return {
        ...w,
        sections: w.sections.map((sec) => {
          if (sec.id !== secId) return sec;
          const lines = [...sec.lines];
          const i = afterId ? lines.findIndex((x) => x.id === afterId) : -1;
          if (i >= 0) lines.splice(i + 1, 0, l);
          else if (atStart) lines.unshift(l);
          else lines.push(l);
          return { ...sec, lines };
        }),
      };
    });
    setSel({ kind: "line", id: l.id });
  }

  /** Starts a new section at a line: after it, or in its place when `dropLine` (an empty line turned into a heading). */
  function splitSection(w: Work, lineId: string, label: string, dropLine: boolean): [Work, string] {
    const si = w.sections.findIndex((x) => x.lines.some((l) => l.id === lineId));
    const secs = w.sections.map((x) => ({ ...x, lines: [...x.lines] }));
    const i = secs[si].lines.findIndex((l) => l.id === lineId);
    const keep = secs[si].lines.slice(0, dropLine ? i : i + 1);
    const after = secs[si].lines.slice(i + 1);
    if (!keep.length && !secs[si].headed) {
      secs[si] = { ...secs[si], headed: true, label, lines: after };
      return [{ ...w, sections: secs }, secs[si].id];
    }
    const sid = uid();
    secs[si].lines = keep;
    secs.splice(si + 1, 0, { id: sid, headed: true, label, lines: after });
    return [{ ...w, sections: secs }, sid];
  }

  /** Whether the caret is at the very start of a pick's name (nothing selected). */
  function caretAtStart(lineId: string) {
    const el = document.activeElement;
    return el instanceof HTMLTextAreaElement && el.getAttribute("data-fid") === lineId && el.selectionStart === 0 && el.selectionEnd === 0;
  }
  /** A new empty heading just above a pick: the pick and the rest of its section go under it. */
  function headingAbove(w: Work, lineId: string): [Work, string] {
    const si = w.sections.findIndex((x) => x.lines.some((l) => l.id === lineId));
    const secs = w.sections.map((x) => ({ ...x, lines: [...x.lines] }));
    const i = secs[si].lines.findIndex((l) => l.id === lineId);
    const before = secs[si].lines.slice(0, i),
      moved = secs[si].lines.slice(i);
    if (!before.length && !secs[si].headed) {
      secs[si] = { ...secs[si], headed: true, label: "" };
      return [{ ...w, sections: secs }, secs[si].id];
    }
    const sid = uid();
    secs[si].lines = before;
    secs.splice(si + 1, 0, { id: sid, headed: true, label: "", lines: moved });
    return [{ ...w, sections: secs }, sid];
  }

  function goSection(next: Work, sid: string) {
    focusId.current = sid;
    edit(() => prune(next, sid));
    setSel({ kind: "sec", id: sid });
  }

  /**
   * A choice from the toolbar. On a selected pick, Numbered or Bulleted changes its format, and Section turns an
   * empty pick into a section title or starts a new section after it; on a selected section title it adds a pick
   * of that format under it, or a new section after it.
   */
  function pick(type: Pick) {
    const w = work;
    const newSection = type === "section";
    if (newSection && headedCount(w) >= MAX_SECTIONS) return toast(FULL_SECTIONS);
    const line = selLine;
    if (line) {
      // With the caret at the very start of a named pick, the new heading goes above it, the pick and the rest of its
      // section under it (Dec 10 handoff § 5); anywhere else, below it.
      if (newSection && line.text.trim() && caretAtStart(line.id)) return goSection(...headingAbove(w, line.id));
      if (newSection) return goSection(...splitSection(w, line.id, "", isEmpty(line)));
      focusId.current = line.id;
      if (line.format === type) return;
      const si = w.sections.findIndex((x) => x.lines.some((l) => l.id === line.id));
      const li = w.sections[si].lines.findIndex((l) => l.id === line.id);
      const mid = mapLineIn(w, line.id, (x) => ({ ...x, format: type }));
      const [next] = reflow(mid, si, li, type);
      // No "Switched N items" toast (owner, Dec 13); the toolbar's Undo puts them back in one step.
      return edit(() => next);
    }
    if (sel?.kind === "sec") {
      // A heading with nothing typed in it turns back into a pick in its place (owner, Dec 10): Section then Numbered
      // on an empty pick just switches it, leaving no blank heading behind. Its picks, if any, join the section above.
      const head = w.sections.find((x) => x.id === sel.id);
      if (!newSection && head && !head.label.trim()) {
        const l = newLine(type);
        focusId.current = l.id;
        // (The heading itself is kept until it's turned: tidying would drop it first, as never typed in.)
        edit((w0) => headingToPick(prune(w0, sel.id), sel.id, l));
        setSel({ kind: "line", id: l.id });
        return;
      }
      if (newSection) {
        const i = w.sections.findIndex((x) => x.id === sel.id);
        const sid = uid();
        const secs = [...w.sections];
        secs.splice(i + 1, 0, { id: sid, headed: true, label: "", lines: [] });
        return goSection({ ...w, sections: secs }, sid);
      }
      return addLine(sel.id, null, type, true);
    }
    const last = w.sections[w.sections.length - 1];
    if (newSection) {
      if (w.sections.length === 1 && !last.headed && !last.lines.length) return goSection({ ...w, sections: [{ ...last, headed: true, label: "" }] }, last.id);
      const sid = uid();
      return goSection({ ...w, sections: [...w.sections, { id: sid, headed: true, label: "", lines: [] }] }, sid);
    }
    addLine(last.id, null, type);
  }

  /**
   * Starting a numbered or bulleted pick right after a list of the other kind switches that list over, so a list
   * doesn't mix numbers and bullets. Returns the stack and how many picks changed.
   */
  function reflow(w: Work, si: number, end: number, type: ListFormat): [Work, number] {
    const lines = [...w.sections[si].lines];
    let n = 0;
    for (let j = end - 1; j >= 0; j--) {
      if (lines[j].format !== type) {
        lines[j] = { ...lines[j], format: type };
        n++;
      }
    }
    return n ? [{ ...w, sections: w.sections.map((x, i) => (i === si ? { ...x, lines } : x)) }, n] : [w, 0];
  }

  /** Done on a pick: leaves it (an empty pick goes away). */
  function doneLine(l: Line) {
    (document.activeElement as HTMLElement | null)?.blur?.();
    select(null);
    if (isEmpty(l)) setWork((w) => prune(w, null));
  }

  /** Puts the caret at the end of a field that's on screen now (by its data-fid). */
  function caretTo(fid: string) {
    const el = document.querySelector<HTMLTextAreaElement>(`[data-fid="${fid}"]`);
    if (!el) return false;
    focusField(el);
    el.setSelectionRange(el.value.length, el.value.length);
    return true;
  }

  /** Selects a pick with the caret at the end of its heading (or its subheading). */
  function goToLine(id: string, field: "text" | "sub" = "text") {
    select({ kind: "line", id });
    focusId.current = field === "sub" ? `${id}-sub` : id;
  }

  /** Closes the selected pick or section: nothing selected, keyboard down; an empty pick goes. */
  function closeSel() {
    (document.activeElement as HTMLElement | null)?.blur?.();
    select(null);
  }

  /**
   * Return in a pick (create flow v4, 02 › 1.2): from a heading with text, on to its subheading; from the
   * subheading, to the end of the next pick in the section, adding one only after the section's last pick. Return
   * on an empty pick closes it (it goes).
   */
  function enterLine(secId: string, l: Line, field: "text" | "sub") {
    if (isEmpty(l)) return closeSel();
    if (field === "text") return void caretTo(`${l.id}-sub`);
    const lines = work.sections.find((x) => x.id === secId)?.lines ?? [];
    const next = lines[lines.findIndex((x) => x.id === l.id) + 1];
    if (next) return goToLine(next.id);
    addLine(secId, l.id, l.format);
  }

  /** The caret after something above it went: the end of this pick (its subheading if it has one), or the description. */
  function caretAfterRemoval(prev: Line | undefined) {
    if (prev) goToLine(prev.id, prev.sub.trim() ? "sub" : "text");
    else {
      select(null);
      focusId.current = "desc";
    }
  }

  /** Backspace on an empty pick: it goes, and the caret moves to the end of the pick above (or the description). */
  function backspaceLine(l: Line) {
    const home = work.sections.find((sec) => sec.lines.some((x) => x.id === l.id));
    if (!home) return;
    const flat = work.sections.flatMap((sec) => sec.lines);
    const prev = flat[flat.findIndex((x) => x.id === l.id) - 1];
    // The first pick under a heading: Backspace goes to that heading, caret at the end of its text (Dec 10 handoff § 5).
    if (home.headed && home.lines[0].id === l.id) {
      if (tagFor === l.id) setTagFor(null);
      if (dateFor === l.id) setDateFor(null);
      edit((w) => ({ ...w, sections: w.sections.map((x) => ({ ...x, lines: x.lines.filter((y) => y.id !== l.id) })) }));
      focusId.current = home.id;
      setSel({ kind: "sec", id: home.id });
      return;
    }
    if (tagFor === l.id) setTagFor(null);
    if (dateFor === l.id) setDateFor(null);
    edit((w) => ({ ...w, sections: w.sections.map((x) => ({ ...x, lines: x.lines.filter((y) => y.id !== l.id) })) }));
    caretAfterRemoval(prev);
  }

  /** An open pick's trash (Dec 10 handoff § 6): it goes (one Undo step brings it back); the last pick anywhere is
   *  replaced by a fresh empty numbered pick, open. Otherwise what's left closes, the toolbar staying for Undo. */
  function trashLine(l: Line) {
    if (tagFor === l.id) setTagFor(null);
    if (dateFor === l.id) setDateFor(null);
    const last = lineCount(work) === 1;
    const fresh = newLine("num");
    edit((w) => {
      const secs = w.sections.map((x) => ({ ...x, lines: x.lines.filter((y) => y.id !== l.id) }));
      if (last) secs[0] = { ...secs[0], lines: [fresh] };
      return { ...w, sections: secs };
    });
    if (last) {
      focusId.current = fresh.id;
      setSel({ kind: "line", id: fresh.id });
    } else {
      (document.activeElement as HTMLElement | null)?.blur?.();
      setSel(null);
      setToolsOpen(true);
    }
    // No "deleted" toast (owner, Dec 13: it stayed too long); the toolbar's Undo brings it back.
  }
  /**
   * The open item's + (Javonie, Dec 28; it replaced Duplicate): a blank item of the same type right below it, or right
   * above it with the caret at the very start of its name (as Sec does for a section). On an empty item (already a
   * blank one) or at the item limit, nothing.
   */
  function addNear(secId: string, l: Line) {
    if (isEmpty(l)) return;
    if (!l.text.trim() || !caretAtStart(l.id)) return addLine(secId, l.id, l.format === "bullet" ? "bullet" : "num");
    if (lineCount(prune(work, null)) >= MAX_ITEMS) return toast(FULL_ITEMS);
    const fresh = newLine(l.format === "bullet" ? "bullet" : "num");
    focusId.current = fresh.id;
    edit((w0) => {
      const w = prune(w0, secId);
      return {
        ...w,
        sections: w.sections.map((sec) => {
          const k = sec.lines.findIndex((x) => x.id === l.id);
          if (k < 0) return sec;
          const lines = [...sec.lines];
          lines.splice(k, 0, fresh);
          return { ...sec, lines };
        }),
      };
    });
    setSel({ kind: "line", id: fresh.id });
  }
  /** An open heading's trash: the heading goes, its picks join the section above (or are ungrouped); Undo brings it back. */
  function trashHeading(sec: Sec) {
    (document.activeElement as HTMLElement | null)?.blur?.();
    edit((w) => mergeHeading(w, sec.id));
    setSel(null);
    setToolsOpen(true);
    // No "deleted" toast (owner, Dec 13: it stayed too long); the toolbar's Undo brings it back.
  }
  /** Backspace on an empty section heading: the heading goes and its picks join the section above (or are ungrouped). */
  function backspaceHeading(sec: Sec) {
    const si = work.sections.findIndex((x) => x.id === sec.id);
    if (si < 0) return;
    const prev = work.sections
      .slice(0, si)
      .flatMap((x) => x.lines)
      .at(-1);
    edit((w) => mergeHeading(w, sec.id));
    caretAfterRemoval(prev);
  }

  /**
   * Tapping the title, the description or empty space closes what's open and the toolbar (Dec 10 handoff § 1), even
   * an empty pick (which goes). Judged where the finger went down (pointerdown), so opening a heading, which swaps in
   * the toolbar and shifts the page mid-tap, doesn't count as tapping away.
   */
  function tapAway() {
    if (picking || (!sel && !toolsOpen)) return;
    select(null);
  }

  /**
   * A pick's heading or subheading changed (`field`; `at`: the caret after it). Its links move with the text (10e). A
   * web address typed into it stays in the words as typed (owner, Dec 13), and shows as a link once the pick is closed.
   */
  function writeText(id: string, field: "text" | "sub", value: string, at?: number) {
    const v = oneLine(value);
    const l = work.sections.flatMap((sec) => sec.lines).find((x) => x.id === id);
    if (!l) return;
    const textLinks = moveLinks(l.textLinks, fieldKey(field), l[field], v, at);
    const mentions = moveMentions(l.mentions, fieldKey(field), l[field], v, at);
    mapLine(id, (x) => ({ ...x, [field]: v, textLinks, mentions }));
  }

  // ── Smart paste (Javonie, Jan 2 2027; lib/smartPaste.ts) ──
  // Pasting a list (two or more lines that look like one) into an empty item, into the title of a Stack with no items
  // yet, or with the blank Stack's paste box makes items and sections, link names kept, as one Undo step. A message
  // says what happened, with an Undo that puts back what was there and pastes the same text the ordinary way. Pasting
  // into words already there works as before but keeps link names. Paste as plain text (⌘⇧V) skips all of it.
  /** When ⌘⇧V / Ctrl+Shift+V (⌥⇧⌘V in Safari) was last pressed: a paste right after it is plain. */
  const plainPasteAt = useRef(0);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === "v") plainPasteAt.current = Date.now();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);
  /** The message after a smart paste: what it says, and what its Undo puts back (the content before, the paste's text
   *  and where it went). */
  const [pasteNote, setPasteNote] = useState<{ key: number; detail: string; before: Snap["content"]; after: string; text: string; into: { id: string; field: "text" | "sub" } | "title" } | null>(null);
  useEffect(() => {
    if (!pasteNote) return;
    const t = setTimeout(() => setPasteNote(null), 8000);
    return () => clearTimeout(t);
  }, [pasteNote]);
  // Any edit after the paste (Javonie's review): the message and its Undo go, so that Undo can't take a later change
  // back with it. The toolbar's Undo and ⌘Z still undo step by step.
  useEffect(() => {
    if (pasteNote && contentKey(work) !== pasteNote.after) setPasteNote(null);
  }, [work, pasteNote]);
  /** Whether the Stack has an item with anything in it (the paste box shows until it has). */
  const hasItems = work.sections.some((sec) => sec.lines.some((l) => !isEmpty(l)));

  /**
   * Puts a pasted list in: in place of the empty item `lineId` (or, with none, at the end), its headings starting
   * sections. Keeps the app's limits (items, sections, links per item) and says what didn't fit.
   */
  function putList(list: PastedList, lineId: string | null, raw: string, into: { id: string; field: "text" | "sub" } | "title") {
    const w = work;
    const all = w.sections.flatMap((sec) => sec.lines);
    const target = lineId ? all.find((l) => l.id === lineId) : undefined;
    const format: ListFormat = target?.format ?? all[0]?.format ?? "num";
    const room = MAX_ITEMS - all.filter((l) => !isEmpty(l) && l.id !== lineId).length;
    let heads = headedCount(w);
    const notes: FitNotes = { droppedLinks: false };
    const totalItems = list.blocks.filter((b) => b.kind === "item").length;
    const totalSecs = list.blocks.filter((b) => b.kind === "section").length;
    let added = 0;
    let secsAdded = 0;
    let links = false;

    const si = target ? w.sections.findIndex((x) => x.lines.some((l) => l.id === target.id)) : w.sections.length - 1;
    const home = w.sections[si];
    const li = target ? home.lines.findIndex((l) => l.id === target.id) : home.lines.length;
    const out: Sec[] = w.sections.slice(0, si);
    let cur: Sec = { ...home, lines: home.lines.slice(0, li).filter((l) => !isEmpty(l)) };
    for (const b of list.blocks) {
      if (added >= room) break;
      if (b.kind === "section") {
        // Past the sections limit its items stay under the last section.
        if (heads >= MAX_SECTIONS) continue;
        // A heading whose items won't fit isn't added either.
        heads++;
        secsAdded++;
        out.push(cur);
        cur = { id: uid(), headed: true, label: b.label, lines: [] };
        continue;
      }
      const it = fitItem(b, MAX_TEXT_LINKS, notes);
      if (it.links.length || typedUrls(it.text).length || typedUrls(it.sub).length) links = true;
      cur.lines.push({ ...newLine(format), text: it.text, sub: it.sub, textLinks: it.links.map((k): TextLink => ({ in: k.in, at: k.at, url: k.url, words: k.words })) });
      added++;
    }
    // A last heading left with no items (they didn't fit) goes.
    if (cur.headed && !cur.lines.length && cur.id !== home.id) {
      heads--;
      secsAdded--;
      cur = out.pop()!;
    }
    cur = { ...cur, lines: [...cur.lines, ...home.lines.slice(li + (target ? 1 : 0))] };
    out.push(cur, ...w.sections.slice(si + 1));
    // A section with no heading and nothing in it (the blank Stack's first) goes, unless it's the only one.
    const sections = out.filter((x) => x.headed || x.lines.length);
    const title = list.title && !w.title.trim() ? list.title : w.title;

    focusId.current = null;
    const a = document.activeElement as HTMLElement | null;
    if (a && /^(TEXTAREA|INPUT)$/.test(a.tagName)) a.blur();
    const before = { title: w.title, description: w.description, descMentions: w.descMentions, sections: w.sections };
    const after = { ...w, title, sections: sections.length ? sections : [{ ...home, headed: false, label: "", lines: [newLine(format)] }] };
    edit(() => after);
    setSel(null);
    setTagFor(null);
    setDateFor(null);

    // "17 items in 5 sections, links included"; what didn't fit is said, never cut silently.
    const items = added < totalItems ? `Added the first ${added} of ${totalItems} items` : `${added} ${added === 1 ? "item" : "items"}`;
    const parts = [items + (secsAdded > 0 ? ` in ${secsAdded} ${secsAdded === 1 ? "section" : "sections"}` : "")];
    if (links) parts.push("links included");
    let detail = parts.join(", ");
    if (secsAdded < totalSecs && heads >= MAX_SECTIONS) detail += `. Only ${MAX_SECTIONS} sections fit`;
    if (notes.droppedLinks) detail += `. Some links were left out (${MAX_TEXT_LINKS} per item)`;
    setPasteNote({ key: Date.now(), detail, before, after: contentKey(after), text: raw, into });
  }

  /** The message's Undo: what was there before comes back (one step), then the same text pasted the ordinary way. */
  function undoPaste() {
    const n = pasteNote;
    if (!n) return;
    setPasteNote(null);
    if (contentKey(work) !== n.after) return;
    const v = oneLine(n.text).trim();
    if (n.into === "title") {
      edit((w) => ({ ...w, ...n.before, title: n.before.title + v }));
      setSel(null);
      focusId.current = "title";
      return;
    }
    const { id, field } = n.into;
    edit((w) => mapLineIn({ ...w, ...n.before }, id, (l) => ({ ...l, [field]: l[field] + v })));
    setSel({ kind: "line", id });
    focusId.current = field === "text" ? id : `${id}-sub`;
  }

  // ── Select (Javonie, Jan 2 2027; it replaced Bold) ──
  // The toolbar's Select closes what's open and turns the toolbar itself into the select bar (cancel, the count,
  // Select all, then Move, Tag and Delete). Each item, and each section heading (for all of its items), gets a circle;
  // tapping anywhere on an item picks it, and links don't open. Each action is one Undo step, then selecting ends and a
  // message says what happened, with an Undo.
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  /** The last item picked or unpicked, for Shift-click's range. */
  const pickAnchor = useRef<string | null>(null);
  /** The Move sheet (phones) or menu (desktop); `naming` while New section asks for a name. */
  const [moveOpen, setMoveOpen] = useState(false);
  const [naming, setNaming] = useState<string | null>(null);
  const moveSheetRef = useRef<HTMLDivElement>(null);
  /** The Select tool, where focus goes after an action ends selecting (the Move button it came from is gone). */
  const selectToolRef = useRef<HTMLButtonElement>(null);
  const focusSelectTool = useRef(false);
  /** The tags picker, for every picked item. */
  const [pickTags, setPickTags] = useState(false);
  /** The message after an action: what it says, and the content it left (its Undo only works until the next edit). */
  const [pickNote, setPickNote] = useState<{ key: number; title: string; detail?: string; after: string | null } | null>(null);
  useEffect(() => {
    if (!pickNote) return;
    const t = setTimeout(() => setPickNote(null), 8000);
    return () => clearTimeout(t);
  }, [pickNote]);
  useEffect(() => {
    if (pickNote?.after && contentKey(work) !== pickNote.after) setPickNote(null);
  }, [work, pickNote]);
  const pickLines = work.sections.flatMap((sec) => sec.lines);
  const pickedIds = new Set(picked.filter((id) => pickLines.some((l) => l.id === id)));
  const pickCount = pickedIds.size;
  const allPicked = pickLines.length > 0 && pickCount === pickLines.length;

  function startPicking() {
    (document.activeElement as HTMLElement | null)?.blur?.();
    select(null);
    setToolsOpen(true);
    setHistMenu(false);
    setTipsMenu(false);
    setLinkMenu(null);
    setPasteNote(null);
    setPickNote(null);
    setPicked([]);
    pickAnchor.current = null;
    setPicking(true);
  }
  function stopPicking() {
    setPicking(false);
    setPicked([]);
    setMoveOpen(false);
    setNaming(null);
    setPickTags(false);
  }
  /** Picks or unpicks an item; with Shift, everything from the last one tapped to this one is picked. */
  function togglePick(id: string, range: boolean) {
    const from = pickAnchor.current;
    setPicked((cur) => {
      if (range && from && from !== id) {
        const ids = pickLines.map((l) => l.id);
        const [a, b] = [ids.indexOf(from), ids.indexOf(id)].sort((x, y) => x - y);
        if (a >= 0) return [...new Set([...cur, ...ids.slice(a, b + 1)])];
      }
      return cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
    });
    pickAnchor.current = id;
  }
  /** A section heading's circle: all of its items, or none of them when they're all picked already. */
  function togglePickSection(sec: Sec) {
    const ids = sec.lines.map((l) => l.id);
    if (!ids.length) return;
    const all = ids.every((id) => pickedIds.has(id));
    setPicked((cur) => (all ? cur.filter((x) => !ids.includes(x)) : [...new Set([...cur, ...ids])]));
  }
  /** After an action: selecting ends and the message says what happened. */
  function finishPick(after: Work | null, title: string, detail?: string) {
    if (after) edit(() => after);
    if (document.activeElement && document.activeElement !== document.body) focusSelectTool.current = true;
    stopPicking();
    setPasteNote(null);
    setPickNote({ key: Date.now(), title, detail, after: after ? contentKey(after) : null });
  }
  const itemsWord = (n: number) => `${n} ${n === 1 ? "item" : "items"}`;
  const secName = (sec: Sec) => oneLine(sec.label).trim() || "Untitled section";
  /** Move: the picked items go to the end of a section (or the top or bottom, or a new section), in the order they were. */
  function movePicked(to: { kind: "sec"; id: string } | { kind: "top" } | { kind: "bottom" } | { kind: "new"; label: string }) {
    const moving = pickLines.filter((l) => pickedIds.has(l.id));
    if (!moving.length) return;
    let secs = work.sections.map((x) => ({ ...x, lines: x.lines.filter((l) => !pickedIds.has(l.id)) }));
    let where = "";
    if (to.kind === "new") {
      secs = [...secs, { id: uid(), headed: true, label: oneLine(to.label).trim(), lines: moving }];
      where = oneLine(to.label).trim();
    } else if (to.kind === "top") {
      secs[0] = { ...secs[0], lines: [...moving, ...secs[0].lines] };
      where = "the top";
    } else if (to.kind === "bottom") {
      const k = secs.length - 1;
      secs[k] = { ...secs[k], lines: [...secs[k].lines, ...moving] };
      where = "the bottom";
    } else {
      const sec = secs.find((x) => x.id === to.id);
      if (!sec) return;
      secs = secs.map((x) => (x.id === to.id ? { ...x, lines: [...x.lines, ...moving] } : x));
      where = sec.headed ? secName(sec) : "the top";
    }
    finishPick({ ...work, sections: secs }, `Moved ${moving.length} to ${where}`);
  }
  /** Tag: adds the tag to every picked item that doesn't have it and has room (Free or a price, or a rating, swaps in
   *  for the one it has, as in the picker). Items at the tag limit are left alone, and the message says so. */
  function tagPicked(tag: string) {
    const t = tag.trim();
    let tagged = 0;
    let had = 0;
    let full = 0;
    const secs = work.sections.map((sec) => ({
      ...sec,
      lines: sec.lines.map((l) => {
        if (!pickedIds.has(l.id)) return l;
        if (l.tags.some((x) => x.toLowerCase() === t.toLowerCase())) return had++, l;
        const same = oneOf(l.tags, t);
        if (!same && l.tags.length >= MAX_TAGS) return full++, l;
        tagged++;
        return { ...l, tags: sortTags(same ? l.tags.map((y) => (y === same ? t : y)) : [...l.tags, t]) };
      }),
    }));
    const notes: string[] = [];
    if (had) notes.push(`${itemsWord(had)} already had it`);
    if (full) notes.push(`${itemsWord(full)} already ${full === 1 ? "has" : "have"} ${MAX_TAGS} tags`);
    const detail = notes.length ? notes.join(". ") : undefined;
    if (!tagged) return finishPick(null, "No items tagged", detail);
    finishPick({ ...work, sections: secs }, `Tagged ${itemsWord(tagged)}`, detail);
  }
  /** Delete: the picked items go; sections left empty stay. With nothing left, a fresh empty item takes their place. */
  function deletePicked() {
    const n = pickCount;
    if (!n) return;
    const secs = work.sections.map((x) => ({ ...x, lines: x.lines.filter((l) => !pickedIds.has(l.id)) }));
    if (!secs.some((x) => x.lines.length)) secs[0] = { ...secs[0], lines: [newLine("num")] };
    finishPick({ ...work, sections: secs }, `Deleted ${itemsWord(n)}`);
  }
  /** The message's Undo: the action's one step, while nothing has changed since. */
  function undoPick() {
    const n = pickNote;
    setPickNote(null);
    if (n?.after && contentKey(work) === n.after) undo();
  }
  // Esc: closes Move's sheet or menu (or the tags picker) first, then stops selecting. Leaving Build stops it too.
  useEffect(() => {
    if (!picking) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      if (naming !== null) setNaming(null);
      else if (moveOpen) setMoveOpen(false);
      else if (pickTags) setPickTags(false);
      else stopPicking();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [picking, moveOpen, naming, pickTags]);
  useEffect(() => {
    if (step !== "build") stopPicking();
  }, [step]);
  useEffect(() => {
    if (picking || !focusSelectTool.current) return;
    focusSelectTool.current = false;
    const now = document.activeElement;
    if (!now || now === document.body || !now.isConnected) selectToolRef.current?.focus({ preventScroll: true });
  });
  // ⌘B / Ctrl+B (Javonie, Jan 2 2027): the Bold button is gone, but the key still switches item headings between bold
  // and regular, as the button did. Not in a sheet.
  useEffect(() => {
    if (step !== "build") return;
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== "b") return;
      if ((e.target as HTMLElement | null)?.closest?.("[role=dialog]")) return;
      e.preventDefault();
      edit((w) => ({ ...w, boldHeads: !w.boldHeads }), false);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });

  /**
   * A paste into a pick's heading or subheading, or the title. Returns true when it handled it (the browser's own
   * paste is then stopped); false leaves the paste exactly as it works today.
   */
  function smartPaste(e: React.ClipboardEvent<HTMLTextAreaElement>, into: { id: string; field: "text" | "sub" } | "title"): boolean {
    if (reorder || Date.now() - plainPasteAt.current < 1500) return false;
    const html = e.clipboardData.getData("text/html") || null;
    const text = e.clipboardData.getData("text/plain") || e.clipboardData.getData("text");
    if (!text && !html) return false;
    const line = into === "title" ? undefined : work.sections.flatMap((sec) => sec.lines).find((l) => l.id === into.id);
    // A list: into an empty item, or the title while the Stack has no items.
    const listHere = into === "title" ? !hasItems && !work.title.trim() : !!line && isEmpty(line);
    if (listHere) {
      const list = readList(html, text, !work.title.trim());
      if (list) {
        e.preventDefault();
        const empty = work.sections.flatMap((sec) => sec.lines).find((l) => isEmpty(l));
        putList(list, line?.id ?? empty?.id ?? null, text, into);
        return true;
      }
    }
    if (into === "title" || !line) return false;
    // Words pasted into an item (one line, or into words already there): as today, with link names kept.
    const read = readInline(html);
    if (!read) return false;
    e.preventDefault();
    // Spaces at the edges of what was copied stay, as the browser's own paste keeps them.
    const lead = /^[ \t]+/.test(text) && !read.text.startsWith(" ") ? " " : "";
    const ins = { text: lead + read.text + (/[ \t]+$/.test(text) && !read.text.endsWith(" ") ? " " : ""), links: read.links.map((k) => ({ ...k, at: k.at + lead.length })) };
    const el = e.currentTarget;
    const field = into.field;
    const key = fieldKey(field);
    const v = line[field];
    const s0 = el.selectionStart ?? v.length;
    const e0 = el.selectionEnd ?? s0;
    const next = v.slice(0, s0) + ins.text + v.slice(e0);
    const caret = s0 + ins.text.length;
    let textLinks = applyChange(line.textLinks, key, v, next, { s: s0, ea: e0, eb: caret });
    const other = field === "text" ? line.sub : line.text;
    let refused = false;
    for (const k of ins.links) {
      // Pasted inside linked words, the words join that link (as typing there does); no link inside a link.
      const at = s0 + k.at;
      if (textLinks.some((x) => x.in === key && x.words && at < x.at + x.words.length && at + k.words.length > x.at)) continue;
      if (textLinks.length + typedUrls(next).length + typedUrls(other).length >= MAX_TEXT_LINKS) {
        // Past the limit the words stay, without their link, and the person is told.
        refused = true;
        break;
      }
      textLinks = [...textLinks, { in: key, at: s0 + k.at, url: k.url, words: k.words }];
    }
    const mentions = moveMentions(line.mentions, key, v, next, caret);
    mapLine(line.id, (x) => ({ ...x, [field]: next, textLinks, mentions }));
    focusId.current = field === "text" ? line.id : `${line.id}-sub`;
    focusAt.current = caret;
    if (refused) toast(FULL_LINKS);
    return true;
  }

  /** The blank Stack's paste box: reads what was copied (the browser may ask), else says what to do. */
  async function pasteFromBox() {
    const first = work.sections.flatMap((sec) => sec.lines).find((l) => isEmpty(l));
    const toFirst = (msg: string) => {
      if (first) {
        setSel({ kind: "line", id: first.id });
        focusId.current = first.id;
      } else addItem();
      toast(msg);
    };
    let html: string | null = null;
    let text = "";
    try {
      if (navigator.clipboard?.read) {
        const items = await navigator.clipboard.read();
        for (const it of items) {
          if (!html && it.types.includes("text/html")) html = await (await it.getType("text/html")).text();
          if (!text && it.types.includes("text/plain")) text = await (await it.getType("text/plain")).text();
        }
      } else if (navigator.clipboard?.readText) text = await navigator.clipboard.readText();
      else return toFirst("Now paste your list here");
    } catch {
      // Refused, or not allowed here: the person pastes it themselves.
      return toFirst("Now paste your list here");
    }
    if (!text.trim() && !html) return toast("Copy a list first, then tap here");
    const list = readList(html, text, !work.title.trim());
    if (list) return putList(list, first?.id ?? null, text, first ? { id: first.id, field: "text" } : "title");
    // One line, or paragraphs: into the first item as an ordinary paste would (with a link's name kept).
    const ins = readInline(html);
    const words = ins?.text ?? oneLine(text).trim();
    const target = first ?? newLine(work.sections[0]?.lines[0]?.format ?? "num");
    const allowed = MAX_TEXT_LINKS - Math.min(MAX_TEXT_LINKS, typedUrls(words).length);
    const links: TextLink[] = (ins?.links ?? []).slice(0, allowed).map((k) => ({ in: "text", at: k.at, url: k.url, words: k.words }));
    if ((ins?.links.length ?? 0) > allowed) toast(FULL_LINKS);
    if (first) mapLine(first.id, (x) => ({ ...x, text: words, textLinks: links }));
    else edit((w) => ({ ...w, sections: w.sections.map((sec, i) => (i === w.sections.length - 1 ? { ...sec, lines: [...sec.lines, { ...target, text: words, textLinks: links }] } : sec)) }));
    setSel({ kind: "line", id: target.id });
    focusId.current = target.id;
  }

  // ── @mentions (owner, Dec 13; lib/mentions.ts) ──
  // Typing @ and a letter in the description, a heading or a subheading suggests creators; choosing one writes their
  // @username and keeps the mention by account. Typing a username by hand stays plain text.
  /** The "@partial" being typed: the field ("desc", or "{pick id}:text" / "{pick id}:sub"), where its @ is, the caret. */
  const [mq, setMq] = useState<{ key: string; start: number; end: number; q: string; above: boolean; h: number } | null>(null);
  const suggest = useMentionSearch(mq && mq.q ? mq.q : null);
  /** After typing or moving the caret in a field: whether an "@partial" sits just before the caret. */
  function trackMention(key: string, el: HTMLTextAreaElement) {
    const end = el.selectionEnd ?? el.value.length;
    const p = el.selectionStart === end ? partialAt(oneLine(el.value), end) : null;
    if (!p) return setMq(null);
    // Below a field in the top part of what's showing (under the header), above one lower down (over the keyboard).
    const r = el.getBoundingClientRect();
    const above = r.top > (window.visualViewport?.height ?? window.innerHeight) * 0.45;
    setMq((cur) => (cur && cur.key === key && cur.start === p.start && cur.q === p.q && cur.end === end && cur.above === above ? cur : { key, start: p.start, end, q: p.q, above, h: Math.round(r.height) }));
  }
  function chooseMention(p: Person) {
    const q = mq;
    if (!q) return;
    setMq(null);
    let fid = "desc";
    let caret = 0;
    if (q.key === "desc") {
      const r = insertMention(work.description, work.descMentions, "description", q.start, q.end, p);
      caret = r.caret;
      edit((w) => ({ ...w, description: r.text, descMentions: r.mentions }));
    } else {
      const [id, field] = q.key.split(":") as [string, "text" | "sub"];
      const l = work.sections.flatMap((sec) => sec.lines).find((x) => x.id === id);
      if (!l) return;
      const r = insertMention(l[field], l.mentions, fieldKey(field), q.start, q.end, p);
      const textLinks = moveLinks(l.textLinks, fieldKey(field), l[field], r.text, r.caret);
      caret = r.caret;
      fid = field === "text" ? id : `${id}-sub`;
      mapLine(id, (x) => ({ ...x, [field]: r.text, textLinks, mentions: r.mentions }));
    }
    requestAnimationFrame(() => {
      const el = document.querySelector<HTMLTextAreaElement>(`[data-fid="${fid}"]`);
      if (!el) return;
      el.focus();
      el.setSelectionRange(caret, caret);
    });
  }
  /** Arrow keys, Return/Tab and Escape while suggestions show; true when it handled the key. */
  function mentionKeys(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (!suggest.people.length || e.nativeEvent.isComposing) return false;
    if (suggest.arrows(e)) return true;
    if (e.key === "Enter" || e.key === "Tab") {
      e.preventDefault();
      chooseMention(suggest.people[suggest.active]);
      return true;
    }
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      setMq(null);
      return true;
    }
    return false;
  }
  /** The suggestions, over the field `key` while it has an "@partial". */
  const mentionList = (key: string) =>
    mq?.key === key && suggest.people.length ? (
      <div className={s.mentionAnchor} data-place={mq.above ? "above" : "below"} style={{ "--field-h": `${mq.h}px` } as React.CSSProperties}>
        <MentionList people={suggest.people} active={suggest.active} choose={chooseMention} note={MENTION_NOTE} />
      </div>
    ) : null;

  /** Add item: a new pick at the end, in the format of the one above it. */
  function addItem() {
    const last = work.sections[work.sections.length - 1];
    const prev = work.sections.flatMap((sec) => sec.lines).at(-1);
    addLine(last.id, null, prev?.format ?? "num");
  }

  /** The format of the last pick before this section, for its first pick (numbered if there's none). */
  const prevFormat = (sec: Sec): ListFormat => {
    const i = work.sections.findIndex((x) => x.id === sec.id);
    return (
      work.sections
        .slice(0, i)
        .flatMap((x) => x.lines)
        .at(-1)?.format ?? "num"
    );
  };

  /** Return on a heading: into its first pick, or a new one when it has none (02 › 1.2). */
  function enterSec(sec: Sec) {
    const first = sec.lines[0];
    if (first) return goToLine(first.id);
    addLine(sec.id, null, prevFormat(sec), true);
  }

  /**
   * Moves a line one place up or down. At the edge of a section it crosses the heading into the next section;
   * the stack's first line can also move up above the first heading.
   */
  function moveLine(id: string, dir: -1 | 1) {
    focusId.current = id;
    edit((w) => {
      const secs = w.sections.map((x) => ({ ...x, lines: [...x.lines] }));
      const si = secs.findIndex((x) => x.lines.some((l) => l.id === id));
      if (si < 0) return w;
      const cur = secs[si].lines;
      const i = cur.findIndex((l) => l.id === id);
      const j = i + dir;
      if (j >= 0 && j < cur.length) [cur[i], cur[j]] = [cur[j], cur[i]];
      else if (dir < 0 && si > 0) secs[si - 1].lines.push(...cur.splice(i, 1));
      else if (dir < 0 && secs[0].headed) secs.unshift({ id: uid(), headed: false, label: "", lines: cur.splice(i, 1) });
      else if (dir > 0 && si < secs.length - 1) secs[si + 1].lines.unshift(...cur.splice(i, 1));
      return { ...w, sections: secs };
    });
  }

  // ── Drag to reorder (V4, agreed Nov 30; like a bucket's Reorder since Dec 15) ──
  // Press and hold a pick or a section heading for 0.3 s, then drag (in Order mode, press anywhere on a row and drag
  // straight away): the row lifts as a tilted card, the rows it passes slide aside, and a dashed gap shows where it
  // will land. Moving more than 8px before the hold is a scroll, not a drag. Escape, a cancelled
  // touch or pointer, leaving the window or the page cancel it, and nothing moves.
  const scrollRef = useRef<HTMLDivElement>(null);
  const downAt = useRef<HTMLElement | null>(null);
  const mainRef = useRef<HTMLElement>(null);
  // With a phone's keyboard up, the editor fits what can be seen (Dec 10 handoff § 1, owner's phone checks). The editor
  // (this <main>) is pinned to the visual viewport and cut to its height, so the top row and the toolbar stay at the top
  // of the screen and the picks scroll in their own container (scrollRef), the only thing that scrolls here. Driven by
  // visualViewport's events: each event schedules one animation frame (several in a row share it), which measures
  // and writes the editor's place only when it changed. Nothing on the document is touched, and the editor's own
  // inline styles are put back when the keyboard goes down. The field being typed in is revealed only when its caret
  // would be hidden behind the top row or the keyboard, by the smallest scroll that shows it.
  useEffect(() => {
    const vv = window.visualViewport;
    const m = mainRef.current;
    if (!vv || !m) return;
    const keys = ["position", "top", "left", "width", "height", "zIndex"] as const;
    let saved: Partial<Record<(typeof keys)[number], string>> | null = null;
    let lastKey = "";
    let raf = 0;
    let reveal = false;
    const update = () => {
      raf = 0;
      const keyboard = vv.height < window.innerHeight - 80;
      if (!keyboard) {
        if (saved) {
          for (const k of keys) m.style[k] = saved[k] ?? "";
          saved = null;
          lastKey = "";
        }
      } else {
        const app = m.parentElement?.getBoundingClientRect();
        const next = {
          position: "fixed",
          top: `${Math.round(vv.offsetTop)}px`,
          left: `${Math.round(app?.left ?? 0)}px`,
          width: `${Math.round(app?.width ?? vv.width)}px`,
          height: `${Math.round(vv.height)}px`,
          zIndex: "20",
        };
        const key = keys.map((k) => next[k]).join("|");
        if (key !== lastKey) {
          if (!saved) saved = Object.fromEntries(keys.map((k) => [k, m.style[k]]));
          for (const k of keys) if (m.style[k] !== next[k]) m.style[k] = next[k];
          lastKey = key;
        }
      }
      if (reveal) {
        reveal = false;
        revealCaret();
      }
    };
    // For a second after the caret moves or the view changes, the editor's place is checked on every frame, not only
    // on visualViewport's events: Safari slides the view while the keyboard comes up and tells about it late, which
    // left the top row and toolbar off screen for a moment before they jumped back (Javonie, Dec 15).
    let followUntil = 0;
    const frame = () => {
      update();
      if (!raf && performance.now() < followUntil) raf = requestAnimationFrame(frame);
    };
    const schedule = (alsoReveal = false) => {
      if (alsoReveal) reveal = true;
      followUntil = Math.max(followUntil, performance.now() + 1000);
      if (!raf) raf = requestAnimationFrame(frame);
    };
    const onViewport = () => schedule(true);
    // Once more a moment after the caret moves: if Safari slid the view anyway (it can, without an event), the editor
    // catches up then. One pending check at a time.
    let later: ReturnType<typeof setTimeout> | undefined;
    const onFocus = (e: FocusEvent) => {
      if (!scrollRef.current?.contains(e.target as Node)) return;
      schedule(true);
      clearTimeout(later);
      later = setTimeout(() => schedule(true), 350);
    };
    const onInput = (e: Event) => scrollRef.current?.contains(e.target as Node) && schedule(true);
    vv.addEventListener("resize", onViewport);
    vv.addEventListener("scroll", onViewport);
    window.addEventListener("resize", onViewport);
    document.addEventListener("focusin", onFocus);
    document.addEventListener("input", onInput, true);
    schedule();
    return () => {
      if (raf) cancelAnimationFrame(raf);
      clearTimeout(later);
      vv.removeEventListener("resize", onViewport);
      vv.removeEventListener("scroll", onViewport);
      window.removeEventListener("resize", onViewport);
      document.removeEventListener("focusin", onFocus);
      document.removeEventListener("input", onInput, true);
      if (saved) for (const k of keys) m.style[k] = saved[k] ?? "";
    };
  }, []);
  /**
   * Gives a field the caret without the browser scrolling anything (owner, Dec 10: from about the 5th pick the toolbar
   * went off screen). A field the app opens below the space above the keyboard made iPhone Safari slide the whole view
   * up to show it, without always saying so, taking the toolbar with it. So the field is first brought into view inside
   * the picks' own scroll container, by the least scroll, and focused with preventScroll: Safari has nothing to move.
   */
  function focusField(el: HTMLElement) {
    const sc = scrollRef.current;
    if (sc?.contains(el)) {
      const box = sc.getBoundingClientRect(),
        r = el.getBoundingClientRect();
      const room = 12;
      // Its first line is enough: the caret's own reveal follows once it's focused.
      const bottom = Math.min(r.bottom, r.top + 40);
      if (bottom > box.bottom - room) sc.scrollTop += bottom - (box.bottom - room);
      else if (r.top < box.top + room) sc.scrollTop -= box.top + room - r.top;
    }
    el.focus({ preventScroll: true });
  }

  /** Scrolls the picks by the least that shows the caret of the field being typed in, with a little room, when it's
   *  behind the top row or the keyboard (above or below what the picks container shows). Otherwise nothing moves.
   *  This runs on every keystroke, so the caret is only measured (caretRect) when the field reaches the top row or the
   *  keyboard. A field that fits fully inside the visible area with the same room has its caret inside it, so there is
   *  nothing to scroll (Dec 11). Typing at the end of the text never needs caretRect's hidden copy (Dec 24). */
  function revealCaret() {
    const sc = scrollRef.current;
    const el = document.activeElement;
    if (!sc || !(el instanceof HTMLTextAreaElement) || !sc.contains(el)) return;
    const box = sc.getBoundingClientRect();
    const room = 12;
    const field = el.getBoundingClientRect();
    if (field.top >= box.top + room && field.bottom <= box.bottom - room) return;
    const caret = caretRect(el);
    if (caret.bottom > box.bottom - room) sc.scrollTop += caret.bottom - (box.bottom - room);
    else if (caret.top < box.top + room) sc.scrollTop -= box.top + room - caret.top;
  }
  const bodyRef = useRef<HTMLDivElement>(null);
  const press = useRef<{ x: number; y: number; timer: ReturnType<typeof setTimeout> } | null>(null);
  // Each gesture has a number; ending or cancelling it (or leaving the page) moves the number on, so a hold timer or an
  // animation frame left over from an old gesture can never start a drag.
  const gesture = useRef(0);
  const frames = useRef<number[]>([]);
  const dragNow = useRef<Drag | null>(null);
  const pointer = useRef({ x: 0, y: 0 });
  // The tap that ends a drag isn't a tap on the row (it doesn't select it).
  const swallowClick = useRef(false);

  /** A point on screen, as a place in the scroll area's content. */
  const contentY = (clientY: number) => {
    const sc = scrollRef.current;
    return sc ? clientY - sc.getBoundingClientRect().top + sc.scrollTop : clientY;
  };

  function startPress(e: React.PointerEvent, id: string) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    // Buttons, links and the toolbar inside a row keep their own taps.
    const hit = (e.target as HTMLElement).closest("button, a, input, [role=toolbar], [role=menu], [role=button]");
    if (hit && hit !== e.currentTarget) return;
    // A field being written in never arms the hold (Dec 11: holding a section heading's text 0.3 s started a drag, which
    // took its caret and selection, and on iPhone Safari could leave the editor stuck). A heading moves from its
    // non-editable part, or anywhere in Reorder mode, where its text can't be edited.
    if ((e.target as HTMLElement).closest("textarea:not([readonly]), [contenteditable=true]")) return;
    // Anything left from an earlier gesture ends first.
    stopGesture();
    const g = gesture.current;
    pointer.current = { x: e.clientX, y: e.clientY };
    // Order mode, like a bucket's Reorder (Javonie, Dec 15): no hold, the row lifts as soon as it's pressed.
    if (reorder) {
      e.preventDefault();
      lift(id);
      return;
    }
    press.current = { x: e.clientX, y: e.clientY, timer: setTimeout(() => beginDrag(id, g), 300) };
  }

  function beginDrag(id: string, g: number) {
    if (g !== gesture.current) return;
    press.current = null;
    (document.activeElement as HTMLElement | null)?.blur?.();
    select(null);
    const frame = (fn: () => void) => frames.current.push(requestAnimationFrame(fn));
    // Measure once the rows have settled without a selection, unless the gesture ended meanwhile (released,
    // cancelled, or the page left).
    frame(() =>
      frame(() => {
        frames.current = [];
        if (g !== gesture.current) return;
        lift(id);
      }),
    );
  }

  /** Measures the rows and lifts `id` under the pointer. */
  function lift(id: string) {
    const sc = scrollRef.current;
    const body = bodyRef.current;
    if (!sc || !body) return;
    const top0 = sc.getBoundingClientRect().top;
    const rows = [...body.querySelectorAll<HTMLElement>("[data-row-id]")].map((el) => {
      const r = el.getBoundingClientRect();
      return { id: el.dataset.rowId ?? "", top: r.top - top0 + sc.scrollTop, height: r.height };
    });
    const from = rows.findIndex((r) => r.id === id);
    if (from < 0) return;
    navigator.vibrate?.(8);
    const h = rows[from].height;
    // The space a row takes, with the room below it (Order mode's boxes sit 8px apart).
    const next = rows[from + 1];
    const prev = rows[from - 1];
    const step = next ? next.top - rows[from].top : prev ? rows[from].top - prev.top - prev.height + h : h;
    const d: Drag = { id, from, to: from, dy: 0, h, step: step > 0 ? step : h, rows, startY: contentY(pointer.current.y), bodyTop: body.getBoundingClientRect().top + body.clientTop - top0 + sc.scrollTop };
    dragNow.current = d;
    setDrag(d);
  }

  /** The finger (or pointer) moved: the dragged row follows it, and its landing place is where its middle is. */
  function dragTo(clientY: number) {
    const d = dragNow.current;
    if (!d) return;
    // The lifted row stays within the list: from the first row's top to the last row's bottom.
    const first = d.rows[0];
    const last = d.rows[d.rows.length - 1];
    const own = d.rows[d.from];
    const raw = contentY(clientY) - d.startY;
    const dy = Math.max(first.top - own.top, Math.min(last.top + last.height - own.top - own.height, raw));
    // Where it lands follows the finger, even past the ends of the list (so the first and last places can be reached).
    const middle = own.top + d.h / 2 + raw;
    const to = d.rows.filter((r, i) => i !== d.from && r.top + r.height / 2 < middle).length;
    const next = { ...d, dy, to };
    dragNow.current = next;
    setDrag(next);
  }

  /**
   * Ends whatever gesture is under way: a hold still counting, a drag still being set up (its queued frames) and an
   * active drag (its lifted row and line; auto-scroll stops with it). Returns the active drag, if there was one, and
   * whether a drag was being set up.
   */
  function stopGesture(): { d: Drag | null; settingUp: boolean } {
    gesture.current++;
    const settingUp = frames.current.length > 0;
    if (press.current) {
      clearTimeout(press.current.timer);
      press.current = null;
    }
    frames.current.forEach(cancelAnimationFrame);
    frames.current = [];
    const d = dragNow.current;
    dragNow.current = null;
    if (d) setDrag(null);
    return { d, settingUp };
  }

  /** Lets go: the row moves to where the line was (or, cancelled, stays). Nothing is selected by the drop. */
  function endDrag(drop: boolean) {
    const { d, settingUp } = stopGesture();
    if (!d && !settingUp) return;
    // A hold that lifted (or was about to) isn't a tap: the click after it doesn't select the row.
    swallowClick.current = true;
    setTimeout(() => (swallowClick.current = false), 400);
    if (!d) return;
    if (drop && d.to !== d.from) {
      edit((w) => reorderRows(w, d.id, d.to));
    }
  }

  // Window-wide pointer and touch handlers, so the drag keeps going outside the row. They call the latest render's
  // functions through this ref.
  const dragHandlers = useRef<{ move: (x: number, y: number) => void; end: (drop: boolean) => void; active: () => boolean }>({
    move: () => {},
    end: () => {},
    active: () => false,
  });
  useEffect(() => {
    dragHandlers.current = {
      move: (x, y) => {
        pointer.current = { x, y };
        const p = press.current;
        if (p) {
          if (Math.hypot(x - p.x, y - p.y) > 8) {
            clearTimeout(p.timer);
            press.current = null;
          }
          return;
        }
        dragTo(y);
      },
      end: (drop) => endDrag(drop),
      // A press counting, a drag being set up, or an active drag.
      active: () => !!(press.current || frames.current.length || dragNow.current),
    };
  });
  useEffect(() => {
    const move = (e: PointerEvent) => dragHandlers.current.move(e.clientX, e.clientY);
    // While dragging, a finger moving doesn't scroll the page.
    const touch = (e: TouchEvent) => {
      if (dragNow.current) e.preventDefault();
      const t = e.touches[0];
      if (t) dragHandlers.current.move(t.clientX, t.clientY);
    };
    const up = () => dragHandlers.current.end(true);
    const cancel = () => dragHandlers.current.end(false);
    // A cancelled pointer ends the gesture without moving anything: a hold before it lifts (the browser took the touch
    // for scrolling), a mouse or pen drag. During a touch drag some browsers cancel the pointer while the touch goes
    // on; the touch events end it then (touchend drops it, touchcancel cancels it).
    const pointerCancel = (e: PointerEvent) => {
      if (e.pointerType === "touch" && dragNow.current) return;
      cancel();
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && dragHandlers.current.active() && cancel();
    const hidden = () => document.visibilityState === "hidden" && cancel();
    window.addEventListener("pointermove", move);
    window.addEventListener("touchmove", touch, { passive: false });
    window.addEventListener("pointerup", up);
    window.addEventListener("touchend", up);
    window.addEventListener("touchcancel", cancel);
    window.addEventListener("pointercancel", pointerCancel);
    window.addEventListener("keydown", key);
    window.addEventListener("blur", cancel);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("touchmove", touch);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("touchend", up);
      window.removeEventListener("touchcancel", cancel);
      window.removeEventListener("pointercancel", pointerCancel);
      window.removeEventListener("keydown", key);
      window.removeEventListener("blur", cancel);
      document.removeEventListener("visibilitychange", hidden);
      // Leaving the page: nothing left over may start a drag.
      dragHandlers.current.end(false);
    };
  }, []);
  // Near the top or bottom edge of the scroll area, the list scrolls by itself while dragging.
  const dragging = !!drag;
  useEffect(() => {
    if (!dragging) return;
    let raf = 0;
    const tick = () => {
      const sc = scrollRef.current;
      if (sc && dragNow.current) {
        const r = sc.getBoundingClientRect();
        const { x, y } = pointer.current;
        const v = y > r.bottom - 60 ? Math.min(14, (y - r.bottom + 60) / 3) : y < r.top + 60 ? -Math.min(14, (r.top + 60 - y) / 3) : 0;
        const before = sc.scrollTop;
        if (v) sc.scrollTop += v;
        if (sc.scrollTop !== before) dragHandlers.current.move(x, y);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [dragging]);

  /** A row's place while something is dragged: the dragged row follows the finger, the others slide to make room. */
  function shiftOf(d: Drag, i: number) {
    if (i === d.from) return d.dy;
    const j = i < d.from ? i : i - 1;
    return ((j < d.to ? j : j + 1) - i) * d.step;
  }
  const rowStyle = (id: string): React.CSSProperties | undefined => {
    const i = drag ? drag.rows.findIndex((r) => r.id === id) : -1;
    if (!drag || i < 0) return undefined;
    // The lifted row tilts a little, as in a bucket's Reorder.
    return { transform: `translateY(${shiftOf(drag, i)}px)${i === drag.from ? " rotate(-1deg)" : ""}` };
  };
  /** The dashed gap: where the dragged row would land, in the picks area (its own height). */
  const dropGapTop = (() => {
    if (!drag) return 0;
    const { rows, from, to, h } = drag;
    const y = to < from ? rows[to].top : to > from ? rows[to].top + rows[to].height - h : rows[from].top;
    return y - drag.bodyTop;
  })();

  /**
   * Moves a section heading one line up or down, so the line it passes changes section. Past an empty headed
   * section, the two headings swap places.
   */
  /** The toolbar's Reorder: closes what's open and switches the form to Reorder mode (Dec 10 handoff § 4). */
  function startReorder() {
    (document.activeElement as HTMLElement | null)?.blur?.();
    setListMenu(false);
    select(null);
    setReorder(true);
  }
  function moveHeading(id: string, dir: -1 | 1) {
    focusId.current = id;
    edit((w) => {
      const secs = w.sections.map((x) => ({ ...x, lines: [...x.lines] }));
      const i = secs.findIndex((x) => x.id === id);
      if (i < 0 || !secs[i].headed) return w;
      const swap = (a: number, b: number) => {
        const [A, B] = [secs[a], secs[b]];
        secs[a] = { ...B, lines: A.lines };
        secs[b] = { ...A, lines: B.lines };
      };
      if (dir < 0) {
        if (i === 0) return w;
        const prev = secs[i - 1];
        if (prev.lines.length) {
          secs[i].lines.unshift(prev.lines.pop()!);
          if (!prev.lines.length && !prev.headed) secs.splice(i - 1, 1);
        } else if (prev.headed) swap(i - 1, i);
        else secs.splice(i - 1, 1);
      } else {
        const cur = secs[i];
        if (cur.lines.length) {
          const ln = cur.lines.shift()!;
          if (i > 0) secs[i - 1].lines.push(ln);
          else secs.unshift({ id: uid(), headed: false, label: "", lines: [ln] });
        } else if (i < secs.length - 1 && secs[i + 1].headed) swap(i, i + 1);
        else return w;
      }
      return { ...w, sections: secs };
    });
  }

  /** A pick by id. */
  const findLine = (lineId: string) => work.sections.flatMap((sec) => sec.lines).find((x) => x.id === lineId);

  /**
   * Opens the link sheet to edit one of a pick's links (`index`): both fields filled in, the cursor in Name (Javonie,
   * Jan 1 2027). Linked words are that link's name.
   */
  function openLinkSheet(lineId: string, index: number) {
    const l = findLine(lineId);
    const k = l?.textLinks[index];
    if (!l || !k) return;
    const reselect = sel?.kind === "line" && sel.id === lineId;
    focusId.current = "ls-name";
    setLinkSheet({ lineId, index, field: k.in === "text" ? "text" : "sub", at: k.at, words: k.words, url: k.url, name: k.words ?? k.name ?? "", reselect });
  }

  /**
   * The toolbar's Link (10e; Javonie, Jan 1 2027): with words selected, Add link with those words as its name; with
   * only a caret, Add link for a link in the text there (at the end of the heading before there's a caret); on linked
   * words or an address typed in the words (the caret in them, a selection touching them), Edit link for it.
   */
  function linkFromTools(l: Line) {
    const c = caret?.id === l.id ? caret : null;
    const field = c?.field ?? "text";
    const text = l[field];
    let start = c ? Math.min(c.start, text.length) : text.length;
    let end = c ? Math.min(c.end, text.length) : start;
    const reselect = sel?.kind === "line" && sel.id === l.id;
    const i = linkAt(l.textLinks, fieldKey(field), start, end);
    if (i >= 0) return openLinkSheet(l.id, i);
    const typed = c ? typedAt(text, start, end) : undefined;
    if (typed) {
      focusId.current = "ls-name";
      return setLinkSheet({ lineId: l.id, index: null, field, at: typed.at, url: typed.raw, name: "", reselect, typed });
    }
    if (linkCount(l) >= MAX_TEXT_LINKS) return toast(FULL_LINKS);
    // Spaces at the edges of a selection aren't linked.
    while (start < end && /\s/.test(text[start])) start++;
    while (end > start && /\s/.test(text[end - 1])) end--;
    const words = start < end ? text.slice(start, end) : undefined;
    if (words && dbLength(words) > MAX_LINK_WORDS) return toast(`Link up to ${MAX_LINK_WORDS} characters of words.`);
    focusId.current = "ls-url";
    setLinkSheet({ lineId: l.id, index: null, field, at: c && !words && c.start !== c.end ? end : start, words, url: "", name: words ?? "", reselect });
  }

  function closeLinkSheet() {
    if (linkSheet?.reselect) {
      focusId.current = linkSheet.field === "text" ? linkSheet.lineId : `${linkSheet.lineId}-sub`;
      const k = linkSheet.words ? linkSheet.at + linkSheet.words.length : linkSheet.at;
      focusAt.current = k;
    }
    setLinkSheet(null);
  }

  /**
   * Replaces [A, B) of a pick's heading or subheading with `ins`, moving `base` (its links, less any being replaced)
   * and its @mentions to match, then adds `add`. One Undo step.
   */
  function spliceField(lineId: string, field: "text" | "sub", A: number, B: number, ins: string, base: TextLink[], add?: TextLink) {
    const l = findLine(lineId);
    if (!l) return;
    const key = fieldKey(field);
    const text = l[field];
    const next = text.slice(0, A) + ins + text.slice(B);
    const moved = applyChange(base, key, text, next, { s: A, ea: B, eb: A + ins.length });
    const mentions = moveMentions(l.mentions, key, text, next, A + ins.length);
    mapLine(lineId, (x) => ({ ...x, [field]: next, textLinks: add ? [...moved, add].slice(0, MAX_TEXT_LINKS) : moved, mentions }));
  }

  /** Where a typed or pasted address is cut from the words, with one space next to it. */
  function typedCut(v: string, t: { at: number; raw: string }): [number, number] {
    let a = t.at;
    let b = t.at + t.raw.length;
    if (v[b] === " ") b++;
    else if (a > 0 && v[a - 1] === " ") a--;
    return [a, b];
  }

  /**
   * Save on the link sheet (Javonie, Jan 1 2027). Only with a valid link (Save is dimmed until then). Name and Link
   * are saved as they are: changing one never changes the other. Linked words are the link's name, so a new name
   * rewrites them; with no name the words stay plain and the link shows its shortened address right after them.
   */
  function submitLinkSheet() {
    const ls = linkSheet;
    if (!ls) return;
    const url = sheetUrl(ls.url);
    if (!url) return;
    const l = findLine(ls.lineId);
    if (!l) return setLinkSheet(null);
    const name = oneLine(ls.name).trim();
    const field = ls.field;
    const key = fieldKey(field);
    const text = l[field];
    const done = (at: number) => {
      if (ls.reselect) {
        focusId.current = field === "text" ? ls.lineId : `${ls.lineId}-sub`;
        focusAt.current = at;
      }
      setLinkSheet(null);
    };
    const chip = (at: number, nm: string): TextLink => ({ in: key, at, url, ...(nm ? { name: nm.slice(0, MAX_LINK_NAME) } : {}) });

    if (ls.typed) {
      // An address typed or pasted in the words (Javonie, Dec 29).
      if (text.slice(ls.typed.at, ls.typed.at + ls.typed.raw.length) !== ls.typed.raw) return setLinkSheet(null);
      if (!name) {
        // Rewritten in the words, as typed in the sheet ("www.…", "https://…"); "instagram.com/x" gets its https://.
        const typed = cleanLink(ls.url).replace(/\s+/g, "");
        const raw = isTypedLink(typed) ? typed : url;
        if (!isTypedLink(raw)) return toast("That doesn't look like a link.");
        writeText(ls.lineId, field, text.slice(0, ls.typed.at) + raw + text.slice(ls.typed.at + ls.typed.raw.length), ls.typed.at + raw.length);
        return done(ls.typed.at + raw.length);
      }
      // Named: the address leaves the words and a link with that name takes its place.
      const [a, b] = typedCut(text, ls.typed);
      spliceField(ls.lineId, field, a, b, "", l.textLinks, chip(a, name));
      return done(a);
    }

    if (ls.index !== null) {
      const k = l.textLinks[ls.index];
      if (!k) return setLinkSheet(null);
      const others = l.textLinks.filter((_, i) => i !== ls.index);
      if (k.words) {
        const A = k.at;
        const B = k.at + k.words.length;
        const here = text.slice(A, B) === k.words;
        if (name === k.words || (name && !here)) {
          mapLine(ls.lineId, (x) => ({ ...x, textLinks: x.textLinks.map((q, i) => (i === ls.index ? { ...q, url } : q)) }));
          return done(B);
        }
        if (name) {
          spliceField(ls.lineId, field, A, B, name, others, { in: key, at: A, words: name, url });
          return done(A + name.length);
        }
        mapLine(ls.lineId, (x) => ({ ...x, textLinks: [...others, chip(B, "")] }));
        return done(B);
      }
      mapLine(ls.lineId, (x) => ({ ...x, textLinks: x.textLinks.map((q, i) => (i === ls.index ? { in: q.in, at: q.at, url, ...(name ? { name: name.slice(0, MAX_LINK_NAME) } : {}) } : q)) }));
      return done(k.at);
    }

    // Adding: on the selected words, or in the text where the cursor was.
    if (ls.words) {
      const A = ls.at;
      const B = ls.at + ls.words.length;
      if (text.slice(A, B) !== ls.words) return setLinkSheet(null);
      if (name && name !== ls.words) {
        spliceField(ls.lineId, field, A, B, name, l.textLinks, { in: key, at: A, words: name, url });
        return done(A + name.length);
      }
      const add: TextLink = name ? { in: key, at: A, words: ls.words, url } : chip(B, "");
      mapLine(ls.lineId, (x) => ({ ...x, textLinks: [...x.textLinks, add].slice(0, MAX_TEXT_LINKS) }));
      return done(B);
    }
    mapLine(ls.lineId, (x) => ({ ...x, textLinks: [...x.textLinks, chip(ls.at, name)].slice(0, MAX_TEXT_LINKS) }));
    done(ls.at);
  }

  /**
   * Removes a link, keeping its words as plain text (Javonie, Jan 1 2027): linked words stay; a named link in the text
   * leaves its name there. An address typed in the words is itself a link, so it goes, with one space next to it.
   */
  function removeLinkFrom(lineId: string, field: "text" | "sub", index: number | null, typed?: { at: number; raw: string }) {
    if (typed) return removeTyped(lineId, field, typed);
    const l = findLine(lineId);
    const k = index !== null ? l?.textLinks[index] : undefined;
    if (!l || !k) return;
    const others = l.textLinks.filter((_, i) => i !== index);
    if (k.words || !k.name) return mapLine(lineId, (x) => ({ ...x, textLinks: others }));
    const f = k.in === "text" ? "text" : "sub";
    const text = l[f];
    const at = Math.min(k.at, text.length);
    const before = at > 0 && !/\s/.test(text[at - 1]) ? " " : "";
    const after = at < text.length && !/\s/.test(text[at]) ? " " : "";
    spliceField(lineId, f, at, at, before + k.name + after, others);
  }

  function removeLink() {
    const ls = linkSheet;
    if (!ls) return;
    removeLinkFrom(ls.lineId, ls.field, ls.index, ls.typed);
    if (ls.typed) return setLinkSheet(null);
    closeLinkSheet();
  }

  // ── The link menu (Javonie, Dec 29) ──
  /**
   * Opens it for a closed item's link, the very one shown (`src` from linkedParts: one of the heading's
   * (`field` "text") or subheading's links made with Link, by its place among them, or an address typed or pasted
   * there). It sits under `anchor` (the pencil, or on a phone the link), inside the item's row.
   */
  function openLinkMenu(l: Line, field: "text" | "sub", href: string, src: LinkSrc, anchor: HTMLElement) {
    const row = anchor.closest<HTMLElement>("[data-row-id]");
    const t = linkTarget(l, field, src);
    if (!row || !t) return;
    const { index, typed } = t;
    const r = row.getBoundingClientRect();
    const a = anchor.getBoundingClientRect();
    const w = Math.min(LINK_MENU_W, r.width);
    setLinkMenu({ lineId: l.id, field, href, index, typed, top: Math.round(a.bottom - r.top + 6), left: Math.round(Math.max(0, Math.min(a.left - r.left - 8, r.width - w))) });
  }
  /** Which of a closed item's links `src` is: one made with Link (`index`), or an address typed in the words. */
  function linkTarget(l: Line, field: "text" | "sub", src: LinkSrc): { index: number | null; typed?: { at: number; raw: string } } | null {
    if ("link" in src) {
      // The same list the row was drawn from (its field's links, in order).
      const mine = l.textLinks.filter((k) => k.in === fieldKey(field));
      const index = l.textLinks.indexOf(mine[src.link]);
      return index < 0 ? null : { index };
    }
    if (l[field].slice(src.typed.at, src.typed.at + src.typed.raw.length) !== src.typed.raw) return null;
    return { index: null, typed: src.typed };
  }
  /** A closed item's link pencil opens Edit link straight away (Javonie, Jan 1 2027). */
  function editFromPencil(l: Line, field: "text" | "sub", src: LinkSrc) {
    const t = linkTarget(l, field, src);
    if (!t) return;
    setLinkMenu(null);
    if (t.index !== null) return openLinkSheet(l.id, t.index);
    if (!t.typed) return;
    focusId.current = "ls-name";
    setLinkSheet({ lineId: l.id, index: null, field, at: t.typed.at, url: t.typed.raw, name: "", reselect: sel?.kind === "line" && sel.id === l.id, typed: t.typed });
  }
  function linkMenuOpen() {
    if (!linkMenu) return;
    window.open(linkMenu.href, "_blank", "noopener,noreferrer");
    setLinkMenu(null);
  }
  function linkMenuEdit() {
    const m = linkMenu;
    if (!m) return;
    setLinkMenu(null);
    if (m.index !== null) return openLinkSheet(m.lineId, m.index);
    if (!m.typed) return;
    focusId.current = "ls-name";
    setLinkSheet({ lineId: m.lineId, index: null, field: m.field, at: m.typed.at, url: m.typed.raw, name: "", reselect: sel?.kind === "line" && sel.id === m.lineId, typed: m.typed });
  }
  async function linkMenuCopy() {
    const m = linkMenu;
    if (!m) return;
    setLinkMenu(null);
    try {
      await navigator.clipboard.writeText(m.href);
      toast("Link copied");
    } catch {
      toast("Couldn't copy the link");
    }
  }
  function linkMenuRemove() {
    const m = linkMenu;
    if (!m) return;
    setLinkMenu(null);
    removeLinkFrom(m.lineId, m.field, m.index, m.typed);
  }
  /** Takes a typed or pasted address out of the words, with one space next to it. */
  function removeTyped(lineId: string, field: "text" | "sub", t: { at: number; raw: string }) {
    const l = findLine(lineId);
    if (!l || l[field].slice(t.at, t.at + t.raw.length) !== t.raw) return;
    const v = l[field];
    const [a, b] = typedCut(v, t);
    writeText(lineId, field, v.slice(0, a) + v.slice(b), a);
  }

  /** Opens the tags tray for a pick. */
  function openTags(lineId: string) {
    setTagPage(0);
    setDateFor(null);
    setTagFor(lineId);
  }

  /**
   * Opens the Date panel for a pick (10h), closing Tags and the list menu. A pick with no date gets today (the
   * person's own day) straight away, so the time and Remove date are ready without a tap (Javonie, Dec 23); like every
   * tap in the panel it saves, so closing it keeps today. A pick that has a date keeps it.
   */
  function openDate(lineId: string) {
    setTagFor(null);
    setListMenu(false);
    setHistMenu(false);
    const line = work.sections.flatMap((sec) => sec.lines).find((x) => x.id === lineId);
    if (line && !line.when) setWhen(lineId, { date: isoDay(new Date()) });
    setDateFor(lineId);
  }

  /** A pick's date changed in the Date panel or its chip (null: removed). One Undo step each. */
  function setWhen(lineId: string, w: When | null) {
    mapLine(lineId, (x) => {
      const { when: _old, ...rest } = x;
      void _old;
      return w ? { ...rest, when: w } : rest;
    });
  }

  /**
   * Adds a tag to the picker's pick, or removes it when it's already there. A pick has up to 3 tags, one of Free and
   * the prices, and one rating: choosing another from the same set swaps it in. (No typed tags since Dec 11.)
   */
  function toggleTag(tag: string) {
    const id = tagFor;
    const l = id && work.sections.flatMap((sec) => sec.lines).find((x) => x.id === id);
    if (!l) return;
    const t = tag.trim();
    const has = l.tags.find((x) => x.toLowerCase() === t.toLowerCase());
    if (has) return mapLine(l.id, (x) => ({ ...x, tags: x.tags.filter((y) => y !== has) }));
    const price = oneOf(l.tags, t);
    if (!price && l.tags.length >= MAX_TAGS) return;
    // Kept in picker order (owner, Dec 11): the feed shows the first.
    mapLine(l.id, (x) => ({ ...x, tags: sortTags(price ? x.tags.map((y) => (y === price ? t : y)) : [...x.tags, t]) }));
  }

  /** Enter in the description: on to the selected pick, or the first one; with none, a new numbered pick. */
  function toPicks() {
    if (sel?.kind === "line") {
      // Straight into the selected pick, so typing right after Enter lands there, not in the description.
      const el = document.querySelector<HTMLTextAreaElement>(`[data-fid="${sel.id}"]`);
      if (el) {
        focusField(el);
        el.setSelectionRange(el.value.length, el.value.length);
        return;
      }
      return select(sel);
    }
    const first = work.sections.flatMap((sec) => sec.lines)[0];
    if (first) return select({ kind: "line", id: first.id });
    addLine(work.sections[0].id, null, "num");
  }

  const flush = async () => {
    dirty.current = false;
    setSave("saving");
    const err = await persist("draft");
    settle(err);
    return err;
  };

  function exit() {
    // Exit's button leaves the way Back does (Q8): back over the guard to the editor's own entry, then from there.
    if (guarded()) return unguard(exitHere);
    exitHere();
  }

  /** Leaves from the editor's own history entry (the guard already gone): see exit(). A failed save stays, guarded. */
  function exitHere() {
    // Leaving an edit goes back to the screen it came from (the Stack's page, or Profile › Drafts), so its Back still
    // leads out of it. Opened directly (nothing behind it): unchanged, the Stack's page; changed, Profile › Drafts.
    if (target && fromDrafts) {
      // Opened from Profile › Drafts: back there (fresh, so its tile shows the change), whether changed or not.
      if (!edited) return back("/profile?tab=drafts");
      return requireAuth(async () => {
        const err = await flush();
        if (err) {
          guard();
          return toast(`Couldn't save: ${err}`);
        }
        toast("Draft saved");
        leave([], "/profile?tab=drafts");
      }, "Sign in to keep these changes.");
    }
    if (target) {
      if (!edited) return back(target.slug && viewer ? stackPath({ id: target.stackId, slug: target.slug, author: viewer }) : `/s/${target.stackId}`);
      return requireAuth(async () => {
        const err = await flush();
        if (err) {
          guard();
          return toast(`Couldn't save: ${err}`);
        }
        toast("Changes saved as a draft");
        // Profile › Drafts then shows the new edit draft, even when reached by Back.
        try {
          sessionStorage.setItem(PROFILE_STALE, "1");
        } catch {}
        back("/profile?tab=drafts");
      }, "Sign in to keep these changes.");
    }
    // A duplicate left as it opened: no draft; back to where it was opened from.
    if (untouchedCopy()) {
      dirty.current = false;
      return back("/profile");
    }
    // Nothing in it: leave without a draft (removing the one saved earlier, if any).
    if (!hasContent(work)) {
      dirty.current = false;
      if (saved.current) queue.current.then(() => createClient().from("drafts").delete().eq("id", idRef.current));
      if (guest) clearGuestDraft(idRef.current);
      // Back to the screen the editor was opened from (Javonie, Dec 31; was always the feed); opened directly, the feed.
      return leave([], "/");
    }
    // A guest draft: keep it on this device, or discard it (the sheet; the editor stays until they choose).
    if (guest) {
      guard();
      return setDiscarding(true);
    }
    requireAuth(async () => {
      const err = await flush();
      if (err) {
        guard();
        return toast(`Couldn't save: ${err}`);
      }
      toast("Draft saved");
      router.replace("/profile?tab=drafts");
      router.refresh();
    }, "Sign in to keep this draft.");
  }

  /** Guest Exit's choice: leave with the draft kept on this device, or discarded. */
  function leaveGuest(keep: boolean) {
    setDiscarding(false);
    dirty.current = false;
    if (keep) {
      if (!saveOnDevice()) return toast("Couldn't keep it on this device. Its storage is off or full.");
      toast("Kept on this device");
    } else {
      clearGuestDraft(idRef.current);
      confirmed.current = version.current;
      toast("Draft discarded");
    }
    unguard(() => leave([], "/"));
  }

  /** Desktop Finalize's Save and exit (finalize pack): what Save draft does, then out the way Exit goes. A failed save
   *  stays here with everything kept and says so (exitHere); an edit of a published Stack is kept as an edit draft, so
   *  readers see no change. A guest's draft is kept on this device. */
  function saveAndExit() {
    if (guest && !viewer) return leaveGuest(true);
    exit();
  }

  function saveDraft() {
    if (!hasContent(work)) return toast("Add something first, then save it as a draft.");
    // A guest draft is kept on this device as they go; Save draft says so (signing in comes with Publish).
    if (guest && !viewer) {
      if (!saveOnDevice()) return toast("Couldn't save on this device. Its storage is off or full.");
      return flashSaved();
    }
    if (guest) return void adopt();
    requireAuth(async () => {
      const err = await flush();
      toast(err ? `Couldn't save: ${err}` : "Draft saved. Pick it up anytime from Profile › Drafts.");
    }, "Sign in to save this stack as a draft.");
  }

  // One publish at a time: taps that land before the button shows it's busy (or a second Try again) do nothing, so
  // repeated taps make one Stack (V7). The server's attempt ids cover anything that still gets through.
  const publishing = useRef(false);
  async function doPublish(title: string, force = false) {
    if (publishing.current) return;
    publishing.current = true;
    try {
      await publishOnce(title, force);
    } finally {
      publishing.current = false;
    }
  }

  async function publishOnce(title: string, force: boolean) {
    if (target) return publishEdit(title, force);
    // A title from the "Name your Stack" sheet becomes the Stack's title right away, so it stays after a failure.
    if (title !== work.title) edit((w) => ({ ...w, title }));
    setBusy(true);
    dirty.current = false;
    // Each publish has its own id, so a status check can tell the server to refuse it if it arrives late.
    attempt.current = crypto.randomUUID();
    const err = await persist("published", title, attempt.current);
    if (err) {
      if (err.includes("sign in")) return (setBusy(false), toast("Sign in to continue."));
      // A rule refused it (the checks above should have caught it first): say which.
      if (failCode.current === "22023") return (setBusy(false), toast(`Couldn't publish: ${err.charAt(0).toUpperCase()}${err.slice(1)}.`));
      setSheet(false);
      // The draft didn't save, so nothing was sent to publish: the sheet offers to try again, and the save status says
      // "Not saved · Retry".
      if (failStage.current === "save") {
        setBusy(false);
        setSave("error");
        focusId.current = "retry";
        setPublishFailed({ title, kind: "save" });
        return;
      }
      // The publish was sent but no answer came back (say the connection dropped): it may have gone through. Look.
      return settlePublish(title);
    }
    finishPublish(title);
  }

  /**
   * Edit mode (V8): publishes the edit to the live Stack in one go (publish_stack_edit): content, theme, place, city,
   * categories and privacy. It's refused if the Stack changed since this edit began (another device), unless the
   * author chose Replace with my version (`force`). With no answer, edit_status says whether it went through.
   */
  async function publishEdit(title: string, force: boolean) {
    if (!target) return;
    if (title !== work.title) edit((w) => ({ ...w, title }));
    setBusy(true);
    setConflict(null);
    // Save what's on screen to the edit draft first, in the save queue (after any autosave on its way), so a conflict
    // or a failure below keeps it, through a refresh too; publishing removes the draft only once it's live.
    dirty.current = false;
    const saveErr = await persist("draft", title);
    if (saveErr) {
      setBusy(false);
      if (saveErr.includes("sign in")) return toast("Sign in to continue.");
      if (failCode.current === "P0002") return toast("This Stack was deleted, so these edits can't be published.");
      // Nothing was sent to publish: the edits are still here, and "Not saved · Retry" shows.
      setSave("error");
      focusId.current = "retry";
      return setPublishFailed({ title, kind: "save" });
    }
    settle(null);
    const w = { ...workRef.current, title };
    const c = finalChoices(w);
    attempt.current = crypto.randomUUID();
    const { error } = await publishRpc(createClient(), "publish_stack_edit", w, {
      p_id: target.stackId,
      p_base_version: target.baseVersion,
      p_title: title,
      p_description: w.description.trim(),
      p_sections: sectionsArg(w),
      p_visibility: w.visibility,
      p_theme_emoji: c.emoji,
      p_theme_color: c.color,
      p_is_place: c.isPlace,
      p_location: c.city,
      p_categories: w.categories,
      p_bold_heads: w.boldHeads,
      p_earns_commission: w.earns,
      p_attempt: attempt.current,
      p_force: force,
    });
    if (!error) return finishEdit(title);
    setBusy(false);
    // Changed on another device since this edit began: ask before replacing it. PT409 since the
    // 20261207000000_edit_conflict_code migration (PostgREST retried the earlier 40001 without answering).
    if (error.code === "PT409" || error.code === "40001") return setConflict(title);
    if (error.code === "P0002") return toast("This Stack was deleted, so these edits can't be published.");
    if (error.code === "42501") return toast("Sign in to continue.");
    if (error.code === "22023") return toast(`Couldn't publish: ${error.message.charAt(0).toUpperCase()}${error.message.slice(1)}.`);
    // A stopped attempt, or no answer at all (the connection dropped): look before saying anything.
    return settleEdit(title);
  }

  /** After an edit with no answer: applied opens Published; not applied says the edits are safe; unknown keeps asking. */
  async function settleEdit(title: string) {
    if (!target) return;
    setBusy(true);
    const { data, error } = await createClient().rpc("edit_status", { p_id: target.stackId, p_attempt: attempt.current });
    setBusy(false);
    if (!error && data === "applied") return finishEdit(title);
    if (!error && data === "gone") {
      setPublishFailed(null);
      return toast("This Stack was deleted, so these edits can't be published.");
    }
    if (!error && data === "not_applied") {
      settle(null);
      focusId.current = "retry";
      return setPublishFailed({ title, kind: "edit" });
    }
    focusId.current = "retry";
    setPublishFailed((f) => ({ title, kind: "unknown", again: f?.kind === "unknown" }));
  }

  /** The edit is live: the Published screen, on the Stack's own address (unchanged). */
  function finishEdit(title: string) {
    if (!target) return;
    setBusy(false);
    setPublishFailed(null);
    setConflict(null);
    setSheet(false);
    setWork((w) => ({ ...w, title }));
    confirmed.current = version.current;
    dirty.current = false;
    setPublished(target.stackId);
    address.current = "";
    const path = target.slug && viewer ? stackPath({ id: target.stackId, slug: target.slug, author: viewer }) : `/s/${target.stackId}`;
    // Published leaves the editor: no guard behind it, so Back goes where it did before (Q8).
    unguard(() => window.history.replaceState({ ...nextState.current }, "", path));
    fetchStack(createClient(), viewer?.id ?? null, target.stackId).then((st) => setPublishedStack(st));
  }

  /**
   * Whether this Stack is live, still a draft, or (when the check itself fails) unknown. The server waits for a
   * publish of this draft that's still running to finish, and stops the last attempt from publishing if it arrives
   * later, so "draft" means it's safe to go on editing (publish_status, migration 20261201000000_publish_checks).
   */
  async function publishStatus(): Promise<"live" | "draft" | "unknown"> {
    const { data, error } = await createClient().rpc("publish_status", { p_id: idRef.current, p_attempt: attempt.current });
    if (error || (data !== "live" && data !== "draft")) return "unknown";
    return data;
  }

  /**
   * After a publish with no answer: live opens the published Stack; still a draft goes back to editing; unknown (the
   * check failed too) keeps editing closed, with Check again, until it's one or the other.
   */
  async function settlePublish(title: string) {
    setBusy(true);
    const status = await publishStatus();
    setBusy(false);
    if (status === "live") return finishPublish(title);
    // Confirmed still a draft (the server stops this attempt if it arrives later): safe to say so, and to try again
    // or keep editing (V7, screenshot 29).
    if (status === "draft") {
      settle(null);
      focusId.current = "retry";
      setPublishFailed({ title, kind: "draft" });
      return;
    }
    focusId.current = "retry";
    setPublishFailed((f) => ({ title, kind: "unknown", again: f?.kind === "unknown" }));
  }

  function finishPublish(title: string) {
    setBusy(false);
    setPublishFailed(null);
    setSheet(false);
    setWork((w) => ({ ...w, title }));
    const id = idRef.current;
    // Published: nothing is left unsaved.
    confirmed.current = version.current;
    setPublished(id);
    address.current = "";
    // The draft is gone now; the address becomes the stack's, so a refresh opens it. (No router.refresh() here:
    // it would reset the address to the editor's old one, /new or the deleted draft's, and a reload of that, say
    // when coming back to the app, would show "Nothing here".)
    // Published leaves the editor: no guard behind it, so Back goes where it did before (Q8).
    unguard(() => {
      window.history.replaceState({ ...nextState.current }, "", `/s/${id}`);
      // Then its readable address, /{username}/{slug}, once the published Stack (with its slug) is loaded.
      if (id)
        fetchStack(createClient(), viewer?.id ?? null, id).then((st) => {
          setPublishedStack(st);
          if (st && window.location.pathname === `/s/${id}`) window.history.replaceState(window.history.state, "", stackPath(st));
        });
    });
  }

  function publish() {
    // Spec, Flow 1 Publish: anything to fix shows on Finalize's settings (out of Preview), with the first problem in a
    // toast.
    const problems = [...(exactCopy ? [EXACT_COPY] : []), ...publishProblems(work)];
    if (problems.length) {
      setStep("review");
      return toast(problems[0] + (problems.length > 1 ? ` (+${problems.length - 1} more)` : ""));
    }
    if (!work.title.trim()) {
      focusId.current = "sheet";
      setTitleDraft("");
      setSheet(true);
      return;
    }
    publishOrSignIn(work.title.trim());
  }

  /** Publish, signed in. A guest is asked to sign in first (Google or an email code); the draft then moves into their
   *  account and waits on Finalize for another Publish tap (adopt): nothing is published by itself. */
  function publishOrSignIn(title: string) {
    if (!guest) return requireAuth(() => doPublish(title), "Sign in to publish this stack and share it with others.");
    if (title !== work.title) edit((w) => ({ ...w, title }), false);
    setSheet(false);
    workRef.current = { ...workRef.current, title };
    const kept = saveOnDevice(true);
    if (viewer) return void adopt();
    // Signing in with Google leaves this page, and the work comes back only from this device's copy. If the latest
    // content couldn't be kept here, don't offer sign-in: stay in the editor and say why.
    if (!kept) return toast("Couldn't save this Stack on this device, so signing in now could lose it. Its storage is off or full: free some space, then tap Publish again.", undefined, undefined, 6000);
    requireAuth(() => {}, "Create an account or sign in to publish your stack.");
  }

  async function share(id: string) {
    // The readable address once the published Stack is loaded (/s/{id} forwards to it anyway).
    const url = `${window.location.origin}${publishedStack?.id === id ? stackPath(publishedStack) : `/s/${id}`}`;
    const r = await systemShare({ title: work.title, url });
    if (r !== "unsupported") return;
    try {
      await navigator.clipboard.writeText(url);
      toast("Link copied to clipboard");
    } catch {
      toast("Couldn't copy the link");
    }
  }

  // The Stack's links (lib/commission.ts): Finalize's "I earn from links" switch shows only when there are some.
  const linkKeys = useMemo(() => stackLinkKeys(sectionsArg(work)), [work]);
  // A remix of a tagged Stack is tagged too (set by the server at publish): the preview shows it. Read from the
  // original for a new remix, or from the Stack itself when editing one. Off when it can't be read.
  const carrySource = target?.stackId ?? initial.forkedFromId ?? null;
  const [carried, setCarried] = useState(false);
  useEffect(() => {
    if (!carrySource) return;
    let live = true;
    const editing = !!target?.stackId;
    createClient()
      .from("stacks")
      .select("earns_commission, commission_carried")
      .eq("id", carrySource)
      .maybeSingle()
      .then(({ data }) => {
        const r = data as { earns_commission?: boolean; commission_carried?: boolean } | null;
        if (live) setCarried(!!r && (r.commission_carried === true || (!editing && r.earns_commission === true)));
      });
    return () => {
      live = false;
    };
  }, [carrySource, target?.stackId]);

  // Back (Q8): what's on top goes first. Each case but leaving puts the guard back.
  onBack.current = () => {
    if (published) return;
    // Mid-publish, or its status unknown: nothing changes until it's settled.
    if (busy || publishFailed?.kind === "unknown") return guard();
    if (publishFailed) setPublishFailed(null);
    else if (conflict) setConflict(null);
    else if (discarding) setDiscarding(false);
    else if (sheet) setSheet(false);
    else if (linkSheet) closeLinkSheet();
    else if (linkMenu) setLinkMenu(null);
    else if (naming !== null) setNaming(null);
    else if (moveOpen) setMoveOpen(false);
    else if (pickTags) setPickTags(false);
    else if (picking) stopPicking();
    else if (step === "review" && finTab) closeFin();
    else if (step === "review") setStep("build");
    else return exit();
    guard();
  };

  // While selecting, the select bar always shows (it's the only way to act on or leave the selection).
  const showTools = step === "build" && !reorder && (desk || !!sel || toolsOpen || picking);
  // The Tips menu (phones, and windows too narrow for the box): under the Tips button, its pointer on the button; it
  // goes with the toolbar, and tapping outside it (or Escape) closes it.
  const tipsBtnRef = useRef<HTMLButtonElement>(null);
  const tipsMenuRef = useRef<HTMLDivElement>(null);
  const [tipsAt, setTipsAt] = useState<{ left: number; top: number; width: number; maxHeight: number; caret: number } | null>(null);
  const menuOn = tipsMenu && showTools && !wideTips;
  useEffect(() => {
    if (!menuOn) return;
    const place = () => {
      const b = tipsBtnRef.current;
      const head = b?.closest("header");
      if (!b || !head) return;
      const h = head.getBoundingClientRect();
      const r = b.getBoundingClientRect();
      const width = Math.min(320, h.width - 16);
      const mid = r.left + r.width / 2 - h.left;
      const left = Math.max(8, Math.min(h.width - width - 8, mid - 40));
      // No lower than what's visible under the toolbar (the keyboard and landscape shrink it); the tips scroll inside.
      const vv = window.visualViewport;
      const seen = vv ? vv.offsetTop + vv.height : window.innerHeight;
      setTipsAt({ left, top: r.bottom - h.top + 12, width, maxHeight: Math.max(120, seen - r.bottom - 12 - 8), caret: mid - left });
    };
    place();
    const outside = (e: PointerEvent) => {
      const n = e.target as Node;
      if (!tipsMenuRef.current?.contains(n) && !tipsBtnRef.current?.contains(n)) setTipsMenu(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setTipsMenu(false);
    window.addEventListener("resize", place);
    window.visualViewport?.addEventListener("resize", place);
    window.visualViewport?.addEventListener("scroll", place);
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("resize", place);
      window.visualViewport?.removeEventListener("resize", place);
      window.visualViewport?.removeEventListener("scroll", place);
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("keydown", esc);
    };
  }, [menuOn]);
  useEffect(() => {
    if (!showTools || wideTips) setTipsMenu(false);
  }, [showTools, wideTips]);
  /** The Tips box or menu is showing. */
  const tipsShown = wideTips ? step === "build" && tipsBoxOpen : menuOn;

  // Signed out, a new Stack is a guest draft (guestable); anything else (a draft's or an edit's address) asks to sign in.
  if (!viewer && !guest) {
    return (
      <main className={`${shell.screen} ${p.gate} ${s.pm}`}>
        <h1 className={p.gateTitle}>Sign in to start a stack</h1>
        <div className={p.gateText}>Create a free account to make stacks, save drafts, and share them.</div>
        <button className={p.gateButton} onClick={() => requireAuth(null, "Sign in or create an account to start a stack.")}>
          Sign in / Create account
        </button>
        <Link href="/" className={s.gateBack}>
          Back to the feed
        </Link>
      </main>
    );
  }

  const { n, k } = counts(work);
  const countLabel = n === 0 ? "No items yet" : `${n} ${n === 1 ? "item" : "items"}${k ? ` · ${k} ${k === 1 ? "link" : "links"}` : ""}`;
  const shownTitle = work.title.trim() || "Untitled Stack";

  if (published) {
    return (
      <main className={`${shell.screen} ${s.done} ${s.pm}`}>
        <div className={s.doneIcon}>
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="oklch(55% 0.22 350)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M5 12.5l4.5 4.5L19 7.5" />
          </svg>
        </div>
        <h1 className={s.doneTitle}>Your Stack is live</h1>
        <div className={s.doneMeta}>
          {shownTitle} · {countLabel}
        </div>
        <div className={s.doneActions}>
          <button
            className={s.primary}
            onClick={() => {
              if (publishedVis === "private") vis.open({ id: published, title: shownTitle, visibility: publishedVis }, "This stack is private. Make it public or invite only to share it.");
              else if (publishedStack) setShareSheet(true);
              else share(published);
            }}
          >
            Share your Stack
          </button>
          {/* A full load, so the new Stack starts from a blank editor (this one keeps its state). */}
          {/* eslint-disable-next-line @next/next/no-location-assign-relative-destination */}
          <button className={s.secondary} onClick={() => window.location.assign("/new")}>
            Start another stack
          </button>
          <button className={s.quiet} onClick={() => router.replace("/profile")}>
            Done
          </button>
        </div>
        {shareSheet && publishedStack && <ShareSheet stack={publishedStack} onClose={() => setShareSheet(false)} />}
        {vis.sheet}
      </main>
    );
  }

  const clearSel = () => select(null);
  // Moving to the title or description closes what's open and the toolbar, an empty pick too (Dec 10 handoff § 1);
  // Enter from the description then opens the first pick, or a new one (AC-1.2).
  const leavePick = () => {
    // Not while selecting (Javonie's review): the select bar stays until Cancel or an action.
    if (picking) return;
    if (sel || toolsOpen) clearSel();
  };

  // A failed autosave: tapping it saves again (the same flush as Save draft and Exit use).
  const retryButton = (
    <button className={s.retry} onClick={() => (guest && viewer ? void adopt() : requireAuth(() => void flush(), "Sign in to keep this draft."))}>
      <span aria-hidden>⚠️</span>
      Not saved · Retry
    </button>
  );

  let num = 0;
  // The toolbar marks the format in use: the selected pick's, or Section for a section title.
  const curFormat: Pick | null = selLine ? selLine.format : sel?.kind === "sec" ? "section" : null;
  // Keeps focus in the text while tapping the toolbar and line tools.
  const keep = (e: React.MouseEvent) => e.preventDefault();
  // While writing, the page gets room to scroll the line up above the keyboard; the footer steps aside while the
  // caret is in the picks.
  const writing = step === "build" && !!sel;
  const fullSections = headedCount(work) >= MAX_SECTIONS;
  const fullItems = lineCount(prune(work, null)) >= MAX_ITEMS;
  const titleCount = counter("", work.title.trim().length, MAX_TITLE);
  const descCount = counter("", work.description.trim().length, MAX_DESCRIPTION);
  const fin = finalChoices(work);
  // While something needs fixing, Finalize's main button is faded but still tappable: a tap toasts the first problem
  // (create flow v4, V7; screenshot 24). There's no list of problems on Finalize; Build's red counters show where.
  const problems = [...(exactCopy ? [EXACT_COPY] : []), ...publishProblems(work)];
  // Finalize's main button: Publish, for a new Stack and for an edit of a published one (V8).
  const publishButton = (
    <div className={s.fzPublishWrap}>
      <button className={s.fzPublish} aria-disabled={problems.length > 0} disabled={busy} onClick={publish}>
        {busy ? "Publishing…" : "Publish"}
      </button>
    </div>
  );
  const pickTheme = (emoji: string, color: string) => edit((w) => ({ ...w, theme: { emoji, color } }));
  function toggleCategory(name: string) {
    if (!work.categories.includes(name) && work.categories.length >= MAX_CATEGORIES) return toast(FULL_CATEGORIES);
    edit((w) => (w.categories.includes(name) ? { ...w, categories: w.categories.filter((c) => c !== name) } : w.categories.length >= MAX_CATEGORIES ? w : { ...w, categories: [...w.categories, name] }));
  }
  // Finalize's settings tabs (V6); editing a published Stack has the same three (V8).
  // Location joined as the fourth (Dec 10 handoff § 9): it's no longer on Build.
  const finTabs: FinTab[] = ["theme", "privacy", "category", "location"];
  const toggleFin = (k: FinTab) => {
    setCatQuery("");
    setFinTab((t) => (t === k ? null : k));
  };
  const finValue = (k: FinTab) =>
    k === "theme" ? (
      <>
        <ThemeEmoji e={fin.emoji} /> {COLOUR_NAMES[fin.color] ?? "Colour"}
      </>
    ) : k === "privacy" ? (
      PRIVACY_TAB[work.visibility]
    ) : k === "location" ? (
      fin.city || "None"
    ) : work.categories[0] ? (
      <>
        <ThemeEmoji e={categoryStyle(work.categories[0]).emoji} /> {work.categories[0].split(" & ")[0]}
      </>
    ) : (
      "None"
    );
  // A city over its limit (from an older draft) blocks publishing, as before; the message sits by Location.
  const cityProblem = publishProblems(work).find((x) => x.startsWith("City is")) ?? null;
  const backToEdit = () => {
    setFinTab(null);
    setStep("build");
  };
  const backArrow = (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M15 5l-7 7 7 7" />
    </svg>
  );
  const lockIcon = (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="5" y="11" width="14" height="10" rx="2.5" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </svg>
  );
  const pinIcon = (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z" />
      <circle cx="12" cy="10" r="2.4" />
    </svg>
  );
  const chevron = (
    <svg className={s.fzChevron} width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M6 9l6 6 6-6" />
    </svg>
  );
  // The Theme's emoji (finalize pack): 13, the current one first, then the one the title suggests and the chosen
  // categories' own, then the rest of the 20 in their order; + shows all 20 (the app's only theme emoji).
  const emojiOrder = [...new Set([fin.emoji, ...(work.title.trim() ? [suggestEmoji(work.title)] : []), ...work.categories.map((c) => categoryStyle(c).emoji), ...THEME_EMOJIS])];
  const emojiName = (e: string) => CATEGORIES.find((c) => c.emoji === e)?.name ?? e;
  const emojiGrid = (
    <div className={s.fzEmojiGrid} role="radiogroup" aria-labelledby="fz-emoji-label">
      {(allEmoji ? emojiOrder : emojiOrder.slice(0, 13)).map((e) => (
        <button key={e} type="button" role="radio" aria-checked={e === fin.emoji} aria-label={`${emojiName(e)} emoji`} title={emojiName(e)} className={s.fzEmojiOption} onClick={() => pickTheme(e, fin.color)}>
          <ThemeEmoji e={e} />
        </button>
      ))}
      {emojiOrder.length > 13 && (
        // + shows all of them; − folds them back to 13 (Javonie, Jan 1).
        <button
          type="button"
          className={s.fzEmojiMore}
          aria-label={allEmoji ? "Fewer emoji" : "More emoji"}
          title={allEmoji ? "Fewer emoji" : "More emoji"}
          onClick={() => setAllEmoji((v) => !v)}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden>
            <path d={allEmoji ? "M5 12h14" : "M12 5v14M5 12h14"} />
          </svg>
        </button>
      )}
    </div>
  );
  const colourRow = (
    <div className={s.fzColourRow} role="radiogroup" aria-labelledby="fz-colour-label">
      {THEME_COLORS.map((c) => (
        <button key={c} type="button" role="radio" aria-checked={c === fin.color} aria-label={COLOUR_NAMES[c]} title={COLOUR_NAMES[c]} className={s.fzColourOption} style={{ background: c }} onClick={() => pickTheme(fin.emoji, c)} />
      ))}
    </div>
  );
  /** Privacy, Category and Location's own menus, as before (a sheet on a phone, over the panel on a desktop). */
  const finContent = (k: FinTab) =>
    k === "location" ? (
      // One optional city or neighbourhood (Dec 10 handoff § 9); typing it makes the Stack a place.
      <>
        <div className={s.fzLocNote}>Optional · where this Stack is about, like a city or neighbourhood</div>
        <label className={s.fzLocField}>
          {pinIcon}
          <input
            autoComplete="off"
            className={s.fzLocInput}
            value={work.location}
            maxLength={MAX_CITY}
            onChange={(e) => {
              const v = oneLine(e.target.value);
              edit((w) => ({ ...w, location: v, isPlace: v.trim() ? true : w.isPlace }));
            }}
            onKeyDown={(e) => e.key === "Enter" && !e.nativeEvent.isComposing && closeFin()}
            placeholder="e.g. Mexico City"
            aria-label="City"
          />
        </label>
        {cityProblem && <div className={s.fzProblem}>{cityProblem}</div>}
      </>
    ) : k === "privacy" ? (
      FINAL_PRIVACY.map(([key, label, desc], i) => {
        const on = work.visibility === key;
        return (
          <button key={key} className={s.fzVis} data-divided={i > 0 || undefined} onClick={() => edit((w) => ({ ...w, visibility: key }))} role="radio" aria-checked={on}>
            <span className={s.fzRadio} data-on={on || undefined}>
              <span />
            </span>
            <span className={s.fzVisText}>
              <span className={s.fzVisLabel} style={{ fontWeight: on ? 700 : 600 }}>
                {label}
              </span>
              <span className={s.fzVisDesc}>{desc}</span>
            </span>
          </button>
        );
      })
    ) : (
      <>
        {/* A plain list with search (Javonie, Jan 1): emoji, name, and a check on the picked ones (still up to 2). */}
        <label className={s.fzCatSearch}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
            <circle cx="11" cy="11" r="6.5" />
            <path d="M16 16l4.5 4.5" />
          </svg>
          <input type="search" placeholder="Search" aria-label="Search categories" value={catQuery} onChange={(e) => setCatQuery(e.target.value)} autoComplete="off" />
        </label>
        <div className={s.fzCatList} role="group" aria-label="Categories, up to 2">
          {[...EXPLORE_CATS]
            .sort((a, b) => a.localeCompare(b))
            .filter((name) => name.toLowerCase().includes(catQuery.trim().toLowerCase()))
            .map((name) => {
              const on = work.categories.includes(name);
              return (
                <button
                  key={name}
                  type="button"
                  className={s.fzCatRow}
                  aria-pressed={on}
                  aria-disabled={(!on && work.categories.length >= MAX_CATEGORIES) || undefined}
                  onClick={() => toggleCategory(name)}
                >
                  <span className={s.fzCatEmoji} aria-hidden>
                    <ThemeEmoji e={categoryStyle(name).emoji} />
                  </span>
                  <span className={s.fzCatName}>{name}</span>
                  {on && (
                    <svg className={s.fzCatCheck} width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                      <path d="M5 12.5l4.5 4.5L19 7.5" />
                    </svg>
                  )}
                </button>
              );
            })}
          {!EXPLORE_CATS.some((name) => name.toLowerCase().includes(catQuery.trim().toLowerCase())) && <div className={s.fzCatNone}>No category matches “{catQuery.trim()}”</div>}
        </div>
      </>
    );
  // "I earn from links in this Stack" (commission pack): the only place it's set; only with links. One slim line on a
  // phone (finalize pack); a desktop keeps the smaller text under it.
  const earnRow = (phone: boolean) =>
    linkKeys.length > 0 && (
      <button type="button" role="switch" aria-checked={work.earns} className={s.fzEarn} data-slim={phone || undefined} onClick={() => edit((w) => ({ ...w, earns: !w.earns }), false)}>
        <CoinIcon size={20} />
        <span className={s.fzEarnText}>
          <span className={s.fzEarnLabel}>I earn from links in this Stack</span>
          {!phone && <span className={s.fzEarnSub}>{work.earns ? "Readers will see “Earns commission”" : "Like a commission when someone buys"}</span>}
        </span>
        <span className={s.fzEarnSwitch} data-on={work.earns || undefined} aria-hidden>
          <span />
        </span>
      </button>
    );
  /** The Stack as readers will see it: the whole of it (`full`, desktop) or its feed card. */
  const previewCard = (full: boolean) => (
    <FeedCardPreview
      key={full ? "full" : "feed"}
      full={full}
      still={desk}
      emoji={fin.emoji}
      color={fin.color}
      name={viewer?.name ?? "You"}
      handle={viewer?.handle ?? "you"}
      photo={viewer?.photo ?? null}
      title={shownTitle}
      description={work.description.trim()}
      descriptionMentions={trimMentions(work.description, work.descMentions, "description")}
      city={fin.city}
      sections={sectionsArg(prune(work, null))}
      style={initial.style}
      boldHeads={work.boldHeads}
      earns={work.earns}
      carried={carried}
    />
  );
  // The preview is only a preview (finalize pack): on a desktop its buttons do nothing; links open in a new tab so they
  // can be checked. (The phone's feed card keeps its Show all, as before.)
  const previewClick = (e: React.MouseEvent) => {
    const el = e.target as HTMLElement;
    const a = el.closest("a[href]") as HTMLAnchorElement | null;
    if (a) {
      e.preventDefault();
      e.stopPropagation();
      window.open(a.href, "_blank", "noopener,noreferrer");
      return;
    }
    if (desk && el.closest("[data-preview-card] button")) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  // The open pick's list type (null on a section heading or a plain-text pick), and the type the list button shows.
  const listFormat: ListFormat | null = selLine && (selLine.format === "num" || selLine.format === "bullet") ? selLine.format : null;
  const listShown: ListFormat = listFormat ?? "num";
  const chooseList = (type: ListFormat) => {
    setListMenu(false);
    pick(type);
  };
  const listMenuEl = listMenu && showTools && (
    <div className={s.listMenu} role="menu" aria-label="Style" onMouseDown={keep}>
      {(["num", "bullet"] as const).map((type) => (
        <button key={type} className={s.listItem} role="menuitemradio" aria-checked={listFormat === type} onMouseDown={keep} onClick={() => chooseList(type)}>
          {(type === "num" ? FORMATS[1] : FORMATS[2])[2]}
          <span>{type === "num" ? "Numbered" : "Bulleted"}</span>
        </button>
      ))}
    </div>
  );
  // Undo's ⌄ menu: Redo (owner, Dec 13). Ctrl/⌘+Shift+Z and Ctrl+Y still redo.
  const histMenuEl = histMenu && showTools && (
    <div className={s.histMenu} role="menu" aria-label="History" onMouseDown={keep}>
      <button className={s.listItem} aria-label="Redo" aria-disabled={!histSize.redo || undefined} title={histSize.redo ? "Redo" : "Nothing to redo"} onMouseDown={keep} onClick={() => histSize.redo && redo()}>
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M15 14l5-5-5-5" />
          <path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" />
        </svg>
        <span>Redo</span>
      </button>
    </div>
  );
  // At the top, in place of Exit / Save draft, while a pick or heading is open or it's been opened (Dec 10 handoff § 1).
  const formatBar = (
    <div className={s.toolbar} onMouseDown={keep}>
      <div className={s.toolbarRow} role="toolbar" aria-label="Format">
        <button
          className={s.tool}
          data-on={curFormat === "section" || undefined}
          aria-disabled={fullSections || undefined}
          title={fullSections ? FULL_SECTIONS : undefined}
          aria-label="Section"
          onMouseDown={keep}
          onClick={() => pick("section")}
        >
          {FORMATS[0][2]}
          {/* Short labels so Date fits (owner, Dec 13: "people will get it"). */}
          <span className={s.toolLabel}>Sec</span>
        </button>
        {/* One button for the list type (Dec 10 handoff § 3): it shows the open pick's, and opens a menu of both. */}
        <button
          className={`${s.tool} ${s.toolList}`}
          data-on={listFormat ? "" : undefined}
          aria-haspopup="menu"
          aria-expanded={listMenu}
          aria-label={`Style: ${listShown === "bullet" ? "Bulleted" : "Numbered"}`}
          onMouseDown={keep}
          onClick={() => (setDateFor(null), setHistMenu(false), setListMenu((o) => !o))}
        >
          {(listShown === "bullet" ? FORMATS[2] : FORMATS[1])[2]}
          {/* Javonie, Dec 28: Style (was List): "list" is where people save things; what's in a Stack are items. */}
          <span className={s.toolLabel}>
            Style
            <svg width="8" height="8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d={listMenu ? "M6 14.5l6-6 6 6" : "M6 9.5l6 6 6-6"} />
            </svg>
          </span>
        </button>
        {/* Select (Javonie, Jan 2 2027; it replaced Bold): pick several items, then Move, Tag or Delete them at once. */}
        <button ref={selectToolRef} className={`${s.tool} ${s.toolSelect}`} onMouseDown={keep} onClick={startPicking} aria-label="Select items">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <circle cx="12" cy="12" r="9" />
            <path d="M8.2 12.3l2.6 2.6 5-5.4" />
          </svg>
          <span className={s.toolLabel}>Select</span>
        </button>
        <button className={s.tool} onMouseDown={keep} onClick={startReorder} aria-label="Reorder">
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M8 4v16M4 8l4-4 4 4" />
            <path d="M16 20V4M12 16l4 4 4-4" />
          </svg>
          {/* Javonie, Dec 28: Move (was Order). */}
          <span className={s.toolLabel}>Move</span>
        </button>
        {/* Undo (owner, Dec 10), a plain tool like the others since Dec 17 (Javonie: no pink box), greyed when there's
            nothing to undo. Redo is in its ⌄ menu, the ⌄ beside the label like List's (to save space). Ctrl/⌘+Z,
            Ctrl/⌘+Shift+Z and Ctrl+Y still work. */}
        <div className={s.undoWrap}>
          <button className={`${s.tool} ${s.toolUndo}`} aria-label="Undo" aria-disabled={!histSize.undo || undefined} title={histSize.undo ? "Undo" : "Nothing to undo"} onMouseDown={keep} onClick={undo}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M9 14L4 9l5-5" />
              <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
            </svg>
            <span className={s.toolLabel}>Undo</span>
          </button>
          <button
            className={s.toolHistMore}
            aria-label="More: Redo"
            aria-haspopup="menu"
            aria-expanded={histMenu}
            data-redo={histSize.redo ? "" : undefined}
            onMouseDown={keep}
            onClick={() => (setListMenu(false), setHistMenu((o) => !o))}
          >
            <svg width="8" height="8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d={histMenu ? "M6 14.5l6-6 6 6" : "M6 9.5l6 6 6-6"} />
            </svg>
          </button>
        </div>
        <span className={s.toolDivider} />
        <button
          className={`${s.tool} ${s.toolLink}`}
          disabled={!selLine}
          aria-pressed={(!!selLine && caret?.id === selLine.id && linkAt(selLine.textLinks, fieldKey(caret.field), caret.start, caret.end) >= 0) || undefined}
          onMouseDown={keep}
          onClick={() => selLine && linkFromTools(selLine)}
        >
          {linkIcon(16)}
          <span className={s.toolLabel}>Link</span>
        </button>
        {/* Date (10h): on with a pick open, like Tags; pink when the pick has a date or the panel is open. */}
        <button
          className={`${s.tool} ${s.toolDate}`}
          disabled={!selLine}
          data-on={(!!selLine && (!!selLine.when || dateFor === selLine.id)) || undefined}
          data-open={(!!selLine && dateFor === selLine.id) || undefined}
          aria-expanded={!!selLine && dateFor === selLine.id}
          aria-haspopup="dialog"
          onMouseDown={keep}
          onClick={() => selLine && (dateFor === selLine.id ? setDateFor(null) : openDate(selLine.id))}
        >
          <CalendarIcon size={16} />
          <span className={s.toolLabel}>Date</span>
        </button>
        {selLine && (
          <button
            className={`${s.tool} ${s.toolTags}`}
            data-on={tagFor === selLine.id || undefined}
            aria-expanded={tagFor === selLine.id}
            aria-haspopup="true"
            onMouseDown={keep}
            onClick={() => (tagFor === selLine.id ? setTagFor(null) : (setListMenu(false), setHistMenu(false), openTags(selLine.id)))}
          >
            {/* Plain look (pack 08): a line tag, like the other tools. */}
            <svg className={s.plShow} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9z" />
              <circle cx="7.5" cy="7.5" r="1.5" />
            </svg>
            <span className={s.toolLabel}>
              {selLine.tags.length ? `Tags · ${selLine.tags.length}` : "Tags"}
              <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d={tagFor === selLine.id ? "M6 14.5l6-6 6 6" : "M6 9.5l6 6 6-6"} />
              </svg>
            </span>
          </button>
        )}
      </div>
      {/* A short divider, like the ones between the tools (Javonie, Dec 27: no full-height line). */}
      <span className={`${s.toolDivider} ${s.endDivider}`} />
      {/* Tips (Javonie, Dec 28): opens and closes the Tips box beside the editor (wide windows) or the Tips menu.
          A pink lightbulb while they show; never a shaded box. Since Jan 2 2027 (Javonie) at the right end, where Bold
          was, after a short divider: it stays put while the other tools scroll. */}
      <button
        ref={tipsBtnRef}
        className={`${s.tool} ${s.toolTips} ${s.toolEnd}`}
        data-tips={tipsShown ? "on" : "off"}
        aria-expanded={tipsShown}
        aria-controls={tipsShown ? "editor-tips" : undefined}
        aria-label="Tips"
        title={tipsShown ? "Close tips" : "Show tips"}
        onMouseDown={keep}
        onClick={() =>
          wideTips ? setTipsBoxOpen(!tipsBoxOpen) : (setListMenu(false), setHistMenu(false), setTagFor(null), setDateFor(null), setTipsMenu((o) => !o))
        }
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M9 18h6M10 21.5h4" />
          <path d="M12 2.5a6.5 6.5 0 0 0-3.9 11.7c.6.5.9 1.1.9 1.8V16h6v-.1c0-.7.3-1.3.9-1.8A6.5 6.5 0 0 0 12 2.5z" />
        </svg>
        <span className={s.toolLabel}>Tips</span>
      </button>
    </div>
  );
  // The select bar (Javonie, Jan 2 2027): the toolbar itself while selecting, the same size so nothing moves. Phones:
  // a round ✕, the count over Select all, then Move, Tag and Delete. Desktop: Cancel, the count, Select all, then those.
  const pickIcon = (paths: React.ReactNode) => (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {paths}
    </svg>
  );
  /** A select circle's mark: a tick when picked, a dash when only some of a section's items are. */
  const circleMark = (state: "on" | "off" | "some") =>
    state === "off" ? null : (
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d={state === "on" ? "M5.5 12.5l4.2 4.2L18.5 7.8" : "M6.5 12h11"} />
      </svg>
    );
  const pickBar = (
    <div className={`${s.toolbar} ${s.pickBarWrap}`} onMouseDown={keep}>
      <div className={s.pickBar} role="toolbar" aria-label="Selected items">
        {desk ? (
          <button type="button" className={s.pickCancel} onMouseDown={keep} onClick={stopPicking}>
            Cancel
          </button>
        ) : (
          <button type="button" className={s.pickClose} aria-label="Cancel selecting" onMouseDown={keep} onClick={stopPicking}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden>
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        )}
        <div className={s.pickWords}>
          <span className={s.pickCount} role="status" aria-live="polite">
            {pickCount} selected
          </span>
          <button type="button" className={s.pickAll} onMouseDown={keep} onClick={() => setPicked(allPicked ? [] : pickLines.map((l) => l.id))} disabled={!pickLines.length}>
            {allPicked ? "Clear" : "Select all"}
          </button>
        </div>
        <div className={s.pickActions}>
          <button type="button" className={s.tool} aria-disabled={!pickCount || undefined} aria-haspopup="menu" aria-expanded={moveOpen} onMouseDown={keep} onClick={(e) => {
              if (!pickCount) return;
              // Focus on Move first (a tap doesn't give it focus), so closing the sheet brings focus back here.
              e.currentTarget.focus({ preventScroll: true });
              setPickTags(false);
              setNaming(null);
              setMoveOpen((o) => !o);
            }}>
            {pickIcon(
              <>
                <path d="M8 4v16M4 8l4-4 4 4" />
                <path d="M16 20V4M12 16l4 4 4-4" />
              </>,
            )}
            <span className={s.toolLabel}>Move</span>
          </button>
          <button type="button" className={s.tool} aria-disabled={!pickCount || undefined} aria-haspopup="menu" aria-expanded={pickTags} onMouseDown={keep} onClick={() => pickCount && (setMoveOpen(false), setTagPage(0), setPickTags((o) => !o))}>
            {pickIcon(
              <>
                <path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9z" />
                <circle cx="7.5" cy="7.5" r="1.5" />
              </>,
            )}
            <span className={s.toolLabel}>Tag</span>
          </button>
          <button type="button" className={s.tool} aria-disabled={!pickCount || undefined} onMouseDown={keep} onClick={() => pickCount && deletePicked()}>
            {pickIcon(<path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12" />)}
            <span className={s.toolLabel}>Delete</span>
          </button>
        </div>
      </div>
    </div>
  );
  const toolbar = picking ? pickBar : formatBar;
  // Move's choices (a sheet on phones, a menu under the bar on desktop): every section with its number of items, then
  // New section. The section they're all in already is dimmed. A Stack without sections: Top, Bottom, New section.
  const headedSecs = work.sections.filter((x) => x.headed);
  const homeSecs = new Set(work.sections.filter((x) => x.lines.some((l) => pickedIds.has(l.id))).map((x) => x.id));
  const moveTitle = `Move ${itemsWord(pickCount)} to`;
  /** The phone Move sheet is open: the page behind it is out of reach (inert) until it closes. */
  const moveSheetOn = step === "build" && picking && moveOpen && !desk && pickCount > 0;
  const moveChoices =
    naming !== null ? (
      <form
        className={s.moveName}
        onSubmit={(e) => {
          e.preventDefault();
          if (naming.trim()) movePicked({ kind: "new", label: naming });
        }}
      >
        <input
          autoFocus
          autoComplete="off"
          className={s.sheetInput}
          value={naming}
          maxLength={MAX_LABEL}
          onChange={(e) => setNaming(e.target.value)}
          placeholder="Section heading"
          aria-label="New section heading"
        />
        <div className={s.moveNameRow}>
          <button type="button" className={s.quiet} onClick={() => setNaming(null)}>
            Back
          </button>
          <button type="submit" className={s.primary} aria-disabled={!naming.trim() || undefined}>
            Add section
          </button>
        </div>
      </form>
    ) : (
      <div className={s.moveList} role="menu" aria-label={moveTitle}>
        {headedSecs.length === 0 ? (
          <>
            <button type="button" role="menuitem" className={s.moveRow} onClick={() => movePicked({ kind: "top" })}>
              <span>Top</span>
            </button>
            <button type="button" role="menuitem" className={s.moveRow} onClick={() => movePicked({ kind: "bottom" })}>
              <span>Bottom</span>
            </button>
          </>
        ) : (
          work.sections.map((sec) => {
            if (!sec.headed && !sec.lines.length) return null;
            const here = homeSecs.size === 1 && homeSecs.has(sec.id);
            return (
              <button key={sec.id} type="button" role="menuitem" className={s.moveRow} aria-disabled={here || undefined} onClick={() => !here && movePicked({ kind: "sec", id: sec.id })}>
                <span className={s.moveName1}>{sec.headed ? secName(sec) : "Top"}</span>
                <span className={s.moveCount}>{here ? "They\u2019re here now" : itemsWord(sec.lines.length)}</span>
              </button>
            );
          })
        )}
        <button
          type="button"
          role="menuitem"
          className={`${s.moveRow} ${s.moveNew}`}
          aria-disabled={headedCount(work) >= MAX_SECTIONS || undefined}
          title={headedCount(work) >= MAX_SECTIONS ? FULL_SECTIONS : undefined}
          onClick={() => (headedCount(work) >= MAX_SECTIONS ? toast(FULL_SECTIONS) : setNaming(""))}
        >
          <span className={s.moveNewPlus} aria-hidden>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden>
              <path d="M12 5v14M5 12h14" />
            </svg>
          </span>
          <span>New section</span>
        </button>
      </div>
    );
  /** Shows one of the tag picker's four screens (the dots and the arrow keys; swiping scrolls there itself). */
  const showTagPage = (i: number) => {
    const el = tagPagesRef.current;
    const k = Math.max(0, Math.min(TAG_SCREENS.length - 1, i));
    setTagPage(k);
    el?.scrollTo({ left: k * el.clientWidth, behavior: "smooth" });
  };
  /**
   * The tag picker (owner, Dec 11): it drops down from the toolbar (Dec 10 handoff § 8), says whose tags they are,
   * and has four screens of 7 rows × 3 pills swiped sideways, with page dots. Up to 3 tags across all of them; swiping
   * keeps them. Prices share a cell, one at a time. Each screen has its colour.
   */
  /**
   * The star rating's cell (owner, Dec 27): 5 stars in one pill, whole stars only. Tapping a star fills the stars up to
   * it; tapping the last filled star again clears the rating. It's one of the 3 tags, and can change even at 3.
   */
  const ratingCell = (l: Line, full: boolean, pickTag: (t: string) => void = toggleTag) => {
    const r = Math.max(0, ...l.tags.map(ratingOf));
    const off = !r && full;
    return (
      <div key="rating" className={`${s.tagOption} ${s.tagCell} ${s.tagRating}`} data-on={r > 0 || undefined} role="group" aria-label={r ? `Rating, ${r} of 5 stars` : "Rating"} aria-disabled={off || undefined}>
        {RATING_TAGS.map((t, i) => (
          <button
            key={t}
            className={s.tagStar}
            role="menuitemradio"
            aria-checked={r === i + 1}
            aria-label={t}
            aria-disabled={off || undefined}
            onMouseDown={keep}
            onClick={() => !off && pickTag(t)}
          >
            <Star on={i < r} size={15} />
          </button>
        ))}
      </div>
    );
  };

  /** `many`: the picker for every picked item (Select's Tag): a tap adds that tag to all of them. */
  const tagsPanel = (l: Line, many?: number) => {
    const full = l.tags.length >= MAX_TAGS;
    const pickTag = many ? tagPicked : toggleTag;
    const close = () => (many ? setPickTags(false) : setTagFor(null));
    const has = (t: string) => l.tags.some((x) => tagInfo(x).name.toLowerCase() === t.toLowerCase());
    const cell = (t: string, emoji: string, group: string, isPrice = false) => {
      const on = has(t);
      // Free or a price can swap for another of them even at 3 tags.
      const off = !on && full && !oneOf(l.tags, t);
      return (
        <button
          key={t}
          className={isPrice ? `${s.tagOption} ${s.tagPrice}` : `${s.tagOption} ${s.tagCell}`}
          data-group={group}
          data-on={on || undefined}
          role="menuitemcheckbox"
          aria-checked={on}
          aria-label={t}
          aria-disabled={off || undefined}
          onMouseDown={keep}
          onClick={() => !off && pickTag(t)}
        >
          {emoji && (
            <span className={s.tagCellEmoji} aria-hidden>
              {emoji}
            </span>
          )}
          <span className={s.tagCellName}>{t}</span>
        </button>
      );
    };
    return (
      <div
        className={s.tagsPanel}
        role="menu"
        aria-label="Tags"
        // Taps on the panel keep the pick's field focused.
        onMouseDown={(e) => e.preventDefault()}
        onKeyDown={(e) => {
          if (e.key === "Escape") close();
          else if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
            e.preventDefault();
            showTagPage(tagPage + (e.key === "ArrowRight" ? 1 : -1));
          }
        }}
      >
        {/* Whose tags these are (§ 8): the pick's name, cut after about 28 characters. */}
        <div className={s.tagsFor}>
          {many ? `🏷️ Tag ${itemsWord(many)}` : "🏷️ Tags for "}
          {!many && (() => {
            const name = oneLine(l.text).trim();
            return name ? `“${name.length > 28 ? `${name.slice(0, 27).trimEnd()}…` : name}”` : "this item";
          })()}
        </div>
        <div className={s.tagsTop}>
          <div className={s.tagsPreview}>
            {many ? (
              <span className={s.tagsNone}>Pick a tag to add to all of them</span>
            ) : l.tags.length ? (
              l.tags.map((t) => (
                <button key={t} className={s.tagChip} data-group={tagInfo(t).group || "own"} data-on onMouseDown={keep} onClick={() => toggleTag(t)} aria-label={`Remove tag ${tagInfo(t).name}`}>
                  <TagLabel tag={t} stars={12} />
                </button>
              ))
            ) : (
              <span className={s.tagsNone}>Pick up to {MAX_TAGS} tags</span>
            )}
          </div>
          {!many && (
            <span className={s.tagsCount} data-full={full || undefined}>
              {l.tags.length}/{MAX_TAGS}
            </span>
          )}
        </div>
        <div
          ref={tagPagesRef}
          className={s.tagPages}
          onScroll={(e) => {
            const el = e.currentTarget;
            const k = Math.round(el.scrollLeft / Math.max(1, el.clientWidth));
            if (k !== tagPage) setTagPage(k);
          }}
        >
          {TAG_SCREENS.map((sc, i) => (
            <div key={sc.key} className={s.tagPage} role="group" aria-label={`${sc.title} (${i + 1} of ${TAG_SCREENS.length})`} inert={i !== tagPage || undefined}>
              {sc.rows.flat().map((c) =>
                c === "price" ? (
                  <div key="price" className={s.tagPriceCell}>
                    {PRICE_TAGS.map((p) => cell(p, "", "price", true))}
                  </div>
                ) : c === "rating" ? (
                  ratingCell(l, full, pickTag)
                ) : (
                  cell(c[0], c[1], sc.group)
                ),
              )}
            </div>
          ))}
        </div>
        <div className={s.tagDotsRow}>
          <div className={s.tagDots}>
            {TAG_SCREENS.map((sc, i) => (
              <button
                key={sc.key}
                className={s.tagDot}
                data-on={i === tagPage || undefined}
                aria-label={`Tag screen ${i + 1} of ${TAG_SCREENS.length}`}
                aria-current={i === tagPage || undefined}
                onMouseDown={keep}
                onClick={() => showTagPage(i)}
              />
            ))}
          </div>
          <button className={s.tagsDone} onMouseDown={keep} onClick={close}>
            Done
          </button>
        </div>
      </div>
    );
  };

  // The save status, for screen readers (announced). On screen, Save draft reads "Saved just now" for 5 s after a save
  // (owner, Dec 10); a failed save (or one too long to save) takes Save draft's place, or shows under the toolbar.
  const saveProblem = save === "error" || save === "over";
  const statusLine = (
    <div className={showTools && !desk && saveProblem ? `${s.status} ${s.toolsStatus}` : "sr-only"} role="status" aria-live="polite">
      {save === "error" ? (
        showTools && !desk ? (
          retryButton
        ) : (
          "Not saved"
        )
      ) : (
        <>
          <span className={s.statusDot} data-state={save === "over" ? "error" : save} />
          {save === "over"
            ? "Too long to save"
            : guest && save !== "saving"
              ? deviceSaved === false
                ? "Not saved on this device"
                : deviceSaved
                  ? "Saved on this device"
                  : "New draft"
              : target
                ? save === "saving" && edited
                  ? "Saving draft…"
                  : edited
                    ? "Unsaved changes"
                    : "No changes yet"
                : save === "saving"
                  ? "Saving…"
                  : save === "saved"
                    ? "Saved just now"
                    : "New draft"}
        </>
      )}
    </div>
  );
  // Finalize's top is only its step (create flow v4, AC-7.1); Build has Exit, the save status and Save draft.
  // A failed save still shows on Finalize, above its bottom bar (fzSaveRow).
  // Exit and Save draft (or the save's status), at the top of Build and of Finalize.
  const exitButton = (
    <button className={s.exit} onClick={exit}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
        <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />
      </svg>
      Exit
    </button>
  );
  const saveControl = (
    <>
      {save === "error" ? (
        retryButton
      ) : save === "over" || (guest && deviceSaved === false) ? (
        <span className={s.status}>
          <span className={s.statusDot} data-state="error" />
          {save === "over" ? "Too long to save" : "Not saved on this device"}
        </span>
      ) : (
        <button className={s.saveDraft} onClick={saveDraft} data-saved={savedFlash || undefined}>
          {savedFlash ? (
            <>
              <span className={s.statusDot} data-state="saved" aria-hidden />
              {guest ? "Saved on this device" : "Saved just now"}
            </>
          ) : (
            "Save draft"
          )}
        </button>
      )}
    </>
  );
  /** Finalize's white bar: Edit on the left, Save and exit on the right (a failed save shows in its place), and on a
   *  desktop the preview switch between them. */
  const fzBar = (middle?: React.ReactNode) => (
    <div className={s.fzDeskBar} data-phone={!desk || undefined}>
      <div className={s.fzDeskBarStart}>
        <button type="button" className={s.fzDeskEdit} onClick={backToEdit}>
          {backArrow}
          Edit
        </button>
      </div>
      {middle ?? <span />}
      <div className={s.fzDeskBarEnd}>
        {save === "error" ? (
          retryButton
        ) : save === "over" ? (
          <span className={s.status}>
            <span className={s.statusDot} data-state="error" />
            Too long to save
          </span>
        ) : (
          <button type="button" className={s.fzDeskSave} onClick={saveAndExit}>
            Save and exit
          </button>
        )}
      </div>
    </div>
  );
  // Finalize's top (finalize pack): on a desktop nothing across the window (the bar sits above the preview); on a phone
  // and in a narrower window the same white bar at the top, without the switch (Javonie, Jan 1).
  const header =
    step === "review" ? (
      desk ? (
        statusLine
      ) : (
        // Behind an open option sheet, out of reach of the keyboard and screen readers (the sheet is modal).
        <header className={`${s.header} ${s.fzHead}`} inert={!!finTab}>
          {statusLine}
          {fzBar()}
        </header>
      )
    ) : (
      <header className={s.header} data-tools={showTools || undefined} inert={moveSheetOn || undefined}>
        {showTools && listMenuEl}
        {showTools && histMenuEl}
        {menuOn && (
          <EditorTips
            id="editor-tips"
            as="menu"
            phone={!desk}
            panelRef={tipsMenuRef}
            className={s.tipsMenu}
            style={tipsAt ? { left: tipsAt.left, top: tipsAt.top, width: tipsAt.width, maxHeight: tipsAt.maxHeight } : { visibility: "hidden" }}
            caret={tipsAt?.caret}
            onClose={() => setTipsMenu(false)}
          />
        )}
        {/* The Tips box (wide windows): beside the editor's column, level with the toolbar, until it's closed. */}
        {wideTips && step === "build" && tipsBoxOpen && <EditorTips id="editor-tips" as="box" phone={false} className={s.tipsBox} onClose={() => setTipsBoxOpen(false)} />}
        {/* The tags panel drops down from the toolbar, over the page (§ 8). */}
        {showTools && selLine && tagFor === selLine.id && <div className={s.tagsDrop}>{tagsPanel(selLine)}</div>}
        {/* Select's Tag: the same picker, for every picked item. */}
        {showTools && picking && pickTags && pickCount > 0 && <div className={s.tagsDrop}>{tagsPanel({ ...newLine("num"), tags: [] }, pickCount)}</div>}
        {/* Select's Move on a desktop: a menu under the bar. */}
        {showTools && picking && moveOpen && desk && pickCount > 0 && (
          <div className={s.moveMenu}>
            <div className={s.moveTitle}>{moveTitle}</div>
            {moveChoices}
          </div>
        )}
        {/* The Date panel drops down the same way (10h). */}
        {showTools && selLine && dateFor === selLine.id && (
          <div className={s.tagsDrop}>
            <DatePanel name={oneLine(selLine.text).trim()} when={selLine.when ?? null} onChange={(w) => setWhen(selLine.id, w)} onDone={() => setDateFor(null)} />
          </div>
        )}
        {showTools && !desk ? (
          toolbar
        ) : (
          <div className={s.headerRow}>
            <div>
              {exitButton}
            </div>
            {/* Opens the toolbar with nothing open (owner, Dec 10): in the middle, a wide pill. */}
            <button className={s.openTools} onClick={() => setToolsOpen(true)} aria-label="Show toolbar" title="Show toolbar" hidden={reorder || desk}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <rect x="3" y="7" width="18" height="10" rx="3" />
                <path d="M7 12h2M11 12h2M15 12h2" />
              </svg>
            </button>
            <div className={s.headerEnd}>
              {saveControl}
            </div>
          </div>
        )}
        {desk && showTools && toolbar}
        {statusLine}
        {/* No step labels or progress bar (finalize pack); an edit still says what it is. */}
        {target && <div className={s.editingLabel}>Editing a published stack</div>}
      </header>
    );

  const marker = (l: Line, n2: string) =>
    l.format === "num" ? (
      <span className={s.num}>{n2}</span>
    ) : (
      <span className={s.bullet} aria-hidden>
        <span />
      </span>
    );

  return (
    <main ref={mainRef} className={`${shell.screen} ${s.pm}`} data-step={step} data-full data-heads={work.boldHeads ? undefined : "regular"}>
      {header}

      {step !== "review" && (
        <>
          <div
            ref={scrollRef}
            className={s.scroll}
            inert={moveSheetOn || undefined}
            data-writing={writing || undefined}
            onPointerDown={(e) => {
              downAt.current = e.target as HTMLElement;
            }}
            onClick={(e) => {
              // The page itself (not a field, a pick, its tools or a button) counts as tapping away, judged by where the
              // finger went down: what's under it when the click lands may have moved (Dec 10 handoff § 1).
              const t = downAt.current ?? (e.target as HTMLElement);
              downAt.current = null;
              if (!t.closest("textarea, input, button, a, label, [role=button], [data-line-box], [role=menu], [role=toolbar], [contenteditable=true]")) tapAway();
            }}
          >
            <div className={s.composeSpacer} style={{ height: 6 }} />
            {/* No name="search" on the editor's fields any more (Dec 24): tried on Dec 23 against iPhone's "AutoFill Contact"
                bar, it is the likeliest cause of the keyboard locking up mid-typing (Javonie, Dec 24). */}
            <textarea
              autoComplete="off"
              data-fid="title"
              className={s.titleInput}
              rows={1}
              value={work.title}
              onChange={(e) => {
                const r = returnInput(e);
                if (r) return void (r === "return" && afterKey(() => caretTo("desc")));
                const v = oneLine(e.target.value);
                edit((w) => ({ ...w, title: v }));
              }}
              onKeyDown={(e) => {
                if (e.key !== "Enter") return;
                e.preventDefault();
                // On to the description (AC-1.2).
                if (isReturnKey(e)) afterKey(() => caretTo("desc"));
              }}
              onClick={tapAway}
              onFocus={leavePick}
              readOnly={reorder || picking}
              onPaste={(e) => void smartPaste(e, "title")}
              placeholder="Name your Stack"
              aria-label="Title"
            />
            {titleCount.text && (
              <div className={s.fieldCount} data-full={titleCount.full || undefined}>
                {titleCount.text}
              </div>
            )}
            <textarea
              autoComplete="off"
              data-fid="desc"
              className={s.descInput}
              data-focus={descFocus || undefined}
              rows={1}
              value={work.description}
              onChange={(e) => {
                const r = returnInput(e);
                if (r) return void (r === "return" && afterKey(toPicks));
                const v = oneLine(e.target.value);
                const at = e.target.selectionEnd;
                edit((w) => ({ ...w, description: v, descMentions: moveMentions(w.descMentions, "description", w.description, v, at) }));
                trackMention("desc", e.target);
              }}
              onSelect={(e) => trackMention("desc", e.currentTarget)}
              onKeyDown={(e) => {
                if (mentionKeys(e)) return;
                if (e.key !== "Enter") return;
                e.preventDefault();
                if (isReturnKey(e)) afterKey(toPicks);
              }}
              onClick={tapAway}
              onFocus={() => {
                setDescFocus(true);
                leavePick();
              }}
              onBlur={() => {
                setDescFocus(false);
                setMq((q) => (q?.key === "desc" ? null : q));
              }}
              readOnly={reorder || picking}
              placeholder="Add a description (optional)"
              aria-label="Description"
            />
            {mentionList("desc")}
            {descCount.text && (
              <div className={s.fieldCount} data-full={descCount.full || undefined}>
                {descCount.text}
              </div>
            )}

            {step === "build" && reorder && (
              // Order mode's heading, as on a bucket in Reorder (Javonie, Dec 15).
              <div className={`${bt.sectionHead} ${s.orderHead}`}>
                <h2 className={b.section}>Items · {work.sections.reduce((n, x) => n + x.lines.length, 0)}</h2>
                <span className={bt.reorderHint}>Drag to reorder</span>
              </div>
            )}
            {step === "build" && (
              <div ref={bodyRef} className={s.buildBody} data-drag={drag ? "" : undefined} data-reorder={reorder || undefined} data-picking={picking || undefined}>
                <div style={{ height: 4 }} />
                {drag && <div className={s.dropGap} style={{ top: dropGapTop, height: drag.h }} data-drop-line aria-hidden />}

                {work.sections.map((sec) => {
                  const secSel = sel?.kind === "sec" && sel.id === sec.id;
                  return (
                    <div key={sec.id} className={s.section}>
                      {sec.headed && (
                        <div
                          className={s.sectionHead}
                          data-row-id={sec.id}
                          data-dragging={drag?.id === sec.id || undefined}
                          style={rowStyle(sec.id)}
                          onPointerDown={(e) => !picking && startPress(e, sec.id)}
                          // Selecting: tapping a heading picks (or unpicks) all of its items, like its circle.
                          onClick={picking ? () => togglePickSection(sec) : undefined}
                        >
                          <div className={s.sectionBox} data-open={secSel || undefined}>
                            {secSel && (
                              // The open heading's trash (§ 6): deletes the heading only; its picks join the section above.
                              <button className={s.pickTrash} aria-label="Delete heading" title="Delete heading" onMouseDown={keep} onClick={() => trashHeading(sec)}>
                                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                                  <path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12" />
                                </svg>
                              </button>
                            )}
                            <div className={s.sectionRule}>
                              <span className={s.sectionBar} />
                              <textarea
                                autoComplete="off"
                                data-fid={sec.id}
                                className={s.sectionInput}
                                rows={1}
                                value={sec.label}
                                onChange={(e) => {
                                  const r = returnInput(e);
                                  if (r) return void (r === "return" && afterKey(() => enterSec(sec)));
                                  const v = oneLine(e.target.value);
                                  edit((w) => ({ ...w, sections: w.sections.map((x) => (x.id === sec.id ? { ...x, label: v } : x)) }));
                                }}
                                readOnly={reorder || picking}
                                tabIndex={picking ? -1 : undefined}
                                onFocus={() => {
                                  if (!secSel && !reorder && !picking) select({ kind: "sec", id: sec.id });
                                }}
                                onKeyDown={(e) => {
                                  // Alt+↑ / Alt+↓: the heading moves by itself, one pick at a time (V4).
                                  if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
                                    e.preventDefault();
                                    moveHeading(sec.id, e.key === "ArrowUp" ? -1 : 1);
                                  } else if (isReturnKey(e)) {
                                    e.preventDefault();
                                    afterKey(() => enterSec(sec));
                                  } else if (isBackspaceOnEmpty(e)) {
                                    e.preventDefault();
                                    backspaceHeading(sec);
                                  }
                                }}
                                placeholder="Section heading"
                                aria-label="Section title"
                              />
                              {/* Order mode, like a bucket's Reorder (Javonie, Dec 15): the grip dots, no arrows. */}
                              {reorder && (
                                <span className={s.orderGrip}>
                                  <Grip />
                                </span>
                              )}
                              {picking &&
                                (() => {
                                  const n = sec.lines.filter((l) => pickedIds.has(l.id)).length;
                                  const state = !n ? "off" : n === sec.lines.length ? "on" : "some";
                                  return (
                                    <button
                                      type="button"
                                      className={s.pickCircle}
                                      data-state={state}
                                      role="checkbox"
                                      aria-checked={state === "some" ? "mixed" : state === "on"}
                                      aria-label={`All items in ${secName(sec)}`}
                                      disabled={!sec.lines.length}
                                      onClick={(e) => (e.stopPropagation(), togglePickSection(sec))}
                                    >
                                      {circleMark(state)}
                                    </button>
                                  );
                                })()}
                            </div>
                            {(() => {
                              const c = counter("title", sec.label.trim().length, MAX_LABEL);
                              return c.text ? (
                                <div className={s.fieldCount} data-full={c.full || undefined}>
                                  {c.text}
                                </div>
                              ) : null;
                            })()}
                            {!sec.label.trim() && !secSel && sec.lines.some((l) => !isEmpty(l)) && <div className={s.pickNote}>Needs a title.</div>}
                            {secSel && (
                              <>
                                <div className={s.headDoneRow}>
                                  <button className={s.doneBtn} onMouseDown={keep} onClick={closeSel}>
                                    Done
                                  </button>
                                </div>
                              </>
                            )}
                          </div>
                        </div>
                      )}

                      {sec.lines.map((l) => {
                        if (l.format === "num") num++;
                        const n2 = String(num).padStart(2, "0");
                        const isSel = sel?.kind === "line" && sel.id === l.id;
                        const lastInSec = l.id === sec.lines[sec.lines.length - 1].id;
                        if (!isSel) {
                          return (
                            <div
                              key={l.id}
                              className={`${s.line} ${lastInSec ? "" : s.lineDivided}`}
                              data-row-id={l.id}
                              data-fid={`row-${l.id}`}
                              data-dragging={drag?.id === l.id || undefined}
                              style={rowStyle(l.id)}
                              role={picking ? "checkbox" : "button"}
                              aria-checked={picking ? pickedIds.has(l.id) : undefined}
                              data-picked={(picking && pickedIds.has(l.id)) || undefined}
                              tabIndex={0}
                              onPointerDown={(e) => !picking && startPress(e, l.id)}
                              onClickCapture={(e) => {
                                // A link let go after holding the item to move it doesn't open; nor do links while selecting.
                                if ((swallowClick.current || reorder || picking) && (e.target as HTMLElement).closest("a")) e.preventDefault();
                              }}
                              onClick={(e) => (picking ? togglePick(l.id, e.shiftKey) : !swallowClick.current && !reorder && select({ kind: "line", id: l.id }))}
                              onKeyDown={(e) => {
                                if (picking) {
                                  if ((e.key === "Enter" || e.key === " ") && e.target === e.currentTarget) {
                                    e.preventDefault();
                                    togglePick(l.id, e.shiftKey);
                                  }
                                  return;
                                }
                                // Alt+↑ / Alt+↓ moves the pick one place (V4), keeping it focused.
                                if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
                                  e.preventDefault();
                                  moveLine(l.id, e.key === "ArrowUp" ? -1 : 1);
                                  focusId.current = `row-${l.id}`;
                                } else if (e.key === "Enter" && !reorder && e.target === e.currentTarget) select({ kind: "line", id: l.id });
                              }}
                            >
                              {marker(l, n2)}
                              <div className={s.lineBody}>
                                {/* Closed, its links show as on the Stack page (10e) and open in a new tab, each with a pencil for its
                                    menu (on a phone the tap opens the menu; Javonie, Dec 29); a tap anywhere else opens the item. */}
                                <div className={s.head} data-empty={!l.text.trim() || undefined}>
                                  {l.text.trim() ? (
                                    <LinkedText
                                      parts={pickParts(
                                        l.text,
                                        l.textLinks.filter((k) => k.in === "text"),
                                      )}
                                      text={l.text}
                                      bold={false}
                                      inert
                                      // Selecting: the links keep their look but aren't links, so a tap on one picks the item.
                                      liveLinks={!picking}
                                      onEdit={reorder || picking ? undefined : (href, src, el, from) => (from === "pencil" ? editFromPencil(l, "text", src) : openLinkMenu(l, "text", href, src, el))}
                                    />
                                  ) : isEmpty(l) ? (
                                    "Empty line \u2014 tap to write"
                                  ) : (
                                    "Add a heading"
                                  )}
                                </div>
                                {/* Its date, closed (10h): one pink line under the name. */}
                                {l.when && (
                                  <div className={dp.closedLine} data-date-line>
                                    <CalendarIcon size={12} />
                                    {whenLabel(l.when)}
                                  </div>
                                )}
                                {(l.sub.trim() || l.textLinks.some((k) => k.in === "note")) && (
                                  <div className={s.subView}>
                                    <LinkedText
                                      parts={pickParts(
                                        l.sub,
                                        l.textLinks.filter((k) => k.in === "note"),
                                      )}
                                      text={l.sub}
                                      bold={false}
                                      inert
                                      // Selecting: the links keep their look but aren't links, so a tap on one picks the item.
                                      liveLinks={!picking}
                                      onEdit={reorder || picking ? undefined : (href, src, el, from) => (from === "pencil" ? editFromPencil(l, "sub", src) : openLinkMenu(l, "sub", href, src, el))}
                                    />
                                  </div>
                                )}
                                {pickNotes(l, false).map((m) => (
                                  <div key={m} className={s.pickNote}>
                                    {m}
                                  </div>
                                ))}
                                {/* Tapping a closed pick's tags only opens the pick, like the rest of it: the tag menu needs the pick
                                    open first, so taps while scrolling don't open it (owner, Dec 11). */}
                                <TagChips tags={l.tags} className={s.tagRow} chipClass={s.tagChip} />
                              </div>
                              {reorder && (
                                <span className={s.orderGrip}>
                                  <Grip />
                                </span>
                              )}
                              {picking && (
                                <span className={s.pickCircle} data-state={pickedIds.has(l.id) ? "on" : "off"} aria-hidden>
                                  {circleMark(pickedIds.has(l.id) ? "on" : "off")}
                                </span>
                              )}
                              {linkMenu?.lineId === l.id && (
                                <div
                                  className={s.linkMenu}
                                  data-link-menu
                                  role="menu"
                                  aria-label="Link"
                                  style={{ top: linkMenu.top, left: linkMenu.left, width: `min(${LINK_MENU_W}px, 100%)` }}
                                  // Its taps stay in it (the row under it would open the item, or start a hold).
                                  onPointerDown={(e) => e.stopPropagation()}
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <div className={s.linkMenuUrl}>{linkMenu.href.replace(/^https?:\/\//i, "")}</div>
                                  <button className={s.listItem} role="menuitem" onClick={linkMenuOpen}>
                                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                                      <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
                                    </svg>
                                    <span>Open link</span>
                                  </button>
                                  <div className={s.linkMenuRule} />
                                  <button className={s.listItem} role="menuitem" onClick={linkMenuEdit}>
                                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                                      <path d="M4 20h4L19 9l-4-4L4 16z" />
                                    </svg>
                                    <span>Edit link</span>
                                  </button>
                                  <button className={s.listItem} role="menuitem" onClick={linkMenuCopy}>
                                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                                      <rect x="9" y="9" width="11" height="11" rx="2" />
                                      <path d="M5 15V5a1 1 0 0 1 1-1h9" />
                                    </svg>
                                    <span>Copy link</span>
                                  </button>
                                  <button className={s.listItem} role="menuitem" data-pink onClick={linkMenuRemove}>
                                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                                      <circle cx="12" cy="12" r="8.5" />
                                      <path d="M9 9l6 6M15 9l-6 6" />
                                    </svg>
                                    <span>Remove link</span>
                                  </button>
                                </div>
                              )}
                            </div>
                          );
                        }
                        const hc = counter("heading", countedLength(l.text), MAX_HEADING);
                        const sc = counter("subheading", countedLength(l.sub), MAX_SUBHEADING);
                        const keys = (field: "text" | "sub") => (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
                          if (mentionKeys(e)) return;
                          // Alt+↑ / Alt+↓ moves the pick one place (V4): the keyboard way to reorder.
                          if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
                            e.preventDefault();
                            return moveLine(l.id, e.key === "ArrowUp" ? -1 : 1);
                          }
                          // (A composing Enter in an empty field is Return too, as in change() below.)
                          if (e.key === "Enter" && (!e.nativeEvent.isComposing || e.currentTarget.value === "")) {
                            e.preventDefault();
                            // Shift+Enter does nothing: picks have no line breaks.
                            if (e.shiftKey) return;
                            // Key 229 can be a keyboard finishing a word (IME, iPhone): ignored, as the real Enter
                            // follows. In an empty field there's no word, so it's Return: an iPhone sends only 229 for
                            // the first return in a just-opened empty field (caps on).
                            const k229 = !isReturnKey(e);
                            if (k229 && e.currentTarget.value !== "") return;
                            // The same press's own Enter, after a 229 we acted on.
                            if (!k229 && Date.now() - lastReturn.current < 150) return;
                            if (k229) lastReturn.current = Date.now();
                            return afterKey(() => enterLine(sec.id, l, field));
                          }
                          if (!isBackspaceOnEmpty(e)) return;
                          // An empty subheading: back to the end of the heading. An empty pick: it goes.
                          if (field === "sub") {
                            e.preventDefault();
                            return void caretTo(l.id);
                          }
                          if (isEmpty(l)) {
                            e.preventDefault();
                            backspaceLine(l);
                          }
                        };
                        // A phone keyboard's return can arrive only as an input event: same rules, no line break kept.
                        const change = (field: "text" | "sub") => (e: React.ChangeEvent<HTMLTextAreaElement>) => {
                          const r = returnInput(e);
                          // In an empty field there's no word being finished, so a return the keyboard marks as composing
                          // (an iPhone with caps on, just after moving to the subheading) is still Return (owner, Dec 10):
                          // one Return from an empty subheading goes on to the next pick.
                          // The same press, already acted on from its key (within 150 ms): nothing more.
                          if (r && Date.now() - lastReturn.current < 150) return;
                          const emptyReturn = r === "composing" && !oneLine(e.target.value).trim();
                          if (emptyReturn || r === "return") return void afterKey(() => enterLine(sec.id, l, field));
                          if (r) return;
                          writeText(l.id, field, e.target.value, e.target.selectionEnd);
                          setCaret({ id: l.id, field, start: e.target.selectionStart, end: e.target.selectionEnd });
                          trackMention(`${l.id}:${field}`, e.target);
                        };
                        // Where the caret is, for Link (10e).
                        const track = (field: "text" | "sub") => (e: React.SyntheticEvent<HTMLTextAreaElement>) => {
                          setCaret({ id: l.id, field, start: e.currentTarget.selectionStart, end: e.currentTarget.selectionEnd });
                          trackMention(`${l.id}:${field}`, e.currentTarget);
                        };
                        const untrack = (field: "text" | "sub") => () => setMq((q) => (q?.key === `${l.id}:${field}` ? null : q));
                        // A chip under a box for each link in its text (owner, Dec 13); tapping it edits the link.
                        // Its heading and subheading show their linked words blue while written (Javonie, Jan 2 2027): a copy
                        // of the field sits under it, with the linked words in the link blue, and the field's own letters are
                        // see-through (its caret stays). A field with no linked words shows as before. The wrapper is always
                        // there, so adding or removing a link never remounts the field (it keeps focus).
                        const mirrored = (field: "text" | "sub", cls: string, input: React.ReactNode) => {
                          const runs = wordRuns(l[field], l.textLinks, fieldKey(field));
                          return (
                            <div className={s.mirrorField}>
                              {runs.some((r) => r.link) && (
                                <div className={`${cls} ${s.mirror}`} aria-hidden data-field-mirror={field}>
                                  {runs.map((r, i) => (r.link ? <span key={i} className={s.mirrorLink}>{r.text}</span> : <Fragment key={i}>{r.text}</Fragment>))}
                                  {"\u200b"}
                                </div>
                              )}
                              {input}
                            </div>
                          );
                        };
                        const chips = (field: "text" | "sub") => {
                          const mine = l.textLinks.map((k, i) => [k, i] as const).filter(([k]) => k.in === fieldKey(field) && !k.words);
                          return mine.length ? (
                            <div className={s.pills} data-link-chips={field}>
                              {mine.map(([k, i]) => (
                                <button key={i} className={s.visit} onMouseDown={keep} onClick={() => openLinkSheet(l.id, i)} aria-label={`Edit link ${linkLabel(k)}`}>
                                  {linkIcon(11)}
                                  {linkLabel(k)}
                                </button>
                              ))}
                            </div>
                          ) : null;
                        };
                        return (
                          <div key={l.id} className={s.lineEdit} data-line-box data-row-id={l.id}>
                            {/* The selected pick is a white card ending just below Done; its toolbar and tags tray sit
                                under it, outside (create flow v4, 03 › Build screen). */}
                            <div
                              className={s.pickCard}
                              data-pick-card
                              onMouseDown={(e) => {
                                // Holding the box's white space doesn't start a text selection (Dec 10 handoff § 7).
                                if (!(e.target as HTMLElement).closest("textarea, input, button, a, [role=button]")) e.preventDefault();
                              }}
                            >
                              {/* No grip and no hold-to-move on the open pick (owner, Dec 11): a pick moves by holding it
                                  closed, or in Reorder mode. */}
                              {/* Its trash (§ 6): deletes the pick; one Undo brings it back whole. */}
                              <button className={s.pickTrash} aria-label="Delete item" title="Delete item" onMouseDown={keep} onClick={() => trashLine(l)}>
                                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                                  <path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12" />
                                </svg>
                              </button>
                              <div className={s.lineEditRow}>
                                {marker(l, n2)}
                                <div className={s.lineInputs}>
                                  {mirrored(
                                    "text",
                                    s.lineInput,
                                  <textarea
                                    autoComplete="off"
                                    data-fid={l.id}
                                    className={`${s.lineInput} ${s.mirrorOver}`}
                                    rows={1}
                                    value={l.text}
                                    onChange={change("text")}
                                    onSelect={track("text")}
                                    onFocus={track("text")}
                                    onKeyDown={keys("text")}
                                    onBlur={untrack("text")}
                                    onPaste={(e) => void smartPaste(e, { id: l.id, field: "text" })}
                                    placeholder="Item (required)"
                                    aria-label="Item heading"
                                  />,
                                  )}
                                  {mentionList(`${l.id}:text`)}
                                  {chips("text")}
                                  {mirrored(
                                    "sub",
                                    s.subInput,
                                  <textarea
                                    autoComplete="off"
                                    data-fid={`${l.id}-sub`}
                                    className={`${s.subInput} ${s.mirrorOver}`}
                                    rows={1}
                                    value={l.sub}
                                    onChange={change("sub")}
                                    onSelect={track("sub")}
                                    onFocus={track("sub")}
                                    onKeyDown={keys("sub")}
                                    onBlur={untrack("sub")}
                                    onPaste={(e) => void smartPaste(e, { id: l.id, field: "sub" })}
                                    placeholder="Add a short reason or useful context (optional)"
                                    aria-label="Item subheading"
                                  />,
                                  )}
                                  {mentionList(`${l.id}:sub`)}
                                  {chips("sub")}
                                  {/* A dated pick (10h): its date as a chip; tapping it opens the Date panel, ✕ removes it. */}
                                  {l.when && (
                                    <div className={dp.chip} data-date-chip>
                                      <button type="button" className={dp.chipLabel} onMouseDown={keep} onClick={() => openDate(l.id)}>
                                        <CalendarIcon size={13} />
                                        {whenLabel(l.when)}
                                      </button>
                                      <button type="button" className={dp.chipX} aria-label="Remove the date" onMouseDown={keep} onClick={() => setWhen(l.id, null)}>
                                        ✕
                                      </button>
                                    </div>
                                  )}
                                  {l.tags.length > 0 && (
                                    // Tapping the open pick's tags opens the tag menu, keeping the caret (owner, Dec 11); only once the pick is open.
                                    <button type="button" className={s.tagRowBtn} aria-label="Edit tags" aria-expanded={tagFor === l.id} onMouseDown={keep} onClick={() => openTags(l.id)}>
                                      <TagChips tags={l.tags} className={s.tagRow} chipClass={s.tagChip} />
                                    </button>
                                  )}
                                  {pickNotes(l, true).map((m) => (
                                    <div key={m} className={s.pickNote}>
                                      {m}
                                    </div>
                                  ))}
                                </div>
                              </div>
                              <div className={s.lineTools} data-list>
                                <div className={s.toolRow}>
                                  <button
                                    className={s.addNearBtn}
                                    aria-disabled={fullItems || isEmpty(l) || undefined}
                                    aria-label="Add an item"
                                    title={fullItems ? FULL_ITEMS : "Add an item below (or above, from the start of the name)"}
                                    onMouseDown={keep}
                                    onClick={() => addNear(sec.id, l)}
                                  >
                                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden>
                                      <path d="M12 5v14M5 12h14" />
                                    </svg>
                                  </button>
                                  <span className={s.charCount} data-full={hc.full || sc.full || undefined}>
                                    {[hc.text, sc.text].filter(Boolean).join(" \u00b7 ")}
                                  </span>
                                  <button className={s.lineDone} onMouseDown={keep} onClick={() => doneLine(l)}>
                                    Done
                                  </button>
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
                {!sel && !reorder && !picking && (
                  <button className={s.addItem} aria-disabled={fullItems || undefined} onClick={() => (fullItems ? toast(FULL_ITEMS) : addItem())}>
                    <span className={s.addItemIcon}>
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="var(--accent)" strokeWidth="2.6" strokeLinecap="round" aria-hidden>
                        <path d="M12 5v14M5 12h14" />
                      </svg>
                    </span>
                    {fullItems ? FULL_ITEMS : "Add item"}
                  </button>
                )}
                {/* Smart paste's box (Javonie, Jan 2 2027): on a Stack with no items yet, under Add item; the limits are said
                    before pasting (Javonie). It goes once an item has words, and comes back if the Stack is empty again. */}
                {!hasItems && !reorder && !picking && (
                  <>
                    <div className={s.pasteOr} aria-hidden>
                      or
                    </div>
                    <button type="button" className={s.pasteBox} data-paste-box onMouseDown={keep} onClick={() => void pasteFromBox()}>
                      <span className={s.pasteIcon} aria-hidden>
                        {clipboardIcon(20)}
                      </span>
                      <span className={s.pasteWords}>
                        <span className={s.pasteTitle}>Paste a list you already have</span>
                        <span className={s.pasteSub}>
                          From Notes, Docs or a text. We&apos;ll turn it into items, up to {MAX_ITEMS} items in {MAX_SECTIONS} sections.
                        </span>
                      </span>
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
          {step === "build" && pasteNote && !sel && !reorder && (
            // After a smart paste (Javonie, Jan 2 2027): what happened, with Undo, for 8 s, just above the bottom bar.
            // Opening an item hides it, so it never covers the item being edited (the toolbar's Undo still works).
            <div key={pasteNote.key} className={s.pasteNote}>
              <div className={s.pasteNoteBox} role="status" aria-live="polite" data-paste-note>
              <div className={s.pasteNoteWords}>
                <div className={s.pasteNoteTitle}>Your list is ready</div>
                <div className={s.pasteNoteDetail}>{pasteNote.detail}</div>
              </div>
              <button type="button" className={s.pasteUndo} onMouseDown={keep} onClick={undoPaste}>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M9 14L4 9l5-5" />
                  <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
                </svg>
                Undo
              </button>
              </div>
            </div>
          )}
          {step === "build" && pickNote && !sel && !reorder && !picking && (
            // After Select's Move, Tag or Delete (Javonie, Jan 2 2027): what happened, with Undo, like the paste message.
            <div key={pickNote.key} className={s.pasteNote}>
              <div className={s.pasteNoteBox} role="status" aria-live="polite" data-pick-note>
                <div className={s.pasteNoteWords}>
                  <div className={s.pasteNoteTitle}>{pickNote.title}</div>
                  {pickNote.detail && <div className={s.pasteNoteDetail}>{pickNote.detail}</div>}
                </div>
                {pickNote.after && (
                  <button type="button" className={s.pasteUndo} onMouseDown={keep} onClick={undoPick}>
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                      <path d="M9 14L4 9l5-5" />
                      <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
                    </svg>
                    Undo
                  </button>
                )}
              </div>
            </div>
          )}
          {step === "build" && reorder && (
            // Reorder mode's bar, in place of Finalize (Dec 10 handoff § 4; with Redo, owner Dec 10).
            <footer className={`${s.footer} ${s.reorderBar}`}>
              <button className={s.reorderHist} aria-label="Undo" aria-disabled={!histSize.undo || undefined} title={histSize.undo ? "Undo" : "Nothing to undo"} onClick={undo}>
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M9 14L4 9l5-5" />
                  <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
                </svg>
              </button>
              <button className={s.reorderHist} aria-label="Redo" aria-disabled={!histSize.redo || undefined} title={histSize.redo ? "Redo" : "Nothing to redo"} onClick={redo}>
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M15 14l5-5-5-5" />
                  <path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" />
                </svg>
              </button>
              <button className={s.reorderDone} aria-label="Done reordering" onClick={() => setReorder(false)}>
                Done
              </button>
            </footer>
          )}
          {/* On a desktop the toolbar always shows, and Finalize stays at the bottom as on the phone (Javonie, Dec 23). */}
          {step === "build" && (!showTools || desk) && !reorder && (
            // Editing follows the same steps as creating (agreed Nov 27): the picks, then Finalize. Build is the first
            // step, so there's no Back.
            <footer className={s.footer}>
              <button
                className={s.primary}
                style={{ flex: 1 }}
                aria-disabled={!n}
                onClick={() => {
                  if (!n) return toast("Add an item first.");
                  setStep("review");
                  clearSel();
                }}
              >
                Finalize
                {/* Plain look (pack 09): "Finalize →". */}
                <svg className={s.plShow} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M5 12h14M13 6l6 6-6 6" />
                </svg>
              </button>
            </footer>
          )}
        </>
      )}

      {step === "review" && (
        // Finalize (finalize pack, Jan 1): on a desktop the preview on the left on soft grey (Full Stack or In feeds) and a
        // white panel of options on the right; on a phone the feed card on soft grey with the options on a white panel
        // fixed to the bottom, each opening as a sheet over it.
        <div className={s.fzBody} data-finalize data-desk={desk || undefined} style={{ "--fz-theme": fin.color } as React.CSSProperties}>
          {desk ? (
            <>
              <div className={s.fzPreview} role="region" aria-label="Preview" onClickCapture={previewClick}>
                {fzBar(
                  <div className={s.fzViews} role="group" aria-label="Preview">
                    {(["full", "feed"] as const).map((v) => (
                      <button key={v} type="button" className={s.fzView} aria-pressed={fzView === v} onClick={() => setFzView(v)}>
                        {v === "full" ? "Full Stack" : "In feeds"}
                      </button>
                    ))}
                  </div>,
                )}
                {previewCard(fzView === "full")}
                {fzView === "feed" && <div className={s.previewCaption}>This is how your Stack looks in feeds</div>}
              </div>
              <aside className={s.fzSide} aria-labelledby="fz-side-title">
                <div className={s.fzSideScroll}>
                  <h2 id="fz-side-title" className={s.fzSideTitle}>
                    Finishing touches
                  </h2>
                  <div className={s.fzGroup}>
                    <div className={s.fzLabel} id="fz-emoji-label">
                      Emoji
                    </div>
                    {emojiGrid}
                    <div className={s.fzLabel} id="fz-colour-label">
                      Color
                    </div>
                    {colourRow}
                  </div>
                  <div className={s.fzGroup}>
                    <div className={s.fzLabel} id="fz-vis-label">
                      Who can see it
                    </div>
                    <div className={s.fzSeg} role="radiogroup" aria-labelledby="fz-vis-label" data-n={FINAL_PRIVACY.length}>
                      {FINAL_PRIVACY.map(([key, label, desc]) => (
                        <button key={key} type="button" role="radio" aria-checked={work.visibility === key} className={s.fzSegOption} title={desc} onClick={() => edit((w) => ({ ...w, visibility: key }))}>
                          {key === "private" && lockIcon}
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className={s.fzGroup}>
                    {(["category", "location"] as const).map((k) => (
                      <div key={k} className={s.fzFieldWrap}>
                        <div className={s.fzLabel}>{k === "category" ? "Category" : "Location"}</div>
                        <button
                          type="button"
                          ref={(el) => {
                            finTabRefs.current[k] = el;
                          }}
                          className={s.fzField}
                          aria-expanded={finTab === k}
                          aria-haspopup="dialog"
                          aria-label={`${k === "category" ? "Category" : "Location"}: ${k === "category" ? work.categories.join(", ") || "none" : fin.city || "none"}`}
                          onClick={() => toggleFin(k)}
                        >
                          {k === "category" ? (
                            work.categories.length ? (
                              <span className={s.fzFieldValue}>
                                <ThemeEmoji e={categoryStyle(work.categories[0]).emoji} />
                                <span className={s.fzFieldName}>{work.categories[0]}</span>
                                {work.categories.length > 1 && <span> +1</span>}
                              </span>
                            ) : (
                              <span className={s.fzFieldEmpty}>Add a category</span>
                            )
                          ) : (
                            <>
                              {pinIcon}
                              {fin.city ? <span className={s.fzFieldName}>{fin.city}</span> : <span className={s.fzFieldEmpty}>Add a location</span>}
                            </>
                          )}
                          {chevron}
                        </button>
                        {k === "location" && cityProblem && <div className={s.fzProblem}>{cityProblem}</div>}
                        {finTab === k && (
                          <>
                            <div className={s.fzCatch} onClick={closeFin} aria-hidden />
                            <div ref={finPanelRef} id="fz-panel" className={s.fzPop} role="dialog" aria-label={PANEL_TITLES[k]} style={popAt ?? { visibility: "hidden" }}>
                              {finContent(k)}
                            </div>
                          </>
                        )}
                      </div>
                    ))}
                  </div>
                  {earnRow(false)}
                </div>
                <div className={s.fzSideFoot}>{publishButton}</div>
              </aside>
            </>
          ) : (
            <>
              <div className={s.fzPhoneScroll} style={{ paddingBottom: trayH + 20 }} inert={!!finTab}>
                <div onClickCapture={previewClick}>{previewCard(false)}</div>
                <div className={s.previewCaption}>This is how your Stack looks in feeds</div>
              </div>
              <div ref={trayRef} className={s.fzTray} inert={!!finTab}>
                {earnRow(true)}
                <div className={s.fzBar} role="group" aria-label="Stack settings" data-tabs={finTabs.length}>
                  {finTabs.map((k) => (
                    <button
                      key={k}
                      ref={(el) => {
                        finTabRefs.current[k] = el;
                      }}
                      className={s.fzTab}
                      data-fz-tab={k}
                      data-problem={(k === "location" && !!cityProblem) || undefined}
                      aria-expanded={finTab === k}
                      aria-haspopup="dialog"
                      onClick={() => toggleFin(k)}
                    >
                      <span className={s.fzTabLabel}>{k === "theme" ? "Theme" : k === "privacy" ? "Privacy" : k === "category" ? "Category" : "Location"}</span>
                      {/* "Entertainment +1": a long name shortens, its "+1" stays. */}
                      <span className={s.fzTabValue}>
                        <span className={s.fzTabName}>{finValue(k)}</span>
                        {k === "category" && work.categories.length > 1 && " +1"}
                      </span>
                    </button>
                  ))}
                </div>
                {cityProblem && <div className={s.fzProblem}>{cityProblem}</div>}
                <div className={s.fzTrayButtons}>{publishButton}</div>
              </div>
              {finTab && (
                <>
                  {/* Tapping outside closes the sheet; Theme has no dark overlay, so the Stack is seen changing. */}
                  <div className={s.fzSheetScrim} data-clear={finTab === "theme" || undefined} onClick={closeFin} aria-hidden />
                  <FinSheet key={finTab} box={finPanelRef} close={closeFin} style={trayBox ? { left: trayBox.left, right: "auto", width: trayBox.width } : undefined}>
                    <div className={s.grabber} />
                    <div className={s.fzSheetHead}>
                      <span id="fz-sheet-title" className={s.fzSheetTitle}>
                        {PANEL_TITLES[finTab]}
                      </span>
                      <button data-done className={s.fzDone} onClick={closeFin}>
                        Done
                      </button>
                    </div>
                    <div className={s.fzSheetBody}>
                      {finTab === "theme" ? (
                        <>
                          <div className={s.fzLabel} id="fz-emoji-label">
                            Emoji
                          </div>
                          {emojiGrid}
                          <div className={s.fzLabel} id="fz-colour-label">
                            Color
                          </div>
                          {colourRow}
                        </>
                      ) : (
                        finContent(finTab)
                      )}
                    </div>
                  </FinSheet>
                </>
              )}
            </>
          )}
        </div>
      )}

      {linkSheet &&
        (() => {
          // The link sheet (Javonie, Jan 1 2027): the same two fields to add, name and edit a link, Name then Link.
          const ls = linkSheet;
          const editing = ls.index !== null || !!ls.typed;
          const valid = !!sheetUrl(ls.url);
          const keys = (e: React.KeyboardEvent<HTMLInputElement>) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) {
              e.preventDefault();
              submitLinkSheet();
            }
            if (e.key === "Escape") closeLinkSheet();
          };
          return (
            <div className={s.scrim} data-light onMouseDown={closeLinkSheet}>
              <div className={s.sheet} onMouseDown={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="link-title" data-link-sheet>
                <div className={s.grabber} />
                <div className={s.lsHead}>
                  <h2 id="link-title" className={s.sheetTitle}>
                    {editing ? "Edit link" : "Add link"}
                  </h2>
                  {editing && (
                    <button type="button" className={s.lsRemove} onClick={removeLink}>
                      Remove link
                    </button>
                  )}
                </div>
                <label className={s.lsLabel} htmlFor="ls-name">
                  Name <span className={s.lsHint}>What people see</span>
                </label>
                <input
                  autoComplete="off"
                  id="ls-name"
                  data-fid="ls-name"
                  className={s.lsName}
                  value={ls.name}
                  maxLength={ls.words ? MAX_LINK_WORDS : MAX_LINK_NAME}
                  onChange={(e) => {
                    const v = oneLine(e.target.value);
                    setLinkSheet((x) => x && { ...x, name: v });
                  }}
                  onKeyDown={keys}
                  placeholder="Name this link"
                />
                <label className={s.lsLabel} htmlFor="ls-url">
                  Link <span className={s.lsHint}>Where it goes</span>
                </label>
                <div className={s.lsUrlBox}>
                  {linkIcon(17)}
                  <input
                    autoComplete="off"
                    id="ls-url"
                    data-fid="ls-url"
                    className={s.lsUrl}
                    type="url"
                    inputMode="url"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    value={ls.url}
                    onChange={(e) => {
                      const v = oneLine(e.target.value).slice(0, 2048);
                      setLinkSheet((x) => x && { ...x, url: v });
                    }}
                    onPaste={(e) => {
                      // A pasted link loses spaces and stray characters at its end; then the cursor goes to Name.
                      const t = e.clipboardData.getData("text");
                      if (!t) return;
                      e.preventDefault();
                      const el = e.currentTarget;
                      const v = el.value;
                      const a = el.selectionStart ?? v.length;
                      const b = el.selectionEnd ?? v.length;
                      const next = cleanLink(v.slice(0, a) + t + v.slice(b)).slice(0, 2048);
                      setLinkSheet((x) => x && { ...x, url: next });
                      const toName = !ls.name.trim() && !!sheetUrl(next);
                      requestAnimationFrame(() => {
                        if (toName) document.getElementById("ls-name")?.focus();
                        else el.setSelectionRange(next.length, next.length);
                      });
                    }}
                    onKeyDown={keys}
                    placeholder="Paste a link"
                  />
                </div>
                <div className={s.lsButtons}>
                  <button type="button" className={s.lsCancel} onClick={closeLinkSheet}>
                    Cancel
                  </button>
                  <button type="button" className={s.lsSubmit} aria-disabled={!valid || undefined} onClick={submitLinkSheet}>
                    Save
                  </button>
                </div>
              </div>
            </div>
          );
        })()}

      {/* Select's Move on a phone: a sheet. */}
      {moveSheetOn && (
        <div className={s.scrim} onClick={() => (setMoveOpen(false), setNaming(null))}>
          <MoveSheet box={moveSheetRef} close={() => (naming !== null ? setNaming(null) : setMoveOpen(false))}>
            <div className={s.grabber} />
            <div id="move-title" className={s.moveTitle}>
              {naming !== null ? "Name the new section" : moveTitle}
            </div>
            {moveChoices}
          </MoveSheet>
        </div>
      )}

      {sheet && (
        <div className={s.scrim} onClick={() => setSheet(false)}>
          <div className={s.sheet} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="name-title">
            <div className={s.grabber} />
            <div id="name-title" className={s.sheetTitle}>
              Name your Stack to publish
            </div>
            <div className={s.sheetText}>Everything else stays as it is.</div>
            <input
              autoComplete="off"
              data-fid={"sheet"}
              className={s.sheetInput}
              value={titleDraft}
              maxLength={MAX_TITLE}
              onChange={(e) => setTitleDraft(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && titleDraft.trim() && publishOrSignIn(titleDraft.trim())}
              placeholder="e.g. Tokyo ramen worth the line"
              aria-label="Title"
            />
            <button className={s.primary} style={{ marginTop: 14, width: "100%" }} aria-disabled={!titleDraft.trim()} disabled={busy} onClick={() => titleDraft.trim() && publishOrSignIn(titleDraft.trim())}>
              {busy ? "Publishing…" : "Publish"}
            </button>
            <button className={s.quiet} style={{ width: "100%", marginTop: 4 }} onClick={() => setSheet(false)}>
              Not now
            </button>
          </div>
        </div>
      )}

      {/* Couldn't publish (V7, screenshot 29): the draft didn't save, so nothing was sent; or the publish was sent and
          the server confirmed it's still a draft. Either way it's safe to try again or keep editing. */}
      {(publishFailed?.kind === "save" || publishFailed?.kind === "draft" || publishFailed?.kind === "edit") && (
        <div className={s.scrim} onClick={() => setPublishFailed(null)}>
          <div className={s.sheet} onClick={(e) => e.stopPropagation()} role="alertdialog" aria-modal="true" aria-labelledby="fail-title" aria-describedby="fail-text">
            <div className={s.grabber} />
            <div className={s.failIcon} aria-hidden>
              📡
            </div>
            <div id="fail-title" className={s.sheetTitle}>
              {"Couldn't publish"}
            </div>
            <div id="fail-text" className={s.sheetText}>
              {publishFailed.kind === "save"
                ? "Your latest changes couldn't be saved, so nothing was published. They're still here. Check your connection and try again."
                : publishFailed.kind === "edit"
                  ? "Couldn't save your changes. Your edits are safe here."
                  : "Your stack is safe as a draft. Check your connection and try again."}
            </div>
            <button
              data-fid="retry"
              className={s.primary}
              style={{ marginTop: 14, width: "100%" }}
              disabled={busy}
              onClick={() => requireAuth(() => doPublish(publishFailed.title), "Sign in to publish this stack and share it with others.")}
            >
              {busy ? "Publishing…" : "Try again"}
            </button>
            <button className={s.quiet} style={{ width: "100%", marginTop: 4 }} onClick={() => setPublishFailed(null)}>
              Keep editing
            </button>
          </div>
        </div>
      )}

      {/* Exit from a guest draft (guest create): keep it on this device for next time, or discard it. */}
      {discarding && (
        <div className={s.scrim} onClick={() => setDiscarding(false)}>
          <div className={s.sheet} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="guest-exit-title" aria-describedby="guest-exit-text">
            <div className={s.grabber} />
            <div id="guest-exit-title" className={s.sheetTitle}>
              Keep this draft?
            </div>
            <div id="guest-exit-text" className={s.sheetText}>
              {"It's saved on this device only. Come back to Create to carry on, and sign in when you publish to keep it in your account."}
            </div>
            <button className={s.primary} style={{ marginTop: 14, width: "100%" }} onClick={() => leaveGuest(true)}>
              Keep on this device
            </button>
            <button className={s.secondary} style={{ marginTop: 8, width: "100%" }} onClick={() => leaveGuest(false)}>
              Discard draft
            </button>
            <button className={s.quiet} style={{ width: "100%", marginTop: 4 }} onClick={() => setDiscarding(false)}>
              Keep editing
            </button>
          </div>
        </div>
      )}

      {/* The publish's outcome is unknown: editing stays closed until a check says it's live or still a draft. */}
      {publishFailed?.kind === "unknown" && (
        <div className={s.scrim}>
          <div className={s.sheet} role="alertdialog" aria-modal="true" aria-labelledby="fail-title" aria-describedby="fail-text">
            <div className={s.grabber} />
            <div id="fail-title" className={s.sheetTitle}>
              Publish status unknown
            </div>
            <div id="fail-text" className={s.sheetText}>
              {"Your connection dropped before we heard back, so we can't tell yet whether your stack was published. It won't be published twice. Check your connection, then check again."}
            </div>
            {publishFailed.again && (
              <div className={s.fzWhy} role="status" style={{ marginTop: 10 }}>
                {"Still couldn't check. Try again in a moment."}
              </div>
            )}
            <button data-fid="retry" className={s.primary} style={{ marginTop: 14, width: "100%" }} disabled={busy} onClick={() => (target ? settleEdit(publishFailed.title) : settlePublish(publishFailed.title))}>
              {busy ? "Checking…" : "Check again"}
            </button>
          </div>
        </div>
      )}

      {/* Two devices (spec Flow 2, V8): the live Stack changed since this edit began. Replacing it needs a yes. */}
      {conflict !== null && (
        <div className={s.scrim} onClick={() => setConflict(null)}>
          <div className={s.sheet} onClick={(e) => e.stopPropagation()} role="alertdialog" aria-modal="true" aria-labelledby="conflict-title" aria-describedby="conflict-text">
            <div className={s.grabber} />
            <div id="conflict-title" className={s.sheetTitle}>
              This stack changed on another device
            </div>
            <div id="conflict-text" className={s.sheetText}>
              You edited it somewhere else after you started here. Saving now replaces that version with this one.
            </div>
            <button
              data-fid="retry"
              className={s.primary}
              style={{ marginTop: 14, width: "100%" }}
              disabled={busy}
              onClick={() => requireAuth(() => doPublish(conflict, true), "Sign in to publish this stack and share it with others.")}
            >
              {busy ? "Publishing…" : "Replace with my version"}
            </button>
            <button className={s.quiet} style={{ width: "100%", marginTop: 4 }} onClick={() => setConflict(null)}>
              Cancel and keep editing
            </button>
          </div>
        </div>
      )}
    </main>
  );
}
