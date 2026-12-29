"use client";

import Link from "next/link";
import { useNavSlot } from "@/lib/navSlot";
import { scrollToTop } from "@/lib/scrollToTop";
import { usePathname } from "next/navigation";
import { useRouter } from "@/lib/router";
import { useEffect, useRef, useState } from "react";
import { fetchBadgeCount, onNotificationsChanged } from "@/lib/notifications";
import { createClient } from "@/lib/supabase/client";
import { useAuth, useResume } from "./AppProviders";
import styles from "./AppShell.module.css";
import { isBucketPath, isStackPath } from "@/lib/links";
import SchemeSwitch from "./SchemeSwitch";
import TundraLogo from "./TundraLogo";

// The design's icons, 20 px, drawn in the tab's colour.
const icon = (paths: React.ReactNode) => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {paths}
  </svg>
);
const HomeIcon = () => icon(<path d="M4 10.5L12 4l8 6.5V20h-5v-6h-6v6H4z" />);
const NavSearchIcon = () =>
  icon(
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="M20 20l-3.6-3.6" />
    </>,
  );
const NavProfileIcon = () =>
  icon(
    <>
      <circle cx="12" cy="8.5" r="3.7" />
      <path d="M5 19.5c1.4-3.2 4-4.6 7-4.6s5.6 1.4 7 4.6" />
    </>,
  );
// Pack (Javonie, Dec 15): Inbox is a bell, with a pink dot for unread.
const BellIcon = () =>
  icon(
    <>
      <path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z" />
      <path d="M10 20.5a2 2 0 0 0 4 0" />
    </>,
  );

/** The Inbox badge for the signed-in viewer: unread since Inbox was last opened. Refreshed on navigation, focus, reads and opening Inbox. */
function useUnreadCount(path: string) {
  const { viewer } = useAuth();
  const [count, setCount] = useState(0);
  // Only the newest request's answer is shown: opening Inbox starts one request when the page changes and another once
  // Inbox is marked seen, and the first can answer last with the count from before (12 after the badge cleared).
  const newest = useRef(0);
  useEffect(() => {
    if (!viewer) return;
    let live = true;
    const load = () => {
      const id = ++newest.current;
      fetchBadgeCount(createClient()).then((n) => live && id === newest.current && setCount(n));
    };
    load();
    window.addEventListener("focus", load);
    const off = onNotificationsChanged(load);
    return () => {
      live = false;
      window.removeEventListener("focus", load);
      off();
    };
  }, [viewer, path]);
  return viewer ? count : 0;
}

