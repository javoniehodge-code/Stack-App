"use client";

import Link from "next/link";
import { useBack } from "@/components/AppProviders";
import t from "./Team.module.css";

export type InboxCounts = { reports: number; feedback: number } | null;

/** The round Back used across the app (Settings, Stack, list pages). */
export function RoundBack({ fallback }: { fallback: string }) {
  const back = useBack();
  return (
    <button type="button" className={t.back} onClick={() => back(fallback)} aria-label="Back">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M14.5 5.5L8 12l6.5 6.5" />
      </svg>
    </button>
  );
}

/**
 * The Team inbox's top (team inbox pack, Dec 29): Back, "Team inbox", the Reports / Feedback switch with the open
 * items in each, and the side's filters (right of the switch on desktop, under it on a phone). Switching and filtering
 * replace the page in history, so Back leaves the inbox instead of stepping through every filter.
 */
export default function TeamTop({ side, counts, filters, filter }: { side: "reports" | "feedback"; counts: InboxCounts; filters: { key: string; label: string; href: string }[]; filter: string }) {
  const sides = [
    {
      key: "reports",
      label: "Reports",
      href: "/admin/reports",
      n: counts?.reports,
    },
    {
      key: "feedback",
      label: "Feedback",
      href: "/admin/feedback",
      n: counts?.feedback,
    },
  ] as const;
  return (
    <header>
      <div className={t.head}>
        <RoundBack fallback="/settings" />
        <h1 className={t.title}>Team inbox</h1>
      </div>
      <div className={t.bar}>
        <nav className={t.switch} aria-label="Team inbox">
          {sides.map((s) => (
            <Link key={s.key} href={s.href} replace className={t.switchItem} aria-current={side === s.key ? "page" : undefined}>
              {s.label}
              {typeof s.n === "number" && (
                <span className={t.count}>
                  <span aria-hidden>{s.n}</span>
                  <span className="sr-only">, {s.key === "reports" ? `${s.n} open` : `${s.n} new`}</span>
                </span>
              )}
            </Link>
          ))}
        </nav>
        <nav className={t.filters} aria-label={side === "reports" ? "Filter reports" : "Filter feedback"}>
          {filters.map((f) => (
            <Link key={f.key} href={f.href} replace className={t.filter} aria-current={filter === f.key ? "page" : undefined}>
              {f.label}
            </Link>
          ))}
        </nav>
      </div>
    </header>
  );
}
