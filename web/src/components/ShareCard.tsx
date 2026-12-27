import Link from "next/link";
import { stackDates, tagInfo, type FlatLine } from "@/lib/format";
import { dateRange } from "@/lib/dates";
import { DateGutter, DateRange, TimeLine } from "./PickDates";
import type { Stack } from "@/lib/types";
import { sortTags } from "./ThemedStack";
import { DescriptionText, LinkedText, PickHead } from "./StackView";
import sc from "./ShareCard.module.css";
import Avatar from "@/components/Avatar";

/*
 * The share card's content (Dec 6 sharing handoff): the share images measure it off screen (Share.tsx), and the
 * signed-out link page shows it in its card. Blocks are marked for the images' cuts: data-sb on the intro and each
 * pick, data-titled on a pick that starts a section, data-nocut on section titles, data-pill on tags.
 */

/**
 * The author (no Follow), the title and the description. `heading`: the title as the page's h1. `authorHref`: the
 * author is a link there (the link page: their profile, owner Dec 7; never on the images).
 */
export function CardIntro({ stack, block, heading, authorHref, noAuthor, dates, days }: { stack: Stack; block?: boolean; heading?: boolean; authorHref?: string; noAuthor?: boolean; dates?: string; days?: number }) {
  const Title = heading ? "h1" : "div";
  const who = (
    <>
      <Avatar className={sc.mAvatar} name={stack.author.name} photo={stack.author.photo} />
      <span className={sc.mName}>{stack.author.name}</span>
      <span className={sc.mHandle}>@{stack.author.handle}</span>
    </>
  );
  return (
    <div data-sb={block ? "" : undefined} className={sc.mIntro}>
      {/* (Not on the link page since Dec 12: the creator is in its band.) */}
      {noAuthor ? null : authorHref ? (
        <Link href={authorHref} className={`${sc.mAuthor} ${sc.mAuthorLink}`}>
          {who}
        </Link>
      ) : (
        <div className={sc.mAuthor}>{who}</div>
      )}
      <Title className={sc.mTitle}>{stack.title}</Title>
      {stack.description &&
        (heading ? (
          <p className={sc.mDesc}>
            <DescriptionText text={stack.description} mentions={stack.description_mentions} />
          </p>
        ) : (
          <div className={sc.mDesc}>
            <DescriptionText text={stack.description} mentions={stack.description_mentions} />
          </div>
        ))}
      <DateRange text={dates ?? ""} days={days} />
    </div>
  );
}


/** Every pick with all its tags, its links in the text as everywhere (owner, Dec 13: pink, underlined, ↗; no chips). On
 *  the share images they're drawn, not tappable. */
export function CardPicks({ lines }: { lines: FlatLine[] }) {
  // Dates (10g): a Stack with none looks exactly as before.
  const dated = !!stackDates(lines);
  return (
    <>
      {lines.map((l, i) => {
        const endOfSection = i === lines.length - 1 || !!lines[i + 1].label;
        return (
          <div key={i} data-sb data-titled={l.label ? "" : undefined}>
            {l.label && (
              <div className={sc.mSec} data-nocut data-first={i === 0 || undefined}>
                <span className={sc.mSecBar} />
                <span className={sc.mSecLabel}>{l.label}</span>
                {/* The section's first date on the right ("Dec 19", pack 06). */}
                {sectionDate(lines, i) && <span className={sc.mSecDate}>{sectionDate(lines, i)}</span>}
              </div>
            )}
            <div className={sc.mLine} data-last={endOfSection || undefined}>
              {dated ? (
                <DateGutter ln={l} numClass={sc.mNum} bulletClass={sc.mBullet} />
              ) : (
                <>
                  {l.format === "num" && <span className={sc.mNum}>{l.num}</span>}
                  {l.format === "bullet" && (
                    <span className={sc.mBullet}>
                      <span />
                    </span>
                  )}
                </>
              )}
              <div className={sc.mBody}>
                {l.head && (
                  <div className={l.format === "text" ? sc.mPara : l.format === "bold" ? sc.mBold : sc.mHead} data-regular={l.regular || undefined}>
                    <PickHead ln={l} />
                  </div>
                )}
                <TimeLine ln={l} />
                {(l.note || l.noteParts.length > 0) && (
                  <div className={sc.mSub}>
                    <LinkedText parts={l.noteParts} text={l.note} bold={false} />
                  </div>
                )}
                {!!l.tags?.length && (
                  <div className={sc.mTags}>
                    {sortTags(l.tags).map((tag) => (
                      <span key={tag} data-pill className={sc.mTag} data-group={tagInfo(tag).group || "own"}>
                        {tagInfo(tag).emoji ? `${tagInfo(tag).emoji} ` : ""}
                        {tagInfo(tag).name}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })}
    </>
  );
}

/** The first date in the section that starts at line `i`, as "Dec 19" (empty without one). */
function sectionDate(lines: FlatLine[], i: number) {
  const dates: string[] = [];
  for (let j = i; j < lines.length && (j === i || !lines[j].label); j++) if (lines[j].when?.date) dates.push(lines[j].when!.date);
  return dates.length ? dateRange([dates.sort()[0]]) : "";
}
