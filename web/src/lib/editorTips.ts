"use client";

// The editor's Tips box (Javonie, Dec 28): on a wide desktop window it sits beside the editor, open until it's
// closed, and stays closed after that. This is that setting, kept for a signed-in person in profiles.editor_tips (it
// follows them across devices), mirrored on the device so it's there before the profile answers (and kept only on the
// device for someone not signed in). On by default. The phone's Tips menu opens and closes on its own and isn't kept.

import { useCallback, useEffect, useSyncExternalStore } from "react";
import { createClient } from "@/lib/supabase/client";

const EVENT = "stack-editor-tips";
const onKey = (uid: string | null) => `stack-editor-tips:on:${uid ?? "guest"}`;

function read(key: string) {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, v: string) {
  try {
    window.localStorage.setItem(key, v);
  } catch {}
}
function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  // Another tab of the app.
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

/** Whether the Tips box is open on this device (open until closed). */
const openHere = (uid: string | null) => read(onKey(uid)) !== "0";

function setLocal(uid: string | null, on: boolean) {
  write(onKey(uid), on ? "1" : "0");
  window.dispatchEvent(new Event(EVENT));
}

// One profile read per person per page load.
const fetched = new Set<string>();
// How many times each person has changed the setting on this page. A profile answer that arrives after a change was
// asked before it, so it's stale and never overrides the choice (PR 219 review).
const changes = new Map<string, number>();

/**
 * The Tips box open or closed for this person, and a setter that changes it everywhere (device, profile, every screen
 * showing it). A signed-in person's profile is read once per page load and wins over the device's copy.
 */
export function useEditorTips(
  uid: string | null,
): [boolean, (on: boolean) => void] {
  const on = useSyncExternalStore(
    subscribe,
    () => openHere(uid),
    () => true,
  );

  useEffect(() => {
    if (!uid || fetched.has(uid)) return;
    fetched.add(uid);
    const asked = changes.get(uid) ?? 0;
    createClient()
      .from("profiles")
      .select("editor_tips")
      .eq("id", uid)
      .maybeSingle()
      .then(({ data, error }) => {
        // Offline, or no answer: the device's copy stands.
        if (
          error ||
          !data ||
          typeof (data as { editor_tips?: unknown }).editor_tips !== "boolean"
        )
          return;
        // Changed while the read was on its way: the person's choice stands (and is already being saved).
        if ((changes.get(uid) ?? 0) !== asked) return;
        const v = (data as { editor_tips: boolean }).editor_tips;
        if (v !== openHere(uid)) setLocal(uid, v);
      });
  }, [uid]);

  const set = useCallback(
    (v: boolean) => {
      if (uid) changes.set(uid, (changes.get(uid) ?? 0) + 1);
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
