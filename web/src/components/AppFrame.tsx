"use client";

import { usePathname } from "next/navigation";
import styles from "./AppShell.module.css";

/** The screens that scroll as the page (Dec 4): Home, Explore, Profile, someone's profile, Inbox, Settings and follow
 * lists. The editor and the Stack page keep their own full-screen layout. */
export function scrollsAsPage(path: string) {
  if (path === "/" || /^\/(explore|profile|notifications|settings)(\/|$)/.test(path) || path.startsWith("/u/")) return true;
  // Someone's profile at /{username}.
  return /^\/[^/]+$/.test(path) && !/^\/(create|new)$/.test(path);
}

/**
 * The app's column. On the screens that scroll as the page, the page itself scrolls (so mobile browsers can tuck
 * their toolbars away) and each screen's header scrolls away with it; the bar, toasts and sheets stay on the screen.
 */
export default function AppFrame({ children }: { children: React.ReactNode }) {
  const page = scrollsAsPage(usePathname());
  return (
    <div className={styles.app} data-page={page || undefined}>
      {children}
    </div>
  );
}
