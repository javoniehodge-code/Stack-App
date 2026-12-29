"use client";

import Link from "next/link";
import shell from "@/components/AppShell.module.css";
import { reasonLabel, statusLabel, type CaseSummary } from "@/lib/reports";
import TeamTop, { type InboxCounts } from "../TeamTop";
import { at, contentTitle, TYPE, TypeIcon, When } from "./parts";
import t from "../Team.module.css";

const FILTERS = [
  { key: "open", label: "Open", href: "/admin/reports" },
  {
    key: "resolved",
    label: "Resolved",
    href: "/admin/reports?status=resolved",
  },
  {
    key: "dismissed",
    label: "Dismissed",
    href: "/admin/reports?status=dismissed",
  },
];

/**
 * The Team inbox's Reports side (team inbox pack, Dec 29): one row per reported thing (its reports grouped), newest
 * report first. Each row: the reason and the type; what the person wrote (the newest message; left out when nobody
 * wrote anything); then the Stack title, comment or profile, who it's by, and the number of reports when there are
 * several. The whole row opens the report.
 */
export default function Inbox({ cases, status, failed, counts }: { cases: CaseSummary[]; status: string | null; failed: boolean; counts: InboxCounts }) {
  return (
    <main className={shell.screen} data-wide data-admin>
      <div className={t.page}>
        <TeamTop side="reports" counts={counts} filters={FILTERS} filter={status ?? "open"} />
        {failed ? (
          <div className={t.empty} role="alert">
            Couldn&apos;t load reports. Try again in a moment.
          </div>
        ) : cases.length === 0 ? (
          <div className={t.empty}>{status ? `No ${statusLabel(status).toLowerCase()} reports` : "No open reports"}</div>
        ) : (
          <ul className={t.list}>
            {cases.map((c) => (
              <li key={c.id}>
                <Row c={c} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </main>
  );
}

function Row({ c }: { c: CaseSummary }) {
  const reason = c.top_reason ?? c.reasons?.[0] ?? null;
  const said = c.latest_message?.details?.trim();
  const what = contentTitle(c.target_type, c.summary);
  const by = c.target_type === "profile" ? "" : ` by ${at(c.owner)}`;
  const many = c.report_count > 1 ? ` · ${c.report_count} reports` : "";
  const label = <StatusLabel status={c.status} />;
  return (
    <Link href={`/admin/reports/${c.id}`} className={t.row}>
      <span className={t.tile} aria-hidden>
        <TypeIcon type={c.target_type} />
      </span>
      <span className={t.rowBody}>
        <span className={t.rowTop}>
          <span className={t.rowTitle}>
            {reason ? reasonLabel(reason) : "Report"} <span className={t.rowType}>· {TYPE[c.target_type]}</span>
          </span>
          <span className={t.phoneDate}>{label}</span>
        </span>
        {said && <span className={t.rowSaid}>{said}</span>}
        <span className={t.rowMeta}>
          {what}
          {by}
          {many}
          <span className={t.phoneDate}>
            {" · "}
            <When at={c.last_report_at} />
          </span>
        </span>
      </span>
      <span className={t.rowSide}>
        <span className={t.rowDate}>{label}</span>
        <span className={t.rowDate}>
          <When at={c.last_report_at} />
        </span>
      </span>
    </Link>
  );
}

/** The case's status as a label: New is pink, the rest grey. */
export function StatusLabel({ status }: { status: string }) {
  return (
    <span className={t.label} data-tone={status === "new" ? "new" : undefined}>
      {statusLabel(status)}
    </span>
  );
}
