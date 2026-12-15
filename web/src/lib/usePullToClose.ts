"use client";

import { useEffect, useRef } from "react";

/** The nearest scrolling box between `from` and `root` (the list a drag started in), if any. */
function scrollerOf(from: EventTarget | null, root: HTMLElement): HTMLElement | null {
  for (let n = from instanceof HTMLElement ? from : null; n && n !== root; n = n.parentElement) {
    const o = getComputedStyle(n).overflowY;
    if ((o === "auto" || o === "scroll") && n.scrollHeight > n.clientHeight) return n;
  }
  return null;
}

/**
 * Pull a bottom sheet down to close it (Javonie, Dec 15: "same motion as on Instagram"). A drag that starts anywhere
 * on the sheet and goes down moves the sheet with the finger; from inside a list it only starts once the list is at
 * its top, so ordinary scrolling still works. Let go past a quarter of the sheet (at most 120px), or with a quick
 * flick, and it slides away and `close` runs; otherwise it springs back. Typing fields never start a drag.
 */
export function usePullToClose(sheet: React.RefObject<HTMLElement | null>, open: boolean, close: () => void) {
  // The latest close, so a re-render mid-drag doesn't restart the listeners.
  const closeRef = useRef(close);
  useEffect(() => {
    closeRef.current = close;
  });
  useEffect(() => {
    if (!open) return;
    const el = sheet.current;
    if (!el) return;
    let tracking = false;
    let dragging = false;
    let startY = 0;
    let startT = 0;
    let dy = 0;
    let scroller: HTMLElement | null = null;
    let timer = 0;

    const begin = (y: number, target: EventTarget | null) => {
      if (target instanceof Element && target.closest("input, textarea, select, [contenteditable]")) return;
      tracking = true;
      dragging = false;
      startY = y;
      dy = 0;
      scroller = scrollerOf(target, el);
    };
    const move = (y: number, ev: Event) => {
      if (!tracking) return;
      if (!dragging) {
        const d = y - startY;
        if (Math.abs(d) < 6) return;
        // Up, or down inside a list that can still scroll up: that's scrolling, not closing.
        if (d < 0 || (scroller && scroller.scrollTop > 0)) {
          tracking = false;
          return;
        }
        dragging = true;
        window.getSelection()?.removeAllRanges();
        startY = y;
        startT = performance.now();
        el.style.transition = "none";
      }
      dy = Math.max(0, y - startY);
      if (ev.cancelable) ev.preventDefault();
      el.style.transform = `translateY(${dy}px)`;
    };
    const end = () => {
      if (!tracking) return;
      tracking = false;
      if (!dragging) return;
      dragging = false;
      const speed = dy / Math.max(1, performance.now() - startT);
      el.style.transition = "transform 0.22s ease";
      if (dy > Math.min(120, el.offsetHeight / 4) || (dy > 24 && speed > 0.6)) {
        el.style.transform = `translateY(${el.offsetHeight + 40}px)`;
        timer = window.setTimeout(() => closeRef.current(), 200);
      } else {
        el.style.transform = "";
      }
    };

    const onTouchStart = (e: TouchEvent) => e.touches.length === 1 && begin(e.touches[0].clientY, e.target);
    const onTouchMove = (e: TouchEvent) => move(e.touches[0].clientY, e);
    // A mouse (desktop, tests); touches come through the touch events above.
    const onPointerDown = (e: PointerEvent) => e.pointerType === "mouse" && e.button === 0 && begin(e.clientY, e.target);
    const onPointerMove = (e: PointerEvent) => e.pointerType === "mouse" && move(e.clientY, e);
    const onPointerUp = (e: PointerEvent) => e.pointerType === "mouse" && end();
    // With a mouse, a press-and-drag would otherwise select text, and the next drag would pick that text up (the
    // browser's own drag and drop) instead of moving the sheet.
    const onSelect = (e: Event) => tracking && e.preventDefault();
    // A drag shouldn't end as a click on whatever is under the pointer.
    const onClick = (e: MouseEvent) => {
      if (el.style.transform) {
        e.stopPropagation();
        e.preventDefault();
      }
    };

    el.addEventListener("touchstart", onTouchStart, { passive: true });
    el.addEventListener("touchmove", onTouchMove, { passive: false });
    el.addEventListener("touchend", end);
    el.addEventListener("touchcancel", end);
    el.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    el.addEventListener("click", onClick, true);
    el.addEventListener("selectstart", onSelect);
    el.addEventListener("dragstart", onSelect);
    window.addEventListener("pointercancel", end);
    return () => {
      window.clearTimeout(timer);
      el.removeEventListener("touchstart", onTouchStart);
      el.removeEventListener("touchmove", onTouchMove);
      el.removeEventListener("touchend", end);
      el.removeEventListener("touchcancel", end);
      el.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      el.removeEventListener("click", onClick, true);
      el.removeEventListener("selectstart", onSelect);
      el.removeEventListener("dragstart", onSelect);
      window.removeEventListener("pointercancel", end);
    };
  }, [sheet, open]);
}
