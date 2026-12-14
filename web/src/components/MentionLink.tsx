"use client";

import Link from "next/link";
import { useEffect, useSyncExternalStore } from "react";
import { createClient } from "@/lib/supabase/client";
import { profilePath } from "@/lib/links";

/**
 * An @mention in a Stack (lib/mentions.ts), shown under the account's current username and linked to their profile.
 * Mentions are kept by account, so a username changed since it was written shows the new one. An account that's been
 * deleted, or that the viewer can't see (blocked either way: row-level security), shows the words written, unlinked.
 * Until the lookup answers (and on the server), it shows the username written, linked: old usernames forward to the
 * current profile.
 */

// id → current username, or null when the viewer can't see the account. Looked up in batches, once per page load.
const known = new Map<string, string | null>();
const waiting = new Set<string>();
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | null = null;

function lookUp(id: string) {
  if (known.has(id) || waiting.has(id)) return;
  waiting.add(id);
  timer ??= setTimeout(async () => {
    timer = null;
    const ids = [...waiting];
    waiting.clear();
    const { data, error } = await createClient().from("profiles").select("id,handle").in("id", ids);
    // A failed lookup leaves them as written (tried again on the next page load).
    if (error) return;
    const found = new Map((data ?? []).map((p) => [p.id as string, p.handle as string]));
    for (const i of ids) known.set(i, found.get(i) ?? null);
    listeners.forEach((fn) => fn());
  }, 30);
}

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};

export default function MentionLink({ id, handle }: { id: string; handle: string }) {
  useEffect(() => lookUp(id), [id]);
  const current = useSyncExternalStore(
    subscribe,
    () => (known.has(id) ? known.get(id)! : handle),
    () => handle,
  );
  if (current === null) return <>@{handle}</>;
  return (
    <Link className="mention-link" href={profilePath(current)} onClick={(e) => e.stopPropagation()} aria-label={`@${current}, profile`}>
      @{current}
    </Link>
  );
}
