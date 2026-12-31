"use client";

import { useRouter } from "@/lib/router";
import { useRef, useState } from "react";
import { useAuth, useBack, useCanGoBack, useResume } from "@/components/AppProviders";
import BackOverlay from "@/components/BackOverlay";
import { ProfileShareSheet } from "@/components/ProfileShare";
import { GridCard } from "@/components/StackCards";
import shell from "@/components/AppShell.module.css";
import cards from "@/components/Cards.module.css";
import t from "@/components/ThemedStack.module.css";
import { useIsFollowing } from "@/lib/store";
import type { Profile, Stack } from "@/lib/types";
import { useStackActions } from "@/lib/useStackActions";
import { profilePath } from "@/lib/links";
import { openInReader, useLastReadInView } from "@/lib/reader";
import { ProfileBar, ProfileHero } from "@/app/profile/ProfileHead";
import { ConnectTab } from "@/app/profile/ProfileTabs";
import { PlainConnect, PlainTabs } from "@/app/profile/PlainProfile";
import m from "@/app/profile/ProfileMenu.module.css";
import { FeedbackButton } from "@/components/Feedback";
import { ShareIcon } from "@/components/icons";
import p from "@/app/profile/Profile.module.css";
import { BucketGrid } from "@/components/BucketTiles";
import type { BucketTile } from "@/lib/buckets";
import { JoinBar, LinkTop } from "@/components/LinkChrome";
import lc from "@/components/LinkChrome.module.css";
import BlockSheet from "./BlockSheet";
import VisitorMenu from "./VisitorMenu";
import { useReport } from "@/components/ReportSheet";
import ReadFailed from "@/components/ReadFailed";

type Tab = "stacks" | "buckets" | "reposts" | "connect";

/**
 * Someone else's profile, signed in or out (P9; the owner's visitor view, Dec 3): Back and ⋯ (Share profile, Block)
 * in the bar; the name with a Follow pill beside it, the handle, the counts (only if they show them) and the bio; then
 * Stacks (their Public Stacks, pinned first) and Connect (their links) as equal tabs, with Buckets between them when
 * they have Public buckets (Phase 4, Q-1; never Invite Only or Private ones, and no New bucket). Nothing of the
 * owner's: no ▾ menus, hold sheet, Select, search or Drafts. The plain look adds a Reposts pill (pack 22; Javonie, Dec 15):
 * their reposts of published Stacks, which are public.
 *
 * `link`: the link page (sharing pack § 4, picture 04), for someone signed out ("out") or the share screen's Link tab
 * ("preview"): the logo and Sign in instead of Back and ⋯, the same hero, Follow and Connect, their Stacks only (no
 * Reposts; buckets are never on a profile), and the floating Join free bar; no tab bar. In the preview nothing does
 * anything.
 */
