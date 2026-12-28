"use client";

import Link from "next/link";
import { useState } from "react";
import LegalDoc, { type LegalKind } from "@/components/LegalDoc";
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
      <PageTop title="Terms and privacy" />
      <div className={s.scroll}>
        <div className={s.segmented} role="tablist" aria-label="Document">
          {TABS.map((t) => (
            <button key={t.kind} type="button" role="tab" aria-selected={doc === t.kind} className={s.segment} onClick={() => setDoc(t.kind)}>
              {t.tab}
            </button>
          ))}
        </div>
        <div style={{ marginTop: 18 }} role="tabpanel">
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
