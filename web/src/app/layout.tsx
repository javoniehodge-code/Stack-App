import type { Metadata, Viewport } from "next";
import { DM_Sans, IBM_Plex_Mono } from "next/font/google";
import AppFrame from "@/components/AppFrame";
import ActionResumers from "@/components/ActionResumers";
import AppProviders from "@/components/AppProviders";
import FreshAfterChanges from "@/components/FreshAfterChanges";
import TabBar from "@/components/TabBar";
import { linkMeta, siteUrl, TAGLINE } from "@/lib/linkMeta";
import { LOOK_SCRIPT, THEME_COLORS } from "@/lib/look";
import { fetchProfile } from "@/lib/queries";
import { createClient, getViewerId } from "@/lib/supabase/server";
import type { Profile } from "@/lib/types";
import "./globals.css";
// The placeholder screens shown while a tab loads: their styles must already be here when one shows.
import "@/components/LoadingScreen.module.css";

// DM Sans is the one face for body text and titles (--sans and --display in globals.css), and it is preloaded. The mono
// (pick numbers) loads when the page's CSS uses it, so on a slow connection it doesn't compete with the stylesheet for
// the first paint; its size-matched fallback keeps the layout still while it arrives.
const dmSans = DM_Sans({ subsets: ["latin"], weight: ["400", "500", "600", "700", "800"], variable: "--font-dm-sans" });
const plexMono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-plex-mono", preload: false });

// Every page's link preview unless its own says otherwise (link previews pack § 2): the default picture and "Tundra".
export const metadata: Metadata = {
  metadataBase: siteUrl(),
  title: { default: "Tundra", template: "%s · Tundra" },
  description: TAGLINE,
  appleWebApp: { capable: true, title: "Tundra", statusBarStyle: "black-translucent" },
  ...linkMeta("Tundra", TAGLINE, "website"),
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  // White; the look script in <head> changes it for black before the first paint.
  themeColor: THEME_COLORS.light,
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const sb = await createClient();
  const viewerId = await getViewerId(sb);
  let viewer: Profile | null = null;
  if (viewerId) {
    viewer = await fetchProfile(sb, "id", viewerId);
  }
  return (
    // data-look and data-scheme are set by the script before the first paint (lib/look.ts), so React keeps them.
    <html lang="en" className={`${dmSans.variable} ${plexMono.variable}`} data-look="plain" data-scheme="light" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: LOOK_SCRIPT }} />
      </head>
      <body>
        <AppFrame>
          <AppProviders initialViewer={viewer}>
            <ActionResumers />
            <FreshAfterChanges />
            {children}
            <TabBar />
          </AppProviders>
        </AppFrame>
      </body>
    </html>
  );
}
