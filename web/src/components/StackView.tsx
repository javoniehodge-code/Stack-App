import { TagLabel } from "@/components/TagLabel";
import type { DateMark, When } from "@/lib/dates";
import { Fragment } from "react";
import { linkDomain, richParts, tagInfo, type LinkSrc, type TextPart } from "@/lib/format";
import { mentionParts } from "@/lib/mentions";
import MentionLink from "./MentionLink";
import type { LineFormat, Mention } from "@/lib/types";

export type ViewLine = {
  /** A pick's stable id (older lines have none). */
  id?: string;
  /** Its date and how it shows (10g; from `flatten`). */
  when?: When | null;
  dateMark?: DateMark | null;
  num: string;
  label: string | null;
  head: string;
  note: string;
  link: string | null;
  /** What the link's pill says (its name, or the domain when left out). */
  linkLabel?: string;
  /** The heading and subheading as runs, with links on words in place (owner, Dec 13; `flatten`). */
  headParts?: TextPart[];
  noteParts?: TextPart[];
  format: LineFormat;
  /** The pick's tags, shown as chips under it. */
  tags?: string[];
  /** A pick's heading is plain text (no ** bold marks), shown as typed. */
  plain?: boolean;
  /** The Stack's Bold is off: the heading shows in the regular weight (`flatten`). */
  regular?: boolean;
};

/** A pick's tags as chips: suggested ones with their emoji and group colour, typed ones plain. */
export function TagChips({ tags, className, chipClass }: { tags: string[]; className: string; chipClass: string }) {
  if (!tags.length) return null;
  return (
    <div className={className}>
      {tags.map((t) => {
        return (
          <span key={t} className={chipClass} data-group={tagInfo(t).group || "own"}>
            <TagLabel tag={t} stars={12} emojiHidden />
          </span>
        );
      })}
    </div>
  );
}

/** Text with its ** marked words in bold. */
export function RichText({ text }: { text: string }) {
  return (
    <>
      {richParts(text).map((p, i) => (p.bold ? <strong key={i}>{p.text}</strong> : <Fragment key={i}>{p.text}</Fragment>))}
    </>
  );
}

const stopTap = (e: React.SyntheticEvent) => e.stopPropagation();

/** The pencil beside a link in the editor's closed items (Javonie, Dec 29). */
const pencil = (
  <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M4 20h4L19 9l-4-4L4 16z" />
  </svg>
);

/**
 * A heading or subheading with its links in place (owner, Dec 13): links are underlined (no ↗, Javonie Dec 29) and
 * open the site in a new tab (on a feed card, not the Stack). `parts` from `flatten`; without them, `text`.
 * `onEdit` (the editor's closed items): each link gets a pencil that calls it with the link's address and where it
 * comes from (`TextPart.src`, so a repeated address is still that one), and `"pencil"`: it opens Edit link (Javonie,
 * Jan 1 2027). On a phone (no pointer to rest on a link) there's no pencil: tapping the link calls it with `"tap"`,
 * and the menu it opens has Open at the top (Javonie, Dec 29).
 */
