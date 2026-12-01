"use client";

import { useSyncExternalStore } from "react";
import type { Stack, StackRow, Visibility } from "./types";

// Optimistic engagement state shared across screens, so a like on the feed
// shows up on the stack page without a refetch. Entries exist only for stacks
// or people the viewer has touched in this session; otherwise the server copy wins.

export type Engagement = { liked: boolean; saved: boolean; likes: number; saves: number; reposted: boolean; reposts: number; repostNote: string };

const engagement = new Map<string, Engagement>();
const follows = new Map<string, boolean>();
const visibility = new Map<string, Visibility>();
const listeners = new Set<() => void>();
let version = 0;

function emit() {
  version++;
  listeners.forEach((l) => l());
}
function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}
const getVersion = () => version;

const engagementOf = (stack: Stack): Engagement =>
  engagement.get(stack.id) ?? {
    liked: stack.liked,
    saved: stack.saved,
    likes: stack.likes_count,
    saves: stack.saves_count,
    reposted: !!stack.reposted,
    reposts: stack.reposts_count ?? 0,
    repostNote: stack.repost_note ?? "",
  };

export function useEngagement(stack: Stack): Engagement {
  useSyncExternalStore(subscribe, getVersion, getVersion);
  return engagementOf(stack);
}

/** Same as useEngagement, for a list of stacks (say, Saved dropping the ones unsaved in this session). */
export function useEngagementLookup() {
  useSyncExternalStore(subscribe, getVersion, getVersion);
  return engagementOf;
}

export function setEngagement(id: string, e: Engagement) {
  engagement.set(id, e);
  emit();
}

export function useIsFollowing(userId: string, initial: boolean) {
  useSyncExternalStore(subscribe, getVersion, getVersion);
  return follows.get(userId) ?? initial;
}

export function setFollowing(userId: string, value: boolean) {
  follows.set(userId, value);
  emit();
}

type HasVisibility = Pick<StackRow, "id" | "visibility">;
const visibilityOf = (stack: HasVisibility): Visibility => visibility.get(stack.id) ?? stack.visibility ?? "public";

/** A stack's visibility, including changes made in this session. */
export function useVisibility(stack: HasVisibility): Visibility {
  useSyncExternalStore(subscribe, getVersion, getVersion);
  return visibilityOf(stack);
}

/** Same as useVisibility, for a list of stacks. */
export function useVisibilityLookup() {
  useSyncExternalStore(subscribe, getVersion, getVersion);
  return visibilityOf;
}

export function setVisibility(id: string, v: Visibility) {
  visibility.set(id, v);
  emit();
}

/** Called when the viewer changes; server data is refetched afterwards. */
export function resetStore() {
  engagement.clear();
  follows.clear();
  visibility.clear();
  emit();
}
