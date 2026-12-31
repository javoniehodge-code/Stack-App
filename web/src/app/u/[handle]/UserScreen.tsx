"use client";

import { pushAddress } from "@/lib/pushAddress";
import { useSearchParams } from "next/navigation";
import { useRouter } from "@/lib/router";
import { useRef, useState } from "react";
import { useAuth, useBack, useCanGoBack, useResume } from "@/components/AppProviders";
import BackOverlay from "@/components/BackOverlay";
import { ProfileShareSheet } from "@/components/ProfileShare";
import { GridCard } from "@/components/StackCards";
import shell from "@/components/AppShell.module.css";
import t from "@/components/ThemedStack.module.css";
import { useIsFollowing } from "@/lib/store";
import type { Profile, Stack } from "@/lib/types";
import { useStackActions } from "@/lib/useStackActions";
import { profilePath } from "@/lib/links";
import { openInReader, rowOf, useLastReadInView } from "@/lib/reader";
import { ProfileBar, ProfileHero } from "@/app/profile/ProfileHead";
import { PlainConnect } from "@/app/profile/PlainProfile";
import { ListTiles } from "@/app/profile/BucketsTab";
import { EmptyTab, TabBar, type TabDef, useTabSwipe } from "@/app/profile/ProfileTabBar";
import m from "@/app/profile/ProfileMenu.module.css";
import { FeedbackButton } from "@/components/Feedback";
import { ShareIcon } from "@/components/icons";
import p from "@/app/profile/Profile.module.css";
import type { BucketTile } from "@/lib/buckets";
import { JoinBar, LinkTop } from "@/components/LinkChrome";
import lc from "@/components/LinkChrome.module.css";
import BlockSheet from "./BlockSheet";
import VisitorMenu from "./VisitorMenu";
import { useReport } from "@/components/ReportSheet";
import ReadFailed from "@/components/ReadFailed";

type Tab = "stacks" | "lists" | "reposts";
const TABS: TabDef<Tab>[] = [
  { key: "stacks", label: "Stacks", icon: "stacks" },
  { key: "lists", label: "Lists", icon: "lists" },
  { key: "reposts", label: "Reposts", icon: "reposts" },
];
const TAB_KEYS = TABS.map((x) => x.key);

/**
 * Someone else's profile, signed in or out (P9; the owner's visitor view, Dec 3): Back, Feedback, Share and ⋯ (Share
 * profile, Report, Block) in the bar; the name, handle, counts (only if they show them) and bio; Follow and Connect;
 * then three tabs (profile tabs pack, Dec 31): Stacks (their Public Stacks, pinned first), Lists (their public lists,
 * with their progress) and Reposts. Each tab is an address (?tab=), and on a phone a swipe changes tabs. Nothing of the
 * owner's: no second row, hold sheet, Select, search or Drafts.
 *
 * `link`: the link page (sharing pack § 4, picture 04), for someone signed out ("out") or the share screen's Link tab
 * ("preview"): the logo and Sign in instead of Back and ⋯, the same hero, Follow, Connect and tabs (Javonie, Dec 31),
 * and the floating Join free bar. In the preview nothing does anything.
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
  // The tab is its own address (?tab=lists, ?tab=reposts), so links and Back work. In the share sheet's preview it's
  // kept here instead (the preview can't change the address under the sheet).
  const params = useSearchParams();
  const raw = params.get("tab");
  const fromAddress: Tab = raw === "lists" || raw === "buckets" ? "lists" : raw === "reposts" ? "reposts" : "stacks";
  const [previewTab, setPreviewTab] = useState<Tab>("stacks");
  const tab = link === "preview" ? previewTab : fromAddress;
  const pickTab = (k: Tab) => {
    if (k === tab) return;
    if (link === "preview") return setPreviewTab(k);
    const url = new URL(window.location.href);
    if (k === "stacks") url.searchParams.delete("tab");
    else url.searchParams.set("tab", k);
    pushAddress(url.pathname + url.search + url.hash);
  };
  const swipe = useTabSwipe(TAB_KEYS, tab, pickTab);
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
      {/* On a desktop: the profile in a box on the left, the tabs in a box on the right (profile tabs pack). On a phone
          both boxes step aside and it's one column. */}
      <div className={p.profileBox}>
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
                <span className={m.boxLabel}>Share</span>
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
        <ProfileHero profile={profile} stackCount={stacks.length} followers={followers} following={counts.following} />
        {/* Follow (solid; soft "Following" once followed) and Connect ▾ under the counts, then the tabs; Connect is a
            sheet, not a tab. */}
        <div className={p.plOnly}>
          <div className={p.plActions}>
            <button type="button" className={p.plFollow} data-following={isFollowing || undefined} aria-pressed={isFollowing} onClick={() => a.toggleFollow(profile, isFollowing)}>
              {isFollowing ? "Following" : "Follow"}
            </button>
            <PlainConnect profile={profile} />
          </div>
        </div>
      </div>
      <div className={`${p.scroll} ${p.tabsScroll} ${p.tabsBox}`}>
        <TabBar tabs={TABS} selected={tab} onSelect={pickTab} />
        <div className={p.tabPanel} id="profile-tab-panel" role="tabpanel" aria-labelledby={`profile-tab-${tab}`} {...swipe}>
          {tab === "lists" ? (
            buckets.length ? (
              <ListTiles tiles={buckets} handle={profile.handle} browse={{ ownerId: profile.id, heading: `More from ${profile.name}`, keep: (x) => x.visibility === "public", origin: profilePath(profile.handle) }} />
            ) : (
              <EmptyTab icon="lists" text="No Lists Yet" />
            )
          ) : tab === "reposts" ? (
            reposts.length > 0 ? (
              <div className={p.tileGrid}>
                {reposts.map((st) => (
                  <GridCard
                    key={st.id}
                    stack={st}
                    repost
                    onOpen={() =>
                      link !== "preview" &&
                      openInReader(router, st, {
                        rows: reposts.map(rowOf),
                        heading: `${profile.name}’s Reposts`,
                        creator: true,
                        origin: profilePath(profile.handle),
                      })
                    }
                  />
                ))}
              </div>
            ) : repostsFailed ? (
              <ReadFailed what="reposts" />
            ) : (
              <EmptyTab icon="reposts" text="No Reposts Yet" />
            )
          ) : stacks.length > 0 ? (
            <div className={p.tileGrid}>
              {stacks.map((st) => (
                <GridCard
                  key={st.id}
                  stack={st}
                  pinned={!!st.pin}
                  // Opened with their Stacks as its sequence: scrolling on reads the next one (Task 9b).
                  onOpen={() =>
                    link !== "preview" &&
                    openInReader(router, st, {
                      rows: stacks.map(rowOf),
                      heading: `More from ${profile.name}`,
                      creator: false,
                      origin: profilePath(profile.handle),
                    })
                  }
                />
              ))}
            </div>
          ) : stacksFailed ? (
            <ReadFailed what="stacks" />
          ) : (
            <EmptyTab icon="stacks" text="No Stacks Yet" />
          )}
        </div>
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
