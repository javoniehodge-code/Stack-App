"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { fetchBadgeCount, onNotificationsChanged } from "@/lib/notifications";
import { createClient } from "@/lib/supabase/client";
import { useAuth, useResume } from "./AppProviders";
import styles from "./AppShell.module.css";
import { isStackPath } from "@/lib/links";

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
const InboxIcon = () =>
  icon(
    <>
      <path d="M4 13l2.5-7h11L20 13v5.5H4z" />
      <path d="M4 13h5l1 2.5h4l1-2.5h5" />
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

/** Slim while any page area scrolls up or down; full size again the moment scrolling stops (agreed Nov 29). Safari
 *  reports the stop with scrollend; where it doesn't, 150 ms without a scroll event counts as stopped. Sideways
 *  scrolling (chip rows) doesn't count. */
function useCompactOnScroll(wrap: React.RefObject<HTMLDivElement | null>) {
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    const tops = new WeakMap<Element, number>();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = () => {
      clearTimeout(timer);
      setCompact(false);
    };
    const onScroll = (e: Event) => {
      const el = e.target === document ? document.scrollingElement : e.target;
      if (!(el instanceof Element) || wrap.current?.contains(el)) return;
      const top = el.scrollTop;
      const before = tops.get(el);
      tops.set(el, top);
      if (el.scrollHeight <= el.clientHeight + 1 || before === top) return;
      setCompact(true);
      clearTimeout(timer);
      timer = setTimeout(stop, 150);
    };
    const opts = { capture: true, passive: true };
    document.addEventListener("scroll", onScroll, opts);
    document.addEventListener("scrollend", stop, opts);
    return () => {
      document.removeEventListener("scroll", onScroll, opts);
      document.removeEventListener("scrollend", stop, opts);
      clearTimeout(timer);
    };
  }, [wrap]);
  return compact;
}

export default function TabBar() {
  const path = usePathname();
  const router = useRouter();
  const { viewer, requireAuth } = useAuth();
  // Back from a Google sign-in started by Create: go on to Create.
  useResume("create", () => router.push("/new"));
  const unread = useUnreadCount(path);
  const wrap = useRef<HTMLDivElement>(null);
  const compact = useCompactOnScroll(wrap);
  // The create flow and stack pages are full screen.
  // The editor and a Stack's page fill the screen (a Stack is at /{username}/{slug}, or the older /s/{id}).
  if (path.startsWith("/create") || path === "/new" || path.startsWith("/drafts/") || isStackPath(path)) return null;
  const tab = (href: string, label: string, icon: React.ReactNode, active: boolean, aria?: string) => (
    <Link href={href} className={styles.tab} data-on={active || undefined} aria-current={active ? "page" : undefined} aria-label={aria}>
      {icon}
      <span className={styles.tabLabel}>{label}</span>
    </Link>
  );
  const badge = unread > 9 ? "9+" : String(unread);
  // The design's bar: a dark floating pill. Home, Explore, Create (the yellow +), Profile, Inbox (agreed Nov 29).
  return (
    <div ref={wrap} className={styles.tabBarWrap} data-compact={compact || undefined}>
      <nav className={styles.tabBar} aria-label="Main">
        {tab("/", "Home", <HomeIcon />, path === "/")}
        {tab("/explore", "Explore", <NavSearchIcon />, path === "/explore")}
        <Link
          href="/new"
          className={styles.tab}
          aria-label="Create a stack"
          onClick={(e) => {
            // Signed out: sign in first, then go to Create.
            if (viewer) return;
            e.preventDefault();
            requireAuth(() => router.push("/new"), "Sign in or create an account to start a stack.", "create");
          }}
        >
          <span className={styles.createPill}>
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="oklch(22% 0.04 300)" strokeWidth="3.2" strokeLinecap="round" aria-hidden>
              <path d="M12 5v14M5 12h14" />
            </svg>
          </span>
        </Link>
        {tab("/profile", "Profile", <NavProfileIcon />, path === "/profile")}
        {tab(
          "/notifications",
          "Inbox",
          <>
            <InboxIcon />
            {unread > 0 && <span className={styles.badge}>{badge}</span>}
          </>,
          path === "/notifications",
          unread ? `Inbox, ${unread} unread` : "Inbox",
        )}
      </nav>
    </div>
  );
}
