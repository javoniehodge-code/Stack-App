"use client";

import { useState } from "react";
import { Chevron } from "../parts";
import PageTop from "../PageTop";
import s from "../Pages.module.css";
import { SUPPORT_EMAIL } from "../support";

/** Section headings only: the text comes from a lawyer, so none is written here (settings pack). */
const DOCS = {
  terms: {
    tab: "Terms",
    title: "Terms of Service",
    sections: ["Using Tundra", "Your account", "What you post", "Things that aren't allowed", "Ending your account", "Contact us"],
  },
  privacy: {
    tab: "Privacy",
    title: "Privacy Policy",
    sections: ["What we collect", "How we use it", "Who can see what", "Your choices", "Keeping and deleting your data", "Contact us"],
  },
} as const;
type Doc = keyof typeof DOCS;

/** Terms and privacy (settings pack 03 · 7): a Terms / Privacy switch, the placeholder notice and each section. */
export default function TermsScreen() {
  const [doc, setDoc] = useState<Doc>("terms");
  const [open, setOpen] = useState<string | null>(null);
  const d = DOCS[doc];
  return (
    <>
      <PageTop title="Terms and privacy" />
      <div className={s.scroll}>
        <div className={s.segmented} role="tablist" aria-label="Document">
          {(Object.keys(DOCS) as Doc[]).map((k) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={doc === k}
              className={s.segment}
              onClick={() => {
                setDoc(k);
                setOpen(null);
              }}
            >
              {DOCS[k].tab}
            </button>
          ))}
        </div>
        <h3 className={s.docTitle}>{d.title}</h3>
        <div className={s.docDate}>Last updated: date to come</div>
        <div className={s.placeholder}>Placeholder. The real text needs a lawyer&apos;s review before launch.</div>
        <div className={s.section}>On this page</div>
        <div className={s.group}>
          {d.sections.map((title, i) => {
            const name = `${i + 1}. ${title}`;
            const isOpen = open === name;
            const contact = i === d.sections.length - 1;
            return (
              <div key={name} className={s.faq}>
                <button type="button" className={s.faqQ} aria-expanded={isOpen} data-open={isOpen || undefined} onClick={() => setOpen(isOpen ? null : name)}>
                  <span>{name}</span>
                  <Chevron />
                </button>
                {isOpen && (
                  <p className={s.faqA}>
                    {contact ? (
                      <>
                        Write to us at <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.
                      </>
                    ) : (
                      "This section's text comes after the lawyer's review."
                    )}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}
