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
export function CardIntro({ stack, block, heading, authorHref }: { stack: Stack; block?: boolean; heading?: boolean; authorHref?: string }) {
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
      {authorHref ? (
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

/** Every pick with all its tags. `arrows`: each pick with a link gets the round ↗ (the link page; never on images). */
export function CardPicks({ lines, arrows }: { lines: FlatLine[]; arrows?: boolean }) {
  return (
    <>
      {lines.map((l, i) => {
        const endOfSection = i === lines.length - 1 || !!lines[i + 1].label;
        const href = arrows && l.link ? (/^(https?:|mailto:)/i.test(l.link) ? l.link : `https://${l.link}`) : null;
        return (
          <div key={i} data-sb data-titled={l.label ? "" : undefined}>
            {l.label && (
              <div className={sc.mSec} data-nocut data-first={i === 0 || undefined}>
                <span className={sc.mSecBar} />
                <span className={sc.mSecLabel}>{l.label}</span>
              </div>
            )}
            <div className={sc.mLine} data-last={endOfSection || undefined} data-linked={href ? "" : undefined}>
              {href && (
                <a href={href} target="_blank" rel="nofollow noopener noreferrer ugc" className={sc.mArrow} aria-label={`Open ${l.linkLabel || linkDomain(href)}`} title={l.linkLabel || linkDomain(href)}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <path d="M7 17L17 7" />
                    <path d="M8 7h9v9" />
                  </svg>
                </a>
              )}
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
