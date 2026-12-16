import type { Metadata, Viewport } from "next";
import { IBM_Plex_Mono, Inter, Outfit } from "next/font/google";
import AppFrame from "@/components/AppFrame";
import ActionResumers from "@/components/ActionResumers";
import AppProviders from "@/components/AppProviders";
import TabBar from "@/components/TabBar";
import { LOOK_SCRIPT, THEME_COLORS } from "@/lib/look";
import { fetchProfile } from "@/lib/queries";
import { createClient, getViewerId } from "@/lib/supabase/server";
import type { Profile } from "@/lib/types";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], weight: ["400", "500", "600", "700", "800"], variable: "--font-inter" });
// Only Inter (the body text) is preloaded. The mono (pick numbers) and display fonts load when the page's CSS uses
// them, so on a slow connection they don't compete with the stylesheet for the first paint (about 0.1 s sooner at
// slow 4G); their size-matched fallbacks keep the layout still while they arrive (no layout shift measured).
const plexMono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-plex-mono", preload: false });
const outfit = Outfit({ subsets: ["latin"], weight: ["600", "700", "800", "900"], variable: "--font-outfit", preload: false });

export const metadata: Metadata = {
  title: { default: "Stack", template: "%s · Stack" },
  description: "Short lists of anything worth remembering — bars, books, gear and more.",
  appleWebApp: { capable: true, title: "Stack", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  // White; the look script in <head> changes it for black (or ?look=party) before the first paint.
  themeColor: THEME_COLORS.plain,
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
    <html lang="en" className={`${inter.variable} ${plexMono.variable} ${outfit.variable}`} data-look="plain" data-scheme="light" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: LOOK_SCRIPT }} />
      </head>
      <body>
        <AppFrame>
          <AppProviders initialViewer={viewer}>
            <ActionResumers />
            {children}
            <TabBar />
          </AppProviders>
        </AppFrame>
      </body>
    </html>
  );
}
