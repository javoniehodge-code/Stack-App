"use client";

import { useEffect } from "react";

/**
 * While a screen is open, the page's base background is `color` (Dec 4): on a phone the browser paints the space
 * under its toolbars, by the home indicator and the bounce past either end from it, so a Stack's colour reaches every
 * edge instead of the app's cream. Leaving restores it. (The theme colour, for the status bar and toolbar tint, comes
 * from the Stack route's generateViewport.)
 */
export function usePageColor(color: string | null) {
  useEffect(() => {
    // The plain look keeps the page white or black to every edge (the Stack's colour is only a strip at the top).
    if (!color || document.documentElement.dataset.look === "plain") return;
    const html = document.documentElement, body = document.body;
    const before = { html: html.style.background, body: body.style.background };
    html.style.background = color;
    body.style.background = color;
    return () => {
      html.style.background = before.html;
      body.style.background = before.body;
    };
  }, [color]);
}
