"use client";

import type { Profile } from "@/lib/types";
import { SocialIcon } from "@/components/SocialLinks";
import { LINK_TYPES, SOCIAL_FIELDS } from "@/lib/socials";
import { profileLinks } from "./ProfileHead";
import t from "./ProfileTabs.module.css";

/** A link's 36 px icon tile (03; the Edit links handoff's colours): platform glyphs for socials, emoji for the rest. */
export function LinkTile({ k }: { k: string }) {
  const social = SOCIAL_FIELDS.find((f) => f.key === k);
  const custom = LINK_TYPES.find((t) => t.key === k);
  return (
    <span className={t.icon} style={{ background: social?.bg ?? custom?.bg ?? LINK_TYPES[2].bg }} aria-hidden>
      {social && k !== "email" ? <SocialIcon name={social.key} size={17} /> : k === "email" ? "✉️" : (custom?.icon ?? "🌐")}
    </span>
  );
}

/** Your profile's Connect tab (P3; 02 §1.10, screenshot 23): your links in a card, then Edit links. No Message button. */
export function ConnectTab({ profile, onEditLinks }: { profile: Profile; onEditLinks?: () => void }) {
  const links = profileLinks(profile);
  return (
    <div className={t.panel}>
      {links.length ? (
        <div className={t.card}>
          {links.map((l) => {
            const web = l.key !== "email";
            return (
              <a key={l.key} className={t.link} href={l.href} target={web ? "_blank" : undefined} rel={web ? "noopener noreferrer nofollow" : undefined}>
                <LinkTile k={l.key} />
                <span className={t.names}>
                  <span className={t.name}>{l.label}</span>
                  <span className={t.handle}>{l.sub}</span>
                </span>
                <span className={t.out} aria-hidden>
                  ↗
                </span>
              </a>
            );
          })}
        </div>
      ) : (
        <div className={t.none}>No links yet</div>
      )}
      {onEditLinks && (
        <button type="button" className={t.editLinks} onClick={onEditLinks}>
          Edit links
        </button>
      )}
    </div>
  );
}
