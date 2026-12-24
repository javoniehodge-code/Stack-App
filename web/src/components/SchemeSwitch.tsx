"use client";

import { useEffect, useId, useState } from "react";
import { LOOK_EVENT, currentScheme, setScheme as saveScheme, type Scheme } from "@/lib/look";
import s from "./SchemeSwitch.module.css";

/**
 * The plain look's light/dark switch (Javonie, Dec 15: in place of pack 01's "14" ring, "an icon that shows sun to
 * moon", the bridge between the white and black palettes). A sun in white; tapping it pulls in the moon's shadow and
 * tucks the rays away as the page turns black, and back again. Kept in this browser, like Settings → Appearance.
 * With `row` (the desktop sidebar, Javonie Dec 24) it's drawn as a sidebar menu row, the icon then the word "Theme",
 * with the row's own classes (TabBar.tsx) in place of the round button's.
 */
export default function SchemeSwitch({ row }: { row?: { className: string; icon: string; label: string } }) {
  const [scheme, setScheme] = useState<Scheme>("light");
  // Its own mask id: the switch can be on screen twice (Home's top bar and the desktop sidebar).
  const mask = `scheme-moon-${useId().replace(/:/g, "")}`;
  useEffect(() => {
    const sync = () => setScheme(currentScheme());
    sync();
    window.addEventListener(LOOK_EVENT, sync);
    return () => window.removeEventListener(LOOK_EVENT, sync);
  }, []);
  const dark = scheme === "dark";
  const label = dark ? "Switch to light" : "Switch to dark";
  const flip = () => saveScheme(dark ? "light" : "dark");
  const glyph = (
    <svg className={s.icon} width="22" height="22" viewBox="0 0 24 24" aria-hidden>
      <mask id={mask}>
        <rect width="24" height="24" fill="#fff" />
        <circle className={s.shadow} cx="18" cy="6" r="7.5" fill="#000" />
      </mask>
      <circle className={s.disc} cx="12" cy="12" r="5" fill="currentColor" mask={`url(#${mask})`} />
      <g className={s.rays} stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        <path d="M12 1.5v2.2M12 20.3v2.2M1.5 12h2.2M20.3 12h2.2M4.6 4.6l1.5 1.5M17.9 17.9l1.5 1.5M4.6 19.4l1.5-1.5M17.9 6.1l1.5-1.5" />
      </g>
    </svg>
  );
  if (row)
    return (
      <button type="button" className={row.className} data-dark={dark || undefined} aria-label={label} title="Theme" onClick={flip}>
        <span className={`${row.icon} ${s.rowIcon}`}>{glyph}</span>
        <span className={row.label}>Theme</span>
      </button>
    );
  return (
    <button type="button" className={s.switch} data-dark={dark || undefined} aria-label={label} onClick={flip}>
      {glyph}
    </button>
  );
}
