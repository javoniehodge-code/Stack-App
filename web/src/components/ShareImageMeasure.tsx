import { TagLabel } from "@/components/TagLabel";
import { dateRange, timeText } from "@/lib/dates";
import { stackDates, timeAgo, type FlatLine } from "@/lib/format";
import type { Stack } from "@/lib/types";
import Avatar from "./Avatar";
import { stackCommission } from "@/lib/commission";
import { darkenedStackColour } from "./ShareImages";
import { DescriptionText, LinkedText, PickHead } from "./StackView";
import { sortTags } from "./ThemedStack";
import s from "./ShareImageMeasure.module.css";

/*
 * The Stack share image's text, laid out off screen at the image's content width (365 pt) for ShareImages.ts to read
 * and paint (docs/packs/share-image/share-image-spec.md). Two roots: the page-1 head, and the picks' column, where each
 * pick, its section label and the label's "(continued)" twin are separate pieces (data-piece) that the page rules place.
 */
export default function ShareImageMeasure({ headRef, picksRef, stack, lines, color }: { headRef: React.Ref<HTMLDivElement>; picksRef: React.Ref<HTMLDivElement>; stack: Stack; lines: FlatLine[]; color: string }) {
  const city = stack.is_place ? (stack.location ?? "").trim() : "";
  const kicker = [(stack.categories ?? [])[0], `${lines.length} ${lines.length === 1 ? "pick" : "picks"}`, city && `📍 ${city}`].filter(Boolean).join(" · ");
  // A dated Stack shows its date range after the creator instead of the time ago.
  const when = stackDates(lines) || timeAgo(stack.published_at);
  const name = stack.author.name || stack.author.handle;
  const vars = { "--si-stack": color, "--si-num-white": darkenedStackColour(color) } as React.CSSProperties;
  const sections = shareSections(lines);
  return (
    <>
      <div ref={headRef} className={s.root} style={vars} aria-hidden data-share-measure>
        {/* Upper case in the text itself: the image draws the characters it reads, not the CSS transform. */}
        <div className={s.kicker}>
          <span className={s.kickerText}>{kicker.toUpperCase()}</span>
        </div>
        <div className={s.title}>{stack.title}</div>
        {stack.description && (
          <div className={s.desc}>
            <DescriptionText text={stack.description} mentions={stack.description_mentions} />
          </div>
        )}
        <div className={s.who}>
          <Avatar className={s.avatar} name={name} photo={stack.author.photo} />
          <span className={s.name}>{name}</span>
          {when && <span className={s.when}>· {when}</span>}
          {/* "Earns commission" (commission pack): the row's right end. The coin is a ring and "$", which the image draws. */}
          {stackCommission(stack) && (
            <span className={s.commission}>
              <span className={s.coin}>$</span>
              Earns commission
            </span>
          )}
        </div>
      </div>
      <div ref={picksRef} className={`${s.root} ${s.picks}`} style={vars} aria-hidden data-share-measure>
        {lines.map((l, i) => {
          const sec = sections[i];
          return (
            <div key={i}>
              {l.label && (
                <>
                  <SectionLabel piece={`label-${i}`} text={l.label} date={sec.date} />
                  <SectionLabel piece={`cont-${i}`} text={`${l.label} (continued)`} date={sec.date} />
                </>
              )}
              <ShareImagePick piece={`pick-${i}`} l={l} day={sec.day} />
            </div>
          );
        })}
      </div>
    </>
  );
}

function SectionLabel({ piece, text, date }: { piece: string; text: string; date: string }) {
  return (
    <div className={s.label} data-piece={piece}>
      <span>{text.toUpperCase()}</span>
      {date && <span className={s.labelDate}>{date.toUpperCase()}</span>}
    </div>
  );
}

/** A pick: its number (or a bulleted line's dot; nothing for paragraphs and bold lines), name, time, note with its
 *  links in place, and tags on their own row. `day`: it's under a day section, so its time shows without the day. */
function ShareImagePick({ piece, l, day }: { piece: string; l: FlatLine; day: boolean }) {
  const time = l.when ? (day ? timeText(l.when) || "All day" : l.dateMark?.time || "") : "";
  return (
    <div className={s.pick} data-piece={piece}>
      <span className={s.marker}>{l.format === "num" ? <span className={s.num}>{l.num}</span> : l.format === "bullet" ? <span className={s.dot} /> : null}</span>
      <div className={s.body}>
        {l.head && (
          <div className={l.format === "text" ? s.para : s.head} data-regular={l.regular || undefined}>
            <PickHead ln={l} />
          </div>
        )}
        {time && <div className={s.time}>{time}</div>}
        {(l.note || l.noteParts.length > 0) && (
          <div className={s.note}>
            <LinkedText parts={l.noteParts} text={l.note} bold={false} inert />
          </div>
        )}
        {!!l.tags?.length && (
          <div className={s.tags}>
            {sortTags(l.tags).map((tag) => (
              <span key={tag} className={s.tag}>
                {/* Stars as pictures, which the image draws; one grey for blank stars on white and on black. */}
                <TagLabel tag={tag} stars={11} image={{ blank: "#8c8698" }} />
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * For each line: `start`, the line that starts its section (-1 without sections); `date`, a dated section's dates for
 * the right of its label ("Dec 13", "Dec 13 – 14"; empty unless every pick in it has a date); `day`, whether that
 * section is one day (its picks then show only their times, the date being in the label).
 */
export function shareSections(lines: FlatLine[]) {
  const out: { start: number; date: string; day: boolean }[] = [];
  let start = -1;
  let info = { date: "", day: false };
  lines.forEach((l, i) => {
    if (l.label) {
      start = i;
      // A dated section: every pick in it has a date. Only then is its date on the label (and, on one day, the
      // picks show just their times); a section with some dates keeps each pick's day and time.
      const dates: (string | undefined)[] = [];
      for (let j = i; j < lines.length && (j === i || !lines[j].label); j++) dates.push(lines[j].when?.date);
      const dated = dates.every((d): d is string => !!d);
      info = dated ? { date: dateRange(dates as string[]), day: dates.every((d) => d === dates[0]) } : { date: "", day: false };
    } else if (start < 0) info = { date: "", day: false };
    out.push({ start, ...info });
  });
  return out;
}
