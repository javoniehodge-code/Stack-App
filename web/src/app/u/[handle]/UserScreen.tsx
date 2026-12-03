"use client";

import { useEffect, useRef, useState } from "react";
import { useAuth, useBack, useResume } from "@/components/AppProviders";
import { ProfileShareSheet } from "@/components/ProfileShare";
import { FollowButton, GridCard } from "@/components/StackCards";
import shell from "@/components/AppShell.module.css";
import cards from "@/components/Cards.module.css";
import t from "@/components/ThemedStack.module.css";
import { useIsFollowing } from "@/lib/store";
import type { Profile, Stack } from "@/lib/types";
import { useStackActions } from "@/lib/useStackActions";
import { ProfileBar, ProfileFooter, ProfileHero } from "@/app/profile/ProfileHead";
import { ConnectTab, ProfileTabs } from "@/app/profile/ProfileTabs";
import { useSheetFocus } from "@/app/profile/StackActions";
import { useBackClose } from "@/lib/useBackClose";
import p from "@/app/profile/Profile.module.css";
import BlockSheet from "./BlockSheet";
import VisitorMenu from "./VisitorMenu";

const TABS = [
  { key: "stacks" as const, label: "Stacks" },
  { key: "connect" as const, label: "Connect" },
];

/**
 * Someone else's profile, signed in or out (P9; the owner's visitor view, Dec 3): Back and ⋯ (Share profile, Block)
 * in the bar; the name with a Follow pill beside it, the handle, the counts (only if they show them) and the bio; then
 * Stacks (their Public Stacks, pinned first) and Connect (their links) as two equal tabs. Nothing of the owner's:
 * no ▾ menus, hold sheet, Select, search, Reposts or Drafts.
 */
export default function UserScreen({
  profile,
  stacks,
  counts,
  following,
}: {
  profile: Profile;
  stacks: Stack[];
  counts: { followers: number; following: number };
  following: boolean;
}) {
  const back = useBack();
  const a = useStackActions();
  // The ⋯ button: where focus goes back to when Share profile or Block closes.
  const more = useRef<HTMLButtonElement>(null);
  const [tab, setTab] = useState<"stacks" | "connect">("stacks");
  const [sharing, setSharing] = useState(false);
  const [blocking, setBlocking] = useState(false);
  // Back from a Google sign-in started by Block: the block confirmation opens.
  useResume(`block:${profile.id}`, () => setBlocking(true));
  const { requireAuth } = useAuth();
  const isFollowing = useIsFollowing(profile.id, following);
  const followers = counts.followers - (following ? 1 : 0) + (isFollowing ? 1 : 0);

  return (
    <main className={`${shell.screen} ${p.page}`}>
      <ProfileBar
        right={
          <VisitorMenu
            buttonRef={more}
            onShare={() => setSharing(true)}
            onBlock={() => requireAuth(() => setBlocking(true), "Sign in to block accounts.", `block:${profile.id}`)}
          />
        }
      >
        <button onClick={back} className={t.pmEdit}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M14.5 5.5L8 12l6.5 6.5" />
          </svg>
          Back
        </button>
      </ProfileBar>
      <div className={p.scroll}>
        <ProfileHero
          profile={profile}
          stackCount={stacks.length}
          followers={followers}
          following={counts.following}
          nameAction={<FollowButton className={p.visitorFollow} following={isFollowing} onClick={() => a.toggleFollow(profile, isFollowing)} />}
        />
        <ProfileTabs tabs={TABS} selected={tab} onSelect={setTab} fill />
        {tab === "connect" ? (
          <ConnectTab profile={profile} />
        ) : stacks.length > 0 ? (
          <div className={cards.userGrid}>
            {stacks.map((st) => (
              <GridCard key={st.id} stack={st} pinned={!!st.pin} />
            ))}
          </div>
        ) : (
          <div className={cards.empty}>No stacks yet.</div>
        )}
        <ProfileFooter />
      </div>
      {sharing && (
        <Overlay name="visitorShare" onClosed={() => setSharing(false)} returnTo={more}>
          {(close) => <ProfileShareSheet profile={profile} stackCount={stacks.length} onClose={() => close()} />}
        </Overlay>
      )}
      {blocking && (
        <Overlay name="visitorBlock" onClosed={() => setBlocking(false)} returnTo={more}>
          {(close) => <BlockSheet profile={profile} onClose={() => close()} onBlocked={(goHome) => close(goHome)} />}
        </Overlay>
      )}
    </main>
  );
}

/**
 * Share profile or Block on someone else's profile (P9), with the shared overlay rules: a history entry of its own, so
 * Back closes it without leaving the profile, and every other way out steps back over that entry (useBackClose);
 * Escape closes it and Tab stays inside (useSheetFocus); focus then goes back to ⋯.
 */
function Overlay({
  name,
  onClosed,
  returnTo,
  children,
}: {
  name: string;
  onClosed: () => void;
  returnTo: React.RefObject<HTMLButtonElement | null>;
  children: (close: (then?: () => void) => void) => React.ReactNode;
}) {
  const close = useBackClose(name, onClosed);
  const box = useRef<HTMLDivElement>(null);
  const keys = useSheetFocus(box, () => close());
  useEffect(
    () => () => {
      const button = returnTo.current;
      requestAnimationFrame(() => {
        const now = document.activeElement;
        if (button?.isConnected && (!now || now === document.body || !now.isConnected)) button.focus();
      });
    },
    [returnTo],
  );
  return (
    <div ref={box} tabIndex={-1} onKeyDown={keys} style={{ outline: "none" }}>
      {children(close)}
    </div>
  );
}
