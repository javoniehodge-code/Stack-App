import type { When } from "./dates";
/**
 * How a line shows: numbered, bulleted, a paragraph or a bold line. Lines saved before formats existed have
 * none and follow the stack's style.
 */
export type LineFormat = "num" | "bullet" | "text" | "bold";

/**
 * A line of a stack. `text` can have bold words between ** marks. `note` is the separate detail older numbered
 * and bulleted lines had (new lines keep everything in `text`). `linkName` is the name shown on the link's pill
 * instead of its domain, and `linkNames` names web addresses typed into the text (address → name); both are
 * missing until the rich_lines migration has run. `bold` (false for a plain heading) is from before then.
 */
export type Line = {
  text: string;
  link: string | null;
  note?: string | null;
  format?: LineFormat;
  bold?: boolean;
  linkName?: string | null;
  linkNames?: Record<string, string> | null;
  /**
   * A pick's stable id, its tags and its links (up to 2; the first is also in `link` and `linkName`). All missing
   * on lines saved before the pick_model migration.
   */
  id?: string;
  tags?: string[];
  links?: PickLink[];
  /** Links on words or in the text of the heading (`in: "text"`) or subheading (`in: "note"`), kept apart from the sentence (owner,
   *  Dec 13; migration 20261218000000_text_links). */
  textLinks?: TextLink[];
  /** When it happens (docs/party-mode-build-plan.md › 10g): local wall time, no time zone; no start is all day. */
  when?: When | null;
  /** @mentions in its heading and subheading (20261220000000_stack_mentions). */
  mentions?: Mention[];
};
/** One of a pick's links: its web address and the optional name its button shows. */
export type PickLink = { url: string; name?: string };
/** A link on words: which field, where its words start (a hint: they're found again if the text moved), the words, the
 *  address. */
/**
 * A link in a pick's heading or subheading, kept apart from the sentence (docs/party-mode-build-plan.md › 10d). With
 * `words`, a link on those words; without, a link that sits in the text at `at`, shown on its name or domain.
 */
export type TextLink = { in: "text" | "note"; at: number; url: string; words?: string; name?: string };
export type Section = { label: string | null; lines: Line[] };
/** Where a mention is: a pick's heading (`text`) or subheading (`note`), or the Stack's description. */
export type MentionField = "text" | "note" | "description";
/** An @mention (migration 20261220000000_stack_mentions; lib/mentions.ts): where its "@" is (UTF-16 units), the
 *  account it names, and the username as written. */
export type Mention = { in: MentionField; at: number; id: string; handle: string };

export type Author = {
  id: string;
  handle: string;
  name: string;
  /** Their profile photo's path in the avatars bucket (9c); missing or null shows initials. */
  photo?: string | null;
  /** Whether others may remix this author's Stacks (P1b). Read with every Stack (10i); missing means allowed. */
  allow_remix?: boolean;
};

export type Comment = {
  id: string;
  body: string;
  created_at: string;
  /** The comment this replies to. Missing until the comment_replies migration has run. */
  parent_id?: string | null;
  /** Who wrote it (for deleting: their own, or any on your Stack). */
  author_id?: string;
  author: { handle: string; name?: string; photo?: string | null } | null;
  /** Set when a reviewer hid it after a report (only its author still reads it). */
  hidden_at?: string | null;
};

/** Who can see a stack: everyone, people with the link, or only the author. */
export type Visibility = "public" | "unlisted" | "private";

export type StackRow = {
  id: string;
  title: string;
  /** Missing until the stack_description migration has run. */
  description?: string;
  /** @mentions in the description; missing before the stack_mentions migration. */
  description_mentions?: Mention[];
  sections: Section[];
  style: "numbered" | "bulleted";
  status: "draft" | "published";
  forked_from_id: string | null;
  /** Set when a reviewer hid it after a report (only its author still reads it). */
  hidden_at?: string | null;
  line_count: number;
  likes_count: number;
  saves_count: number;
  forks_count: number;
  comments_count: number;
  /** Missing until the reposts migration has run. */
  reposts_count?: number;
  /** Missing until the stack_visibility migration has run (everything is public then). */
  visibility?: Visibility;
  /** City or area; missing until the line_notes_location migration has run. */
  location?: string;
  /** The theme from Finalize (2c); null for a Stack published before it (it then shows the suggested theme). */
  theme_emoji?: string | null;
  theme_color?: string | null;
  /** Whether the Stack is about a place; its city is `location`. */
  is_place?: boolean;
  categories?: string[];
  /** The editor menu's Bold: false makes every item heading regular for readers. Missing (bold) before the bold_heads migration. */
  bold_heads?: boolean;
  /** "Do you earn from any of these links?" (20270125000000_earns_commission): true, false, or null/missing (not asked
   *  yet). With the links it was answered for (lib/commission.ts linkKey), so Finalize asks again only after a change. */
  earns_commission?: boolean | null;
  commission_links?: string[] | null;
  /** A remix: its links that came from the original, and the original's answer (kept once the original is gone). */
  origin_links?: string[];
  origin_earns?: boolean;
  /** The readable name in its address, /{username}/{slug}: set at first publish, never changed (D-1). */
  slug?: string | null;
  updated_at?: string;
  /** Edit mode columns; missing until the edit_published_stacks migration has run. */
  edit_of?: string | null;
  created_at: string;
  published_at: string | null;
  author: Author;
  comments?: Comment[];
  /** How many comments the viewer can see, when `comments` isn't loaded (Explore's Trending: threads load on first open). */
  comment_count?: number;
  /** Its place among its author's profile pins (1–3; P5a), on profile lists only. */
  pin?: number;
};

