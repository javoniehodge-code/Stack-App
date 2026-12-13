import { Fragment } from "react";
import { linkDomain, richParts, tagInfo, type TextPart } from "@/lib/format";
import type { LineFormat } from "@/lib/types";

export type ViewLine = {
  /** A pick's stable id (older lines have none). */
  id?: string;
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
};

/** A pick's tags as chips: suggested ones with their emoji and group colour, typed ones plain. */
export function TagChips({ tags, className, chipClass }: { tags: string[]; className: string; chipClass: string }) {
  if (!tags.length) return null;
  return (
    <div className={className}>
      {tags.map((t) => {
        const info = tagInfo(t);
        return (
          <span key={t} className={chipClass} data-group={info.group || "own"}>
            {info.emoji && <span aria-hidden>{info.emoji} </span>}
            {info.name}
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

/**
 * A heading or subheading with its links in place (owner, Dec 13): links on words are pink, underlined, with a small
 * ↗, and open the site in a new tab (on a feed card, not the Stack). `parts` from `flatten`; without them, `text`.
 */
export function LinkedText({ parts, text, bold = true }: { parts?: TextPart[]; text: string; bold?: boolean }) {
  if (!parts) return bold ? <RichText text={text} /> : <>{text}</>;
  return (
    <>
      {parts.map((p, i) =>
        p.href ? (
          <a key={i} className="word-link" href={p.href} target="_blank" rel="noopener noreferrer nofollow ugc" title={p.href} onClick={stopTap}>
            {p.text}
            <span className="word-link-arrow" aria-hidden>
              ↗
            </span>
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

/**
 * A pick's heading: with a link (its name link), the name in ink with a pink underline and a pink ↗, opening the site
 * (owner, Dec 13; replaces its link pill). Links on words inside a linked name show as plain words (no link in a link).
 */
export function PickHead({ ln }: { ln: Pick<ViewLine, "head" | "headParts" | "link" | "plain"> }) {
  if (ln.link) {
    const words = ln.headParts ? ln.headParts.map((p) => p.text).join("") : ln.plain ? ln.head : null;
    return (
      <a className="name-link" href={ln.link} target="_blank" rel="noopener noreferrer nofollow ugc" title={ln.link} onClick={stopTap}>
        {words ?? <RichText text={ln.head} />}
        <span className="name-link-arrow" aria-hidden>
          ↗
        </span>
      </a>
    );
  }
  return <LinkedText parts={ln.headParts} text={ln.head} bold={!ln.plain} />;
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
