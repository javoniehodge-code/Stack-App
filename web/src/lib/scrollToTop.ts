/**
 * Scrolls the current screen back to the top (tapping the tab you're on, Dec 4): the page itself, and any box inside
 * <main> that scrolls up and down and isn't at the top. Smooth, or at once with Reduce Motion.
 */
export function scrollToTop() {
  const behavior: ScrollBehavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
  if ((document.scrollingElement?.scrollTop ?? 0) > 0) window.scrollTo({ top: 0, behavior });
  for (const el of document.querySelectorAll<HTMLElement>("main *")) {
    if (el.scrollTop > 0 && /(auto|scroll)/.test(getComputedStyle(el).overflowY)) el.scrollTo({ top: 0, behavior });
  }
}
