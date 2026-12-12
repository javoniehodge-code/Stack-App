import Link from "next/link";
import { linkDomain, richParts, tagInfo, type FlatLine } from "@/lib/format";
import type { Stack } from "@/lib/types";
import { sortTags } from "./ThemedStack";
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
export function CardIntro({ stack, block, heading, authorHref, noAuthor }: { stack: Stack; block?: boolean; heading?: boolean; authorHref?: string; noAuthor?: boolean }) {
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
      {stack.description && (heading ? <p className={sc.mDesc}>{stack.description}</p> : <div className={sc.mDesc}>{stack.description}</div>)}
    </div>
  );
}

const fullHref = (u: string) => (/^(https?:|mailto:)/i.test(u) ? u : `https://${u}`);

/** Every pick with all its tags. `links`: each pick's links as chips under its note, as on the feed and the Stack page
 *  (the link page, owner Dec 10: no more round ↗; never on images). */
export function CardPicks({ lines, links }: { lines: FlatLine[]; links?: boolean }) {
  return (
    <>
      {lines.map((l, i) => {
        const endOfSection = i === lines.length - 1 || !!lines[i + 1].label;
        const chips = links ? [...(l.link ? [{ href: l.link, label: l.linkLabel }] : []), ...l.links] : [];
        return (
          <div key={i} data-sb data-titled={l.label ? "" : undefined}>
            {l.label && (
              <div className={sc.mSec} data-nocut data-first={i === 0 || undefined}>
                <span className={sc.mSecBar} />
                <span className={sc.mSecLabel}>{l.label}</span>
              </div>
            )}
            <div className={sc.mLine} data-last={endOfSection || undefined}>
              {l.format === "num" && <span className={sc.mNum}>{l.num}</span>}
              {l.format === "bullet" && (
                <span className={sc.mBullet}>
                  <span />
                </span>
              )}
              <div className={sc.mBody}>
                {l.head && (
                  <div className={l.format === "text" ? sc.mPara : l.format === "bold" ? sc.mBold : sc.mHead}>
                    {l.plain ? l.head : richParts(l.head).map((p, k) => (p.bold ? <b key={k}>{p.text}</b> : <span key={k}>{p.text}</span>))}
                  </div>
                )}
                {l.note && <div className={sc.mSub}>{l.note}</div>}
                {chips.length > 0 && (
                  <div className={sc.mLinks}>
                    {chips.map((u) => (
                      <a key={u.href} href={fullHref(u.href)} target="_blank" rel="nofollow noopener noreferrer ugc" className={sc.mLink} title={u.href}>
                        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden style={{ flexShrink: 0 }}>
                          <path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1.2 1.2" />
                          <path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1.2-1.2" />
                        </svg>
                        <span>{u.label || linkDomain(u.href)}</span>
                      </a>
                    ))}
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
