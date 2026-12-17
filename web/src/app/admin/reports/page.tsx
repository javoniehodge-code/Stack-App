import type { Metadata } from "next";
import { CASE_STATUSES, type CaseSummary } from "@/lib/reports";
import { requireReviewer } from "./guard";
import Inbox from "./Inbox";

export const metadata: Metadata = { title: "Reports", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/** The reports inbox (reviewers only): open cases by default (New and In review), or one status. */
export default async function ReportsPage({ searchParams }: PageProps<"/admin/reports">) {
  const { sb } = await requireReviewer();
  const { status } = await searchParams;
  const pick = CASE_STATUSES.some((x) => x.key === status) ? (status as string) : null;
  const { data, error } = await sb.rpc("mod_cases", { p_status: pick });
  return <Inbox cases={(data as CaseSummary[] | null) ?? []} status={pick} failed={!!error} />;
}
