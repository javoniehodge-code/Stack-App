"use client";

import type { ReactNode } from "react";
import { useAuth, useBack, useBackOut } from "@/components/AppProviders";
import s from "./Pages.module.css";

/**
 * A Settings page's top (settings pack): on a phone, a round Back and the title centred; on desktop, the title alone
 * at the top of its panel (the list's is the bigger "Settings"). `wideTitle` is the panel's title on desktop when it
 * differs from the phone's: the panel's title matches the setting's name in the list (settings desktop pack). `side`
 * sits beside the title on desktop (Terms / Privacy) and under it on a phone. When Settings was opened from your
 * profile, the list has Back on desktop too, straight to the profile whichever settings were opened (Javonie, Dec 31).
 */
export default function PageTop({ title, menu, wideTitle, side }: { title: string; menu?: boolean; wideTitle?: string; side?: ReactNode }) {
  const back = useBack();
  const toProfile = useBackOut("/settings", "/profile");
  const leave = menu ? toProfile : null;
  // Signed out (Help center, Terms), Settings itself asks to sign in, so Back with nowhere to go lands Home.
  const { viewer } = useAuth();
  return (
    <header className={s.top} data-menu={menu || undefined} data-back={leave ? "" : undefined} data-side={side ? "" : undefined}>
      <button type="button" className={s.back} onClick={leave ?? (() => back(menu || !viewer ? "/" : "/settings"))} aria-label="Back">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M14.5 5.5L8 12l6.5 6.5" />
        </svg>
      </button>
      {menu ? (
        <h1 className={s.title}>{title}</h1>
      ) : wideTitle ? (
        <h2 className={s.title}>
          <span className={s.phoneTitle}>{title}</span>
          <span className={s.wideTitle}>{wideTitle}</span>
        </h2>
      ) : (
        <h2 className={s.title}>{title}</h2>
      )}
      <span />
      {side && <div className={s.side}>{side}</div>}
    </header>
  );
}
