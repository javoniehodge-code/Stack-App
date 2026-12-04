"use client";

import { createContext, useContext } from "react";
import { createPortal } from "react-dom";

/**
 * Where a sheet opened from inside a moving box is drawn. The Stack page's action bar moves (it slides out of the way,
 * Dec 4), and a box that moves (a transform) becomes the frame for any pinned (`position: fixed`) sheet inside it, so
 * Share and Repost would cover only the bar. The Stack page provides a spot outside it; elsewhere sheets stay where
 * they are. A portal keeps the sheet in the same React tree, so focus, Back and Escape behave as before.
 */
const OverlayHostContext = createContext<HTMLElement | null>(null);
export const OverlayHostProvider = OverlayHostContext.Provider;

export function InOverlayHost({ children }: { children: React.ReactNode }) {
  const host = useContext(OverlayHostContext);
  return host ? createPortal(children, host) : <>{children}</>;
}
