"use client";

import Link from "next/link";
import { useBack } from "@/components/AppProviders";
import shell from "@/components/AppShell.module.css";
import LegalDoc, { LEGAL_TITLES, type LegalKind } from "@/components/LegalDoc";
import s from "../settings/Pages.module.css";

/**
 * /terms and /privacy (Dec 28): public pages, signed in or out, in the frame Settings' signed-out pages use. A round
 * Back on a phone (Home when there's nowhere to go back to) and a link to the other policy at the end.
 */
export default function LegalPage({ kind }: { kind: LegalKind }) {
  const back = useBack();
  const other: LegalKind = kind === "terms" ? "privacy" : "terms";
  return (
    <main className={`${shell.screen} ${s.frame}`} data-wide data-alone>
      <div className={s.pane}>
        <header className={s.top}>
          <button type="button" className={s.back} onClick={() => back("/")} aria-label="Back">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M14.5 5.5L8 12l6.5 6.5" />
            </svg>
          </button>
          <h1 className={s.title}>{LEGAL_TITLES[kind]}</h1>
          <span />
        </header>
        <div className={s.scroll}>
          <LegalDoc kind={kind} title={false} />
          <p style={{ margin: "24px 0 0", fontSize: 14 }}>
            <Link href={`/${other}`} style={{ color: "var(--c-link)" }}>
              Read the {LEGAL_TITLES[other].replace("Tundra ", "")}
            </Link>
          </p>
        </div>
      </div>
    </main>
  );
}
