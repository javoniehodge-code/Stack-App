import type { Metadata } from "next";
import type { FeedbackRow } from "@/lib/feedback";
import { requireReviewer } from "../reports/guard";
import FeedbackInbox from "./FeedbackInbox";

export const metadata: Metadata = { title: "Feedback", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/** The feedback inbox (reviewers only, the Reports inbox's people): New by default, or Reviewed, or All. */
export default async function FeedbackPage({ searchParams }: PageProps<"/admin/feedback">) {
  const { sb } = await requireReviewer();
  const { status } = await searchParams;
  const pick = status === "reviewed" || status === "all" ? status : "new";
  const { data, error } = await sb.rpc("mod_feedback", { p_status: pick === "all" ? null : pick });
  return <FeedbackInbox rows={(data as FeedbackRow[] | null) ?? []} status={pick} failed={!!error} />;
}
