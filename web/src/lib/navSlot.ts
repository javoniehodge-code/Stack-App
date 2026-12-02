"use client";

import { useEffect, useSyncExternalStore } from "react";

// What the bottom bar shows instead of the navigation while a screen asks for it: Select mode's red Delete bar on your
// profile (P7; INTEGRATION "Select replaces navigation"). Null: the navigation, as everywhere else.
let slot: React.ReactNode = null;
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const get = () => slot;

/** The bottom bar's replacement, if any (TabBar). */
export const useNavSlot = () => useSyncExternalStore(subscribe, get, () => null);

/** Shows `node` in place of the navigation while the calling component is mounted (and `node` isn't null). */
export function useReplaceNav(node: React.ReactNode) {
  useEffect(() => {
    slot = node;
    listeners.forEach((l) => l());
  });
  useEffect(
    () => () => {
      slot = null;
      listeners.forEach((l) => l());
    },
    [],
  );
}
