"use client";

import { useEffect } from "react";

/**
 * While a sheet or dialog (anything with aria-modal="true") is on the page, the page behind it stays still:
 * `data-modal-open` on <html> turns its scrolling off (globals.css). This used to be the CSS rule
 * `html:has([aria-modal="true"])`, but Safari (27.2, Responsive Design Mode, Dec 16) sometimes kept applying it after
 * the sheet was gone, so the page wouldn't scroll until something else changed. An attribute on <html> itself is
 * always restyled, so the app sets and clears it here, from the page's own changes.
 */
export function useModalScrollLock() {
  useEffect(() => {
    const html = document.documentElement;
    const sync = () => html.toggleAttribute("data-modal-open", !!document.querySelector('[aria-modal="true"]'));
    sync();
    const watch = new MutationObserver(sync);
    watch.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["aria-modal"] });
    return () => {
      watch.disconnect();
      html.removeAttribute("data-modal-open");
    };
  }, []);
}
