"use client";

// The app keeps a page you just left for 30 seconds (staleTimes.dynamic in next.config.ts), so switching back to a tab
// is instant. Your own changes must still show right away: any write to the database marks the kept pages as out of
// date, and the next move to another page reads it fresh (lib/router.ts and FreshAfterChanges).

let dirty = false;

/** Something was written: the kept pages may be out of date. */
export function markChanged() {
  dirty = true;
}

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
