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
      </button>
      <Link href="/settings" className={m.more} data-bar="more" aria-label="Settings">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
          <circle cx="5" cy="12" r="2" />
          <circle cx="12" cy="12" r="2" />
          <circle cx="19" cy="12" r="2" />
        </svg>
      </Link>
      {sharing && (
        <BackOverlay name="profileShare" onClosed={() => setSharing(false)} returnTo={shareButton}>
          {(close) => <ProfileShareSheet profile={profile} stacks={[...publicStacks].sort((a, b) => (a.pin ?? 4) - (b.pin ?? 4))} counts={follow} onClose={() => close()} />}
        </BackOverlay>
      )}
    </>
  );
}
