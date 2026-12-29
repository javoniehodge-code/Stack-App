import type { Metadata } from "next";
import { type CaseSummary } from "@/lib/reports";
import { inboxCounts, requireReviewer } from "./guard";
import Inbox from "./Inbox";

export const metadata: Metadata = {
  title: "Team inbox",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";

const FILTERS = ["resolved", "dismissed"];

/**
 * The Team inbox's Reports side (reviewers only): Open (New and In review) by default, or Resolved, or Dismissed.
 * Older links with ?status=new or ?status=in_review still open the Open list, where both show.
 */
export default async function ReportsPage({ searchParams }: PageProps<"/admin/reports">) {
  const { sb } = await requireReviewer();
  const { status } = await searchParams;
  const pick = typeof status === "string" && FILTERS.includes(status) ? status : null;
  const [{ data, error }, counts] = await Promise.all([sb.rpc("mod_cases", { p_status: pick }), inboxCounts(sb)]);
  return <Inbox cases={(data as CaseSummary[] | null) ?? []} status={pick} failed={!!error} counts={counts} />;
}
