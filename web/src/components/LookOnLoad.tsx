"use client";

import { useLayoutEffect } from "react";
import { LOOK_SCRIPT } from "@/lib/look";

/**
 * Runs the look script once on a page whose first HTML was Next's error shell (a 404 from notFound()): that shell
 * doesn't carry the layout's <head> script, and a script React adds later never runs, so the page would miss its look and scheme.
 */
export default function LookOnLoad() {
  useLayoutEffect(() => {
    // Our own constant, the same text the layout puts in <head>.
    new Function(LOOK_SCRIPT)();
  }, []);
  return null;
}
