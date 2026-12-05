"use client";

import { useCallback, useEffect, useRef } from "react";

const HOLD_MS = 450;
const SLOP = 8;

/**
 * Press and hold (P6; 02 §1.5): holding a tile for 450 ms calls `onHold(id)`. Moving more than 8 px first is a scroll
 * and cancels it. Right-click does the same at once. The click that ends a hold (or follows a right-click) doesn't
 * open the tile: check `swallowed()` in its click handler.
 *
 * As in the editor's drag (create flow V4), each gesture has a number: lifting, a cancelled pointer, Escape, leaving
 * the window or the page, and unmounting end it, so a timer left from an old gesture can never open anything.
 *
 * `throughLinks`: holding a link inside works too (a Stack page's pick and its link pills, Phase 4); the link's own
 * click after a hold is then swallowed.
 */
export function useHold(onHold: (id: string) => void, { throughLinks = false }: { throughLinks?: boolean } = {}) {
  const latest = useRef(onHold);
  useEffect(() => {
    latest.current = onHold;
  });
  const press = useRef<{ x: number; y: number; timer: ReturnType<typeof setTimeout> } | null>(null);
  const gesture = useRef(0);
  const swallowUntil = useRef(0);

  const stop = useCallback(() => {
    gesture.current++;
    if (press.current) clearTimeout(press.current.timer);
    press.current = null;
  }, []);
  const fire = useCallback((id: string) => {
    // The release (and a click that some browsers send after a long touch) isn't a tap on the tile.
    swallowUntil.current = Date.now() + 700;
    navigator.vibrate?.(8);
    latest.current(id);
  }, []);

  useEffect(() => {
    const move = (e: PointerEvent) => {
      const p = press.current;
      if (p && Math.hypot(e.clientX - p.x, e.clientY - p.y) > SLOP) stop();
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && stop();
    const hidden = () => document.visibilityState === "hidden" && stop();
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
    window.addEventListener("scroll", stop, true);
    window.addEventListener("keydown", key);
    window.addEventListener("blur", stop);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
      window.removeEventListener("scroll", stop, true);
      window.removeEventListener("keydown", key);
      window.removeEventListener("blur", stop);
      document.removeEventListener("visibilitychange", hidden);
      stop();
    };
  }, [stop]);

  /** Handlers for one tile. */
  const bind = useCallback(
    (id: string) => ({
      onPointerDown: (e: React.PointerEvent) => {
        if (e.pointerType === "mouse" && e.button !== 0) return;
        // A button inside the tile (⋯, the bookmark) keeps its own taps.
        const hit = (e.target as HTMLElement).closest(throughLinks ? "button" : "button, a");
        if (hit && hit !== e.currentTarget) return;
        stop();
        const g = gesture.current;
        press.current = { x: e.clientX, y: e.clientY, timer: setTimeout(() => g === gesture.current && (press.current = null, fire(id)), HOLD_MS) };
      },
      onContextMenu: (e: React.MouseEvent) => {
        e.preventDefault();
        // A long touch also sends contextmenu on some phones: one sheet, not two.
        if (Date.now() < swallowUntil.current) return;
        stop();
        fire(id);
      },
    }),
    [fire, stop, throughLinks],
  );

  return { bind, swallowed: () => Date.now() < swallowUntil.current };
}
