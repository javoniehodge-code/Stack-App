"use client";

import { useCallback, useEffect, useRef } from "react";

/** The history entry we're on, by the browser's own key for it (undefined in browsers without the Navigation API). */
const entryKey = () => (window as { navigation?: { currentEntry: { key: string } | null } }).navigation?.currentEntry?.key;

/**
 * Back closes an overlay (sheet, menu, dialog) first, instead of leaving the page under it.
 * Call it in a component that's mounted only while the overlay is open. It adds a history entry, marked with `key`,
 * when it mounts; Back (browser, Android's button or gesture, iPhone's swipe) removes the entry and calls `onClosed`.
 * Every other way of closing (Cancel, Save, the backdrop, Escape) must use the returned `close`, which steps back over
 * the entry first, so no stale entry is left for Back to land on. `then` runs after that (say, navigating elsewhere).
 * `enabled` false: no entry at all (a screen with its own Back rules, such as the editor); closing just closes.
 */
export function useBackClose(key: string, onClosed: () => void, enabled = true) {
  const closed = useRef(onClosed);
  useEffect(() => {
    closed.current = onClosed;
  }, [onClosed]);

  // Whether we're on the overlay's entry (or one opened on top of it, which carries the mark too). A refresh while it's
  // open makes Next rewrite the entry without the mark, but the entry keeps its key: without that, a failed delete
  // tried again ended Select.
  const own = useRef<string | undefined>(undefined);
  const isOpen = useCallback(() => !!window.history.state?.[key] || (own.current !== undefined && own.current === entryKey()), [key]);

  useEffect(() => {
    if (!enabled) return;
    if (!window.history.state?.[key]) window.history.pushState({ ...window.history.state, [key]: true }, "");
    own.current = entryKey();
    const onPop = () => {
      if (!isOpen()) closed.current();
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [key, enabled, isOpen]);

  return useCallback(
    (then?: () => void) => {
      if (enabled && isOpen()) {
        // Next's router reacts to popstate too; acting a tick later keeps it from undoing a navigation in `then`.
        if (then) window.addEventListener("popstate", () => setTimeout(then, 0), { once: true });
        window.history.back();
      } else {
        closed.current();
        then?.();
      }
    },
    [enabled, isOpen],
  );
}
