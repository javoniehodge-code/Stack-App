/**
 * Adds a history entry for a new address on the same page (a profile tab), without asking the server again.
 * window.history.pushState(null, ...) does that too, but Next then stores the old address's search with the new entry,
 * and after Back lands on such an entry its next navigation to the same page did nothing (Dec 31: Lists, Saved, Back,
 * Explore, then the sidebar's Profile stayed on Explore). So the entry gets Next's own state with the new search, and
 * Next is told about the address with a replaceState (which keeps that state and updates useSearchParams).
 */
export function pushAddress(to: string) {
  const state = window.history.state as { __NA?: boolean; __PRIVATE_NEXTJS_INTERNALS_TREE?: { tree: unknown; renderedSearch: string } } | null;
  const internal = state?.__PRIVATE_NEXTJS_INTERNALS_TREE;
  if (!state?.__NA || !internal) {
    window.history.pushState(null, "", to);
    return;
  }
  const search = new URL(to, window.location.href).search;
  window.history.pushState({ __NA: true, __PRIVATE_NEXTJS_INTERNALS_TREE: { ...internal, renderedSearch: search } }, "", to);
  window.history.replaceState(null, "", to);
}