export default function UserScreen({
  profile,
  stacks,
  counts,
  following,
  buckets = [],
  reposts = [],
  stacksFailed = false,
  repostsFailed = false,
  link,
}: {
  profile: Profile;
  stacks: Stack[];
  counts: { followers: number; following: number };
  following: boolean;
  /** Their Public buckets, as tiles. */
  buckets?: BucketTile[];
  /** Their reposts (plain look only). */
  reposts?: Stack[];
  /** Their Stacks or reposts couldn't be read: "Couldn't load" with Try again, never the empty message. */
  stacksFailed?: boolean;
  repostsFailed?: boolean;
  link?: "out" | "preview";
}) {
  const back = useBack();
  const canGoBack = useCanGoBack();
  const router = useRouter();
  const a = useStackActions();
  // Back from scrolling through their Stacks: the last one read is in view (Task 9b).
  useLastReadInView();
  // The ⋯ button: where focus goes back to when Share profile or Block closes.
  const more = useRef<HTMLButtonElement>(null);
  // Plain look (pack 22): Share as its own round button beside ⋯; focus returns to it.
  const shareButton = useRef<HTMLButtonElement>(null);
  const [shareFrom, setShareFrom] = useState<"menu" | "button">("menu");
  const [tab, setTab] = useState<Tab>("stacks");
  const tabs: { key: Tab; label: string }[] = [{ key: "stacks", label: "Stacks" }, ...(buckets.length ? [{ key: "buckets" as const, label: "Lists" }] : []), { key: "connect", label: "Connect" }];
  const [sharing, setSharing] = useState(false);
  const [blocking, setBlocking] = useState(false);
  // Back from a Google sign-in started by Block: the block confirmation opens.
  useResume(`block:${profile.id}`, () => setBlocking(true));
  // Back from a Google sign-in started by Follow: ActionResumers (in the layout) finishes it.
  const { requireAuth } = useAuth();
  const report = useReport();
  const isFollowing = useIsFollowing(profile.id, following);
  const followers = counts.followers - (following ? 1 : 0) + (isFollowing ? 1 : 0);

  return (
    <main className={`${shell.screen} ${p.page} ${p.visitorPage}`} data-link-page={link} data-wide>
      {link ? (
        // Signed out: Share left of Sign in, as on the Stack link page (Javonie, Dec 21); it opens the same share sheet.
        // In the share sheet's Link preview it is drawn only: it can't open a sheet inside the sheet.
        // Back left of the logo, as on the Stack link page, only when they came here from another page of the site
        // (Javonie, Dec 22): landing straight from a link, just the logo. Never in the share sheet's preview.
        <LinkTop
          preview={link === "preview"}
          start={
            link !== "preview" && canGoBack ? (
              <button type="button" className={lc.round} onClick={() => back()} aria-label="Back">
                <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M14.5 5.5L8 12l6.5 6.5" />
                </svg>
              </button>
            ) : undefined
          }
          before={
            link === "preview" ? (
              <span className={lc.round} aria-hidden data-preview-share>
                <ShareIcon size={17} />
              </span>
            ) : (
              <button
                ref={shareButton}
                type="button"
                className={lc.round}
                aria-label="Share profile"
                aria-haspopup="dialog"
                onClick={() => {
                  setShareFrom("button");
                  setSharing(true);
                }}
              >
                <ShareIcon size={17} />
              </button>
            )
          }
        />
      ) : (
        <ProfileBar
          right={
            <>
              {/* Give feedback (feedback pack, Dec 29): centred in the top row on a phone (profile tabs pack, Dec 31); Share
                  and ⋯ stay where they are. */}
              <FeedbackButton className={m.plFeedback} centred="phone" />
              <button
                ref={shareButton}
                type="button"
                className={m.plShare}
                data-bar="share"
                aria-label="Share profile"
                aria-haspopup="dialog"
                onClick={() => {
                  setShareFrom("button");
                  setSharing(true);
                }}
              >
                <ShareIcon size={18} color="currentColor" />
              </button>
              <VisitorMenu
                buttonRef={more}
                onShare={() => {
                  setShareFrom("menu");
                  setSharing(true);
                }}
                onReport={() => report.open({ type: "profile", id: profile.id, name: `@${profile.handle}` })}
                onBlock={() => requireAuth(() => setBlocking(true), "Sign in to block accounts.", `block:${profile.id}`)}
              />
            </>
          }
        >
          <button onClick={back} className={`${t.pmEdit} ${p.plBack}`} aria-label="Back">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M14.5 5.5L8 12l6.5 6.5" />
            </svg>
            Back
          </button>
        </ProfileBar>
      )}
      <div className={p.scroll}>
        <ProfileHero profile={profile} stackCount={stacks.length} followers={followers} following={counts.following} />
        {/* Plain look (pack 22): a pink Follow (soft "Following" once followed) and Connect ▾ under the counts, then the
            pills; Connect is a sheet there, not a tab. */}
        <div className={p.plOnly}>
          <div className={p.plActions}>
            <button type="button" className={p.plFollow} data-following={isFollowing || undefined} aria-pressed={isFollowing} onClick={() => a.toggleFollow(profile, isFollowing)}>
              {isFollowing ? "Following" : "Follow"}
            </button>
            <PlainConnect profile={profile} />
          </div>
          {!link && <PlainTabs tabs={[...tabs.filter((x) => x.key !== "connect"), { key: "reposts" as const, label: "Reposts" }]} selected={tab === "connect" ? "stacks" : tab} onSelect={setTab} />}
        </div>
        {tab === "connect" ? (
          <ConnectTab profile={profile} />
        ) : tab === "buckets" && buckets.length ? (
          <BucketGrid tiles={buckets} handle={profile.handle} />
        ) : tab === "reposts" ? (
          reposts.length > 0 ? (
            <div className={cards.userGrid}>
              {reposts.map((st) => (
                <GridCard
                  key={st.id}
                  stack={st}
                  repost
                  onOpen={() =>
                    openInReader(router, st, {
                      ids: reposts.map((x) => x.id),
                      next: `Next in @${profile.handle}'s Reposts`,
                      end: `That's all of @${profile.handle}'s Reposts`,
                      profile: profilePath(profile.handle),
                    })
                  }
                />
              ))}
            </div>
          ) : repostsFailed ? (
            <ReadFailed what="reposts" />
          ) : (
            <div className={cards.empty}>No reposts yet.</div>
          )
        ) : stacks.length > 0 ? (
          <div className={cards.userGrid}>
            {stacks.map((st) => (
              <GridCard
                key={st.id}
                stack={st}
                pinned={!!st.pin}
                // Opened with their Stacks as its sequence: scrolling on reads the next one (Task 9b).
                onOpen={() =>
                  link !== "preview" &&
                  openInReader(router, st, {
                    ids: stacks.map((x) => x.id),
                    next: `Next from @${profile.handle}`,
                    end: `That's everything from @${profile.handle}`,
                    profile: profilePath(profile.handle),
                  })
                }
              />
            ))}
          </div>
        ) : stacksFailed ? (
          <ReadFailed what="stacks" />
        ) : (
          <div className={cards.empty}>No stacks yet.</div>
        )}
        {link && <div className={lc.room} />}
      </div>
      {link && <JoinBar what="Stacks" preview={link === "preview"} />}
      {sharing && (
        <BackOverlay name="visitorShare" onClosed={() => setSharing(false)} returnTo={shareFrom === "button" ? shareButton : more}>
          {(close) => (
            <ProfileShareSheet profile={profile} stacks={stacks} counts={{ followers, following: counts.following }} onClose={() => close()} />
          )}
        </BackOverlay>
      )}
      {report.sheet}
      {blocking && (
        <BackOverlay name="visitorBlock" onClosed={() => setBlocking(false)} returnTo={more}>
          {(close) => <BlockSheet profile={profile} onClose={() => close()} onBlocked={(goHome) => close(goHome)} />}
        </BackOverlay>
      )}
    </main>
  );
}
