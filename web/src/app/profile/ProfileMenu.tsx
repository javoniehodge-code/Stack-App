"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import BackOverlay from "@/components/BackOverlay";
import { ProfileShareSheet } from "@/components/ProfileShare";
import { FeedbackButton } from "@/components/Feedback";
import { ShareIcon } from "@/components/icons";
import type { Profile, Stack } from "@/lib/types";
import m from "./ProfileMenu.module.css";

/**
 * The two round buttons at the top of your own profile: Share profile, and ⋯, which opens Settings (settings pack,
 * Javonie Dec 28: Settings holds everything the ⋯ menu had; Share profile is this Share button).
 */
export default function ProfileMenu({ profile, publicStacks, follow }: { profile: Profile; publicStacks: Stack[]; follow: { followers: number; following: number } }) {
  const [sharing, setSharing] = useState(false);
  const shareButton = useRef<HTMLButtonElement>(null);
  return (
    <>
      {/* Give feedback (feedback pack, Dec 29): centred in the top row on a phone (profile tabs pack, Dec 31); Share and
          ⋯ stay where they are. */}
      <FeedbackButton className={m.plFeedback} centred="phone" />
      {/* Plain look (pack 03): Share profile as its own round button beside ⋯. */}
      <button ref={shareButton} type="button" className={m.plShare} data-bar="share" aria-label="Share profile" aria-haspopup="dialog" onClick={() => setSharing(true)}>
        <ShareIcon size={18} color="currentColor" />
        <span className={m.boxLabel}>Share</span>
      </button>
      {/* ⋯ on a phone; a gear and "Settings" in the desktop profile box (profile tabs pack). */}
      <Link href="/settings" className={m.more} data-bar="more" aria-label="Settings">
        <svg className={m.dots} width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
          <circle cx="5" cy="12" r="2" />
          <circle cx="12" cy="12" r="2" />
          <circle cx="19" cy="12" r="2" />
        </svg>
        <svg className={m.gear} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
        </svg>
        <span className={m.boxLabel}>Settings</span>
      </Link>
      {sharing && (
        <BackOverlay name="profileShare" onClosed={() => setSharing(false)} returnTo={shareButton}>
          {(close) => <ProfileShareSheet profile={profile} stacks={[...publicStacks].sort((a, b) => (a.pin ?? 4) - (b.pin ?? 4))} counts={follow} onClose={() => close()} />}
        </BackOverlay>
      )}
    </>
  );
}
