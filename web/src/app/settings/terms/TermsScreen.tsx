"use client";

import Link from "next/link";
import { useState } from "react";
import LegalDoc, { type LegalKind } from "@/components/LegalDoc";
import { PAGES } from "../SettingsFrame";
import PageTop from "../PageTop";
import s from "../Pages.module.css";

const TABS: { kind: LegalKind; tab: string }[] = [
  { kind: "terms", tab: "Terms" },
  { kind: "privacy", tab: "Privacy" },
];

/** Terms and privacy (settings pack 03 · 7): a Terms / Privacy switch over the same text as /terms and /privacy. */
export default function TermsScreen() {
  const [doc, setDoc] = useState<LegalKind>("terms");
  return (
    <>
      {/* The switch sits beside the title on desktop and stays put while the text scrolls (settings desktop pack). */}
      <PageTop
        title="Terms and privacy"
        wideTitle={PAGES.terms.title}
        side={
          <div className={s.segmented} role="tablist" aria-label="Document">
            {TABS.map((t) => (
              <button key={t.kind} type="button" role="tab" aria-selected={doc === t.kind} className={s.segment} onClick={() => setDoc(t.kind)}>
                {t.tab}
              </button>
            ))}
          </div>
        }
      />
      <div className={s.scroll}>
        <div className={s.legal} role="tabpanel">
          <LegalDoc kind={doc} />
          <p style={{ margin: "20px 0 0", fontSize: 14 }}>
            <Link href={`/${doc}`} style={{ color: "var(--c-link)" }}>
              Open as its own page
            </Link>
          </p>
        </div>
      </div>
    </>
  );
}
