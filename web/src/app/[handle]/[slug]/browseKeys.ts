"use client";

import { useEffect, useLayoutEffect, useRef } from "react";

/** ← → on a keyboard, when nothing else wants them (a text box, a sheet or menu). Shared by Stacks and lists. */
export function useArrowKeys(on: boolean, prev: () => void, next: () => void) {
  const go = useRef({ prev, next });
  useEffect(() => {
    go.current = { prev, next };
  });
  useEffect(() => {
    if (!on) return;
    const onKey = (e: KeyboardEvent) => {
      if (document.documentElement.style.overflow === "hidden" || e.altKey || e.metaKey || e.ctrlKey || e.shiftKey) return;
      const el = e.target as HTMLElement | null;
      if (el?.closest("input, textarea, select, [contenteditable=true], [role=dialog]")) return;
      // Not while picks are being selected on a Stack (its arrows are hidden then too).
      if (document.querySelector("[data-stack-page][data-selecting]")) return;
      if (e.key === "ArrowRight") go.current.next();
      else if (e.key === "ArrowLeft") go.current.prev();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [on]);
}

/**
 * Another one shown (`cur`): at its top, at once. Any glide still going is stopped first (on a phone it would carry on
 * over the new page). The first one shown keeps the page's own scroll.
 */
export function useTopOnChange(cur: string) {
  const first = useRef(cur);
  useLayoutEffect(() => {
    if (cur === first.current) return;
    first.current = "";
    const html = document.documentElement;
    const before = html.style.overflow;
    html.style.overflow = "hidden";
    window.scrollTo(0, 0);
    const f = requestAnimationFrame(() => {
      html.style.overflow = before;
      window.scrollTo(0, 0);
    });
    return () => {
      cancelAnimationFrame(f);
      html.style.overflow = before;
    };
  }, [cur]);
}
