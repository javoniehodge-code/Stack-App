"use client";

import { useEffect } from "react";

/**
 * How the Stack page's action bar gets out of the way while you scroll (owner, Dec 4). One setting, so it's easy to
 * change:
 * - "attach" (owner, Dec 4, after trying "follow"): at the top it's pinned to the bottom of the screen, as the page
 *   first looks; once you scroll down it slides away once and stays at the very end of the card, as its bottom edge,
 *   until you're back at the top, where it slides back in.
 * - "follow": it moves with your scroll, like Safari's own toolbar: down as you scroll down, back up as you scroll
 *   up; stopped halfway, it eases the rest of the way.
 * - "scrollStop": it eases away while you scroll and back a moment after you stop.
 * - "never": it stays on screen.
 */
export const BAR_HIDE: "attach" | "follow" | "scrollStop" | "never" = "attach";

// "attach": within this many pixels of the top counts as the top (a phone's bounce can leave a pixel or two).
const TOP = 4;
// "attach" is for very long Stacks only (owner, Dec 4): one whose whole unfolded page is at most this tall (about two
// phone screens) keeps its bar pinned at the bottom the whole time, no slide; for those you see everything by
// scrolling a little, and the slide away and back looked like a glitch ("Where I'd Get My Next Coffee Table Book",
// 4 picks, is 700 px at phone widths; 15 picks with notes, about 1,800 px).
export const NO_ATTACH_UP_TO = 1400;
const SLIDE_MS = 260;

// How long without a scroll counts as stopped (where the browser has no scrollend event), and the easing used when
// it settles. Reduce Motion: it fades out and in instead of moving.
const STOP_MS = 140;
const SETTLE = "transform 260ms cubic-bezier(0.22, 1, 0.36, 1), opacity 200ms ease";

/**
 * Moves the dock (`dock`: the action bar and the frame below it) with the page's scroll. It always shows at the top
 * and rises in step with the last of the scroll at the end, where it's the card's real bottom edge; keyboard focus
 * inside it brings it back. Writes the dock's style directly (no re-render per frame).
 */
export function useBarHide(enabled: boolean, dock: React.RefObject<HTMLElement | null>, root?: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = dock.current;
    // The plain look's bar stays on screen on every Stack (owner, Dec 15), long or short.
    if (!enabled || !el || BAR_HIDE === "never" || document.documentElement.dataset.look === "plain") return;
    if (BAR_HIDE === "attach") return attach(el, root?.current ?? null);
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let last = window.scrollY;
    // How far the dock is moved down (0: in place; `full()`: out of sight).
    let offset = 0;
    let frame = 0;
    let timer = 0;
    let settling = false;

    // Its own height, plus its shadow, so it clears the bottom of the screen.
    const full = () => el.offsetHeight + 8;
    // At the top it stays; at the end it can't be further down than the scroll left to go.
    const room = () => {
      const y = window.scrollY;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      return Math.max(0, Math.min(full(), y, max - y));
    };
    const apply = (animate: boolean) => {
      if (animate !== settling) {
        el.style.transition = animate ? SETTLE : "none";
        settling = animate;
      }
      const hidden = offset >= full() - 1;
      if (reduced.matches) {
        el.style.transform = "";
        el.style.opacity = hidden ? "0" : "1";
      } else {
        el.style.opacity = "";
        el.style.transform = offset ? `translate3d(0, ${offset}px, 0)` : "";
      }
      el.style.visibility = hidden ? "hidden" : "";
      el.toggleAttribute("data-hidden", hidden);
    };
    const keyboard = () => !!el.querySelector(":focus-visible");

    // Stopped: all the way in or all the way out, whichever is nearer (in, near the top or the end).
    const settle = () => {
      if (BAR_HIDE === "scrollStop" || keyboard()) offset = 0;
      else offset = offset > full() / 2 ? Math.min(full(), room()) : 0;
      if (offset < full() && room() < full()) offset = Math.min(offset, room());
      apply(true);
    };
    const onFrame = () => {
      frame = 0;
      const y = window.scrollY;
      const dy = y - last;
      last = y;
      if (keyboard()) offset = 0;
      else if (BAR_HIDE === "scrollStop") offset = Math.abs(dy) > 2 ? Math.min(full(), room()) : offset;
      // Reduce Motion: no moving with the finger; down hides, up shows (each a fade).
      else if (reduced.matches) offset = dy > 4 ? Math.min(full(), room()) : dy < -4 ? 0 : Math.min(offset, room());
      else offset = Math.max(0, Math.min(offset + dy, room()));
      // While the finger moves it tracks exactly; "scrollStop" and Reduce Motion ease instead.
      apply(BAR_HIDE === "scrollStop" || reduced.matches);
      window.clearTimeout(timer);
      timer = window.setTimeout(settle, STOP_MS);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(onFrame);
    };
    const onEnd = () => {
      window.clearTimeout(timer);
      settle();
    };
    const onFocus = () => {
      if (!keyboard()) return;
      offset = 0;
      apply(true);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("scrollend", onEnd);
    el.addEventListener("focusin", onFocus);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("scrollend", onEnd);
      el.removeEventListener("focusin", onFocus);
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
      el.style.transition = el.style.transform = el.style.opacity = el.style.visibility = "";
    };
  }, [enabled, dock, root]);
}

