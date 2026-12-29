import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { CaseDetail } from "@/lib/reports";
import { requireReviewer } from "../guard";
import CaseScreen from "./CaseScreen";

export const metadata: Metadata = { title: "Team inbox", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One reported target (reviewers only): what was reported, every report about it, status, notes and actions. */
export default async function CasePage({ params }: PageProps<"/admin/reports/[id]">) {
  const { sb, viewerId } = await requireReviewer();
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const { data, error } = await sb.rpc("mod_case", { p_case: id });
  if (error || !data) notFound();
  return <CaseScreen c={data as CaseDetail} me={viewerId} />;
}
