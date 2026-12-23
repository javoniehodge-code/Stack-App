"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { backRefreshHeld, takeChanged } from "@/lib/freshness";

/**
 * After one of your own changes (lib/freshness.ts), the next move to another page reads it fresh instead of showing the
 * copy the app kept: a tapped link drops the kept pages before it opens; Back and forward refresh the page they land
 * on; any other move (one that doesn't go through lib/router.ts) refreshes once it has happened.
 */
export default function FreshAfterChanges() {
  const router = useRouter();
  const path = usePathname();

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || (a.target && a.target !== "_self") || a.hasAttribute("download") || a.origin !== window.location.origin) return;
      if (takeChanged()) router.refresh();
    };
    // Registered before Next's own listener (a child's effects run first), so this sees the change before the page
    // is restored, and refreshes it right after (as AppProviders' leave does).
    // Not while the editor is open: it handles its own Back (lib/freshness.ts, holdBackRefresh).
    const onPop = () => {
      if (backRefreshHeld()) return;
      if (takeChanged()) setTimeout(() => router.refresh(), 0);
    };
    document.addEventListener("click", onClick, true);
    window.addEventListener("popstate", onPop);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("popstate", onPop);
    };
  }, [router]);

  useEffect(() => {
    if (takeChanged()) router.refresh();
  }, [path, router]);

  return null;
}
