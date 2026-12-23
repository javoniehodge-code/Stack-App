"use client";

import { useSyncExternalStore } from "react";

/**
 * Whether a CSS media query matches now, kept up to date as the window is resized. False on the server and in the first
 * paint, so a layout that differs (the desktop pack's comments column on the Stack page) appears just after hydration.
 */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (changed) => {
      const mq = window.matchMedia(query);
      mq.addEventListener("change", changed);
      return () => mq.removeEventListener("change", changed);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}
