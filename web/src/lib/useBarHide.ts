"use client";

import { useEffect, useState } from "react";

/**
 * When the Stack page's action bar gets out of the way while you scroll (owner, Dec 4). One setting, so it's easy to
 * change: "scrollUp" hides it as you scroll down and brings it back as soon as you scroll up (Safari's toolbar);
 * "scrollStop" hides it while you scroll and brings it back a moment after you stop; "never" keeps it on screen.
 */
export const BAR_HIDE: "scrollUp" | "scrollStop" | "never" = "scrollUp";

// How far the page moves before the bar reacts (ignores tiny jitters), how long "stopped" is, and the margin at the
// top and the end of the page where the bar always shows (at the end it's the card's real bottom edge).
const STEP = 8;
const STOP_MS = 250;
const EDGE = 24;

/** Whether the bar is hidden right now. Off (always false) when `enabled` is false or BAR_HIDE is "never". */
export function useBarHide(enabled: boolean, bar: React.RefObject<HTMLElement | null>) {
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    if (!enabled || BAR_HIDE === "never") return;
    let last = window.scrollY;
    let timer = 0;
    const onScroll = () => {
      const y = window.scrollY;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      const atEdge = y <= EDGE || y >= max - EDGE;
      // Never while you're using it with the keyboard (a tap leaves no visible focus, so it still hides after Like).
      const focused = !!bar.current?.querySelector(":focus-visible");
      if (atEdge || focused) {
        last = y;
        window.clearTimeout(timer);
        setHidden(false);
        return;
      }
      if (BAR_HIDE === "scrollStop") {
        if (Math.abs(y - last) >= STEP) setHidden(true);
        last = y;
        window.clearTimeout(timer);
        timer = window.setTimeout(() => setHidden(false), STOP_MS);
        return;
      }
      if (y - last >= STEP) setHidden(true);
      else if (last - y >= STEP) setHidden(false);
      else return;
      last = y;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.clearTimeout(timer);
    };
  }, [enabled, bar]);
  return hidden;
}
