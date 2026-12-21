import type { Metadata } from "next";

/** What a texted or posted link shows under its picture (link previews pack § 2). */
export const SITE_NAME = "Tundra";
export const TAGLINE = "Short lists of anything worth remembering.";

/**
 * The site's address for the pictures' absolute URLs: NEXT_PUBLIC_SITE_URL (https://www.tundra-app.com on production).
 * Unset (previews, local), Next falls back to the deployment's own address.
 */
export const siteUrl = () => {
  const u = process.env.NEXT_PUBLIC_SITE_URL;
  try {
    return u ? new URL(u) : undefined;
  } catch {
    return undefined;
  }
};

/** The title and description for the link preview, on Open Graph and on X's big-picture card. */
export function linkMeta(title: string, description: string, type: "website" | "article" | "profile"): Pick<Metadata, "openGraph" | "twitter"> {
  return {
    openGraph: { siteName: SITE_NAME, title, description, type },
    twitter: { card: "summary_large_image", title, description },
  };
}