/**
 * "attach": pinned at the top of the page; scrolled down, it slides away and sits at the end of the card (the dock's
 * own place in the page, `data-attached` turns its pinning off); back at the top, it slides in again. Reduce Motion
 * fades instead. Returns the cleanup.
 *
 * `root`: one Stack among others on the page (Task 9b): "the top" is that Stack's own top reaching the top of the
 * screen, and its height is measured from there.
 */
function attach(el: HTMLElement, root: HTMLElement | null) {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  // How tall the page is unfolded: down to the end of the card and its margin (the dock's own place, whatever it's
  // doing now), not counting the extra that keeps a short page a screen tall.
  const unfolded = () => {
    const wrap = el.parentElement;
    if (!wrap) return Infinity;
    return wrap.getBoundingClientRect().bottom - (root ? root.getBoundingClientRect().top : -window.scrollY);
  };
  // How far past this Stack's top the page is scrolled.
  const scrolled = () => (root ? -root.getBoundingClientRect().top : window.scrollY);
  let attached = false;
  let timer = 0;
  const off = () => (reduced.matches ? { opacity: "0", transform: "" } : { opacity: "", transform: `translate3d(0, ${el.offsetHeight + 8}px, 0)` });
  const set = (o: { opacity: string; transform: string }, animate: boolean) => {
    el.style.transition = animate ? SETTLE : "none";
    el.style.opacity = o.opacity;
    el.style.transform = o.transform;
  };
  const update = () => {
    const down = scrolled() > TOP && unfolded() > NO_ATTACH_UP_TO;
    if (down === attached) return;
    attached = down;
    window.clearTimeout(timer);
    if (down) {
      // Slide out of the bottom of the screen, then take its place at the end of the card.
      set(off(), true);
      timer = window.setTimeout(() => {
        el.toggleAttribute("data-attached", true);
        set({ opacity: "", transform: "" }, false);
      }, SLIDE_MS);
    } else {
      // Pinned again, starting just out of sight, then slide in.
      el.toggleAttribute("data-attached", false);
      set(off(), false);
      void el.offsetHeight;
      set({ opacity: "", transform: "" }, true);
    }
  };
  // Opened already scrolled down (Back to a Stack, a refresh): attached from the start, no slide.
  if (scrolled() > TOP && unfolded() > NO_ATTACH_UP_TO) {
    attached = true;
    el.toggleAttribute("data-attached", true);
  }
  window.addEventListener("scroll", update, { passive: true });
  return () => {
    window.removeEventListener("scroll", update);
    window.clearTimeout(timer);
    el.removeAttribute("data-attached");
    el.style.transition = el.style.transform = el.style.opacity = "";
  };
}
