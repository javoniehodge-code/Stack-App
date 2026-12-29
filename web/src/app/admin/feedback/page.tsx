import type { Metadata } from "next";
import type { FeedbackRow } from "@/lib/feedback";
import { inboxCounts, requireReviewer } from "../reports/guard";
import FeedbackInbox from "./FeedbackInbox";

export const metadata: Metadata = {
  title: "Team inbox",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";

/** The Team inbox's Feedback side (reviewers only, the Reports reviewers): New by default, or Reviewed. */
export default async function FeedbackPage({ searchParams }: PageProps<"/admin/feedback">) {
  const { sb } = await requireReviewer();
  const { status } = await searchParams;
  const pick = status === "reviewed" ? "reviewed" : "new";
  const [{ data, error }, counts] = await Promise.all([sb.rpc("mod_feedback", { p_status: pick }), inboxCounts(sb)]);
  return <FeedbackInbox rows={(data as FeedbackRow[] | null) ?? []} status={pick} failed={!!error} counts={counts} />;
}
