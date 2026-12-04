"use client";

import { useEffect, useRef } from "react";
import { useBackClose } from "@/lib/useBackClose";
import { useSheetFocus } from "@/lib/useSheetFocus";

/**
 * A sheet that follows the app's overlay rules: a history entry of its own, so Back closes it without leaving the
 * page, and every other way out steps back over that entry first (useBackClose); Escape closes it and Tab stays
 * inside (useSheetFocus); focus then goes back to `returnTo` (say, the button that opened it). Mount it only while the
 * sheet is open; `children` gets `close` for the sheet's own ways out (Cancel, the backdrop, after an action).
 */
export default function BackOverlay({
  name,
  onClosed,
  returnTo,
  children,
}: {
  /** The history entry's mark: one per kind of sheet. */
  name: string;
  onClosed: () => void;
  returnTo?: React.RefObject<HTMLElement | null>;
  children: (close: (then?: () => void) => void) => React.ReactNode;
}) {
  const close = useBackClose(name, onClosed);
  const box = useRef<HTMLDivElement>(null);
  const keys = useSheetFocus(box, () => close());
  useEffect(
    () => () => {
      const target = returnTo?.current;
      requestAnimationFrame(() => {
        const now = document.activeElement;
        // Without scrolling: the opener can be in a pinned bar whose own place in the page is elsewhere (the Stack
        // page's action bar belongs at the end of the card), and bringing that into view jumped the page (Dec 4).
        if (target?.isConnected && (!now || now === document.body || !now.isConnected)) target.focus({ preventScroll: true });
      });
    },
    [returnTo],
  );
  return (
    <div ref={box} tabIndex={-1} onKeyDown={keys} style={{ outline: "none" }}>
      {children(close)}
    </div>
  );
}