export function LinkedText({
  parts,
  text,
  bold = true,
  inert = false,
  liveLinks = false,
  head = false,
  onEdit,
}: {
  parts?: TextPart[];
  text: string;
  bold?: boolean;
  inert?: boolean;
  liveLinks?: boolean;
  /** A pick's heading: its linked words are blue too, not only underlined (Javonie, Jan 2 2027). */
  head?: boolean;
  onEdit?: (href: string, src: LinkSrc, button: HTMLElement, from: "pencil" | "tap") => void;
}) {
  if (!parts) return bold ? <RichText text={text} /> : <>{text}</>;
  const wordLink = head ? "word-link head-link" : "word-link";
  return (
    <>
      {parts.map((p, i) =>
        // An @mention: a profile link (the editor's closed picks: the words, as typed).
        p.mention ? (
          inert ? <Fragment key={i}>{p.text}</Fragment> : <MentionLink key={i} id={p.mention.id} handle={p.mention.handle} />
        ) : p.href && inert && !liveLinks ? (
          // Inert: the links' look, not links (a tap there does what the rest of the row does). The editor's closed
          // items pass `liveLinks`: their links open (Javonie, Dec 29), their @mentions stay words.
          <span key={i} className={p.inline ? "inline-link" : wordLink}>
            {p.text}
          </span>
        ) : p.href && p.src && onEdit ? (
          (() => {
            const href = p.href;
            const src = p.src;
            return (
              <span key={i} className="link-edit-wrap">
                <a
                  className={p.inline ? "inline-link" : wordLink}
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer nofollow ugc"
                  title={href}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (!window.matchMedia("(hover: none)").matches) return;
                    e.preventDefault();
                    onEdit(href, src, e.currentTarget, "tap");
                  }}
                >
                  {p.text}
                </a>
                {/* An empty spot right after the link's last letter: the pencil sits there, over the line, so showing
                    it moves no words (Javonie, Jan 1 2027). */}
                <span className="link-edit-spot">
                  <button
                    type="button"
                    className="link-edit"
                    aria-label={`Edit link ${p.text}`}
                    title="Edit link"
                    aria-haspopup="dialog"
                    onPointerDown={stopTap}
                    onClick={(e) => {
                      e.stopPropagation();
                      onEdit(href, src, e.currentTarget, "pencil");
                    }}
                  >
                    {pencil}
                  </button>
                </span>
              </span>
            );
          })()
        ) : p.href ? (
          <a key={i} className={p.inline ? "inline-link" : wordLink} href={p.href} target="_blank" rel="noopener noreferrer nofollow ugc" title={p.href} onClick={stopTap}>
            {p.text}
          </a>
        ) : p.bold ? (
          <strong key={i}>{p.text}</strong>
        ) : (
          <Fragment key={i}>{p.text}</Fragment>
        ),
      )}
    </>
  );
}

/** A Stack's description, with its @mentions as profile links (20261220000000_stack_mentions). */
export function DescriptionText({ text, mentions }: { text: string; mentions?: Mention[] | null }) {
  return (
    <>
      {mentionParts(text, Array.isArray(mentions) ? mentions : []).map((p, i) =>
        p.mention ? <MentionLink key={i} id={p.mention.id} handle={p.mention.handle} /> : <Fragment key={i}>{p.text}</Fragment>,
      )}
    </>
  );
}

/** A pick's heading, with its links (on words, or in the text). The pick's name is never its link by itself (Dec 13). */
export function PickHead({ ln }: { ln: Pick<ViewLine, "head" | "headParts" | "plain"> }) {
  return <LinkedText parts={ln.headParts} text={ln.head} bold={!ln.plain} head />;
}

/** A line's marker: its number, an orange dot for a bulleted line, nothing for paragraphs and bold lines. */
export function LineMarker({ ln, numClass, bulletClass }: { ln: Pick<ViewLine, "num" | "format">; numClass: string; bulletClass: string }) {
  if (ln.format === "num") return <span className={numClass}>{ln.num}</span>;
  if (ln.format === "bullet")
    return (
      <span className={bulletClass} aria-hidden>
        <span />
      </span>
    );
  return null;
}

export { linkDomain };


// UTC so the server and the browser print the same day.
const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/** The day a published stack was last edited ("Sep 20"), or null if it hasn't been since publishing. */
export function editedDay(publishedAt: string | null, updatedAt?: string | null) {
  // Publishing stamps both dates with the same time, and only edits to the title, description or picks move
  // updated_at, so any later updated_at is an edit, even one saved seconds after publishing (as on the Stack page).
  if (!publishedAt || !updatedAt || Date.parse(updatedAt) <= Date.parse(publishedAt)) return null;
  return day(updatedAt);
}

/**
 * "Published Sep 3", or "Updated Sep 20" once the author has saved an edit (the Stack page's bottom row). Publishing
 * stamps both dates with the same time, and only edits to the title, description or picks move updated_at, so any
 * later updated_at is an edit, even one saved a few seconds after publishing.
 */
export function dateLabel(publishedAt: string | null, updatedAt?: string | null) {
  if (!publishedAt) return "";
  return updatedAt && Date.parse(updatedAt) > Date.parse(publishedAt) ? `Updated ${day(updatedAt)}` : `Published ${day(publishedAt)}`;
}

/** "Published Nov 24 · Food & Drink, Travel & Places · 📍 Mexico City": the date, then the categories and the city
 *  (red pin) when set (owner, Dec 10: date, category, then location). */
export const metaLabel = (city: string, date: string, categories: string[] = []) =>
  [date, categories.join(", "), city && `📍 ${city}`].filter(Boolean).join(" · ");
