"use client";

import { useBack } from "@/components/AppProviders";
import s from "./Pages.module.css";

/**
 * A Settings page's top (settings pack): on a phone, a round Back and the title centred; on desktop, the title alone
 * at the top of its column (the list's is the bigger "Settings").
 */
export default function PageTop({ title, menu }: { title: string; menu?: boolean }) {
  const back = useBack();
  return (
    <header className={s.top} data-menu={menu || undefined}>
      <button type="button" className={s.back} onClick={() => back(menu ? "/" : "/settings")} aria-label="Back">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M14.5 5.5L8 12l6.5 6.5" />
        </svg>
      </button>
      {menu ? <h1 className={s.title}>{title}</h1> : <h2 className={s.title}>{title}</h2>}
      <span />
    </header>
  );
}
