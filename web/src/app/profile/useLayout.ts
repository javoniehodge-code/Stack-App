"use client";

import { useCallback, useSyncExternalStore } from "react";

export type Layout = "grid" | "list";

const EVENT = "stack:profile-layout";
const keyFor = (account: string, tab: string) => `stack:profile-layout:${account}:${tab}`;

// Where storage is off (some private modes), the choice lasts until the page goes.
const memory = new Map<string, Layout>();

function read(key: string): Layout {
  try {
    return (localStorage.getItem(key) ?? memory.get(key)) === "list" ? "list" : "grid";
  } catch {
    return memory.get(key) ?? "grid";
  }
}
function subscribe(onChange: () => void) {
  window.addEventListener(EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

/**
 * Show as list / grid on your profile (P5b, P8; 02 §1.4, Q11): remembered on this device, per tab (Stacks, Drafts)
 * and per account, so another account on the same phone starts on the grid. Grid until the page has loaded.
 */
export function useLayout(account: string, tab: "mine" | "drafts" | "saved") {
  const key = keyFor(account, tab);
  const layout = useSyncExternalStore(
    subscribe,
    () => read(key),
    () => "grid" as Layout,
  );
  const setLayout = useCallback(
    (l: Layout) => {
      memory.set(key, l);
      try {
        localStorage.setItem(key, l);
      } catch {}
      window.dispatchEvent(new Event(EVENT));
    },
    [key],
  );
  return [layout, setLayout] as const;
}
