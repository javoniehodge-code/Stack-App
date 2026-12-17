"use client";

// Editor tips (editor tips pack, Dec 17): one-line hints under the item being edited. On by default. The editor's
// Tips button, the ✕ on a hint and Settings › Editor tips all change the same setting: profiles.editor_tips for a
// signed-in person (it follows them across devices), mirrored on the device so it's there before the profile answers
// (and kept only on the device for someone not signed in, or before the editor_tips migration is applied).
// Retired hints (ones the person has done) are kept per person on the device, and cleared when tips are turned on.

import { useCallback, useEffect, useSyncExternalStore } from "react";
import { createClient } from "@/lib/supabase/client";

/** Every hint, by id. Context hints are the Enter ones; the rest are the general tips, in the order they rotate. */
export type TipId = "ctx-sec" | "ctx-name" | "ctx-note" | "sec" | "link" | "rename" | "date" | "copy" | "order" | "tags" | "drafts";
export const GENERAL_TIPS: TipId[] = ["sec", "link", "rename", "date", "copy", "order", "tags", "drafts"];
/** "Drafts save on their own" retires after it has been shown this many times. */
export const DRAFTS_SHOWS = 3;

const EVENT = "stack-editor-tips";
const who = (uid: string | null) => uid ?? "guest";
const onKey = (uid: string | null) => `stack-editor-tips:on:${who(uid)}`;
const retiredKey = (uid: string | null) => `stack-editor-tips:retired:${who(uid)}`;
const shownKey = (uid: string | null) => `stack-editor-tips:drafts-shown:${who(uid)}`;

function read(key: string) {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, v: string | null) {
  try {
    if (v === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, v);
  } catch {}
}
const changed = () => window.dispatchEvent(new Event(EVENT));
function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  // Another tab of the app.
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

/** Whether tips are on on this device (on until turned off). */
export const tipsOnHere = (uid: string | null) => read(onKey(uid)) !== "0";
/** The retired hints, as the stored string (stable for useSyncExternalStore). */
const retiredRaw = (uid: string | null) => read(retiredKey(uid)) ?? "";
const parse = (raw: string) => new Set(raw.split(",").filter(Boolean) as TipId[]);

function setLocal(uid: string | null, on: boolean) {
  write(onKey(uid), on ? "1" : "0");
  // Turning tips back on starts them from the beginning: every retired hint comes back.
  if (on) {
    write(retiredKey(uid), null);
    write(shownKey(uid), null);
  }
  changed();
}

// One profile read per person per page load (the editor and Settings both ask).
const fetched = new Set<string>();

/**
 * Tips on or off for this person, and a setter that changes it everywhere (device, profile, every screen showing it).
 * A signed-in person's profile is read once per page load and wins over the device's copy.
 */
export function useEditorTips(uid: string | null): [boolean, (on: boolean) => void] {
  const on = useSyncExternalStore(subscribe, () => tipsOnHere(uid), () => true);

  useEffect(() => {
    if (!uid || fetched.has(uid)) return;
    fetched.add(uid);
    createClient()
      .from("profiles")
      .select("editor_tips")
      .eq("id", uid)
      .maybeSingle()
      .then(({ data, error }) => {
        // Before the migration (no column), or offline: the device's copy stands.
        if (error || !data || typeof (data as { editor_tips?: unknown }).editor_tips !== "boolean") return;
        const v = (data as { editor_tips: boolean }).editor_tips;
        if (v !== tipsOnHere(uid)) setLocal(uid, v);
      });
  }, [uid]);

  const set = useCallback(
    (v: boolean) => {
      setLocal(uid, v);
      if (uid)
        createClient()
          .from("profiles")
          .update({ editor_tips: v })
          .eq("id", uid)
          .then(() => {});
    },
    [uid],
  );
  return [on, set];
}

/** The hints this person has retired, and a function to retire one. */
export function useRetiredTips(uid: string | null): [Set<TipId>, (id: TipId) => void] {
  const raw = useSyncExternalStore(subscribe, () => retiredRaw(uid), () => "");
  const retire = useCallback((id: TipId) => retireTip(uid, id), [uid]);
  return [parse(raw), retire];
}

/** Retires a hint for this person (they did what it describes). */
export function retireTip(uid: string | null, id: TipId) {
  const set = parse(retiredRaw(uid));
  if (set.has(id)) return;
  set.add(id);
  write(retiredKey(uid), [...set].join(","));
  changed();
}

/** Counts one showing of "Drafts save on their own"; it retires after DRAFTS_SHOWS. */
export function countDraftsShown(uid: string | null) {
  const n = (Number(read(shownKey(uid))) || 0) + 1;
  write(shownKey(uid), String(n));
  if (n >= DRAFTS_SHOWS) retireTip(uid, "drafts");
}