/** A stack plus whether the current viewer has liked/saved/reposted it. */
export type Stack = StackRow & { liked: boolean; saved: boolean; reposted?: boolean };

/** A Following feed entry (signed in): the stack, the two most recent people the viewer follows who reposted it
 *  (newest first) and how many did. Both empty when none did; the label may then say "You reposted". */
export type FeedItem = Stack & { repost?: { by: Author[]; count: number } };

export type SocialKey = "x" | "instagram" | "tiktok" | "facebook" | "youtube" | "email" | "newsletter" | "booking" | "shop";
export type Socials = Partial<Record<SocialKey, string>>;
/** The custom link types (P3b): one link of each at most. */
export type LinkType = "newsletter" | "bookings" | "website" | "shop" | "podcast" | "portfolio";
/** A custom link: its type, the heading shown on Connect (1–40 characters) and its address, usually without https://. */
export type ProfileLink = { type: LinkType; heading: string; url: string };

export type Profile = {
  id: string;
  handle: string;
  name: string;
  bio: string;
  /** Profile photo path in the avatars bucket (9c). */
  photo?: string | null;
  socials: Socials;
  featured_link_label: string | null;
  featured_link_url: string | null;
  /** Whether the profile shows follower and following counts. Missing (hidden) before the edit_published_stacks migration. */
  show_follow_counts?: boolean;
  /** "Allow others to remix your stacks" (P1b). Missing (allowed) before the allow_remix migration. */
  allow_remix?: boolean;
  /** Custom links in the order added (P3b). Missing before the profile_links migration (the single featured link shows instead). */
  links?: ProfileLink[];
  /** "Food writer" (profile details pack). Missing before the profile_details migration, null when not filled in. */
  profession?: string | null;
  /** Where they are, typed by hand for now, e.g. "Mexico City, Mexico". Missing before the profile_details migration. */
  location_name?: string | null;
};

/** A draft being edited in the create screen. */
/** `legacyUrls`: web addresses left in an older line's text when it became a pick, for its owner to resolve. */
export type DraftLine = {
  id?: string;
  text: string;
  link: string;
  note?: string;
  format: LineFormat;
  linkName?: string;
  linkNames?: Record<string, string>;
  tags?: string[];
  links?: PickLink[];
  textLinks?: TextLink[];
  when?: When | null;
  mentions?: Mention[];
  legacyUrls?: string[];
  /** An id the server page gave a line saved before picks had ids (withPickIds); it becomes the pick's id when the
   *  editor converts the line, so the server's HTML and the browser agree on it. Not saved. */
  pendingId?: string;
};
/** `headed` is whether the section shows a heading (the first section can go without one). */
export type DraftSection = { label: string; headed?: boolean; lines: DraftLine[] };
export type Draft = {
  id: string | null;
  title: string;
  description: string;
  /** @mentions in the description. */
  descriptionMentions?: Mention[];
  sections: DraftSection[];
  tags: string[];
  style: "numbered" | "bulleted";
  forkedFromId: string | null;
  visibility: Visibility;
  location: string;
  /** The Finalize choices: a theme the author picked (null: suggested from the title), whether it's about a place
   *  (null: guessed from the theme and city), and up to 2 categories. */
  theme?: { emoji: string; color: string } | null;
  isPlace?: boolean | null;
  categories?: string[];
  /** The editor menu's Bold: whether item headings are bold (on unless turned off; Javonie, Dec 27). */
  boldHeads?: boolean;
  /** "Do you earn from any of these links?": the answer (null: not asked yet) and the links it was given for. */
  earns?: boolean | null;
  earnsLinks?: string[] | null;
};

/** The published stack being edited in the create screen, and its live content. */
export type EditTarget = {
  stackId: string;
  visibility: Visibility;
  /** When the stack last changed as the edit began (kept on its edits draft). */
  baseVersion: string | null;
  live: Pick<Draft, "title" | "description" | "sections" | "descriptionMentions">;
  /** Its readable name, for its address /{username}/{slug}. */
  slug?: string | null;
};
