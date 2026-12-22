"use client";

import { useRouter } from "@/lib/router";
import { useAuth } from "@/components/AppProviders";
import TundraLogo from "./TundraLogo";
import s from "./LinkChrome.module.css";

/**
 * The frame of a profile's or a bucket's link page (sharing pack § 4, 5; pictures 04, 08): what someone who isn't signed
 * in sees, and what the share screen's Link tab shows (?preview=link). The logo with Sign in at the top, and a floating
 * "Make your own … on Stack · Join free" bar at the bottom; no app tab bar. In the preview both are shown but do
 * nothing. Signing in from here shows the same address as the app's own page. `before`: a button left of Sign in (the
 * Stack link page's Share, Javonie Dec 17). `start`: a button left of the logo (the Stack link page's Back, Javonie
 * Dec 17). The logo goes to the feed (Javonie, Dec 21), except in the preview. `logo={false}`: no logo (profiles, Javonie
 * Dec 22: every profile has Back there instead; share images keep it).
 */
export function LinkTop({ preview, before, start, logo = true }: { preview: boolean; before?: React.ReactNode; start?: React.ReactNode; logo?: boolean }) {
  const router = useRouter();
  const { requireAuth } = useAuth();
  return (
    <header className={s.top}>
      <div className={s.topLeft}>
        {start}
        {logo && <TundraLogo size={21} home={!preview} />}
      </div>
      <div className={s.topRight}>
        {before}
        <button
          type="button"
          className={s.signIn}
        tabIndex={preview ? -1 : undefined}
        aria-disabled={preview || undefined}
          onClick={() => !preview && requireAuth(() => router.refresh(), "Sign in or create a free account.")}
        >
          Sign in
        </button>
      </div>
    </header>
  );
}

export function JoinBar({ what, preview }: { what: string; preview: boolean }) {
  const router = useRouter();
  const { requireAuth } = useAuth();
  return (
    <div className={s.joinWrap}>
      <div className={s.join} data-join-bar>
        <span className={s.joinText}>
          <strong>Make your own {what}</strong> on Tundra
        </span>
        <button
          type="button"
          className={s.joinButton}
          tabIndex={preview ? -1 : undefined}
          aria-disabled={preview || undefined}
          onClick={() => !preview && requireAuth(() => router.refresh(), `Create a free account to make your own ${what}.`)}
        >
          Join free
        </button>
      </div>
    </div>
  );
}
