"use client";

import Link from "next/link";
import SettingsHeader from "@/app/settings/SettingsHeader";
import shell from "@/components/AppShell.module.css";
import { CASE_STATUSES, reasonLabel, statusLabel, type CaseSummary } from "@/lib/reports";
import { contentTitle, StateBadge, When } from "./parts";
import a from "./Admin.module.css";

const TYPE = { stack: "Stack", comment: "Comment", profile: "Profile" } as const;

/** The reports inbox: one row per reported target (its reports grouped), newest report first. */
export default function Inbox({ cases, status, failed }: { cases: CaseSummary[]; status: string | null; failed: boolean }) {
  const tabs = [{ key: null, label: "Open" }, ...CASE_STATUSES];
  return (
    <main className={shell.screen} data-admin>
      <SettingsHeader title="Reports">
        <nav className={a.tabs} aria-label="Filter by status">
          {tabs.map((t) => (
            <Link key={t.key ?? "open"} href={t.key ? `/admin/reports?status=${t.key}` : "/admin/reports"} className={a.tab} aria-current={status === t.key ? "page" : undefined}>
              {t.label}
            </Link>
          ))}
        </nav>
      </SettingsHeader>
      <div className={a.scroll}>
        {failed ? (
          <div className={a.empty} role="alert">
            Couldn&apos;t load reports. Pull to refresh or try again.
          </div>
        ) : cases.length === 0 ? (
          <div className={a.empty}>{status ? `No ${statusLabel(status).toLowerCase()} reports.` : "No open reports. All caught up."}</div>
        ) : (
          <ul className={a.list}>
            {cases.map((c) => (
              <li key={c.id}>
                <Link href={`/admin/reports/${c.id}`} className={a.caseRow}>
                  <div className={a.caseTop}>
                    <span className={a.type}>{TYPE[c.target_type]}</span>
                    <StateBadge state={c.state} />
                    <span className={a.status} data-status={c.status}>
                      {statusLabel(c.status)}
                    </span>
                  </div>
                  <div className={a.caseTitle}>{contentTitle(c.target_type, c.summary)}</div>
                  <div className={a.caseMeta}>
                    {c.report_count} {c.report_count === 1 ? "report" : "reports"} · {(c.reasons ?? []).map(reasonLabel).join(", ")}
                  </div>
                  <div className={a.caseMeta}>
                    {c.owner?.handle ? `@${c.owner.handle}` : (c.owner?.name ?? "Unknown account")} · last reported <When at={c.last_report_at} />
                    {c.assignee?.handle ? ` · assigned to @${c.assignee.handle}` : ""}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </main>
  );
}
