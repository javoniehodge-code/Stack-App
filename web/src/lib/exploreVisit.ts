// Kept between visits to Explore in this tab, so Back lands where you left off: how far Explore was scrolled and
// whether all 20 categories were open (`returning`: a search or category was opened from Explore), and where the
// search or category on screen was opened from: Explore itself, or Home's Categories (desktop). In both cases Back goes
// back in the history to it; opened from a link, Back replaces it with Explore.
export const visit = { savedScroll: 0, savedAllCats: false, returning: false, openedFromExplore: false, openedFromHome: false };

/** Leaving Explore for a search or category opened from it. */
export function leaveExplore(scroll: number) {
  visit.savedScroll = scroll;
  visit.returning = true;
  visit.openedFromExplore = true;
  visit.openedFromHome = false;
}
/** A category opened from Home's Categories (desktop pack 01): Back returns to Home, not to an earlier Explore. */
export function openFromHome() {
  visit.returning = false;
  visit.openedFromExplore = false;
  visit.openedFromHome = true;
}
/** Back on Explore: the scroll to restore, if coming back from a search or category (then forgotten). */
export function backOnExplore() {
  const scroll = visit.returning ? visit.savedScroll : null;
  visit.returning = false;
  visit.openedFromExplore = false;
  visit.openedFromHome = false;
  return scroll;
}
export function rememberAllCats(v: boolean) {
  visit.savedAllCats = v;
}
