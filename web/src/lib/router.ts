"use client";

import { useMemo } from "react";
import { useRouter as useNextRouter } from "next/navigation";
import { takeChanged } from "./freshness";

/**
 * next/navigation's useRouter, but a push or replace after one of your own changes first drops the pages the app kept
 * (lib/freshness.ts), so the page you land on shows the change instead of the copy from before it. Back and forward
 * are covered by FreshAfterChanges.
 */
export function useRouter() {
  const router = useNextRouter();
  return useMemo(() => {
    const fresh = () => takeChanged() && router.refresh();
    return {
      ...router,
      push: (...a: Parameters<typeof router.push>) => (fresh(), router.push(...a)),
      replace: (...a: Parameters<typeof router.replace>) => (fresh(), router.replace(...a)),
    };
  }, [router]);
}
