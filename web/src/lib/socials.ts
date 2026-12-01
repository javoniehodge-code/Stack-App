import type { LinkKind, Profile, ProfileLink, SocialKey, Socials } from "./types";

export const SOCIAL_FIELDS: { key: SocialKey; label: string; placeholder: string }[] = [
  { key: "x", label: "X", placeholder: "@handle" },
  { key: "instagram", label: "Instagram", placeholder: "@handle" },
  { key: "tiktok", label: "TikTok", placeholder: "@handle" },
  { key: "facebook", label: "Facebook", placeholder: "username" },
  { key: "youtube", label: "YouTube", placeholder: "@channel" },
  { key: "email", label: "Email", placeholder: "you@example.com" },
];

/** The other links a profile can add in Edit links, each once, shown on Connect after socials and email (P3b). */
export const LINK_KINDS: { key: LinkKind; label: string }[] = [
  { key: "newsletter", label: "Newsletter" },
  { key: "bookings", label: "Bookings" },
  { key: "website", label: "Website" },
  { key: "shop", label: "Shop" },
  { key: "portfolio", label: "Portfolio" },
  { key: "podcast", label: "Podcast" },
];
export const linkLabel = (k: LinkKind) => LINK_KINDS.find((l) => l.key === k)?.label ?? "Link";

/**
 * A profile's other links, in order. The older single custom link (featured_link_label/url, from before P3b) is
 * included as its kind (an unknown label counts as Website) until Edit links is next saved, which moves it into the list.
 */
export function profileLinkList(profile: Profile): ProfileLink[] {
  const list = [...(profile.links ?? [])];
  if (profile.featured_link_label && profile.featured_link_url) {
    const kind = LINK_KINDS.find((l) => l.label.toLowerCase() === profile.featured_link_label!.trim().toLowerCase())?.key ?? "website";
    if (!list.some((l) => l.kind === kind)) list.push({ kind, url: profile.featured_link_url });
  }
  return list;
}

/** A link typed in Edit links as a full web address, or null if it isn't one (no spaces, http(s), a dotted host). */
export function webAddress(v: string) {
  const u = toUrl(v);
  if (!u || /\s/.test(u) || !/^https?:\/\//i.test(u)) return null;
  try {
    return new URL(u).hostname.includes(".") ? u : null;
  } catch {
    return null;
  }
}

const PROFILE_BASE: Partial<Record<SocialKey, string>> = {
  x: "https://x.com/",
  instagram: "https://instagram.com/",
  tiktok: "https://tiktok.com/@",
  facebook: "https://facebook.com/",
  youtube: "https://youtube.com/@",
};

/** Adds https:// to a bare domain; keeps http(s) and mailto links as they are. */
export function toUrl(v: string) {
  const s = v.trim();
  if (!s) return "";
  return /^(https?:|mailto:)/i.test(s) ? s : "https://" + s;
}

/** The link a filled-in social field points to, or null when it's empty. */
export function socialUrl(key: SocialKey, value: string | undefined) {
  const v = (value ?? "").trim();
  if (!v) return null;
  const base = PROFILE_BASE[key];
  // YouTube channels can also be /channel/… or /c/… links, so pasted URLs are kept as they are.
  if (key === "youtube" && /^(https?:\/\/)?(www\.|m\.)?youtube\.com\//i.test(v)) return toUrl(v);
  if (base) {
    // Accept "@name", "name" or a pasted profile URL.
    const name = v.replace(/^@/, "").replace(/^https?:\/\/[^/]+\/@?/i, "").replace(/\/+$/, "");
    return name ? base + encodeURIComponent(name) : null;
  }
  if (key === "email") return "mailto:" + v.replace(/^mailto:/i, "");
  return toUrl(v);
}

/** Filled-in socials in display order, with their links. */
export function socialLinks(socials: Socials | null | undefined) {
  return SOCIAL_FIELDS.flatMap((f) => {
    const href = socialUrl(f.key, socials?.[f.key]);
    return href ? [{ key: f.key, label: f.label, href }] : [];
  });
}
