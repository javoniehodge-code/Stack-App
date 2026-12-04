"use client";

import { useEffect } from "react";

/**
 * How the Stack page's action bar gets out of the way while you scroll (owner, Dec 4). One setting, so it's easy to
 * change:
 * - "follow": it moves with your scroll, like Safari's own toolbar: down as you scroll down, back up as you scroll
 *   up; stopped halfway, it eases the rest of the way.
 * - "scrollStop": it eases away while you scroll and back a moment after you stop.
 * - "never": it stays on screen.
 */
export const BAR_HIDE: "follow" | "scrollStop" | "never" = "follow";

// How long without a scroll counts as stopped (where the browser has no scrollend event), and the easing used when
// it settles. Reduce Motion: it fades out and in instead of moving.
const STOP_MS = 140;
const SETTLE = "transform 260ms cubic-bezier(0.22, 1, 0.36, 1), opacity 200ms ease";

/**
 * Moves the dock (`dock`: the action bar and the frame below it) with the page's scroll. It always shows at the top
 * and rises in step with the last of the scroll at the end, where it's the card's real bottom edge; keyboard focus
 * inside it brings it back. Writes the dock's style directly (no re-render per frame).
 */
export function useBarHide(enabled: boolean, dock: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = dock.current;
    if (!enabled || !el || BAR_HIDE === "never") return;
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
  }, [enabled, dock]);
}