export default function TabBar() {
  const path = usePathname();
  const router = useRouter();
  // A Google sign-in started by the old Create gate may still come back here: go on to Create.
  useResume("create", () => router.push("/new"));
  const unread = useUnreadCount(path);
  // The tab you tapped lights up at once, before its page has arrived (Dec 22), and stays lit until the page changes.
  const [tapped, setTapped] = useState<{ href: string; from: string } | null>(null);
  const lit = tapped && tapped.from === path ? tapped.href : null;
  // A move that never happens (say, cut off by the connection) doesn't leave the wrong tab lit.
  useEffect(() => {
    if (!tapped) return;
    const t = setTimeout(() => setTapped(null), 10000);
    return () => clearTimeout(t);
  }, [tapped]);
  // Select mode on your profile shows its Delete bar here instead (P7).
  const replacement = useNavSlot();
  const { viewer, requireAuth } = useAuth();
  // The editor fills the screen, on a phone and a desktop: no bar, no sidebar.
  if (path.startsWith("/create") || path === "/new" || path.startsWith("/drafts/")) return null;
  // A Stack's page (at /{username}/{slug}, or the older /s/{id}) and a list's page fill the phone's screen: no bar
  // there, but the desktop sidebar stays (desktop pack 07).
  // An open report in the Team inbox has its own bottom bar on a phone (Keep it up / Hide; team inbox pack, Dec 29).
  const fullScreen = isStackPath(path) || isBucketPath(path) || /^\/admin\/reports\/[^/]+$/.test(path);
  // The tab you're on takes you to the top of its screen instead (Dec 4): no reload, no history step, and Profile keeps
  // its tab (Drafts stays Drafts). Explore with search results open still goes back to Explore's start.
  const toTop = (href: string, active: boolean) => (e: React.MouseEvent) => {
    if (!active || (href === "/explore" && window.location.search)) {
      if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) setTapped({ href, from: path });
      return;
    }
    e.preventDefault();
    scrollToTop();
  };
  // prefetch: each tab's whole page is read in the background while the bar is on screen, so tapping one shows the
  // finished page straight away (Dec 22). Kept for 30 s (staleTimes in next.config.ts), then read again.
  const tab = (href: string, label: string, icon: React.ReactNode, onPage: boolean, aria?: string) => {
    const active = lit ? lit === href : onPage;
    return (
      <Link href={href} prefetch className={styles.tab} data-on={active || undefined} aria-current={onPage ? "page" : undefined} aria-label={aria} onClick={toTop(href, onPage)}>
        {icon}
        <span className={styles.tabLabel}>{label}</span>
      </Link>
    );
  };
  const badge = unread > 9 ? "9+" : String(unread);
  // The desktop sidebar (desktop pack, Dec 23): from 900px wide it takes the bottom bar's place, on every screen but
  // the editor. The same places in the same order, then Create a Stack; at the bottom, you (or Sign in and Join free)
  // and the light/dark switch. Hidden below 900 (display: none, so a phone's screen reader never meets it).
  const sideLink = (href: string, label: string, icon: React.ReactNode, onPage: boolean, aria?: string) => {
    const active = lit ? lit === href : onPage;
    return (
      <Link href={href} className={styles.sideLink} data-on={active || undefined} aria-current={onPage ? "page" : undefined} aria-label={aria} title={label} onClick={toTop(href, onPage)}>
        <span className={styles.sideIcon}>{icon}</span>
        <span className={styles.sideLabel}>{label}</span>
      </Link>
    );
  };
  const sidebar = (
    <aside className={styles.side} data-sidebar>
      <div className={styles.sideLogo}>
        <TundraLogo size={24} home />
      </div>
      <nav className={styles.sideNav} aria-label="Main menu">
        {sideLink("/", "Home", <HomeIcon />, path === "/")}
        {sideLink("/explore", "Explore", <NavSearchIcon />, path === "/explore")}
        {sideLink("/profile", "Profile", <NavProfileIcon />, path === "/profile")}
        {sideLink(
          "/notifications",
          "Inbox",
          <>
            <BellIcon />
            {unread > 0 && <span className={styles.sideDot} />}
          </>,
          path === "/notifications",
          unread ? `Inbox, ${unread} unread` : "Inbox",
        )}
        <Link href="/new" className={styles.sideCreate} title="Create a Stack">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden>
            <path d="M12 5v14M5 12h14" />
          </svg>
          <span className={styles.sideLabel}>Create a Stack</span>
        </Link>
      </nav>
      <div className={styles.sideFoot}>
        {/* Javonie, Dec 24: rows like the menu above, icon then word. Signed out: Theme, Join free (kept highlighted),
            Sign in; signed in: Theme, with you below. Home too (Javonie, Dec 24: its top-right row moved here). */}
        <SchemeSwitch row={{ className: styles.sideLink, icon: styles.sideIcon, label: styles.sideLabel }} />
        {viewer ? (
          // Settings pack: the foot's last row is Settings, with a gear, in place of your name.
          sideLink("/settings", "Settings", <GearIcon />, path.startsWith("/settings") || path.startsWith("/admin"))
        ) : (
          <>
            <button type="button" className={`${styles.sideLink} ${styles.sideJoin}`} title="Join free" onClick={() => requireAuth(() => router.refresh(), "Create a free account to save your lists and follow people.")}>
              <span className={styles.sideIcon}>
                <JoinIcon />
              </span>
              <span className={styles.sideLabel}>Join free</span>
            </button>
            <button type="button" className={styles.sideLink} title="Sign in" onClick={() => requireAuth(() => router.refresh(), "Sign in or create a free account.")}>
              <span className={styles.sideIcon}>
                <SignInIcon />
              </span>
              <span className={styles.sideLabel}>Sign in</span>
            </button>
          </>
        )}
      </div>
    </aside>
  );
  if (fullScreen) return sidebar;
  if (replacement)
    return (
      <>
        {sidebar}
        <div className={styles.tabBarWrap} data-tab-bar>
          {replacement}
        </div>
      </>
    );
  // Frosted float (Dec 2026): a translucent cream pill over the page. Home, Explore, Create (the yellow +), Profile,
  // Inbox (agreed Nov 29). Hidden from 900px wide, where the sidebar takes its place.
  return (
    <>
    {sidebar}
    <div className={styles.tabBarWrap} data-tab-bar data-nav-bar>
      <nav className={styles.tabBar} aria-label="Main">
        {tab("/", "Home", <HomeIcon />, path === "/")}
        {tab("/explore", "Explore", <NavSearchIcon />, path === "/explore")}
        {/* Signed out too: guests build a Stack on this device and sign in when they Publish (Dec 16). */}
        <Link href="/new" className={styles.tab} aria-label="Create a stack">
          <span className={styles.createPill}>
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" aria-hidden>
              <path d="M12 5v14M5 12h14" />
            </svg>
          </span>
        </Link>
        {tab("/profile", "Profile", <NavProfileIcon />, path === "/profile")}
        {tab(
          "/notifications",
          "Inbox",
          <>
            <span className={styles.plainIcon}>
              <BellIcon />
            </span>
            {unread > 0 && <span className={styles.badge}>{badge}</span>}
          </>,
          path === "/notifications",
          unread ? `Inbox, ${unread} unread` : "Inbox",
        )}
      </nav>
    </div>
    </>
  );
}

/** Join free in the sidebar: a person with a plus (Javonie, Dec 24), drawn like the menu's other icons. */
function JoinIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <circle cx="9" cy="8" r="4" />
      <path d="M2 21a7 7 0 0 1 14 0M19 8v6M16 11h6" />
    </svg>
  );
}

/** Sign in in the sidebar: an arrow going into a door (Javonie, Dec 24). */
function SignInIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M14 3h5a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-5" />
      <path d="M10 17l5-5-5-5M15 12H3" />
    </svg>
  );
}

/** Settings in the sidebar's foot (settings pack 01): a gear. */
function GearIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
    </svg>
  );
}
