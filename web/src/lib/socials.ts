import type { LinkType, Profile, ProfileLink, SocialKey, Socials } from "./types";

/** Social links in Edit links and Connect order (P3b handoff): Instagram, TikTok, X, YouTube, Facebook, then Email. */
export const SOCIAL_FIELDS: { key: SocialKey; label: string; placeholder: string; bg: string }[] = [
  { key: "instagram", label: "Instagram", placeholder: "username", bg: "oklch(85% 0.1 340)" },
  { key: "tiktok", label: "TikTok", placeholder: "username", bg: "oklch(85% 0.1 160)" },
  { key: "x", label: "X", placeholder: "username", bg: "oklch(90% 0.02 95)" },
  { key: "youtube", label: "YouTube", placeholder: "username", bg: "oklch(84% 0.12 25)" },
  { key: "facebook", label: "Facebook", placeholder: "username", bg: "oklch(85% 0.08 255)" },
  { key: "email", label: "Email", placeholder: "you@example.com", bg: "oklch(88% 0.08 250)" },
];

/** The custom link types, each with its emoji and tile colour (P3b handoff). A profile has at most one of each. */
export const LINK_TYPES: { key: LinkType; label: string; icon: string; bg: string }[] = [
  { key: "newsletter", label: "Newsletter", icon: "📰", bg: "oklch(88% 0.08 250)" },
  { key: "bookings", label: "Bookings", icon: "📅", bg: "oklch(88% 0.1 150)" },
  { key: "website", label: "Website", icon: "🌐", bg: "oklch(86% 0.13 85)" },
  { key: "shop", label: "Shop", icon: "🛍️", bg: "oklch(86% 0.1 340)" },
  { key: "podcast", label: "Podcast", icon: "🎙️", bg: "oklch(86% 0.1 300)" },
  { key: "portfolio", label: "Portfolio", icon: "🎨", bg: "oklch(86% 0.12 45)" },
];
export const linkType = (k: LinkType) => LINK_TYPES.find((t) => t.key === k) ?? LINK_TYPES[2];

/**
 * A profile's custom links, in order. Before the profile_links migration (no `links` column) the older single custom
 * link stands in, as its type (an unknown label is Website), under its label.
 */
export function profileLinkList(profile: Profile): ProfileLink[] {
  if (profile.links) return profile.links;
  const label = profile.featured_link_label?.trim(), url = profile.featured_link_url;
  if (!label || !url) return [];
  const type = LINK_TYPES.find((t) => t.label.toLowerCase() === label.toLowerCase())?.key ?? "website";
  return [{ type, heading: label, url }];
}

/** Whether a custom link's address looks like a web address (the database checks the same). */
export function linkAddressOk(v: string) {
  const s = v.trim();
  return s.length <= 2048 && /^(https?:\/\/)?[^\s./:@]+\.[^\s]{2,}$/i.test(s);
}

/**
 * A custom link's address as stored, pointing at the same place: https:// is dropped (links add it back), but an
 * explicit http:// is kept. A trailing "/" is dropped only when there's no query or fragment, which it could be part of.
 */
export function cleanLinkAddress(v: string) {
  const s = v.trim().replace(/^https:\/\//i, "");
  return /[?#]/.test(s) ? s : s.replace(/\/$/, "");
}

/** Guesses a custom link's type from its address (Substack → Newsletter and so on), or null. */
export function guessLinkType(v: string): LinkType | null {
  const t = v.toLowerCase();
  if (/substack|beehiiv|buttondown|convertkit|mailchimp|newsletter/.test(t)) return "newsletter";
  if (/calendly|cal\.com|booksy|acuity|opentable|resy|book/.test(t)) return "bookings";
  if (/shopify|etsy|shop|store|gumroad/.test(t)) return "shop";
  if (/podcast|spotify\.com\/show|apple\.com\/.*podcast|anchor\.fm/.test(t)) return "podcast";
  if (/behance|dribbble|portfolio|cargo\.site|format\.com/.test(t)) return "portfolio";
  return null;
}

/**
 * What a social field holds: a handle without "@". A pasted profile link becomes its handle, the first part of its
 * path, ignoring any query or fragment (x.com/you_stacks?s=20 → you_stacks; tiktok.com/@you/video/1 → you). Links that
 * name no handle (YouTube /channel/… and /c/…, Facebook profile.php?id=…) are kept as typed.
 */
export function toHandle(key: SocialKey, v: string) {
  const t = v.trim();
  if (key === "email" || !t) return t;
  if (key === "youtube" && /^(https?:\/\/)?(www\.|m\.)?youtube\.com\/(channel|c)\//i.test(t)) return t;
  if (key === "facebook" && /^(https?:\/\/)?(www\.|m\.)?facebook\.com\/profile\.php\?/i.test(t)) return t;
  const noScheme = t.replace(/^https?:\/\//i, "");
  if (!noScheme.includes("/")) return noScheme.split(/[?#]/)[0].replace(/^@/, "").replace(/\s/g, "");
  const [, ...path] = noScheme.split(/[?#]/)[0].split("/").filter(Boolean);
  return (path[0] ?? "").replace(/^@/, "").replace(/\s/g, "");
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
  // Facebook profiles without a username are profile.php?id=… links, kept as they are.
  if (key === "facebook" && /^(https?:\/\/)?(www\.|m\.)?facebook\.com\/profile\.php\?/i.test(v)) return toUrl(v);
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
