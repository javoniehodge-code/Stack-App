"use client";

import { usePathname } from "next/navigation";
import styles from "./AppShell.module.css";

/** The screens that scroll as the page (Dec 4): every screen but the editor (/create, /new, /drafts/…), which keeps its
 * own full-screen layout. The Stack page joined in PR 3. */
export function scrollsAsPage(path: string) {
  return !/^\/(create|new|drafts)(\/|$)/.test(path);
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
