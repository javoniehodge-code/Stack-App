"use client";

import { useEffect, useState } from "react";
import { FOCUSABLE } from "@/components/AuthSheet";

/**
 * Keeps keyboard focus inside an open sheet (Tab and Shift+Tab wrap; Escape closes). Focus starts on the sheet itself
 * (no ring on a row after a touch, and Tab reaches the first row that works). When the sheet goes, focus goes back to
 * what had it before (the tile), unless something else took it meanwhile.
 */
export function useSheetFocus(box: React.RefObject<HTMLElement | null>, close: () => void) {
  // What had focus when the sheet first rendered: kept across an effect re-run (React's development double run would
  // otherwise take the sheet itself for the opener, and focus was lost on closing).
  const [opener] = useState(() => (typeof document === "undefined" ? null : (document.activeElement as HTMLElement | null)));
  useEffect(() => {
    box.current?.focus({ preventScroll: true });
    return () => {
      const now = document.activeElement;
      // Back to the opener without scrolling the page (see BackOverlay).
      if (opener?.isConnected && (!now || now === document.body || !now.isConnected)) opener.focus({ preventScroll: true });
    };
  }, [box, opener]);
  return (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      close();
      return;
    }
    if (e.key !== "Tab") return;
    const items = Array.from(box.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []).filter((el) => !el.hasAttribute("disabled") && el.getAttribute("aria-disabled") !== "true");
    if (!items.length) return;
    const first = items[0], last = items[items.length - 1];
    // From the sheet itself, Tab goes to the first row that works.
    if (document.activeElement === box.current) {
      e.preventDefault();
      (e.shiftKey ? last : first).focus();
    } else if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };
}
