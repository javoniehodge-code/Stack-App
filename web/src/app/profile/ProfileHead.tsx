"use client";

import Link from "next/link";
import { fmtCount } from "@/lib/format";
import { profileLinkList, socialLinks, toUrl } from "@/lib/socials";
import type { Profile } from "@/lib/types";
import p from "./Profile.module.css";
import Avatar from "@/components/Avatar";

/** The fixed bar above a profile: a wordmark or Back on the left, the share button on the right. */
export function ProfileBar({ children, right }: { children: React.ReactNode; right: React.ReactNode }) {
  return (
    <header className={p.bar}>
      <div className={p.barRow}>
        {children}
        {right}
      </div>
    </header>
  );
}

/** Avatar beside the name, handle and counts; the bio; then the two action buttons. */
export function ProfileHero({ profile, stackCount, followers, following, children }: { profile: Profile; stackCount: number; followers: number; following: number; children?: React.ReactNode }) {
  return (
    <div className={p.hero}>
      <div className={p.heroTop}>
        <Avatar className={p.heroAvatar} name={profile.name} photo={profile.photo} alt={profile.name} full />
        <div className={p.heroNames}>
          <h1 className={p.heroName}>{profile.name}</h1>
          <div className={p.heroHandle}>@{profile.handle}</div>
          {/* Stack, follower and following counts: hidden from everyone, the owner included, unless they turned on
              "Show stack and follower counts" in Edit profile (P1c). */}
          {profile.show_follow_counts && (
            <div className={p.heroStats}>
              <span>
                <strong>{fmtCount(stackCount)}</strong> {stackCount === 1 ? "Stack" : "Stacks"}
              </span>
              <Link href={`/u/${profile.handle}/followers`} className={p.statLink}>
                <strong>{fmtCount(followers)}</strong> {followers === 1 ? "Follower" : "Followers"}
              </Link>
              <Link href={`/u/${profile.handle}/following`} className={p.statLink}>
                <strong>{fmtCount(following)}</strong> Following
              </Link>
            </div>
          )}
        </div>
      </div>
      {profile.bio && <div className={p.heroBio}>{profile.bio}</div>}
      <ProfileDetails profile={profile} />
      {children && <div className={p.actions}>{children}</div>}
    </div>
  );
}

/**
 * 💼 Profession and 📍 Location on one line under the bio (profile details pack § 2); where the bio would be when
 * there's none, nothing when neither is filled in. Each stays whole: if both don't fit they wrap onto two lines.
 * Not tappable yet. Later, tapping one will search people by profession or place.
 */
export function ProfileDetails({ profile }: { profile: Pick<Profile, "profession" | "location_name"> }) {
  const profession = profile.profession?.trim();
  const location = profile.location_name?.trim();
  if (!profession && !location) return null;
  return (
    <div className={p.heroDetails}>
      {profession && (
        <span className={p.heroDetail}>
          <span className={p.heroDetailEmoji} aria-hidden>
            💼
          </span>
          <span className={p.srOnly}>Profession: </span>
          {profession}
        </span>
      )}
      {location && (
        <span className={p.heroDetail}>
          <span className={p.heroDetailEmoji} aria-hidden>
            📍
          </span>
          <span className={p.srOnly}>Location: </span>
          {location}
        </span>
      )}
    </div>
  );
}

/** A profile's links, in Edit links order: socials, email, then custom links under their headings, in the order added (Connect ▾ and the Connect tab). */
export function profileLinks(profile: Profile) {
  const items: { key: string; label: string; sub: string; href: string }[] = [];
  for (const l of socialLinks(profile.socials)) {
    const raw = (profile.socials?.[l.key] ?? "").trim();
    const sub = l.key === "email" ? raw.replace(/^mailto:/i, "") : /^https?:\/\//i.test(raw) ? raw.replace(/^https?:\/\/(www\.)?/i, "") : "@" + raw.replace(/^@/, "");
    items.push({ key: l.key, label: l.label, sub, href: l.href });
  }
  for (const l of profileLinkList(profile)) items.push({ key: l.type, label: l.heading, sub: l.url.replace(/^(https?:\/\/(www\.)?|mailto:)/i, ""), href: toUrl(l.url) });
  return items;
}
