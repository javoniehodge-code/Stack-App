"use client";

// The app keeps a page you just left for 30 seconds (staleTimes.dynamic in next.config.ts), so switching back to a tab
// is instant. Your own changes must still show right away: any write to the database marks the kept pages as out of
// date, and the next move to another page reads it fresh (lib/router.ts and FreshAfterChanges).

let dirty = false;

/** Something was written: the kept pages may be out of date. */
export function markChanged() {
  dirty = true;
}

// While the editor is open it moves through its own history entries (its Back guard, and the Stack's address once it's
// published), so a Back or forward there isn't a move to another page and mustn't refresh: a refresh puts back the
// address Next.js knows (/new, or a deleted draft's, which then shows "Nothing here") and drops the guard's mark.
let held = 0;

/** Holds the Back/forward refresh (FreshAfterChanges) until the returned function is called. */
export function holdBackRefresh() {
  held++;
  return () => {
    held--;
  };
}

/** Whether a Back/forward refresh is held right now. A change still waiting stays marked for the next move. */
export const backRefreshHeld = () => held > 0;

/** True once after a write (and clears it): the caller refreshes the kept pages. */
export function takeChanged() {
  const was = dirty;
  dirty = false;
  return was;
}

// Database functions that only read. Every other call through /rest/v1 that isn't a GET or HEAD writes something.
// mark_inbox_seen only clears the bell badge, which is read on the device, not kept with a page.
const READ_RPCS = new Set([
  "am_moderator",
  "bucket_page",
  "bucket_tiles",
  "category_stacks",
  "current_handle",
  "following_feed",
  "handle_available",
  "inbox_badge_count",
  "mark_inbox_seen",
  "mod_case",
  "mod_cases",
  "my_blocks",
  "resolve_sign_in_email",
  "search_stacks",
  "viewer_has_password",
]);

/** Whether a request to Supabase changes data that pages show. */
export function isWrite(url: string, method: string) {
  const m = method.toUpperCase();
  if (m === "GET" || m === "HEAD" || m === "OPTIONS") return false;
  const path = url.split("?")[0];
  const rest = path.indexOf("/rest/v1/");
  if (rest < 0) return false;
  const rpc = path.slice(rest + "/rest/v1/".length).match(/^rpc\/([^/]+)/);
  return !rpc || !READ_RPCS.has(rpc[1]);
}

/** fetch for the browser's Supabase client: marks a change when a write starts and again when it ends (a page read
 *  while the write was still on its way is refreshed by the next move). */
export const trackingFetch: typeof fetch = (input, init) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const method = init?.method ?? (input instanceof Request ? input.method : "GET");
  if (!isWrite(url, method)) return fetch(input, init);
  markChanged();
  return fetch(input, init).finally(markChanged);
};
